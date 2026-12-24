"""Module 4 router: quiz submission scoring and lesson progress endpoints."""

from fastapi import APIRouter, Depends, HTTPException

from models.schemas import (
    LessonProgressResponse,
    QuizSubmitRequest,
    QuizSubmitResponse,
)
from services.auth import get_optional_user
from services.score_analyzer import (
    LessonNotFoundError,
    QuizNotFoundError,
    get_lesson_progress,
    submit_quiz_answers,
)

router = APIRouter(tags=["Analysis"])


@router.post("/quizzes/{quiz_id}/submit", response_model=QuizSubmitResponse)
def submit_quiz(
    quiz_id: int,
    payload: QuizSubmitRequest,
    current_user: dict | None = Depends(get_optional_user),
) -> QuizSubmitResponse:
    """Grade quiz answers, classify topic mastery, and store the attempt."""
    student_id = (
        current_user["id"]
        if current_user is not None and current_user["role"] == "student"
        else None
    )
    try:
        result = submit_quiz_answers(
            quiz_id=quiz_id,
            answers=payload.answers,
            student_id=student_id,
        )
    except QuizNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return QuizSubmitResponse(**result)


@router.get("/lessons/{lesson_id}/progress", response_model=LessonProgressResponse)
def lesson_progress(
    lesson_id: int,
    current_user: dict | None = Depends(get_optional_user),
) -> LessonProgressResponse:
    """Return all quiz attempts for a lesson so topic scores can be compared over time."""
    student_id = (
        current_user["id"]
        if current_user is not None and current_user["role"] == "student"
        else None
    )
    try:
        progress = get_lesson_progress(lesson_id=lesson_id, student_id=student_id)
    except LessonNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    return LessonProgressResponse(**progress)
