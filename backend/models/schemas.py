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
    database: bool = True


class ErrorResponse(BaseModel):
    """Standard error payload returned by HTTP exception handlers."""

    detail: str


class LessonUploadResponse(BaseModel):
    """Response returned after uploading, chunking, and preparing offline assets for a lesson."""

    lesson_id: int
    title: str
    source_type: str
    chunk_count: int = Field(..., ge=1)
    preview: str
    summary_ready: bool = False
    quiz_id: int | None = None
    quiz_question_count: int = 0
    faq_ready: bool = False
    warnings: list[str] = Field(default_factory=list)


class LessonSummaryItem(BaseModel):
    """Compact lesson metadata returned when listing stored lessons."""

    id: int
    title: str
    source_type: str
    chunk_count: int
    preview: str
    created_at: str
    has_summary: bool = False
    has_quiz: bool = False
    has_faq: bool = False


class LessonPrepareResponse(BaseModel):
    """Status returned after preparing a lesson's summary, quiz, and offline FAQ."""

    lesson_id: int
    summary_ready: bool
    quiz_id: int | None = None
    quiz_question_count: int = 0
    faq_ready: bool
    warnings: list[str] = Field(default_factory=list)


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


class QuizSubmitRequest(BaseModel):
    """Request body containing student answers keyed by question ID."""

    answers: dict[str, int] = Field(default_factory=dict)

    @field_validator("answers")
    @classmethod
    def validate_answers(cls, answers: dict[str, int]) -> dict[str, int]:
        """Ensure question IDs are positive integers and option indices are 0..3."""
        for q_id, opt_idx in answers.items():
            if not str(q_id).isdigit() or int(q_id) < 1:
                raise ValueError(f"Invalid question ID: {q_id}")
            if not (0 <= opt_idx <= 3):
                raise ValueError(f"Invalid option index {opt_idx} for question {q_id}")
        return {str(k): int(v) for k, v in answers.items()}


class TopicAnalysisItem(BaseModel):
    """Per-topic score percentage, mastery classification, and next-step suggestion."""

    score: float
    correct: int
    total: int
    status: Literal["weak", "improving", "strong"]
    suggestion: str


class QuestionReviewItem(BaseModel):
    """Per-question grading review with explanation provided for wrong answers."""

    question_id: int
    topic: str
    question: str
    selected_index: int | None
    correct_index: int
    is_correct: bool
    explanation: str | None = None


class QuizSubmitResponse(BaseModel):
    """Response returned after grading and storing a quiz attempt."""

    attempt_id: int
    quiz_id: int
    lesson_id: int
    score: float
    correct_count: int
    total_questions: int
    topic_scores: dict[str, TopicAnalysisItem]
    question_review: list[QuestionReviewItem]
    date: str


class AttemptProgressItem(BaseModel):
    """Single historical quiz attempt entry for tracking topic progress over time."""

    attempt_id: int
    quiz_id: int
    score: float
    total_questions: int
    topic_scores: dict[str, TopicAnalysisItem]
    date: str


class LessonProgressResponse(BaseModel):
    """Progress history across all quiz attempts for a lesson."""

    lesson_id: int
    lesson_title: str
    total_attempts: int
    attempts: list[AttemptProgressItem]


class DoubtRequest(BaseModel):
    """Request body for asking a lesson doubt at normal or simpler level."""

    question: str = Field(..., min_length=1, max_length=1000)
    level: Literal["normal", "simpler"] = "normal"

    @field_validator("question")
    @classmethod
    def strip_question(cls, value: str) -> str:
        """Trim surrounding whitespace and reject blank questions."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("question must not be empty")
        return cleaned


class DoubtLLMOutput(LLMResponseBase):
    """Validated JSON structure returned by Gemini for a student doubt."""

    explanation: str = Field(..., min_length=1)
    example: str = Field(..., min_length=1)
    check_question: str = Field(..., min_length=1)

    @field_validator("explanation", "example", "check_question")
    @classmethod
    def strip_non_empty(cls, value: str) -> str:
        """Trim whitespace and reject blank text fields."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field must not be empty")
        return cleaned


class DoubtResponse(BaseModel):
    """API response returned after answering and storing a student doubt."""

    doubt_id: int
    lesson_id: int
    question: str
    level: Literal["normal", "simpler"]
    explanation: str
    example: str
    check_question: str
    helpful: bool | None = None
    created_at: str


class DoubtFeedbackRequest(BaseModel):
    """Request body for marking whether a doubt answer was helpful."""

    helpful: bool


class DoubtFeedbackResponse(BaseModel):
    """API response confirming recorded helpfulness feedback for a doubt."""

    doubt_id: int
    helpful: bool
    message: str


class SuggestedDoubtsLLMOutput(LLMResponseBase):
    """Validated JSON structure containing 3 suggested student doubts."""

    suggested_doubts: list[str] = Field(..., min_length=3, max_length=3)

    @field_validator("suggested_doubts")
    @classmethod
    def clean_doubts(cls, items: list[str]) -> list[str]:
        """Strip whitespace and ensure all 3 suggested questions are non-empty."""
        cleaned = [item.strip() for item in items if item and item.strip()]
        if len(cleaned) != 3:
            raise ValueError("Exactly 3 non-empty suggested doubts are required")
        return cleaned


