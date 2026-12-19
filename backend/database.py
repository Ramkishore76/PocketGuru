"""PostgreSQL database layer using psycopg 3 ConnectionPool for PocketGuru."""

from contextlib import contextmanager
from datetime import date, timedelta
import re
from typing import Any, Iterator
import uuid

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool

import config

_pool: ConnectionPool | None = None
_CREDENTIAL_URI_RE = re.compile(r"postgres(?:ql)?://[^\s'\"]+", re.IGNORECASE)


class DatabaseError(RuntimeError):
    """Raised when a database configuration, connection, or query operation fails."""


def _sanitize_error(exc: Exception) -> str:
    """Return a safe error message with any connection URI credentials redacted."""
    return _CREDENTIAL_URI_RE.sub("postgresql://[REDACTED]", str(exc))


def open_pool() -> ConnectionPool:
    """Initialize and open the psycopg 3 ConnectionPool for Supabase PostgreSQL."""
    global _pool
    if _pool is not None and not _pool.closed:
        return _pool
    try:
        conninfo = config.get_database_url()
        pool = ConnectionPool(
            conninfo=conninfo,
            min_size=1,
            max_size=5,
            open=False,
            kwargs={"row_factory": dict_row, "prepare_threshold": None},
        )
        pool.open()
        _pool = pool
        return _pool
    except ValueError as exc:
        raise DatabaseError(str(exc)) from exc
    except Exception as exc:
        raise DatabaseError(f"Failed to open database connection pool: {_sanitize_error(exc)}") from exc


def close_pool() -> None:
    """Close the active psycopg 3 ConnectionPool on application shutdown."""
    global _pool
    if _pool is not None:
        try:
            _pool.close()
        finally:
            _pool = None


@contextmanager
def get_connection() -> Iterator[psycopg.Connection[dict[str, Any]]]:
    """Yield a pooled PostgreSQL connection with transaction commit/rollback."""
    pool = open_pool()
    try:
        with pool.connection() as conn:
            try:
                yield conn
                conn.commit()
            except Exception:
                conn.rollback()
                raise
    except DatabaseError:
        raise
    except psycopg.Error as exc:
        raise DatabaseError(f"Database operation failed: {_sanitize_error(exc)}") from exc
    except Exception as exc:
        raise DatabaseError(f"Unexpected database error: {_sanitize_error(exc)}") from exc


def init_db() -> None:
    """Execute backend/schema.sql idempotently to ensure all tables exist."""
    try:
        schema_sql = config.SCHEMA_PATH.read_text(encoding="utf-8-sig")
    except OSError as exc:
        raise DatabaseError(f"Could not read schema file: {exc}") from exc

    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(schema_sql)


def health_check() -> bool:
    """Run SELECT 1 against PostgreSQL and return True if reachable, else False."""
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT 1 AS ok")
                row = cur.fetchone()
                return bool(row and row.get("ok") == 1)
    except Exception:
        return False


def save_lesson(
    title: str,
    source_type: str,
    content: str,
    chunks: list[str],
) -> int:
    """Insert a processed lesson with JSONB chunks and return its ID."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO lessons (title, source_type, content, chunks, chunk_count)
                VALUES (%s, %s, %s, %s, %s)
                RETURNING id
                """,
                (title, source_type, content, Jsonb(chunks), len(chunks)),
            )
            row = cur.fetchone()
            return int(row["id"])


def get_lesson(lesson_id: int) -> dict[str, Any] | None:
    """Fetch a single lesson by ID, returning parsed chunks or None."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, title, source_type, content, chunks, chunk_count, created_at
                FROM lessons
                WHERE id = %s
                """,
                (lesson_id,),
            )
            row = cur.fetchone()
    if row is None:
        return None
    return {
        "id": row["id"],
        "title": row["title"],
        "source_type": row["source_type"],
        "content": row["content"],
        "chunks": row["chunks"],
        "chunk_count": row["chunk_count"],
        "created_at": str(row["created_at"]),
    }


def list_lessons() -> list[dict[str, Any]]:
    """Return all stored lessons ordered from newest to oldest."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, title, source_type, content, chunk_count, created_at
                FROM lessons
                ORDER BY id DESC
                """
            )
            rows = cur.fetchall()
    return [
        {
            "id": row["id"],
            "title": row["title"],
            "source_type": row["source_type"],
            "chunk_count": row["chunk_count"],
            "preview": row["content"][:300],
            "created_at": str(row["created_at"]),
        }
        for row in rows
    ]


