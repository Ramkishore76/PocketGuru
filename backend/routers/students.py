"""Router for per-student learning history and updater student management."""

from fastapi import APIRouter, Depends, HTTPException, Query

import database
from models.schemas import (
    ClearStudentHistoryResponse,
    HistoryDeleteResponse,
    StudentHistoryResponse,
    StudentOverviewItem,
)
from services.auth import (
    StudentNotFoundError,
    build_student_history,
    get_current_user,
    require_student,
    require_updater,
)

router = APIRouter(prefix="/students", tags=["Students"])


def _ensure_student_exists(student_id: int) -> dict:
    """Verify the target ID refers to an existing student account."""
    user = database.get_user_by_id(student_id)
    if user is None or user["role"] != "student":
        raise HTTPException(status_code=404, detail=f"Student {student_id} not found.")
    return user


@router.get("/me/history", response_model=StudentHistoryResponse)
def my_history(user: dict = Depends(require_student)) -> StudentHistoryResponse:
    """Return the logged-in student's complete quiz, doubt, and activity history."""
    try:
        history = build_student_history(user["id"])
    except StudentNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return StudentHistoryResponse(**history)


@router.get("/history", response_model=list[StudentOverviewItem])
def all_students_history(
    search: str | None = Query(default=None, description="Filter by student name or username."),
    _updater: dict = Depends(require_updater),
) -> list[StudentOverviewItem]:
    """Allow Lesson Updaters to search and view summary metrics for every student."""
    rows = database.list_students_overview(search=search)
    return [StudentOverviewItem(**row) for row in rows]


@router.get("/{student_id}/history", response_model=StudentHistoryResponse)
def student_history(
    student_id: int,
    user: dict = Depends(get_current_user),
) -> StudentHistoryResponse:
    """Return full history for a student (accessible to that student or a Lesson Updater)."""
    if user["role"] != "updater" and user["id"] != student_id:
        raise HTTPException(
            status_code=403,
            detail="You can only view your own learning history.",
        )
    try:
        history = build_student_history(student_id)
    except StudentNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return StudentHistoryResponse(**history)


@router.delete("/{student_id}/attempts/{attempt_id}", response_model=HistoryDeleteResponse)
def delete_attempt(
    student_id: int,
    attempt_id: int,
    _updater: dict = Depends(require_updater),
) -> HistoryDeleteResponse:
    """Delete a single quiz attempt from a student's history (Lesson Updaters only)."""
    _ensure_student_exists(student_id)
    deleted = database.delete_student_attempt(student_id=student_id, attempt_id=attempt_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Quiz attempt not found for this student.")
    return HistoryDeleteResponse(
        deleted=True,
        student_id=student_id,
        record_type="attempt",
        record_id=attempt_id,
    )


@router.delete("/{student_id}/doubts/{doubt_id}", response_model=HistoryDeleteResponse)
def delete_doubt(
    student_id: int,
    doubt_id: int,
    _updater: dict = Depends(require_updater),
) -> HistoryDeleteResponse:
    """Delete a single doubt record from a student's history (Lesson Updaters only)."""
    _ensure_student_exists(student_id)
    deleted = database.delete_student_doubt(student_id=student_id, doubt_id=doubt_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Doubt record not found for this student.")
    return HistoryDeleteResponse(
        deleted=True,
        student_id=student_id,
        record_type="doubt",
        record_id=doubt_id,
    )


@router.delete("/{student_id}/timeline/{event_id}", response_model=HistoryDeleteResponse)
def delete_timeline_event(
    student_id: int,
    event_id: int,
    _updater: dict = Depends(require_updater),
) -> HistoryDeleteResponse:
    """Delete a single timeline event from a student's history (Lesson Updaters only)."""
    _ensure_student_exists(student_id)
    deleted = database.delete_student_history_event(student_id=student_id, event_id=event_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Activity event not found for this student.")
    return HistoryDeleteResponse(
        deleted=True,
        student_id=student_id,
        record_type="timeline",
        record_id=event_id,
    )


@router.delete("/{student_id}/history", response_model=ClearStudentHistoryResponse)
def clear_history(
    student_id: int,
    _updater: dict = Depends(require_updater),
) -> ClearStudentHistoryResponse:
    """Clear all stored history for a student while keeping their account (Lesson Updaters only)."""
    _ensure_student_exists(student_id)
    counts = database.clear_student_history(student_id)
    return ClearStudentHistoryResponse(
        cleared=True,
        student_id=student_id,
        **counts,
    )


@router.delete("/{student_id}", response_model=HistoryDeleteResponse)
def remove_student(
    student_id: int,
    _updater: dict = Depends(require_updater),
) -> HistoryDeleteResponse:
    """Delete a student account and all of their cascaded learning history (Lesson Updaters only)."""
    _ensure_student_exists(student_id)
    deleted = database.delete_user(student_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Student {student_id} not found.")
    return HistoryDeleteResponse(
        deleted=True,
        student_id=student_id,
        record_type="student",
        record_id=student_id,
    )
