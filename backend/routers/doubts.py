"""Module 5 router: student doubt chatbot, feedback, suggested doubts, and offline FAQ."""

from fastapi import APIRouter, Depends, HTTPException

from models.schemas import (
    DoubtFeedbackRequest,
    DoubtFeedbackResponse,
    DoubtRequest,
    DoubtResponse,
    LessonFAQResponse,
    SuggestedDoubtsResponse,
)
from services.auth import get_optional_user
from services.doubt_tutor import (
    DoubtNotFoundError,
    LessonNotFoundError,
    answer_doubt,
    get_or_create_faq,
    get_suggested_doubts,
    record_doubt_feedback,
)
from services.llm import LLMError

router = APIRouter(tags=["Doubts"])


@router.post("/lessons/{lesson_id}/doubts", response_model=DoubtResponse)
def ask_lesson_doubt(
    lesson_id: int,
    payload: DoubtRequest,
    current_user: dict | None = Depends(get_optional_user),
) -> DoubtResponse:
    """Answer a student's question from lesson content at normal or simpler level."""
    student_id = (
        current_user["id"]
        if current_user is not None and current_user["role"] == "student"
        else None
    )
    try:
        result = answer_doubt(
            lesson_id=lesson_id,
            question=payload.question,
            level=payload.level,
            student_id=student_id,
        )
    except LessonNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except LLMError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    return DoubtResponse(**result)


@router.post("/doubts/{doubt_id}/feedback", response_model=DoubtFeedbackResponse)
def submit_doubt_feedback(
    doubt_id: int,
    payload: DoubtFeedbackRequest,
) -> DoubtFeedbackResponse:
    """Record whether a doubt explanation was helpful (true/false)."""
    try:
        result = record_doubt_feedback(doubt_id=doubt_id, helpful=payload.helpful)
    except DoubtNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    return DoubtFeedbackResponse(**result)


@router.get("/lessons/{lesson_id}/suggested-doubts", response_model=SuggestedDoubtsResponse)
def suggested_doubts(
    lesson_id: int,
    current_user: dict | None = Depends(get_optional_user),
) -> SuggestedDoubtsResponse:
    """Generate 3 likely doubts prioritizing weak topics from the latest quiz attempt."""
    student_id = (
        current_user["id"]
        if current_user is not None and current_user["role"] == "student"
        else None
    )
    try:
        result = get_suggested_doubts(lesson_id=lesson_id, student_id=student_id)
    except LessonNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except LLMError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    return SuggestedDoubtsResponse(**result)


@router.get("/lessons/{lesson_id}/faq", response_model=LessonFAQResponse)
def lesson_faq(lesson_id: int) -> LessonFAQResponse:
    """Return cached 5-item common doubts FAQ for offline use, generating on first call."""
    try:
        result = get_or_create_faq(lesson_id=lesson_id)
    except LessonNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except LLMError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    return LessonFAQResponse(**result)