def delete_lesson(lesson_id: int) -> bool:
    """Delete a lesson by ID and return True if a row was removed."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "DELETE FROM lessons WHERE id = %s RETURNING id",
                (lesson_id,),
            )
            return cur.fetchone() is not None


def save_summary(
    lesson_id: int,
    length: str,
    summary_data: dict[str, Any],
) -> None:
    """Upsert a generated lesson summary by (lesson_id, length)."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO summaries (lesson_id, length, summary_data)
                VALUES (%s, %s, %s)
                ON CONFLICT (lesson_id, length) DO UPDATE SET
                    summary_data = EXCLUDED.summary_data,
                    created_at = NOW()
                """,
                (lesson_id, length, Jsonb(summary_data)),
            )


def get_summary(lesson_id: int, length: str) -> dict[str, Any] | None:
    """Return a cached summary JSONB dict for (lesson_id, length) or None."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT summary_data
                FROM summaries
                WHERE lesson_id = %s AND length = %s
                """,
                (lesson_id, length),
            )
            row = cur.fetchone()
    if row is None:
        return None
    return row["summary_data"]


def save_quiz(
    lesson_id: int,
    questions: list[dict[str, Any]],
    difficulty: str = "mixed",
) -> int:
    """Insert a quiz with JSONB questions and return the new quiz ID."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO quizzes (lesson_id, difficulty, questions)
                VALUES (%s, %s, %s)
                RETURNING id
                """,
                (lesson_id, difficulty, Jsonb(questions)),
            )
            row = cur.fetchone()
            return int(row["id"])


def get_quiz(quiz_id: int) -> dict[str, Any] | None:
    """Return a stored quiz by ID with topic list and questions, or None."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, lesson_id, difficulty, questions, created_at
                FROM quizzes
                WHERE id = %s
                """,
                (quiz_id,),
            )
            row = cur.fetchone()
    if row is None:
        return None
    questions = row["questions"]
    topics = list(dict.fromkeys(q["topic"] for q in questions))
    return {
        "quiz_id": row["id"],
        "lesson_id": row["lesson_id"],
        "num_questions": len(questions),
        "topics": topics,
        "questions": questions,
        "created_at": str(row["created_at"]),
    }


def save_attempt(
    quiz_id: int,
    lesson_id: int,
    answers: dict[str, int],
    score: float,
    total_questions: int,
    topic_scores: dict[str, Any],
    client_uuid: str | None = None,
) -> dict[str, Any]:
    """Insert an attempt idempotently by client_uuid and return the stored row."""
    resolved_uuid = client_uuid or str(uuid.uuid4())
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO attempts (
                    client_uuid, quiz_id, lesson_id, answers, score, total_questions, topic_scores
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s)
                ON CONFLICT (client_uuid) DO NOTHING
                """,
                (
                    resolved_uuid,
                    quiz_id,
                    lesson_id,
                    Jsonb(answers),
                    score,
                    total_questions,
                    Jsonb(topic_scores),
                ),
            )
            cur.execute(
                """
                SELECT id, client_uuid, quiz_id, lesson_id, answers, score,
                       total_questions, topic_scores, created_at
                FROM attempts
                WHERE client_uuid = %s
                """,
                (resolved_uuid,),
            )
            row = cur.fetchone()
    return {
        "id": row["id"],
        "attempt_id": row["id"],
        "client_uuid": row["client_uuid"],
        "quiz_id": row["quiz_id"],
        "lesson_id": row["lesson_id"],
        "answers": row["answers"],
        "score": float(row["score"]),
        "total_questions": row["total_questions"],
        "topic_scores": row["topic_scores"],
        "date": str(row["created_at"]),
    }


def list_attempts_for_lesson(lesson_id: int) -> list[dict[str, Any]]:
    """Return all quiz attempts for a lesson ordered chronologically."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, client_uuid, quiz_id, score, total_questions, topic_scores, created_at
                FROM attempts
                WHERE lesson_id = %s
                ORDER BY created_at ASC, id ASC
                """,
                (lesson_id,),
            )
            rows = cur.fetchall()
    return [
        {
            "attempt_id": row["id"],
            "client_uuid": row["client_uuid"],
            "quiz_id": row["quiz_id"],
            "score": float(row["score"]),
            "total_questions": row["total_questions"],
            "topic_scores": row["topic_scores"],
            "date": str(row["created_at"]),
        }
        for row in rows
    ]


def list_all_attempt_timestamps() -> list[str]:
    """Return all quiz attempt timestamps across lessons ordered chronologically."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT created_at
                FROM attempts
                ORDER BY created_at ASC, id ASC
                """
            )
            rows = cur.fetchall()
    return [str(row["created_at"]) for row in rows]


