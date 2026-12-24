"""Parallel preparation of summary, quiz, and offline FAQ when a lesson is uploaded."""

from concurrent.futures import ThreadPoolExecutor
from typing import Any

import database
from services.doubt_tutor import get_or_create_faq
from services.quiz_generator import get_or_create_quiz_for_lesson
from services.summarizer import get_or_create_summary


def prepare_lesson_assets(
    lesson_id: int,
    num_questions: int = 10,
    include_detailed: bool = False,
) -> dict[str, Any]:
    """Generate short summary, quiz, and offline FAQ in parallel with fault isolation."""
    warnings: list[str] = []
    summary_ready = False
    faq_ready = False
    quiz_id: int | None = None
    quiz_question_count = 0

    def _prep_summary() -> dict[str, Any]:
        return get_or_create_summary(lesson_id, length="short")

    def _prep_detailed() -> dict[str, Any]:
        return get_or_create_summary(lesson_id, length="detailed")

    def _prep_quiz() -> dict[str, Any]:
        return get_or_create_quiz_for_lesson(
            lesson_id,
            num_questions=num_questions,
            force_refresh=False,
        )

    def _prep_faq() -> dict[str, Any]:
        return get_or_create_faq(lesson_id)

    with ThreadPoolExecutor(max_workers=4 if include_detailed else 3) as executor:
        fut_summary = executor.submit(_prep_summary)
        fut_quiz = executor.submit(_prep_quiz)
        fut_faq = executor.submit(_prep_faq)
        fut_detailed = executor.submit(_prep_detailed) if include_detailed else None

        try:
            fut_summary.result()
            summary_ready = True
        except Exception as exc:
            warnings.append(f"Summary preparation skipped: {exc}")

        try:
            quiz_data = fut_quiz.result()
            quiz_id = int(quiz_data["quiz_id"])
            quiz_question_count = int(quiz_data["num_questions"])
        except Exception as exc:
            warnings.append(f"Quiz preparation skipped: {exc}")

        try:
            fut_faq.result()
            faq_ready = True
        except Exception as exc:
            warnings.append(f"Offline FAQ preparation skipped: {exc}")

        if fut_detailed is not None:
            try:
                fut_detailed.result()
            except Exception as exc:
                warnings.append(f"Detailed summary preparation skipped: {exc}")

    return {
        "lesson_id": lesson_id,
        "summary_ready": summary_ready,
        "quiz_id": quiz_id,
        "quiz_question_count": quiz_question_count,
        "faq_ready": faq_ready,
        "warnings": warnings,
    }


def build_offline_bundle(lesson_id: int) -> dict[str, Any] | None:
    """Return a single bundle containing lesson text, cached summaries, latest quiz, and FAQ."""
    lesson = database.get_lesson(lesson_id)
    if lesson is None:
        return None

    short_summary = database.get_summary(lesson_id, "short")
    detailed_summary = database.get_summary(lesson_id, "detailed")
    quiz = database.get_latest_quiz_for_lesson(lesson_id)
    faqs = database.get_faq(lesson_id) or []

    return {
        "lesson": lesson,
        "summaries": {
            "short": (
                {"lesson_id": lesson_id, "length": "short", "cached": True, **short_summary}
                if short_summary is not None
                else None
            ),
            "detailed": (
                {"lesson_id": lesson_id, "length": "detailed", "cached": True, **detailed_summary}
                if detailed_summary is not None
                else None
            ),
        },
        "quiz": quiz,
        "faqs": faqs,
        "offline_ready": bool(short_summary is not None and quiz is not None),
    }