class SuggestedDoubtsResponse(BaseModel):
    """API response returning 3 likely doubts prioritized by weak topics."""

    lesson_id: int
    prioritized_topics: list[str]
    suggested_doubts: list[str]


class LessonFAQItem(LLMResponseBase):
    """Single offline FAQ question-and-answer pair for a lesson."""

    question: str = Field(..., min_length=1)
    answer: str = Field(..., min_length=1)
    example: str = Field(..., min_length=1)

    @field_validator("question", "answer", "example")
    @classmethod
    def strip_faq_fields(cls, value: str) -> str:
        """Trim whitespace and reject blank FAQ fields."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("FAQ field must not be empty")
        return cleaned


class LessonFAQLLMOutput(LLMResponseBase):
    """Validated JSON structure containing 5 common FAQ items for a lesson."""

    faqs: list[LessonFAQItem] = Field(..., min_length=5, max_length=5)


class LessonFAQResponse(BaseModel):
    """API response returning cached or newly generated 5-item lesson FAQ."""

    lesson_id: int
    cached: bool
    faqs: list[LessonFAQItem]


class EncouragementLLMOutput(LLMResponseBase):
    """Validated JSON structure returned by Gemini for student encouragement."""

    message: str = Field(..., min_length=1)

    @field_validator("message")
    @classmethod
    def validate_encouragement_message(cls, value: str) -> str:
        """Trim whitespace and ensure the encouragement message is non-empty."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Encouragement message must not be empty")
        return cleaned


class EncouragementResponse(BaseModel):
    """API response containing rule-based progress feedback, streaks, badges, and message."""

    lesson_id: int
    message: str
    rule_messages: list[str]
    streak_days: int
    badges: list[str]
    source: Literal["llm", "rule_based"]


class UserPublic(BaseModel):
    """Public user profile returned by authentication and history endpoints."""

    id: int
    username: str
    full_name: str
    role: Literal["updater", "student"]
    created_at: str


class RegisterRequest(BaseModel):
    """Request body for registering a new student or lesson updater account."""

    username: str = Field(..., min_length=3, max_length=50)
    full_name: str = Field(..., min_length=1, max_length=100)
    password: str = Field(..., min_length=4, max_length=128)
    role: Literal["updater", "student"]

    @field_validator("username", "full_name")
    @classmethod
    def strip_user_fields(cls, value: str) -> str:
        """Trim surrounding whitespace and reject blank values."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field must not be empty")
        return cleaned


class LoginRequest(BaseModel):
    """Request body for role-specific login (student or lesson updater)."""

    username: str = Field(..., min_length=1, max_length=50)
    password: str = Field(..., min_length=1, max_length=128)
    role: Literal["updater", "student"]

    @field_validator("username")
    @classmethod
    def strip_login_username(cls, value: str) -> str:
        """Trim whitespace from username."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("username must not be empty")
        return cleaned


class AuthResponse(BaseModel):
    """Authentication response containing session token and user profile."""

    token: str
    user: UserPublic


class StudentAttemptHistoryEntry(BaseModel):
    """Single quiz attempt entry in a student's history."""

    attempt_id: int
    quiz_id: int
    lesson_id: int
    lesson_title: str
    score: float
    total_questions: int
    topic_scores: dict[str, TopicAnalysisItem]
    date: str


class StudentDoubtHistoryEntry(BaseModel):
    """Single doubt interaction entry in a student's history."""

    doubt_id: int
    lesson_id: int | None
    lesson_title: str | None
    question: str
    mode: str
    explanation: str
    helpful: bool | None = None
    date: str


class StudentHistoryEvent(BaseModel):
    """Single timeline activity event recorded for a student."""

    id: int
    lesson_id: int | None
    lesson_title: str | None = None
    activity_type: str
    details: dict
    created_at: str


class StudentStats(BaseModel):
    """Aggregated performance stats for a student."""

    total_quizzes: int
    average_score: float
    total_doubts: int
    streak_days: int
    badges: list[str]


class StudentHistoryResponse(BaseModel):
    """Complete learning history for a single student."""

    student: UserPublic
    stats: StudentStats
    attempts: list[StudentAttemptHistoryEntry]
    doubts: list[StudentDoubtHistoryEntry]
    timeline: list[StudentHistoryEvent]


class StudentOverviewItem(BaseModel):
    """Compact summary row for a student shown to Lesson Updaters."""

    id: int
    username: str
    full_name: str
    total_quizzes: int
    average_score: float
    total_doubts: int
    streak_days: int
    last_active: str | None = None


class HistoryDeleteResponse(BaseModel):
    """Confirmation returned after deleting a single student history record."""

    deleted: bool
    student_id: int
    record_type: Literal["attempt", "doubt", "timeline", "student"]
    record_id: int


class ClearStudentHistoryResponse(BaseModel):
    """Counts of records removed when clearing a student's learning history."""

    cleared: bool
    student_id: int
    attempts_deleted: int
    doubts_deleted: int
    timeline_deleted: int
    activity_days_deleted: int
    badges_deleted: int
