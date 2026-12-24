"""Module 3 router: quiz generation, caching, and retrieval endpoints."""

from fastapi import APIRouter, HTTPException, Query

from models.schemas import QuizResponse
from services.llm import LLMError
from services.quiz_generator import (
    LessonNotFoundError,
    QuizNotFoundError,
    get_latest_quiz_for_lesson,
    get_or_create_quiz_for_lesson,
    get_quiz_by_id,
)

router = APIRouter(tags=["Quiz"])


@router.get("/lessons/{lesson_id}/quiz", response_model=QuizResponse)
def get_lesson_quiz(lesson_id: int) -> QuizResponse:
    """Return the pre-generated quiz prepared for a lesson (no LLM wait)."""
    try:
        quiz = get_latest_quiz_for_lesson(lesson_id)
    except (LessonNotFoundError, QuizNotFoundError) as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    return QuizResponse(**quiz)


@router.post("/lessons/{lesson_id}/quiz", response_model=QuizResponse)
def create_quiz(
    lesson_id: int,
    num_questions: int = Query(10, ge=1, le=30, description="Number of questions to generate."),
    force_refresh: bool = Query(
        False,
        description="Set true to regenerate a brand-new quiz instead of reusing the prepared one.",
    ),
) -> QuizResponse:
    """Return the cached quiz for a lesson, or generate a new one if missing or forced."""
    try:
        quiz = get_or_create_quiz_for_lesson(
            lesson_id=lesson_id,
            num_questions=num_questions,
            force_refresh=force_refresh,
        )
    except LessonNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except LLMError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    return QuizResponse(**quiz)


@router.get("/quizzes/{quiz_id}", response_model=QuizResponse)
def get_quiz(quiz_id: int) -> QuizResponse:
    """Retrieve a saved quiz by ID from PostgreSQL."""
    try:
        quiz = get_quiz_by_id(quiz_id)
    except QuizNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    return QuizResponse(**quiz)
