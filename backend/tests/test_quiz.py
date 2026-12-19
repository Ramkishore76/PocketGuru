"""Tests for Module 3 (quiz generation, validation, and SQLite persistence)."""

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
from models.schemas import QuizLLMOutput, QuizQuestionItem  # noqa: E402
from services.llm import LLMError  # noqa: E402
from services.quiz_generator import _difficulty_counts, _normalize_questions  # noqa: E402


@pytest.fixture()
def temp_db(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Use an isolated temporary SQLite database for each test."""
    db_file = tmp_path / "test_quiz.db"
    monkeypatch.setattr(config, "DATABASE_PATH", db_file)
    database.init_db()
    return db_file


def _sample_quiz_payload() -> dict:
    """Build a valid 10-question quiz payload for sample_lesson.txt (40/40/20 mix)."""
    items = [
        ("Chemical Reactions", "What are the starting substances in a chemical reaction called?", ["Products", "Reactants", "Catalysts", "Solvents"], 1, "easy"),
        ("Chemical Reactions", "Which observation indicates a chemical reaction has taken place?", ["Paper folding", "Ice melting", "Evolution of a gas", "Water boiling"], 2, "easy"),
        ("Conservation of Mass", "What does the Law of Conservation of Mass state?", ["Mass doubles in reactions", "Mass cannot be created or destroyed", "Mass turns into light", "Only gases have mass"], 1, "easy"),
        ("Reaction Types", "What happens in a combination reaction?", ["One reactant splits", "Two or more reactants form one product", "Ions swap places", "Oxygen is always removed"], 1, "easy"),
        ("Conservation of Mass", "Why must a chemical equation be balanced?", ["To change the color", "To equalize atoms on both sides", "To speed up heating", "To remove products"], 1, "medium"),
        ("Reaction Types", "Which reaction breaks down one reactant using heat or electricity?", ["Combination", "Displacement", "Decomposition", "Neutralization"], 2, "medium"),
        ("Reaction Types", "In a displacement reaction, what does a more reactive element do?", ["Displaces a less reactive element", "Combines with water only", "Stops the reaction", "Freezes the solution"], 0, "medium"),
        ("Redox Reactions", "How is oxidation defined in terms of oxygen?", ["Loss of oxygen", "Gain of oxygen", "Loss of mass", "Gain of water"], 1, "medium"),
        ("Redox Reactions", "If a substance loses oxygen during a reaction, what process occurred?", ["Oxidation", "Combination", "Reduction", "Evaporation"], 2, "hard"),
        ("Reaction Types", "Which balanced equation represents a combination reaction forming water?", ["H2O -> H2 + O2", "2H2 + O2 -> 2H2O", "Zn + CuSO4 -> ZnSO4 + Cu", "CaCO3 -> CaO + CO2"], 1, "hard"),
    ]
    return {
        "questions": [
            {
                "id": idx,
                "topic": topic,
                "question": question,
                "options": options,
                "correct_index": correct_idx,
                "explanation": f"This follows directly from the lesson on {topic}.",
                "difficulty": diff,
            }
            for idx, (topic, question, options, correct_idx, diff) in enumerate(items, start=1)
        ]
    }


def test_generate_quiz_from_sample_lesson_and_fetch(
    temp_db: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Generate a quiz from sample_lesson.txt, verify SQLite persistence, and print topics."""
    sample_path = PROJECT_ROOT / "sample-data" / "sample_lesson.txt"
    mock_ask_json = MagicMock(return_value=_sample_quiz_payload())
    monkeypatch.setattr("services.quiz_generator.ask_json", mock_ask_json)

    with TestClient(app) as client:
        with sample_path.open("rb") as f:
            upload_resp = client.post(
                "/lessons/upload",
                files={"file": ("sample_lesson.txt", f, "text/plain")},
            )
        assert upload_resp.status_code == 200
        lesson_id = upload_resp.json()["lesson_id"]

        quiz_resp = client.post(f"/lessons/{lesson_id}/quiz?num_questions=10")
        assert quiz_resp.status_code == 200
        created = quiz_resp.json()

        assert created["lesson_id"] == lesson_id
        assert created["num_questions"] == 10
        assert 3 <= len(created["topics"]) <= 6
        print(f"Sample lesson quiz topics: {created['topics']}")

        for q in created["questions"]:
            assert set(q.keys()) == {
                "id",
                "topic",
                "question",
                "options",
                "correct_index",
                "explanation",
                "difficulty",
            }
            assert len(q["options"]) == 4
            assert 0 <= q["correct_index"] <= 3

        fetch_resp = client.get(f"/quizzes/{created['quiz_id']}")
        assert fetch_resp.status_code == 200
        fetched = fetch_resp.json()
        assert fetched == created


def test_quiz_schema_validation_rules() -> None:
    """Validate 4 options, valid correct_index, valid difficulty, and no duplicate questions."""
    with pytest.raises(ValidationError):
        QuizQuestionItem(
            id=1,
            topic="Redox",
            question="What is oxidation?",
            options=["A", "B", "C"],  # only 3 options
            correct_index=0,
            explanation="Gain of oxygen.",
            difficulty="easy",
        )

    with pytest.raises(ValidationError):
        QuizQuestionItem(
            id=1,
            topic="Redox",
            question="What is oxidation?",
            options=["A", "B", "C", "D"],
            correct_index=4,  # out of range
            explanation="Gain of oxygen.",
            difficulty="easy",
        )

    base_q = {
        "id": 1,
        "topic": "Redox",
        "question": "What is oxidation?",
        "options": ["Gain O2", "Lose O2", "Gain H2", "None"],
        "correct_index": 0,
        "explanation": "Oxidation is gain of oxygen.",
        "difficulty": "easy",
    }
    with pytest.raises(ValidationError):
        QuizLLMOutput(questions=[base_q, {**base_q, "id": 2, "question": "  what is oxidation? "}])


def test_difficulty_split_and_topic_normalization() -> None:
    """Verify 40/40/20 difficulty counts and canonical topic tag normalization."""
    assert _difficulty_counts(10) == (4, 4, 2)
    assert _difficulty_counts(5) == (2, 2, 1)

    normalized = _normalize_questions(
        [
            {
                "id": 99,
                "topic": "Light Reaction",
                "question": "Q1?",
                "options": ["A", "B", "C", "D"],
                "correct_index": 0,
                "explanation": "Exp 1.",
                "difficulty": "easy",
            },
            {
                "id": 100,
                "topic": "light   reaction",
                "question": "Q2?",
                "options": ["A", "B", "C", "D"],
                "correct_index": 1,
                "explanation": "Exp 2.",
                "difficulty": "medium",
            },
        ],
        num_questions=10,
    )
    assert [q["id"] for q in normalized] == [1, 2]
    assert normalized[0]["topic"] == "Light Reaction"
    assert normalized[1]["topic"] == "Light Reaction"


def test_quiz_error_cases(
    temp_db: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify 404 for missing lesson/quiz and 502 when LLM fails."""
    with TestClient(app) as client:
        assert client.post("/lessons/999/quiz").status_code == 404
        assert client.get("/quizzes/999").status_code == 404

        upload_resp = client.post(
            "/lessons/upload",
            data={"text": "Photosynthesis converts sunlight into chemical energy inside plant chloroplasts."},
        )
        lesson_id = upload_resp.json()["lesson_id"]

        monkeypatch.setattr(
            "services.quiz_generator.ask_json",
            MagicMock(side_effect=LLMError("Gemini failed")),
        )
        assert client.post(f"/lessons/{lesson_id}/quiz").status_code == 502
