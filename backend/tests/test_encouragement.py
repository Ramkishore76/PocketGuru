"""Tests for Module 6 (rule-based and LLM encouragement engine, streaks, and badges)."""

import json
from pathlib import Path
import sys
from unittest.mock import MagicMock

from fastapi.testclient import TestClient
import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import config  # noqa: E402
import database  # noqa: E402
from main import app  # noqa: E402
from services.encourager import calculate_streak  # noqa: E402
from services.llm import LLMError  # noqa: E402


@pytest.fixture()
def temp_db(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Use an isolated temporary SQLite database for each test."""
    db_file = tmp_path / "test_encouragement.db"
    monkeypatch.setattr(config, "DATABASE_PATH", db_file)
    database.init_db()
    return db_file


def _insert_dated_attempt(
    quiz_id: int,
    lesson_id: int,
    overall_score: float,
    topic_scores: dict[str, float],
    created_at: str,
) -> None:
    """Insert an attempt with an explicit timestamp for testing consecutive-day streaks."""
    breakdown = {
        topic: {
            "score": pct,
            "correct": 1,
            "total": 1,
            "status": "weak" if pct < 50 else ("improving" if pct < 75 else "strong"),
            "suggestion": "Keep practicing.",
        }
        for topic, pct in topic_scores.items()
    }
    with database.get_connection() as conn:
        conn.execute(
            """
            INSERT INTO attempts (
                quiz_id, lesson_id, answers_json, score, total_questions,
                topic_breakdown_json, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                quiz_id,
                lesson_id,
                json.dumps({"1": 0}),
                overall_score,
                4,
                json.dumps(breakdown),
                created_at,
            ),
        )


def test_three_attempts_improvement_badges_and_fallback(
    temp_db: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Simulate 3 consecutive-day attempts and verify messages, badges, and LLM fallback."""
    lesson_id = database.save_lesson(
        title="Plant Biology",
        source_type="text",
        content="Photosynthesis and Respiration lesson text for biology students.",
        chunks=["Photosynthesis and Respiration lesson text for biology students."],
    )
    quiz_id = database.save_quiz(
        lesson_id=lesson_id,
        questions=[
            {
                "id": 1,
                "topic": "Photosynthesis",
                "question": "Q1",
                "options": ["A", "B", "C", "D"],
                "correct_index": 0,
                "explanation": "Exp",
                "difficulty": "easy",
            }
        ],
    )

    _insert_dated_attempt(
        quiz_id=quiz_id,
        lesson_id=lesson_id,
        overall_score=35.0,
        topic_scores={"Photosynthesis": 30.0, "Respiration": 40.0},
        created_at="2026-12-17 09:00:00",
    )
    _insert_dated_attempt(
        quiz_id=quiz_id,
        lesson_id=lesson_id,
        overall_score=50.0,
        topic_scores={"Photosynthesis": 40.0, "Respiration": 60.0},
        created_at="2026-12-18 10:00:00",
    )
    _insert_dated_attempt(
        quiz_id=quiz_id,
        lesson_id=lesson_id,
        overall_score=77.5,
        topic_scores={"Photosynthesis": 65.0, "Respiration": 90.0},
        created_at="2026-12-19 11:00:00",
    )

    # 1. Offline / LLM failure falls back cleanly to rule-based encouragement.
    monkeypatch.setattr(
        "services.encourager.ask_json",
        MagicMock(side_effect=LLMError("Offline")),
    )
    with TestClient(app) as client:
        offline_resp = client.post(f"/lessons/{lesson_id}/encouragement")
        assert offline_resp.status_code == 200
        offline = offline_resp.json()

        assert offline["source"] == "rule_based"
        assert offline["streak_days"] == 3
        assert set(offline["badges"]) == {
            "First Quiz",
            "3-Day Streak",
            "Topic Master",
            "Comeback",
        }
        assert "You improved Photosynthesis from 40% to 65%!" in offline["rule_messages"]
        assert "You improved Respiration from 60% to 90%!" in offline["rule_messages"]
        assert "fail" not in offline["message"].lower()

        # 2. Online LLM call returns 2 warm specific sentences.
        monkeypatch.setattr(
            "services.encourager.ask_json",
            MagicMock(
                return_value={
                    "message": (
                        "Awesome work boosting Photosynthesis from 40% to 65% and reaching 90% in Respiration! "
                        "Your 3-day streak shows real dedication—keep growing every day."
                    )
                }
            ),
        )
        online_resp = client.post(f"/lessons/{lesson_id}/encouragement")
        assert online_resp.status_code == 200
        online = online_resp.json()
        assert online["source"] == "llm"
        assert "65%" in online["message"]
        assert online["badges"] == offline["badges"]


def test_low_score_uses_topics_to_grow_never_failed(temp_db: Path) -> None:
    """Verify low scores use 'topics to grow' and never contain 'failed'."""
    lesson_id = database.save_lesson(
        title="Atoms",
        source_type="text",
        content="Atoms and molecules lesson content for Class 10 science students.",
        chunks=["Atoms and molecules lesson content for Class 10 science students."],
    )
    quiz_id = database.save_quiz(
        lesson_id=lesson_id,
        questions=[
            {
                "id": 1,
                "topic": "Valency",
                "question": "Q1",
                "options": ["A", "B", "C", "D"],
                "correct_index": 0,
                "explanation": "Exp",
                "difficulty": "easy",
            }
        ],
    )
    _insert_dated_attempt(
        quiz_id=quiz_id,
        lesson_id=lesson_id,
        overall_score=25.0,
        topic_scores={"Valency": 25.0},
        created_at="2026-12-19 08:00:00",
    )

    with TestClient(app) as client:
        resp = client.get(f"/lessons/{lesson_id}/encouragement")
        assert resp.status_code == 200
        data = resp.json()
        combined_text = (data["message"] + " " + " ".join(data["rule_messages"])).lower()
        assert "topics to grow" in combined_text
        assert "fail" not in combined_text
        assert data["badges"] == ["First Quiz"]


def test_streak_calculation_and_missing_lesson(temp_db: Path) -> None:
    """Verify consecutive-day streak logic with gaps/duplicates and 404 handling."""
    assert calculate_streak([]) == 0
    assert calculate_streak(["2026-12-19 09:00:00", "2026-12-19 18:00:00"]) == 1
    assert calculate_streak(["2026-12-15", "2026-12-18", "2026-12-19"]) == 2
    assert calculate_streak(["2026-12-17", "2026-12-18", "2026-12-19"]) == 3

    with TestClient(app) as client:
        assert client.post("/lessons/999/encouragement").status_code == 404
        assert client.get("/lessons/999/encouragement").status_code == 404
