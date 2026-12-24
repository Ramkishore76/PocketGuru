"""Context-aware student doubt tutor, suggested doubts, and offline FAQ service."""

from functools import lru_cache
import re
from typing import Any

import config
import database
from models.schemas import (
    DoubtLLMOutput,
    LessonFAQLLMOutput,
    SuggestedDoubtsLLMOutput,
)
from services.llm import ask_json

MAX_LESSON_CONTEXT_CHARS = 15000


class LessonNotFoundError(LookupError):
    """Raised when the requested lesson ID does not exist."""


class DoubtNotFoundError(LookupError):
    """Raised when the requested doubt ID does not exist."""


@lru_cache(maxsize=1)
def _load_prompt_sections() -> dict[str, str]:
    """Load and parse named prompt sections from backend/prompts/doubt_tutor.txt."""
    raw = (
        (config.PROMPTS_DIR / "doubt_tutor.txt")
        .read_text(encoding="utf-8-sig")
        .replace("\r\n", "\n")
        .replace("\r", "\n")
    )
    sections: dict[str, str] = {}
    matches = list(re.finditer(r"^\[([A-Z_]+)\][ \t]*$", raw, re.MULTILINE))
    for idx, match in enumerate(matches):
        name = match.group(1)
        start = match.end()
        end = matches[idx + 1].start() if idx + 1 < len(matches) else len(raw)
        sections[name] = raw[start:end].strip()
    return sections


def _lesson_context(lesson: dict[str, Any]) -> str:
    """Build lesson context text from stored chunks within a safe prompt limit."""
    combined = "\n\n".join(lesson["chunks"]).strip() or lesson["content"]
    return combined[:MAX_LESSON_CONTEXT_CHARS]


def answer_doubt(
    lesson_id: int,
    question: str,
    level: str = "normal",
    student_id: int | None = None,
) -> dict[str, Any]:
    """Answer a student's doubt strictly from lesson content and persist it in SQLite."""
    if level not in ("normal", "simpler"):
        raise ValueError("level must be 'normal' or 'simpler'.")

    lesson = database.get_lesson(lesson_id)
    if lesson is None:
        raise LessonNotFoundError(f"Lesson {lesson_id} not found.")

    previous_context = ""
    if level == "simpler":
        prior = database.get_latest_doubt_for_question(lesson_id, question)
        if prior:
            previous_context = (
                f"\nPrevious explanation to simplify and shorten:\n{prior}\n"
            )

    template = _load_prompt_sections()["ANSWER_DOUBT"]
    prompt = template.format(
        level=level,
        previous_context=previous_context,
        content=_lesson_context(lesson),
        question=question.strip(),
    )

    llm_data = ask_json(prompt, schema=DoubtLLMOutput)
    saved = database.save_doubt(
        lesson_id=lesson_id,
        question=question.strip(),
        answer_data=llm_data,
        mode=level,
        student_id=student_id,
    )

    if student_id is not None:
        database.record_student_activity(
            student_id=student_id,
            activity_type="doubt_asked",
            lesson_id=lesson_id,
            details={"question": question.strip(), "level": level},
        )

    return {
        "doubt_id": saved["doubt_id"],
        "lesson_id": lesson_id,
        "question": question.strip(),
        "level": level,
        "explanation": llm_data["explanation"],
        "example": llm_data["example"],
        "check_question": llm_data["check_question"],
        "helpful": None,
        "created_at": saved["created_at"],
    }


def record_doubt_feedback(doubt_id: int, helpful: bool) -> dict[str, Any]:
    """Record helpfulness feedback (True/False) for a stored doubt."""
    updated = database.update_doubt_feedback(doubt_id=doubt_id, helpful=helpful)
    if not updated:
        raise DoubtNotFoundError(f"Doubt {doubt_id} not found.")
    return {
        "doubt_id": doubt_id,
        "helpful": helpful,
        "message": "Feedback recorded.",
    }


def _extract_prioritized_topics(
    lesson_id: int,
    student_id: int | None = None,
) -> list[str]:
    """Return weak topics first, then improving topics, from the latest quiz attempt."""
    attempts = database.list_attempts_for_lesson(lesson_id, student_id=student_id)
    if not attempts:
        return []
    latest_topics = attempts[-1].get("topic_scores", {})
    weak = sorted(
        (
            (info["score"], topic)
            for topic, info in latest_topics.items()
            if info.get("status") == "weak"
        ),
        key=lambda item: item[0],
    )
    improving = sorted(
        (
            (info["score"], topic)
            for topic, info in latest_topics.items()
            if info.get("status") == "improving"
        ),
        key=lambda item: item[0],
    )
    return [topic for _, topic in weak + improving]


def get_suggested_doubts(
    lesson_id: int,
    student_id: int | None = None,
) -> dict[str, Any]:
    """Generate 3 likely student doubts, prioritizing weak topics from the latest attempt."""
    lesson = database.get_lesson(lesson_id)
    if lesson is None:
        raise LessonNotFoundError(f"Lesson {lesson_id} not found.")

    prioritized_topics = _extract_prioritized_topics(lesson_id, student_id=student_id)
    if prioritized_topics:
        weak_topics_instruction = (
            "Prioritize questions about the student's weak or improving topics "
            f"in this order: {', '.join(prioritized_topics)}."
        )
    else:
        weak_topics_instruction = (
            "Pick the 3 most important concepts students usually find confusing in this lesson."
        )

    template = _load_prompt_sections()["SUGGESTED_DOUBTS"]
    prompt = template.format(
        weak_topics_instruction=weak_topics_instruction,
        content=_lesson_context(lesson),
    )

    llm_data = ask_json(prompt, schema=SuggestedDoubtsLLMOutput)
    return {
        "lesson_id": lesson_id,
        "prioritized_topics": prioritized_topics,
        "suggested_doubts": llm_data["suggested_doubts"],
    }


def get_or_create_faq(lesson_id: int) -> dict[str, Any]:
    """Return cached 5-item common doubts FAQ or generate and cache it in SQLite."""
    lesson = database.get_lesson(lesson_id)
    if lesson is None:
        raise LessonNotFoundError(f"Lesson {lesson_id} not found.")

    cached_faqs = database.get_lesson_faq(lesson_id)
    if cached_faqs is not None:
        return {
            "lesson_id": lesson_id,
            "cached": True,
            "faqs": cached_faqs,
        }

    template = _load_prompt_sections()["COMMON_FAQ"]
    prompt = template.format(content=_lesson_context(lesson))
    llm_data = ask_json(prompt, schema=LessonFAQLLMOutput)
    database.save_lesson_faq(lesson_id=lesson_id, faqs=llm_data["faqs"])
    return {
        "lesson_id": lesson_id,
        "cached": False,
        "faqs": llm_data["faqs"],
    }
