"""Tests for parallel upload-time preparation, offline bundle, and cached quiz reuse."""

from pathlib import Path
import sys

from fastapi.testclient import TestClient
import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import database  # noqa: E402
from main import app  # noqa: E402
from services.lesson_preparer import build_offline_bundle, prepare_lesson_assets  # noqa: E402


def test_prepare_lesson_assets_runs_and_handles_partial_failure(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify summary, quiz, and FAQ run concurrently and partial failure does not crash upload."""
    monkeypatch.setattr(
        "services.lesson_preparer.get_or_create_summary",
        lambda lesson_id, length="short": {"lesson_id": lesson_id, "summary": "Ok"},
    )
    monkeypatch.setattr(
        "services.lesson_preparer.get_or_create_quiz_for_lesson",
        lambda lesson_id, num_questions=10, force_refresh=False: {
            "quiz_id": 42,
            "num_questions": num_questions,
        },
    )

    def _boom(_lesson_id: int):
        raise RuntimeError("FAQ temporarily busy")

    monkeypatch.setattr("services.lesson_preparer.get_or_create_faq", _boom)

    result = prepare_lesson_assets(lesson_id=7, num_questions=5)
    assert result["summary_ready"] is True
    assert result["quiz_id"] == 42
    assert result["quiz_question_count"] == 5
    assert result["faq_ready"] is False
    assert len(result["warnings"]) == 1


def test_offline_bundle_and_cached_quiz_endpoints(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify GET /lessons/{id}/offline-bundle and GET /lessons/{id}/quiz return cached assets."""
    sample_lesson = {
        "id": 9,
        "title": "Redox Reactions",
        "source_type": "text",
        "content": "Oxidation is the gain of oxygen.",
        "chunks": ["Oxidation is the gain of oxygen."],
        "chunk_count": 1,
        "created_at": "2026-12-24T00:00:00+00:00",
    }
    sample_summary = {
        "summary": "Oxidation gains oxygen.",
        "key_terms": ["Oxidation"],
        "main_points": ["1", "2", "3", "4", "5"],
    }
    sample_quiz = {
        "quiz_id": 101,
        "lesson_id": 9,
        "num_questions": 1,
        "topics": ["Redox"],
        "questions": [
            {
                "id": 1,
                "topic": "Redox",
                "question": "What is oxidation?",
                "options": ["Gain oxygen", "Lose oxygen", "Freeze", "Boil"],
                "correct_index": 0,
                "explanation": "Oxidation gains oxygen.",
                "difficulty": "easy",
            }
        ],
        "created_at": "2026-12-24T00:00:00+00:00",
    }
    sample_faqs = [
        {
            "question": "What is oxidation?",
            "answer": "Gaining oxygen or losing hydrogen.",
            "example": "Rusting of iron.",
        }
    ]

    monkeypatch.setattr(database, "open_pool", lambda: None)
    monkeypatch.setattr(database, "close_pool", lambda: None)
    monkeypatch.setattr(database, "init_db", lambda: None)
    monkeypatch.setattr(database, "get_lesson", lambda lid: sample_lesson if lid == 9 else None)
    monkeypatch.setattr(
        database,
        "get_summary",
        lambda lid, length: sample_summary if (lid == 9 and length == "short") else None,
    )
    monkeypatch.setattr(
        database,
        "get_latest_quiz_for_lesson",
        lambda lid: sample_quiz if lid == 9 else None,
    )
    monkeypatch.setattr(database, "get_faq", lambda lid: sample_faqs if lid == 9 else None)

    bundle = build_offline_bundle(9)
    assert bundle is not None
    assert bundle["offline_ready"] is True
    assert bundle["quiz"]["quiz_id"] == 101

    with TestClient(app) as client:
        r_bundle = client.get("/lessons/9/offline-bundle")
        assert r_bundle.status_code == 200
        assert r_bundle.json()["summaries"]["short"]["summary"] == "Oxidation gains oxygen."
        assert r_bundle.json()["quiz"]["quiz_id"] == 101
        assert len(r_bundle.json()["faqs"]) == 1

        r_quiz = client.get("/lessons/9/quiz")
        assert r_quiz.status_code == 200
        assert r_quiz.json()["quiz_id"] == 101

        assert client.get("/lessons/999/offline-bundle").status_code == 404
