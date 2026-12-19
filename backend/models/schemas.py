"""Pydantic request and response schemas for PocketGuru API endpoints."""

from pydantic import BaseModel, ConfigDict, Field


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
