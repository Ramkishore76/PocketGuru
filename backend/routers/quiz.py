"""Module 3 router: quiz generation and retrieval endpoints."""

from fastapi import APIRouter, HTTPException, Query

from models.schemas import QuizResponse
from services.llm import LLMError
from services.quiz_generator import (
    LessonNotFoundError,
    QuizNotFoundError,
    generate_quiz_for_lesson,
    get_quiz_by_id,
)

router = APIRouter(tags=["Quiz"])


@router.post("/lessons/{lesson_id}/quiz", response_model=QuizResponse)
def create_quiz(
    lesson_id: int,
    num_questions: int = Query(10, ge=1, le=30, description="Number of questions to generate."),
) -> QuizResponse:
    """Generate and persist a topic-tagged quiz for a stored lesson."""
    try:
        quiz = generate_quiz_for_lesson(
            lesson_id=lesson_id,
            num_questions=num_questions,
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
    """Retrieve a saved quiz by ID from SQLite."""
    try:
        quiz = get_quiz_by_id(quiz_id)
    except QuizNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    return QuizResponse(**quiz)
