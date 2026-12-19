"""Tests for Module 5 (doubt chatbot, feedback, weak-topic suggestions, and offline FAQ)."""

from pathlib import Path
import sys
from unittest.mock import MagicMock

from fastapi.testclient import TestClient
import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
PROJECT_ROOT = BACKEND_DIR.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import config  # noqa: E402
import database  # noqa: E402
from main import app  # noqa: E402
from services.llm import LLMError  # noqa: E402


@pytest.fixture()
def temp_db(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Use an isolated temporary SQLite database for each test."""
    db_file = tmp_path / "test_doubts.db"
    monkeypatch.setattr(config, "DATABASE_PATH", db_file)
    database.init_db()
    return db_file


def test_ask_in_lesson_outside_lesson_and_simpler(
    temp_db: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Ask a question in the lesson, one outside it, then a simpler follow-up."""
    sample_path = PROJECT_ROOT / "sample-data" / "sample_lesson.txt"

    mock_ask_json = MagicMock(
        side_effect=[
            {
                "explanation": "Oxidation means a substance gains oxygen or loses hydrogen during a chemical reaction.",
                "example": "When an iron nail rusts in damp air, iron gains oxygen from the air.",
                "check_question": "Does a substance gain or lose oxygen during oxidation?",
            },
            {
                "explanation": "This lesson does not cover black holes or Hawking radiation. It focuses on chemical reactions.",
                "example": "In this lesson, you can explore everyday reactions like rusting or burning.",
                "check_question": "Would you like to ask about combination or redox reactions instead?",
            },
            {
                "explanation": "Oxidation simply means adding oxygen to a substance.",
                "example": "Iron turning rusty is adding oxygen.",
                "check_question": "What gets added in oxidation?",
            },
        ]
    )
    monkeypatch.setattr("services.doubt_tutor.ask_json", mock_ask_json)

    with TestClient(app) as client:
        with sample_path.open("rb") as f:
            upload_resp = client.post(
                "/lessons/upload",
                files={"file": ("sample_lesson.txt", f, "text/plain")},
            )
        lesson_id = upload_resp.json()["lesson_id"]

        # 1. Question inside the lesson
        in_resp = client.post(
            f"/lessons/{lesson_id}/doubts",
            json={"question": "What is oxidation?", "level": "normal"},
        )
        assert in_resp.status_code == 200
        in_data = in_resp.json()
        assert in_data["level"] == "normal"
        assert "oxygen" in in_data["explanation"].lower()
        assert in_data["example"]
        assert in_data["check_question"]

        # 2. Question outside the lesson
        out_resp = client.post(
            f"/lessons/{lesson_id}/doubts",
            json={"question": "What is Hawking radiation?", "level": "normal"},
        )
        assert out_resp.status_code == 200
        out_data = out_resp.json()
        assert "does not cover" in out_data["explanation"].lower()

        # 3. Simpler re-explanation of the same question
        simpler_resp = client.post(
            f"/lessons/{lesson_id}/doubts",
            json={"question": "What is oxidation?", "level": "simpler"},
        )
        assert simpler_resp.status_code == 200
        simpler_data = simpler_resp.json()
        assert simpler_data["level"] == "simpler"
        assert len(simpler_data["explanation"].split()) < len(
            in_data["explanation"].split()
        )

        # Verify previous answer context was included in the simpler prompt.
        third_prompt = mock_ask_json.call_args_list[2].args[0]
        assert 'Difficulty level requested: "simpler"' in third_prompt
        assert "Previous explanation to simplify" in third_prompt

        # Feedback endpoint updates helpful flag in SQLite.
        fb_resp = client.post(
            f"/doubts/{simpler_data['doubt_id']}/feedback",
            json={"helpful": True},
        )
        assert fb_resp.status_code == 200
        assert fb_resp.json()["helpful"] is True
        stored = database.get_doubt(simpler_data["doubt_id"])
        assert stored is not None
        assert stored["helpful"] is True


def test_suggested_doubts_prioritizes_weak_topics(
    temp_db: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify suggested-doubts prioritizes weak topics from the latest quiz attempt."""
    lesson_id = database.save_lesson(
        title="Chemical Reactions",
        source_type="text",
        content="Lesson covering Redox reactions, Balancing Equations, and Combination.",
        chunks=["Lesson covering Redox reactions, Balancing Equations, and Combination."],
    )
    quiz_id = database.save_quiz(
        lesson_id=lesson_id,
        questions=[
            {
                "id": 1,
                "topic": "Redox",
                "question": "Q1",
                "options": ["A", "B", "C", "D"],
                "correct_index": 0,
                "explanation": "Exp",
                "difficulty": "easy",
            }
        ],
    )
    database.save_attempt(
        quiz_id=quiz_id,
        lesson_id=lesson_id,
        answers={"1": 1},
        score=50.0,
        total_questions=2,
        topic_scores={
            "Equations": {"score": 90.0, "correct": 9, "total": 10, "status": "strong", "suggestion": "..."},
            "Redox": {"score": 25.0, "correct": 1, "total": 4, "status": "weak", "suggestion": "..."},
        },
    )

    mock_ask_json = MagicMock(
        return_value={
            "suggested_doubts": [
                "Why do oxidation and reduction happen together?",
                "How do I spot which substance is reduced?",
                "What is an everyday example of redox?",
            ]
        }
    )
    monkeypatch.setattr("services.doubt_tutor.ask_json", mock_ask_json)

    with TestClient(app) as client:
        resp = client.get(f"/lessons/{lesson_id}/suggested-doubts")
        assert resp.status_code == 200
        data = resp.json()
        assert data["prioritized_topics"] == ["Redox"]
        assert len(data["suggested_doubts"]) == 3
        prompt_sent = mock_ask_json.call_args.args[0]
        assert "Redox" in prompt_sent


def test_offline_faq_cached_after_first_call(
    temp_db: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify GET /lessons/{id}/faq generates 5 Q&As once and serves SQLite cache after."""
    lesson_id = database.save_lesson(
        title="Chemical Reactions",
        source_type="text",
        content="Chemical reactions transform reactants into products and conserve mass.",
        chunks=["Chemical reactions transform reactants into products and conserve mass."],
    )

    faqs_payload = {
        "faqs": [
            {
                "question": f"Common doubt {i}?",
                "answer": f"Simple answer {i}.",
                "example": f"Everyday example {i}.",
            }
            for i in range(1, 6)
        ]
    }
    mock_ask_json = MagicMock(return_value=faqs_payload)
    monkeypatch.setattr("services.doubt_tutor.ask_json", mock_ask_json)

    with TestClient(app) as client:
        first = client.get(f"/lessons/{lesson_id}/faq")
        assert first.status_code == 200
        assert first.json()["cached"] is False
        assert len(first.json()["faqs"]) == 5
        assert mock_ask_json.call_count == 1

        second = client.get(f"/lessons/{lesson_id}/faq")
        assert second.status_code == 200
        assert second.json()["cached"] is True
        assert second.json()["faqs"] == first.json()["faqs"]
        # Zero LLM calls on subsequent offline FAQ requests.
        assert mock_ask_json.call_count == 1


def test_doubts_error_cases(
    temp_db: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify 404, 422, and 502 responses for invalid doubt/FAQ requests."""
    with TestClient(app) as client:
        assert (
            client.post("/lessons/999/doubts", json={"question": "Why?"}).status_code
            == 404
        )
        assert client.post("/doubts/999/feedback", json={"helpful": True}).status_code == 404
        assert client.get("/lessons/999/suggested-doubts").status_code == 404
        assert client.get("/lessons/999/faq").status_code == 404

        lesson_id = database.save_lesson(
            title="Test",
            source_type="text",
            content="Long enough lesson content to test doubt error handling properly.",
            chunks=["Long enough lesson content to test doubt error handling properly."],
        )
        assert (
            client.post(f"/lessons/{lesson_id}/doubts", json={"question": "   "}).status_code
            == 422
        )

        monkeypatch.setattr(
            "services.doubt_tutor.ask_json",
            MagicMock(side_effect=LLMError("Gemini offline")),
        )
        assert (
            client.post(
                f"/lessons/{lesson_id}/doubts",
                json={"question": "What is this about?"},
            ).status_code
            == 502
        )
