"""Tests for Module 4 (pure rule-based score analyzer and progress tracking)."""

from pathlib import Path
import sys

from fastapi.testclient import TestClient
import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import config  # noqa: E402
import database  # noqa: E402
from main import app  # noqa: E402
from services.score_analyzer import classify_topic, suggest_next_step  # noqa: E402


@pytest.fixture()
def temp_db(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Use an isolated temporary SQLite database for each test."""
    db_file = tmp_path / "test_score_analyzer.db"
    monkeypatch.setattr(config, "DATABASE_PATH", db_file)
    database.init_db()
    return db_file


@pytest.mark.parametrize(
    ("score", "expected_status"),
    [
        (0, "weak"),
        (49, "weak"),
        (49.9, "weak"),
        (50, "improving"),
        (62.5, "improving"),
        (74, "improving"),
        (74.9, "improving"),
        (75, "strong"),
        (100, "strong"),
    ],
)
def test_classification_boundaries(score: float, expected_status: str) -> None:
    """Verify exact classification boundaries at 49, 50, 74, and 75."""
    status = classify_topic(score)
    assert status == expected_status
    suggestion = suggest_next_step(status)
    assert isinstance(suggestion, str) and len(suggestion) > 0


def test_submit_quiz_and_track_progress_over_time(temp_db: Path) -> None:
    """Grade two quiz attempts, verify review explanations, and compare progress over time."""
    lesson_id = database.save_lesson(
        title="Chemical Reactions",
        source_type="text",
        content="Sample lesson content for grading chemical reaction topics.",
        chunks=["Sample lesson content for grading chemical reaction topics."],
    )
    quiz_id = database.save_quiz(
        lesson_id=lesson_id,
        questions=[
            {
                "id": 1,
                "topic": "Redox",
                "question": "What is oxidation?",
                "options": ["Gain oxygen", "Lose oxygen", "Gain mass", "Freeze"],
                "correct_index": 0,
                "explanation": "Oxidation is the gain of oxygen.",
                "difficulty": "easy",
            },
            {
                "id": 2,
                "topic": "Redox",
                "question": "What is reduction?",
                "options": ["Gain oxygen", "Lose oxygen", "Burn fuel", "Boil"],
                "correct_index": 1,
                "explanation": "Reduction is the loss of oxygen.",
                "difficulty": "medium",
            },
            {
                "id": 3,
                "topic": "Equations",
                "question": "Why balance an equation?",
                "options": ["Color", "Conserve mass", "Speed", "Heat"],
                "correct_index": 1,
                "explanation": "Matter is conserved so atoms must balance.",
                "difficulty": "easy",
            },
            {
                "id": 4,
                "topic": "Equations",
                "question": "What are starting substances called?",
                "options": ["Products", "Reactants", "Salts", "Gases"],
                "correct_index": 1,
                "explanation": "Starting substances are called reactants.",
                "difficulty": "medium",
            },
            {
                "id": 5,
                "topic": "Reaction Types",
                "question": "Two reactants forming one product is?",
                "options": ["Combination", "Decomposition", "Displacement", "Redox"],
                "correct_index": 0,
                "explanation": "Two or more reactants combine into one product.",
                "difficulty": "hard",
            },
        ],
    )

    with TestClient(app) as client:
        # Attempt 1: Redox 0/2 (0% weak), Equations 1/2 (50% improving), Reaction Types 1/1 (100% strong)
        attempt1_resp = client.post(
            f"/quizzes/{quiz_id}/submit",
            json={"answers": {"1": 1, "2": 0, "3": 1, "4": 0, "5": 0}},
        )
        assert attempt1_resp.status_code == 200
        a1 = attempt1_resp.json()

        assert a1["score"] == 40.0
        assert a1["correct_count"] == 2
        assert a1["total_questions"] == 5

        assert a1["topic_scores"]["Redox"]["score"] == 0.0
        assert a1["topic_scores"]["Redox"]["status"] == "weak"
        assert "5 easy questions" in a1["topic_scores"]["Redox"]["suggestion"]

        assert a1["topic_scores"]["Equations"]["score"] == 50.0
        assert a1["topic_scores"]["Equations"]["status"] == "improving"
        assert "medium questions" in a1["topic_scores"]["Equations"]["suggestion"]

        assert a1["topic_scores"]["Reaction Types"]["score"] == 100.0
        assert a1["topic_scores"]["Reaction Types"]["status"] == "strong"
        assert "teach-it-back" in a1["topic_scores"]["Reaction Types"]["suggestion"]

        # Wrong answers include explanation; correct answers omit explanation.
        review_by_id = {item["question_id"]: item for item in a1["question_review"]}
        assert review_by_id[1]["is_correct"] is False
        assert review_by_id[1]["explanation"] == "Oxidation is the gain of oxygen."
        assert review_by_id[3]["is_correct"] is True
        assert review_by_id[3]["explanation"] is None

        # Attempt 2: 5/5 (100% across all topics)
        attempt2_resp = client.post(
            f"/quizzes/{quiz_id}/submit",
            json={"answers": {"1": 0, "2": 1, "3": 1, "4": 1, "5": 0}},
        )
        assert attempt2_resp.status_code == 200
        assert attempt2_resp.json()["score"] == 100.0

        # Progress endpoint returns both attempts chronologically.
        progress_resp = client.get(f"/lessons/{lesson_id}/progress")
        assert progress_resp.status_code == 200
        progress = progress_resp.json()
        assert progress["lesson_id"] == lesson_id
        assert progress["total_attempts"] == 2
        assert progress["attempts"][0]["topic_scores"]["Redox"]["score"] == 0.0
        assert progress["attempts"][1]["topic_scores"]["Redox"]["score"] == 100.0
        assert progress["attempts"][0]["date"]


def test_analysis_error_cases(temp_db: Path) -> None:
    """Verify 404 for missing quiz/lesson and 422 for invalid answer indices."""
    with TestClient(app) as client:
        assert client.post("/quizzes/999/submit", json={"answers": {"1": 0}}).status_code == 404
        assert client.get("/lessons/999/progress").status_code == 404
        assert (
            client.post("/quizzes/1/submit", json={"answers": {"1": 5}}).status_code
            == 422
        )
