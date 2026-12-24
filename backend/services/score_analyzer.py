"""Pure rule-based score analyzer for grading quizzes and tracking topic progress."""

from collections import defaultdict
from typing import Any

import database

TOPIC_SUGGESTIONS: dict[str, str] = {
    "weak": "Re-read that summary section and practice 5 easy questions.",
    "improving": "Practice medium questions and ask a doubt on tricky parts.",
    "strong": "Try challenge questions or teach-it-back by explaining the topic in your own words.",
}


class QuizNotFoundError(LookupError):
    """Raised when the target quiz ID does not exist."""


class LessonNotFoundError(LookupError):
    """Raised when the target lesson ID does not exist."""


def classify_topic(score_percent: float) -> str:
    """Classify a topic percentage score as weak (<50), improving (50-74), or strong (75+)."""
    if score_percent < 50:
        return "weak"
    if score_percent < 75:
        return "improving"
    return "strong"


def suggest_next_step(status: str) -> str:
    """Return the study recommendation matching a topic classification."""
    return TOPIC_SUGGESTIONS[status]


def submit_quiz_answers(
    quiz_id: int,
    answers: dict[str, int],
    student_id: int | None = None,
) -> dict[str, Any]:
    """Grade student answers, classify topic mastery, persist the attempt, and return review."""
    quiz = database.get_quiz(quiz_id)
    if quiz is None:
        raise QuizNotFoundError(f"Quiz {quiz_id} not found.")

    questions: list[dict[str, Any]] = quiz["questions"]
    total_questions = len(questions)
    if total_questions == 0:
        raise ValueError("Quiz has no questions to grade.")

    normalized_answers = {str(k): int(v) for k, v in answers.items()}
    correct_count = 0
    topic_counts: dict[str, dict[str, int]] = defaultdict(lambda: {"correct": 0, "total": 0})
    question_review: list[dict[str, Any]] = []

    for q in questions:
        q_id = int(q["id"])
        topic = str(q["topic"])
        correct_index = int(q["correct_index"])
        selected_index = normalized_answers.get(str(q_id))
        is_correct = selected_index is not None and selected_index == correct_index

        topic_counts[topic]["total"] += 1
        if is_correct:
            correct_count += 1
            topic_counts[topic]["correct"] += 1

        question_review.append(
            {
                "question_id": q_id,
                "topic": topic,
                "question": q["question"],
                "selected_index": selected_index,
                "correct_index": correct_index,
                "is_correct": is_correct,
                "explanation": None if is_correct else q["explanation"],
            }
        )

    overall_score = round((correct_count / total_questions) * 100, 2)
    topic_scores: dict[str, dict[str, Any]] = {}
    for topic, counts in topic_counts.items():
        topic_pct = round((counts["correct"] / counts["total"]) * 100, 2)
        status = classify_topic(topic_pct)
        topic_scores[topic] = {
            "score": topic_pct,
            "correct": counts["correct"],
            "total": counts["total"],
            "status": status,
            "suggestion": suggest_next_step(status),
        }

    saved = database.save_attempt(
        quiz_id=quiz_id,
        lesson_id=quiz["lesson_id"],
        answers=normalized_answers,
        score=overall_score,
        total_questions=total_questions,
        topic_scores=topic_scores,
        student_id=student_id,
    )

    if student_id is not None:
        database.record_student_activity(
            student_id=student_id,
            activity_type="quiz_submitted",
            lesson_id=quiz["lesson_id"],
            details={"quiz_id": quiz_id, "score": overall_score},
        )

    return {
        "attempt_id": saved["attempt_id"],
        "quiz_id": quiz_id,
        "lesson_id": quiz["lesson_id"],
        "score": overall_score,
        "correct_count": correct_count,
        "total_questions": total_questions,
        "topic_scores": topic_scores,
        "question_review": question_review,
        "date": saved["date"],
    }


def get_lesson_progress(
    lesson_id: int,
    student_id: int | None = None,
) -> dict[str, Any]:
    """Return chronological quiz attempt history for comparing topic scores over time."""
    lesson = database.get_lesson(lesson_id)
    if lesson is None:
        raise LessonNotFoundError(f"Lesson {lesson_id} not found.")

    attempts = database.list_attempts_for_lesson(lesson_id, student_id=student_id)
    return {
        "lesson_id": lesson_id,
        "lesson_title": lesson["title"],
        "total_attempts": len(attempts),
        "attempts": attempts,
    }
