"""Module 2 router: lesson summarization endpoints."""

from fastapi import APIRouter, HTTPException, Query

from models.schemas import SummaryResponse
from services.llm import LLMError
from services.summarizer import LessonNotFoundError, get_or_create_summary

router = APIRouter(prefix="/lessons", tags=["Summary"])


@router.post("/{lesson_id}/summarize", response_model=SummaryResponse)
def summarize_lesson(
    lesson_id: int,
    length: str = Query("short", description="Summary length: 'short' or 'detailed'."),
) -> SummaryResponse:
    """Return a cached or freshly generated lesson summary."""
    if length not in ("short", "detailed"):
        raise HTTPException(
            status_code=400,
            detail="length must be 'short' or 'detailed'.",
        )

    try:
        result = get_or_create_summary(lesson_id=lesson_id, length=length)
    except LessonNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except LLMError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    return SummaryResponse(**result)
