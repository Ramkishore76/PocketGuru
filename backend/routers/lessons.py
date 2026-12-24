"""Module 1 router: lesson upload, processing, listing, and retrieval endpoints."""

from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile

import database
from models.schemas import (
    LessonDetailResponse,
    LessonPrepareResponse,
    LessonSummaryItem,
    LessonUploadResponse,
)
from services.auth import get_optional_user, require_updater
from services.chunker import chunk_text, clean_text
from services.extractor import ExtractionError, extract_text
from services.lesson_preparer import build_offline_bundle, prepare_lesson_assets

MIN_LESSON_CHARS = 50
PREVIEW_CHARS = 300

router = APIRouter(prefix="/lessons", tags=["Lessons"])


@router.post("/upload", response_model=LessonUploadResponse)
async def upload_lesson(
    file: Optional[UploadFile] = File(None),
    text: Optional[str] = Form(None),
    title: Optional[str] = Form(None),
    num_questions: int = Form(10),
    prepare_offline: bool = Form(True),
    current_user: dict | None = Depends(get_optional_user),
) -> LessonUploadResponse:
    """Upload a lesson, chunk it, and prepare its summary, quiz, and offline FAQ in parallel."""
    if current_user is not None and current_user["role"] != "updater":
        raise HTTPException(
            status_code=403,
            detail="Only Lesson Updaters can upload lessons.",
        )

    if not (1 <= num_questions <= 30):
        raise HTTPException(
            status_code=400,
            detail="num_questions must be between 1 and 30.",
        )

    cleaned_title = (title or "").strip()

    if file is not None and (file.filename or "").strip():
        data = await file.read()
        if not data:
            raise HTTPException(status_code=400, detail="Uploaded file is empty.")
        try:
            raw_text, source_type = extract_text(file.filename, data)
        except ExtractionError as exc:
            status = 503 if "Tesseract" in str(exc) else 400
            raise HTTPException(status_code=status, detail=str(exc)) from exc
        resolved_title = cleaned_title or Path(file.filename or "Untitled lesson").name
    elif text is not None and text.strip():
        raw_text, source_type = extract_text("pasted.txt", text.encode("utf-8"))
        resolved_title = cleaned_title or "Untitled lesson"
    else:
        raise HTTPException(
            status_code=400,
            detail="Provide a lesson file (PDF, PNG/JPG image, or TXT) or pasted text.",
        )

    cleaned_content = clean_text(raw_text)
    if len(cleaned_content) < MIN_LESSON_CHARS:
        raise HTTPException(
            status_code=422,
            detail=(
                f"Lesson text is too short ({len(cleaned_content)} chars). "
                f"At least {MIN_LESSON_CHARS} characters are required."
            ),
        )

    chunks = chunk_text(cleaned_content)
    lesson_id = database.save_lesson(
        title=resolved_title,
        source_type=source_type,
        content=cleaned_content,
        chunks=chunks,
        uploaded_by=current_user["id"] if current_user else None,
    )

    prep = {
        "summary_ready": False,
        "quiz_id": None,
        "quiz_question_count": 0,
        "faq_ready": False,
        "warnings": [],
    }
    if prepare_offline:
        prep = prepare_lesson_assets(
            lesson_id=lesson_id,
            num_questions=num_questions,
            include_detailed=False,
        )

    return LessonUploadResponse(
        lesson_id=lesson_id,
        title=resolved_title,
        source_type=source_type,
        chunk_count=len(chunks),
        preview=cleaned_content[:PREVIEW_CHARS],
        summary_ready=prep["summary_ready"],
        quiz_id=prep["quiz_id"],
        quiz_question_count=prep["quiz_question_count"],
        faq_ready=prep["faq_ready"],
        warnings=prep["warnings"],
    )


@router.post("/{lesson_id}/prepare", response_model=LessonPrepareResponse)
def prepare_lesson(
    lesson_id: int,
    num_questions: int = Query(10, ge=1, le=30),
    _updater: dict = Depends(require_updater),
) -> LessonPrepareResponse:
    """Prepare or backfill the summary, quiz, and offline FAQ for an existing lesson."""
    if database.get_lesson(lesson_id) is None:
        raise HTTPException(status_code=404, detail="Lesson not found.")
    result = prepare_lesson_assets(lesson_id=lesson_id, num_questions=num_questions)
    return LessonPrepareResponse(**result)


@router.get("/{lesson_id}/offline-bundle")
def get_offline_bundle(lesson_id: int) -> dict:
    """Return full lesson text, cached summaries, prepared quiz, and FAQ in one call."""
    bundle = build_offline_bundle(lesson_id)
    if bundle is None:
        raise HTTPException(status_code=404, detail="Lesson not found.")
    return bundle


@router.get("", response_model=list[LessonSummaryItem])
def list_lessons() -> list[LessonSummaryItem]:
    """Return all uploaded lessons with metadata and a short preview."""
    rows = database.list_lessons()
    return [LessonSummaryItem(**row) for row in rows]


@router.get("/{lesson_id}", response_model=LessonDetailResponse)
def get_lesson(lesson_id: int) -> LessonDetailResponse:
    """Return a single lesson including its extracted text and chunks."""
    lesson = database.get_lesson(lesson_id)
    if lesson is None:
        raise HTTPException(status_code=404, detail="Lesson not found.")
    return LessonDetailResponse(**lesson)


@router.delete("/{lesson_id}")
def delete_lesson(
    lesson_id: int,
    _updater: dict = Depends(require_updater),
) -> dict[str, bool | int]:
    """Delete a lesson by ID (Lesson Updaters only)."""
    deleted = database.delete_lesson(lesson_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Lesson not found.")
    return {"deleted": True, "lesson_id": lesson_id}
