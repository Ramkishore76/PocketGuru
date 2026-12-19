"""Module 4 router: quiz submission scoring and lesson progress endpoints."""

from fastapi import APIRouter, HTTPException

from models.schemas import (
    LessonProgressResponse,
    QuizSubmitRequest,
    QuizSubmitResponse,
)
from services.score_analyzer import (
    LessonNotFoundError,
    QuizNotFoundError,
    get_lesson_progress,
    submit_quiz_answers,
)

router = APIRouter(tags=["Analysis"])


@router.post("/quizzes/{quiz_id}/submit", response_model=QuizSubmitResponse)
def submit_quiz(quiz_id: int, payload: QuizSubmitRequest) -> QuizSubmitResponse:
    """Grade quiz answers, classify topic mastery, and store the attempt."""
    try:
        result = submit_quiz_answers(quiz_id=quiz_id, answers=payload.answers)
    except QuizNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return QuizSubmitResponse(**result)


@router.get("/lessons/{lesson_id}/progress", response_model=LessonProgressResponse)
def lesson_progress(lesson_id: int) -> LessonProgressResponse:
    """Return all quiz attempts for a lesson so topic scores can be compared over time."""
    try:
        progress = get_lesson_progress(lesson_id=lesson_id)
    except LessonNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    return LessonProgressResponse(**progress)