def save_doubt(
    lesson_id: int,
    question: str,
    answer_data: dict[str, Any],
    mode: str = "normal",
    client_uuid: str | None = None,
) -> dict[str, Any]:
    """Insert a student doubt idempotently by client_uuid and return the stored row."""
    resolved_uuid = client_uuid or str(uuid.uuid4())
    simpler_val = Jsonb(answer_data) if mode == "simpler" else None
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO doubts (
                    client_uuid, lesson_id, question, answer, simpler_answer, mode
                )
                VALUES (%s, %s, %s, %s, %s, %s)
                ON CONFLICT (client_uuid) DO NOTHING
                """,
                (
                    resolved_uuid,
                    lesson_id,
                    question,
                    Jsonb(answer_data),
                    simpler_val,
                    mode,
                ),
            )
            cur.execute(
                """
                SELECT id, client_uuid, lesson_id, question, answer, simpler_answer,
                       mode, helpful, created_at
                FROM doubts
                WHERE client_uuid = %s
                """,
                (resolved_uuid,),
            )
            row = cur.fetchone()
    return {
        "id": row["id"],
        "doubt_id": row["id"],
        "client_uuid": row["client_uuid"],
        "lesson_id": row["lesson_id"],
        "question": row["question"],
        "answer": row["answer"],
        "simpler_answer": row["simpler_answer"],
        "mode": row["mode"],
        "helpful": row["helpful"],
        "created_at": str(row["created_at"]),
    }


def update_doubt_answer(
    doubt_id: int,
    answer_data: dict[str, Any],
    mode: str | None = None,
) -> dict[str, Any] | None:
    """Update a doubt's answer JSONB payload and optional mode, returning the row."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            if mode == "simpler":
                cur.execute(
                    """
                    UPDATE doubts
                    SET answer = %s, simpler_answer = %s, mode = %s
                    WHERE id = %s
                    RETURNING id, client_uuid, lesson_id, question, answer, simpler_answer,
                              mode, helpful, created_at
                    """,
                    (Jsonb(answer_data), Jsonb(answer_data), mode, doubt_id),
                )
            elif mode is not None:
                cur.execute(
                    """
                    UPDATE doubts
                    SET answer = %s, mode = %s
                    WHERE id = %s
                    RETURNING id, client_uuid, lesson_id, question, answer, simpler_answer,
                              mode, helpful, created_at
                    """,
                    (Jsonb(answer_data), mode, doubt_id),
                )
            else:
                cur.execute(
                    """
                    UPDATE doubts
                    SET answer = %s
                    WHERE id = %s
                    RETURNING id, client_uuid, lesson_id, question, answer, simpler_answer,
                              mode, helpful, created_at
                    """,
                    (Jsonb(answer_data), doubt_id),
                )
            row = cur.fetchone()
    if row is None:
        return None
    return {
        "id": row["id"],
        "doubt_id": row["id"],
        "client_uuid": row["client_uuid"],
        "lesson_id": row["lesson_id"],
        "question": row["question"],
        "answer": row["answer"],
        "simpler_answer": row["simpler_answer"],
        "mode": row["mode"],
        "helpful": row["helpful"],
        "created_at": str(row["created_at"]),
    }


def set_doubt_feedback(doubt_id: int, helpful: bool) -> bool:
    """Set the helpful boolean on a doubt and return True if updated."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE doubts SET helpful = %s WHERE id = %s RETURNING id",
                (helpful, doubt_id),
            )
            return cur.fetchone() is not None


def update_doubt_feedback(doubt_id: int, helpful: bool) -> bool:
    """Compatibility wrapper calling set_doubt_feedback."""
    return set_doubt_feedback(doubt_id, helpful)


def get_doubt(doubt_id: int) -> dict[str, Any] | None:
    """Return a stored doubt record by ID or None."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, client_uuid, lesson_id, question, answer, simpler_answer,
                       mode, helpful, created_at
                FROM doubts
                WHERE id = %s
                """,
                (doubt_id,),
            )
            row = cur.fetchone()
    if row is None:
        return None
    return {
        "id": row["id"],
        "doubt_id": row["id"],
        "client_uuid": row["client_uuid"],
        "lesson_id": row["lesson_id"],
        "question": row["question"],
        "answer": row["answer"],
        "simpler_answer": row["simpler_answer"],
        "mode": row["mode"],
        "helpful": row["helpful"],
        "created_at": str(row["created_at"]),
    }


def get_latest_doubt_for_question(lesson_id: int, question: str) -> dict[str, Any] | None:
    """Return the latest stored answer JSONB for a question in a lesson, if any."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT answer
                FROM doubts
                WHERE lesson_id = %s AND LOWER(TRIM(question)) = LOWER(TRIM(%s))
                ORDER BY id DESC
                LIMIT 1
                """,
                (lesson_id, question),
            )
            row = cur.fetchone()
    return row["answer"] if row else None


def save_faq(lesson_id: int, faqs: list[dict[str, Any]]) -> None:
    """Upsert the 5-item common doubts FAQ JSONB for a lesson."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO lesson_faqs (lesson_id, faqs)
                VALUES (%s, %s)
                ON CONFLICT (lesson_id) DO UPDATE SET
                    faqs = EXCLUDED.faqs,
                    created_at = NOW()
                """,
                (lesson_id, Jsonb(faqs)),
            )


def get_faq(lesson_id: int) -> list[dict[str, Any]] | None:
    """Return the cached FAQ list for a lesson or None."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT faqs FROM lesson_faqs WHERE lesson_id = %s",
                (lesson_id,),
            )
            row = cur.fetchone()
    return row["faqs"] if row else None


