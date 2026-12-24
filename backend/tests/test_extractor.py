"""Tests for PocketGuru shared foundation and Module 1 (lesson upload and processing)."""

import io
from pathlib import Path
import sqlite3
import sys
from types import SimpleNamespace
from unittest.mock import MagicMock

import pymupdf
from fastapi.testclient import TestClient
from PIL import Image
from pydantic import BaseModel
import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
PROJECT_ROOT = BACKEND_DIR.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import config  # noqa: E402
import database  # noqa: E402
from main import app  # noqa: E402
from services.chunker import chunk_text, clean_text  # noqa: E402
from services.extractor import ExtractionError, extract_text  # noqa: E402
from services.llm import LLMError, ask_json  # noqa: E402


@pytest.fixture()
def temp_db(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Point database configuration at an isolated temporary SQLite file per test."""
    db_file = tmp_path / "test_pocketguru.db"
    monkeypatch.setattr(config, "DATABASE_PATH", db_file)
    database.init_db()
    return db_file


def test_database_creates_all_core_tables(temp_db: Path) -> None:
    """Verify all 5 core SQLite tables are initialized."""
    conn = sqlite3.connect(str(temp_db))
    try:
        rows = conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table'"
        ).fetchall()
    finally:
        conn.close()

    table_names = {row[0] for row in rows}
    assert {"lessons", "summaries", "quizzes", "attempts", "doubts"}.issubset(
        table_names
    )


def test_app_health_and_docs_open(temp_db: Path) -> None:
    """Verify FastAPI app starts cleanly and /docs and /health return HTTP 200."""
    with TestClient(app) as client:
        health_resp = client.get("/health")
        docs_resp = client.get("/docs")
        openapi_resp = client.get("/openapi.json")

    assert health_resp.status_code == 200
    assert health_resp.json()["status"] == "ok"
    assert docs_resp.status_code == 200
    assert "Swagger UI" in docs_resp.text
    assert openapi_resp.status_code == 200


def test_ask_json_retries_once_on_invalid_json(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify ask_json retries once when Gemini returns malformed JSON."""

    class SampleSchema(BaseModel):
        topic: str
        points: int

    monkeypatch.setenv("GEMINI_API_KEY", "test-key-123")
    mock_models = MagicMock()
    mock_models.generate_content.side_effect = [
        SimpleNamespace(text="not valid json {{{"),
        SimpleNamespace(text='{"topic": "Redox", "points": 3}'),
    ]
    mock_client = SimpleNamespace(models=mock_models)
    monkeypatch.setattr("services.llm.genai.Client", lambda api_key: mock_client)

    result = ask_json("Summarize redox", schema=SampleSchema)
    assert result == {"topic": "Redox", "points": 3}
    assert mock_models.generate_content.call_count == 2


def test_ask_json_raises_after_second_invalid_json(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify ask_json raises LLMError when both attempts return invalid JSON."""
    monkeypatch.setenv("GEMINI_API_KEY", "test-key-123")
    mock_models = MagicMock()
    mock_models.generate_content.side_effect = [
        SimpleNamespace(text="bad json 1"),
        SimpleNamespace(text="bad json 2"),
    ]
    mock_client = SimpleNamespace(models=mock_models)
    monkeypatch.setattr("services.llm.genai.Client", lambda api_key: mock_client)

    with pytest.raises(LLMError):
        ask_json("Return JSON")
    assert mock_models.generate_content.call_count == 2


def test_ask_json_falls_back_on_503_unavailable(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify ask_json retries and falls back to another Gemini model on 503 errors."""
    monkeypatch.setenv("GEMINI_API_KEY", "test-key-123")
    monkeypatch.setattr("services.llm.time.sleep", lambda _s: None)
    mock_models = MagicMock()
    mock_models.generate_content.side_effect = [
        RuntimeError("503 UNAVAILABLE"),
        RuntimeError("503 UNAVAILABLE"),
        SimpleNamespace(text='{"ok": true}'),
    ]
    mock_client = SimpleNamespace(models=mock_models)
    monkeypatch.setattr("services.llm.genai.Client", lambda api_key: mock_client)

    result = ask_json("Return JSON")
    assert result == {"ok": True}
    assert mock_models.generate_content.call_count == 3


def test_clean_text_strips_whitespace_and_page_numbers() -> None:
    """Verify extra whitespace and lone page numbers are removed."""
    raw = "  Photosynthesis   basics  \r\n\r\nPage 1\r\n\r\n\r\n12\n- 3 -\nPlants   make   food."
    cleaned = clean_text(raw)
    assert cleaned == "Photosynthesis basics\n\nPlants make food."


def test_chunk_text_respects_paragraph_boundaries() -> None:
    """Verify chunk_text splits around ~3000 chars without cutting paragraphs mid-way."""
    p1 = "Paragraph one. " * 100  # ~1500 chars
    p2 = "Paragraph two. " * 100  # ~1500 chars
    p3 = "Paragraph three. " * 100  # ~1700 chars
    text = f"{p1.strip()}\n\n{p2.strip()}\n\n{p3.strip()}"

    chunks = chunk_text(text, max_chars=3000)
    assert len(chunks) == 2
    assert chunks[0].endswith("Paragraph two.")
    assert chunks[1].startswith("Paragraph three.")


def test_extract_text_pdf_and_image(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify PyMuPDF PDF extraction and pytesseract image OCR extraction."""
    pdf_doc = pymupdf.open()
    page = pdf_doc.new_page()
    page.insert_text((72, 72), "Newton's Second Law states F equals m times a.")
    pdf_bytes = pdf_doc.tobytes()
    pdf_doc.close()

    extracted_pdf, pdf_type = extract_text("physics.pdf", pdf_bytes)
    assert pdf_type == "pdf"
    assert "Newton's Second Law" in extracted_pdf

    img = Image.new("RGB", (60, 30), color="white")
    img_buf = io.BytesIO()
    img.save(img_buf, format="PNG")
    monkeypatch.setattr(
        "services.extractor.pytesseract.image_to_string",
        lambda _img: "Extracted OCR lesson notes about cells and mitochondria.",
    )
    extracted_img, img_type = extract_text("notes.png", img_buf.getvalue())
    assert img_type == "image"
    assert "mitochondria" in extracted_img

    with pytest.raises(ExtractionError):
        extract_text("empty.txt", b"")


def test_upload_sample_lesson_and_retrieve_chunks(temp_db: Path) -> None:
    """Upload sample-data/sample_lesson.txt and verify chunks are persisted in SQLite."""
    sample_path = PROJECT_ROOT / "sample-data" / "sample_lesson.txt"
    assert sample_path.exists()

    with TestClient(app) as client:
        with sample_path.open("rb") as f:
            upload_resp = client.post(
                "/lessons/upload",
                files={"file": ("sample_lesson.txt", f, "text/plain")},
                data={"title": "Chemical Reactions and Equations"},
            )

        assert upload_resp.status_code == 200
        payload = upload_resp.json()
        assert payload["title"] == "Chemical Reactions and Equations"
        assert payload["source_type"] == "text"
        assert payload["chunk_count"] >= 1
        assert len(payload["preview"]) <= 300
        assert "Chemical Reactions" in payload["preview"]

        lesson_id = payload["lesson_id"]

        list_resp = client.get("/lessons")
        assert list_resp.status_code == 200
        lessons_list = list_resp.json()
        assert len(lessons_list) == 1
        assert lessons_list[0]["id"] == lesson_id

        detail_resp = client.get(f"/lessons/{lesson_id}")
        assert detail_resp.status_code == 200
        detail = detail_resp.json()
        assert detail["id"] == lesson_id
        assert len(detail["chunks"]) == payload["chunk_count"]
        assert "Law of Conservation of Mass" in detail["chunks"][0]


def test_upload_validation_errors(temp_db: Path) -> None:
    """Verify empty files, missing input, and short text (<50 chars) are rejected."""
    with TestClient(app) as client:
        empty_file_resp = client.post(
            "/lessons/upload",
            files={"file": ("empty.txt", b"", "text/plain")},
        )
        assert empty_file_resp.status_code == 400

        no_input_resp = client.post("/lessons/upload")
        assert no_input_resp.status_code == 400

        short_text_resp = client.post(
            "/lessons/upload",
            data={"text": "Too short lesson text."},
        )
        assert short_text_resp.status_code == 422

        missing_lesson_resp = client.get("/lessons/9999")
        assert missing_lesson_resp.status_code == 404
