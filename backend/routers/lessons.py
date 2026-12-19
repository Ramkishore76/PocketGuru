"""Module 1 router: lesson upload, processing, listing, and retrieval endpoints."""

from pathlib import Path
from typing import Optional

from fastapi import APIRouter, File, Form, HTTPException, UploadFile

import database
from models.schemas import (
    LessonDetailResponse,
    LessonSummaryItem,
    LessonUploadResponse,
)
from services.chunker import chunk_text, clean_text
from services.extractor import ExtractionError, extract_text

MIN_LESSON_CHARS = 50
PREVIEW_CHARS = 300

router = APIRouter(prefix="/lessons", tags=["Lessons"])


@router.post("/upload", response_model=LessonUploadResponse)
async def upload_lesson(
    file: Optional[UploadFile] = File(None),
    text: Optional[str] = Form(None),
    title: Optional[str] = Form(None),
) -> LessonUploadResponse:
    """Upload a PDF, image, or text lesson, clean and chunk it, and store in SQLite."""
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
    )
    return LessonUploadResponse(
        lesson_id=lesson_id,
        title=resolved_title,
        source_type=source_type,
        chunk_count=len(chunks),
        preview=cleaned_content[:PREVIEW_CHARS],
    )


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
