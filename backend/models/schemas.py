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


class QuizQuestionItem(LLMResponseBase):
    """Single validated multiple-choice quiz question."""

    id: int = Field(..., ge=1)
    topic: str = Field(..., min_length=1, max_length=60)
    question: str = Field(..., min_length=1)
    options: list[str] = Field(..., min_length=4, max_length=4)
    correct_index: int = Field(..., ge=0, le=3)
    explanation: str = Field(..., min_length=1)
    difficulty: Literal["easy", "medium", "hard"]

    @field_validator("topic", "question", "explanation")
    @classmethod
    def strip_required_text(cls, value: str) -> str:
        """Trim surrounding whitespace and reject blank strings."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field must not be empty")
        return cleaned

    @field_validator("options")
    @classmethod
    def validate_four_options(cls, options: list[str]) -> list[str]:
        """Ensure all 4 answer options are non-empty strings."""
        cleaned = [opt.strip() for opt in options if opt and opt.strip()]
        if len(cleaned) != 4:
            raise ValueError("Each question must have exactly 4 non-empty options")
        return cleaned


class QuizLLMOutput(LLMResponseBase):
    """Validated JSON structure returned by Gemini for quiz generation."""

    questions: list[QuizQuestionItem] = Field(..., min_length=1)

    @field_validator("questions")
    @classmethod
    def reject_duplicate_questions(
        cls,
        questions: list[QuizQuestionItem],
    ) -> list[QuizQuestionItem]:
        """Reject quizzes that contain duplicate question prompts."""
        seen: set[str] = set()
        for q in questions:
            normalized = " ".join(q.question.lower().split())
            if normalized in seen:
                raise ValueError(f"Duplicate question detected: {q.question}")
            seen.add(normalized)
        return questions


class QuizResponse(BaseModel):
    """API response returned when generating or fetching a stored quiz."""

    quiz_id: int
    lesson_id: int
    num_questions: int
    topics: list[str]
    questions: list[QuizQuestionItem]
    created_at: str