def save_lesson_faq(lesson_id: int, faqs: list[dict[str, Any]]) -> None:
    """Compatibility wrapper calling save_faq."""
    save_faq(lesson_id, faqs)


def get_lesson_faq(lesson_id: int) -> list[dict[str, Any]] | None:
    """Compatibility wrapper calling get_faq."""
    return get_faq(lesson_id)


def add_badge(badge_name: str, lesson_id: int | None = None) -> dict[str, Any]:
    """Award a badge idempotently and return the stored badge record."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            if lesson_id is None:
                cur.execute(
                    """
                    INSERT INTO badges (badge_name, lesson_id)
                    VALUES (%s, NULL)
                    ON CONFLICT (badge_name) WHERE lesson_id IS NULL DO NOTHING
                    """,
                    (badge_name,),
                )
                cur.execute(
                    """
                    SELECT id, badge_name, lesson_id, earned_at
                    FROM badges
                    WHERE badge_name = %s AND lesson_id IS NULL
                    """,
                    (badge_name,),
                )
            else:
                cur.execute(
                    """
                    INSERT INTO badges (badge_name, lesson_id)
                    VALUES (%s, %s)
                    ON CONFLICT (badge_name, lesson_id) DO NOTHING
                    """,
                    (badge_name, lesson_id),
                )
                cur.execute(
                    """
                    SELECT id, badge_name, lesson_id, earned_at
                    FROM badges
                    WHERE badge_name = %s AND lesson_id = %s
                    """,
                    (badge_name, lesson_id),
                )
            row = cur.fetchone()
    return {
        "id": row["id"],
        "badge_name": row["badge_name"],
        "lesson_id": row["lesson_id"],
        "earned_at": str(row["earned_at"]),
    }


def list_badges(lesson_id: int | None = None) -> list[dict[str, Any]]:
    """Return earned badges, optionally filtered by lesson_id."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            if lesson_id is None:
                cur.execute(
                    """
                    SELECT id, badge_name, lesson_id, earned_at
                    FROM badges
                    ORDER BY earned_at ASC, id ASC
                    """
                )
            else:
                cur.execute(
                    """
                    SELECT id, badge_name, lesson_id, earned_at
                    FROM badges
                    WHERE lesson_id = %s OR lesson_id IS NULL
                    ORDER BY earned_at ASC, id ASC
                    """,
                    (lesson_id,),
                )
            rows = cur.fetchall()
    return [
        {
            "id": row["id"],
            "badge_name": row["badge_name"],
            "lesson_id": row["lesson_id"],
            "earned_at": str(row["earned_at"]),
        }
        for row in rows
    ]


def record_activity_day(activity_date: date | str | None = None) -> dict[str, Any]:
    """Record a unique study activity date idempotently and return the row."""
    resolved_date = (
        date.fromisoformat(activity_date[:10])
        if isinstance(activity_date, str)
        else (activity_date or date.today())
    )
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO activity_days (activity_date)
                VALUES (%s)
                ON CONFLICT (activity_date) DO NOTHING
                """,
                (resolved_date,),
            )
            cur.execute(
                """
                SELECT id, activity_date, created_at
                FROM activity_days
                WHERE activity_date = %s
                """,
                (resolved_date,),
            )
            row = cur.fetchone()
    return {
        "id": row["id"],
        "activity_date": row["activity_date"].isoformat(),
        "created_at": str(row["created_at"]),
    }


def get_activity_days() -> list[date]:
    """Return all recorded study activity dates sorted chronologically."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT activity_date FROM activity_days ORDER BY activity_date ASC"
            )
            rows = cur.fetchall()
    return [row["activity_date"] for row in rows]


def get_streak() -> int:
    """Return the consecutive study-day streak ending at the most recent activity day."""
    days = get_activity_days()
    if not days:
        return 0
    streak = 1
    current = days[-1]
    for idx in range(len(days) - 2, -1, -1):
        if days[idx] == current - timedelta(days=1):
            streak += 1
            current = days[idx]
        else:
            break
    return streak
