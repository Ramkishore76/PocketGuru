"""Module 2 router: lesson summarization endpoints."""

from fastapi import APIRouter, Depends, HTTPException, Query

import database
from models.schemas import SummaryResponse
from services.auth import get_optional_user
from services.llm import LLMError
from services.summarizer import LessonNotFoundError, get_or_create_summary

router = APIRouter(prefix="/lessons", tags=["Summary"])


@router.post("/{lesson_id}/summarize", response_model=SummaryResponse)
def summarize_lesson(
    lesson_id: int,
    length: str = Query("short", description="Summary length: 'short' or 'detailed'."),
    force_refresh: bool = Query(False, description="Regenerate summary even if cached."),
    current_user: dict | None = Depends(get_optional_user),
) -> SummaryResponse:
    """Return a cached or freshly generated lesson summary."""
    if length not in ("short", "detailed"):
        raise HTTPException(
            status_code=400,
            detail="length must be 'short' or 'detailed'.",
        )

    try:
        result = get_or_create_summary(
            lesson_id=lesson_id,
            length=length,
            force_refresh=force_refresh,
        )
    except LessonNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except LLMError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    if current_user is not None and current_user["role"] == "student":
        database.record_student_activity(
            student_id=current_user["id"],
            activity_type="summary_viewed",
            lesson_id=lesson_id,
            details={"length": length},
        )

    return SummaryResponse(**result)
