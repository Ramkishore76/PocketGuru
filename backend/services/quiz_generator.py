"""Quiz generation service with difficulty balancing, validation, and SQLite storage."""

from functools import lru_cache
from typing import Any

import config
import database
from models.schemas import QuizLLMOutput
from services.llm import ask_json

MIN_QUESTIONS = 1
MAX_QUESTIONS = 30
MAX_LESSON_CONTEXT_CHARS = 15000


class LessonNotFoundError(LookupError):
    """Raised when the target lesson ID does not exist."""


class QuizNotFoundError(LookupError):
    """Raised when the requested quiz ID does not exist."""


@lru_cache(maxsize=1)
def _load_prompt_template() -> str:
    """Load the quiz prompt template from backend/prompts/quiz.txt."""
    prompt_path = config.PROMPTS_DIR / "quiz.txt"
    return prompt_path.read_text(encoding="utf-8")


def _difficulty_counts(num_questions: int) -> tuple[int, int, int]:
    """Compute target (easy, medium, hard) counts at roughly 40/40/20 split."""
    easy_count = round(num_questions * 0.4)
    medium_count = round(num_questions * 0.4)
    hard_count = max(0, num_questions - easy_count - medium_count)
    return easy_count, medium_count, hard_count


def _build_lesson_context(chunks: list[str]) -> str:
    """Join lesson chunks cleanly while staying within a safe prompt character limit."""
    combined = "\n\n".join(chunks).strip()
    if len(combined) <= MAX_LESSON_CONTEXT_CHARS:
        return combined
    return combined[:MAX_LESSON_CONTEXT_CHARS]


def _normalize_questions(
    raw_questions: list[dict[str, Any]],
    num_questions: int,
) -> list[dict[str, Any]]:
    """Normalize topic casing, re-number IDs sequentially, and cap to num_questions."""
    topic_canon: dict[str, str] = {}
    normalized: list[dict[str, Any]] = []

    for idx, item in enumerate(raw_questions[:num_questions], start=1):
        raw_topic = " ".join(str(item["topic"]).split())
        topic_key = raw_topic.lower()
        canonical_topic = topic_canon.setdefault(topic_key, raw_topic)

        normalized.append(
            {
                "id": idx,
                "topic": canonical_topic,
                "question": " ".join(str(item["question"]).split()),
                "options": [str(opt).strip() for opt in item["options"]],
                "correct_index": int(item["correct_index"]),
                "explanation": str(item["explanation"]).strip(),
                "difficulty": str(item["difficulty"]).strip().lower(),
            }
        )

    return normalized


def generate_quiz_for_lesson(
    lesson_id: int,
    num_questions: int = 10,
) -> dict[str, Any]:
    """Generate a validated quiz from a stored lesson, save it in SQLite, and return it."""
    if not (MIN_QUESTIONS <= num_questions <= MAX_QUESTIONS):
        raise ValueError(
            f"num_questions must be between {MIN_QUESTIONS} and {MAX_QUESTIONS}."
        )

    lesson = database.get_lesson(lesson_id)
    if lesson is None:
        raise LessonNotFoundError(f"Lesson {lesson_id} not found.")

    chunks = lesson["chunks"]
    if not chunks:
        raise ValueError("Lesson has no chunks available for quiz generation.")

    easy_count, medium_count, hard_count = _difficulty_counts(num_questions)
    template = _load_prompt_template()
    prompt = template.format(
        num_questions=num_questions,
        easy_count=easy_count,
        medium_count=medium_count,
        hard_count=hard_count,
        content=_build_lesson_context(chunks),
    )

    llm_data = ask_json(prompt, schema=QuizLLMOutput)
    questions = _normalize_questions(llm_data["questions"], num_questions)
    quiz_id = database.save_quiz(
        lesson_id=lesson_id,
        questions=questions,
        difficulty="mixed",
    )
    saved = database.get_quiz(quiz_id)
    if saved is None:
        raise RuntimeError("Failed to retrieve newly saved quiz from SQLite.")
    return saved


def get_or_create_quiz_for_lesson(
    lesson_id: int,
    num_questions: int = 10,
    force_refresh: bool = False,
) -> dict[str, Any]:
    """Return the pre-generated quiz for a lesson, or generate a fresh one if missing/forced."""
    if not force_refresh:
        lesson = database.get_lesson(lesson_id)
        if lesson is None:
            raise LessonNotFoundError(f"Lesson {lesson_id} not found.")
        existing = database.get_latest_quiz_for_lesson(lesson_id)
        if existing is not None:
            return existing
    return generate_quiz_for_lesson(lesson_id=lesson_id, num_questions=num_questions)


def get_latest_quiz_for_lesson(lesson_id: int) -> dict[str, Any]:
    """Return the latest saved quiz for a lesson or raise QuizNotFoundError."""
    lesson = database.get_lesson(lesson_id)
    if lesson is None:
        raise LessonNotFoundError(f"Lesson {lesson_id} not found.")
    quiz = database.get_latest_quiz_for_lesson(lesson_id)
    if quiz is None:
        raise QuizNotFoundError(f"No quiz prepared yet for lesson {lesson_id}.")
    return quiz


def get_quiz_by_id(quiz_id: int) -> dict[str, Any]:
    """Retrieve a saved quiz by ID or raise QuizNotFoundError."""
    quiz = database.get_quiz(quiz_id)
    if quiz is None:
        raise QuizNotFoundError(f"Quiz {quiz_id} not found.")
    return quiz
