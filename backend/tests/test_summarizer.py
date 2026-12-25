"""Tests for Module 2 (lesson summarizer, chunk merging, and SQLite caching)."""

from pathlib import Path
import sys
from unittest.mock import MagicMock

from fastapi.testclient import TestClient
from pydantic import ValidationError
import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
PROJECT_ROOT = BACKEND_DIR.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import config  # noqa: E402
import database  # noqa: E402
from main import app  # noqa: E402
from models.schemas import SummaryLLMOutput  # noqa: E402
from services.llm import LLMError  # noqa: E402
from services.summarizer import summarize_chunks  # noqa: E402


@pytest.fixture()
def temp_db(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Use an isolated temporary SQLite database for each test."""
    db_file = tmp_path / "test_summarizer.db"
    monkeypatch.setattr(config, "DATABASE_PATH", db_file)
    database.init_db()
    return db_file


def _sample_summary_dict(word_count: int = 20, label: str = "short") -> dict:
    """Build a valid summary payload matching SummaryLLMOutput."""
    summary_text = " ".join(["word"] * word_count)
    return {
        "summary": f"({label}) {summary_text}",
        "key_terms": [
            "chemical reaction",
            "reactants",
            "products",
            "conservation of mass",
            "combination",
            "decomposition",
            "displacement",
            "redox",
        ],
        "main_points": [
            "Reactants change into new products with new properties.",
            "Signs include gas, color change, state change, or heat.",
            "Equations must be balanced to conserve mass.",
            "Combination, decomposition, and displacement are key reaction types.",
            "Oxidation gains oxygen while reduction loses oxygen.",
        ],
    }


def test_summarize_sample_lesson_twice_uses_cache(
    temp_db: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Summarize sample_lesson.txt twice; second call must return cached=True without LLM call."""
    sample_path = PROJECT_ROOT / "sample-data" / "sample_lesson.txt"
    mock_ask_json = MagicMock(return_value=_sample_summary_dict(25, "short"))
    monkeypatch.setattr("services.summarizer.ask_json", mock_ask_json)

    with TestClient(app) as client:
        with sample_path.open("rb") as f:
            upload_resp = client.post(
                "/lessons/upload",
                files={"file": ("sample_lesson.txt", f, "text/plain")},
            )
        assert upload_resp.status_code == 200
        lesson_id = upload_resp.json()["lesson_id"]

        first_resp = client.post(f"/lessons/{lesson_id}/summarize?length=short")
        assert first_resp.status_code == 200
        first_data = first_resp.json()
        assert first_data["cached"] is False
        assert first_data["length"] == "short"
        assert len(first_data["key_terms"]) <= 8
        assert len(first_data["main_points"]) == 5
        assert mock_ask_json.call_count == 1

        second_resp = client.post(f"/lessons/{lesson_id}/summarize?length=short")
        assert second_resp.status_code == 200
        second_data = second_resp.json()
        assert second_data["cached"] is True
        assert second_data["summary"] == first_data["summary"]
        assert second_data["key_terms"] == first_data["key_terms"]
        assert second_data["main_points"] == first_data["main_points"]
        # Confirm LLM API wrapper was NOT called a second time.
        assert mock_ask_json.call_count == 1

        # Detailed length caches independently from short.
        mock_ask_json.return_value = _sample_summary_dict(40, "detailed")
        detailed_resp = client.post(f"/lessons/{lesson_id}/summarize?length=detailed")
        assert detailed_resp.status_code == 200
        assert detailed_resp.json()["cached"] is False
        assert detailed_resp.json()["length"] == "detailed"
        assert mock_ask_json.call_count == 2


def test_long_lesson_summarizes_each_chunk_then_merges(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify short multi-chunk lessons use 1 fast pass, and huge lessons (>18k) merge in parallel."""
    fast_mock = MagicMock(return_value=_sample_summary_dict(20, "single-pass"))
    monkeypatch.setattr("services.summarizer.ask_json", fast_mock)
    fast_result = summarize_chunks(["Chunk 1 content", "Chunk 2 content"], length="short")
    assert fast_mock.call_count == 1
    assert fast_result["summary"].startswith("(single-pass)")

    # Huge lesson (>18,000 chars total) triggers parallel chunk summarization + 1 merge call.
    mock_ask_json = MagicMock(
        side_effect=[
            _sample_summary_dict(15, "chunk1"),
            _sample_summary_dict(15, "chunk2"),
            _sample_summary_dict(20, "merged"),
        ]
    )
    monkeypatch.setattr("services.summarizer.ask_json", mock_ask_json)

    huge_chunk_1 = "Photosynthesis converts sunlight into chemical energy. " * 1500
    huge_chunk_2 = "Respiration breaks down glucose to release ATP energy. " * 1500
    result = summarize_chunks([huge_chunk_1, huge_chunk_2], length="short")
    assert mock_ask_json.call_count == 3
    assert result["summary"].startswith("(merged)")
    assert len(result["main_points"]) == 5


def test_word_limits_and_schema_validation(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify word caps (120 short / 300 detailed) and Pydantic main_points validation."""
    monkeypatch.setattr(
        "services.summarizer.ask_json",
        lambda _prompt, schema=None: _sample_summary_dict(180, "long"),
    )
    short_result = summarize_chunks(["Lesson content"], length="short")
    assert len(short_result["summary"].split()) <= 120

    monkeypatch.setattr(
        "services.summarizer.ask_json",
        lambda _prompt, schema=None: _sample_summary_dict(420, "very-long"),
    )
    detailed_result = summarize_chunks(["Lesson content"], length="detailed")
    assert len(detailed_result["summary"].split()) <= 360

    with pytest.raises(ValidationError):
        SummaryLLMOutput(
            summary="Short summary",
            key_terms=["atom"],
            main_points=["Only one", "Only two", "Only three"],
        )


def test_summarize_error_cases(
    temp_db: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify 404 for missing lesson, 400 for invalid length, and 502 on LLMError."""
    with TestClient(app) as client:
        missing_resp = client.post("/lessons/999/summarize?length=short")
        assert missing_resp.status_code == 404

        invalid_len = client.post("/lessons/1/summarize?length=medium")
        assert invalid_len.status_code == 400

        upload_resp = client.post(
            "/lessons/upload",
            data={"text": "Photosynthesis converts sunlight into chemical energy inside plant chloroplasts."},
        )
        assert upload_resp.status_code == 200
        lesson_id = upload_resp.json()["lesson_id"]

        monkeypatch.setattr(
            "services.summarizer.ask_json",
            MagicMock(side_effect=LLMError("Gemini unavailable")),
        )
        llm_fail_resp = client.post(f"/lessons/{lesson_id}/summarize?length=short")
        assert llm_fail_resp.status_code == 502
