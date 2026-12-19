"""Pydantic request and response schemas for PocketGuru API endpoints."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class LLMResponseBase(BaseModel):
    """Base schema for validated JSON responses returned by the LLM service."""

    model_config = ConfigDict(extra="ignore")


class HealthResponse(BaseModel):
    """Response model for the API health check endpoint."""

    status: str
    app: str


class ErrorResponse(BaseModel):
    """Standard error payload returned by HTTP exception handlers."""

    detail: str


class LessonUploadResponse(BaseModel):
    """Response returned after uploading and chunking a lesson."""

    lesson_id: int
    title: str
    source_type: str
    chunk_count: int = Field(..., ge=1)
    preview: str


class LessonSummaryItem(BaseModel):
    """Compact lesson metadata returned when listing stored lessons."""

    id: int
    title: str
    source_type: str
    chunk_count: int
    preview: str
    created_at: str


class LessonDetailResponse(BaseModel):
    """Full stored lesson payload including extracted text and topic chunks."""

    id: int
    title: str
    source_type: str
    content: str
    chunks: list[str]
    chunk_count: int
    created_at: str


class SummaryLLMOutput(LLMResponseBase):
    """Validated JSON structure returned by Gemini for lesson summarization."""

    summary: str = Field(..., min_length=1)
    key_terms: list[str] = Field(..., min_length=1, max_length=8)
    main_points: list[str] = Field(..., min_length=5, max_length=5)

    @field_validator("summary")
    @classmethod
    def strip_summary(cls, value: str) -> str:
        """Trim surrounding whitespace from the summary text."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("summary must not be empty")
        return cleaned

    @field_validator("key_terms", "main_points")
    @classmethod
    def clean_string_list(cls, items: list[str]) -> list[str]:
        """Strip whitespace and reject blank entries in list fields."""
        cleaned = [item.strip() for item in items if item and item.strip()]
        if len(cleaned) != len(items):
            raise ValueError("List items must not be empty")
        return cleaned


class SummaryResponse(BaseModel):
    """API response returned by POST /lessons/{lesson_id}/summarize."""

    lesson_id: int
    length: Literal["short", "detailed"]
    cached: bool
    summary: str
    key_terms: list[str]
    main_points: list[str]
