"""Module 6 router: rule-based and LLM student encouragement, streaks, and badges."""

from fastapi import APIRouter, Depends, HTTPException

from models.schemas import EncouragementResponse
from services.auth import get_optional_user
from services.encourager import (
    LessonNotFoundError,
    generate_encouragement,
    get_rule_based_encouragement,
)

router = APIRouter(tags=["Encouragement"])


@router.get("/lessons/{lesson_id}/encouragement", response_model=EncouragementResponse)
def offline_encouragement(
    lesson_id: int,
    current_user: dict | None = Depends(get_optional_user),
) -> EncouragementResponse:
    """Return offline rule-based progress encouragement, streak, and badges."""
    student_id = (
        current_user["id"]
        if current_user is not None and current_user["role"] == "student"
        else None
    )
    try:
        data = get_rule_based_encouragement(lesson_id, student_id=student_id)
    except LessonNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    return EncouragementResponse(
        lesson_id=data["lesson_id"],
        message=data["message"],
        rule_messages=data["rule_messages"],
        streak_days=data["streak_days"],
        badges=data["badges"],
        source=data["source"],
    )


@router.post("/lessons/{lesson_id}/encouragement", response_model=EncouragementResponse)
def create_encouragement(
    lesson_id: int,
    current_user: dict | None = Depends(get_optional_user),
) -> EncouragementResponse:
    """Return 2 warm LLM encouragement sentences, falling back to rule-based if offline."""
    student_id = (
        current_user["id"]
        if current_user is not None and current_user["role"] == "student"
        else None
    )
    try:
        data = generate_encouragement(lesson_id, student_id=student_id)
    except LessonNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    return EncouragementResponse(**data)
