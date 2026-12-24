"""PostgreSQL database layer using psycopg 3 ConnectionPool for PocketGuru."""

from contextlib import contextmanager
from datetime import date, timedelta
import os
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
_IS_SERVERLESS = bool(os.getenv("VERCEL") or os.getenv("AWS_LAMBDA_FUNCTION_NAME"))


class DatabaseError(RuntimeError):
    """Raised when a database configuration, connection, or query operation fails."""


def _sanitize_error(exc: Exception) -> str:
    """Return a safe error message with any connection URI credentials redacted."""
    msg = _CREDENTIAL_URI_RE.sub("postgresql://[REDACTED]", str(exc))
    if "Cannot assign requested address" in msg and "5432" in msg:
        return (
            "Cannot reach Supabase over IPv6 from Vercel Serverless. "
            "Switch DATABASE_URL in Vercel Environment Variables to your Supabase "
            "IPv4 Session Pooler (port 5432) or Transaction Pooler (port 6543) URI."
        )
    return msg


def open_pool() -> ConnectionPool:
    """Initialize and open the psycopg 3 ConnectionPool for Supabase PostgreSQL."""
    global _pool
    if _pool is not None and not _pool.closed:
        return _pool
    try:
        conninfo = config.get_database_url()
        pool = ConnectionPool(
            conninfo=conninfo,
            min_size=0 if _IS_SERVERLESS else 1,
            max_size=2 if _IS_SERVERLESS else 5,
            timeout=10.0,
            open=False,
            kwargs={
                "row_factory": dict_row,
                "prepare_threshold": None,
                "connect_timeout": 5,
            },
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
    uploaded_by: int | None = None,
) -> int:
    """Insert a processed lesson with JSONB chunks and return its ID."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO lessons (title, source_type, content, chunks, chunk_count, uploaded_by)
                VALUES (%s, %s, %s, %s, %s, %s)
                RETURNING id
                """,
                (title, source_type, content, Jsonb(chunks), len(chunks), uploaded_by),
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
    """Return all stored lessons ordered from newest to oldest with offline-readiness flags."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT
                    l.id,
                    l.title,
                    l.source_type,
                    l.content,
                    l.chunk_count,
                    l.created_at,
                    EXISTS(SELECT 1 FROM summaries s WHERE s.lesson_id = l.id AND s.length = 'short') AS has_summary,
                    EXISTS(SELECT 1 FROM quizzes q WHERE q.lesson_id = l.id) AS has_quiz,
                    EXISTS(SELECT 1 FROM lesson_faqs f WHERE f.lesson_id = l.id) AS has_faq
                FROM lessons l
                ORDER BY l.id DESC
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
            "has_summary": bool(row["has_summary"]),
            "has_quiz": bool(row["has_quiz"]),
            "has_faq": bool(row["has_faq"]),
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


def get_latest_quiz_for_lesson(lesson_id: int) -> dict[str, Any] | None:
    """Return the most recently generated quiz for a lesson, or None if none exists."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, lesson_id, difficulty, questions, created_at
                FROM quizzes
                WHERE lesson_id = %s
                ORDER BY id DESC
                LIMIT 1
                """,
                (lesson_id,),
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
    student_id: int | None = None,
) -> dict[str, Any]:
    """Insert an attempt idempotently by client_uuid and return the stored row."""
    resolved_uuid = client_uuid or str(uuid.uuid4())
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO attempts (
                    client_uuid, quiz_id, lesson_id, student_id, answers, score, total_questions, topic_scores
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                ON CONFLICT (client_uuid) DO NOTHING
                """,
                (
                    resolved_uuid,
                    quiz_id,
                    lesson_id,
                    student_id,
                    Jsonb(answers),
                    score,
                    total_questions,
                    Jsonb(topic_scores),
                ),
            )
            cur.execute(
                """
                SELECT id, client_uuid, quiz_id, lesson_id, student_id, answers, score,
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
        "student_id": row["student_id"],
        "answers": row["answers"],
        "score": float(row["score"]),
        "total_questions": row["total_questions"],
        "topic_scores": row["topic_scores"],
        "date": str(row["created_at"]),
    }


def list_attempts_for_lesson(
    lesson_id: int,
    student_id: int | None = None,
) -> list[dict[str, Any]]:
    """Return quiz attempts for a lesson ordered chronologically, optionally scoped by student."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            if student_id is None:
                cur.execute(
                    """
                    SELECT id, client_uuid, quiz_id, student_id, score, total_questions, topic_scores, created_at
                    FROM attempts
                    WHERE lesson_id = %s
                    ORDER BY created_at ASC, id ASC
                    """,
                    (lesson_id,),
                )
            else:
                cur.execute(
                    """
                    SELECT id, client_uuid, quiz_id, student_id, score, total_questions, topic_scores, created_at
                    FROM attempts
                    WHERE lesson_id = %s AND student_id = %s
                    ORDER BY created_at ASC, id ASC
                    """,
                    (lesson_id, student_id),
                )
            rows = cur.fetchall()
    return [
        {
            "attempt_id": row["id"],
            "client_uuid": row["client_uuid"],
            "quiz_id": row["quiz_id"],
            "student_id": row["student_id"],
            "score": float(row["score"]),
            "total_questions": row["total_questions"],
            "topic_scores": row["topic_scores"],
            "date": str(row["created_at"]),
        }
        for row in rows
    ]


def list_all_attempt_timestamps(student_id: int | None = None) -> list[str]:
    """Return quiz attempt timestamps ordered chronologically, optionally scoped by student."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            if student_id is None:
                cur.execute(
                    """
                    SELECT created_at
                    FROM attempts
                    ORDER BY created_at ASC, id ASC
                    """
                )
            else:
                cur.execute(
                    """
                    SELECT created_at
                    FROM attempts
                    WHERE student_id = %s
                    ORDER BY created_at ASC, id ASC
                    """,
                    (student_id,),
                )
            rows = cur.fetchall()
    return [str(row["created_at"]) for row in rows]


def save_doubt(
    lesson_id: int,
    question: str,
    answer_data: dict[str, Any],
    mode: str = "normal",
    client_uuid: str | None = None,
    student_id: int | None = None,
) -> dict[str, Any]:
    """Insert a student doubt idempotently by client_uuid and return the stored row."""
    resolved_uuid = client_uuid or str(uuid.uuid4())
    simpler_val = Jsonb(answer_data) if mode == "simpler" else None
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO doubts (
                    client_uuid, lesson_id, student_id, question, answer, simpler_answer, mode
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s)
                ON CONFLICT (client_uuid) DO NOTHING
                """,
                (
                    resolved_uuid,
                    lesson_id,
                    student_id,
                    question,
                    Jsonb(answer_data),
                    simpler_val,
                    mode,
                ),
            )
            cur.execute(
                """
                SELECT id, client_uuid, lesson_id, student_id, question, answer, simpler_answer,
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
        "student_id": row["student_id"],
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


def create_user(
    username: str,
    full_name: str,
    role: str,
    password_hash: str,
) -> dict[str, Any]:
    """Create a new student or lesson updater account and return the public profile."""
    normalized_username = username.strip().lower()
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO pg_users (username, full_name, role, password_hash)
                VALUES (%s, %s, %s, %s)
                RETURNING id, username, full_name, role, created_at
                """,
                (normalized_username, full_name.strip(), role, password_hash),
            )
            row = cur.fetchone()
    return {
        "id": row["id"],
        "username": row["username"],
        "full_name": row["full_name"],
        "role": row["role"],
        "created_at": str(row["created_at"]),
    }


def get_user_by_username(username: str) -> dict[str, Any] | None:
    """Fetch a user record (including password_hash) by username, or None."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, username, full_name, role, password_hash, created_at
                FROM pg_users
                WHERE username = %s
                """,
                (username.strip().lower(),),
            )
            row = cur.fetchone()
    if row is None:
        return None
    return {
        "id": row["id"],
        "username": row["username"],
        "full_name": row["full_name"],
        "role": row["role"],
        "password_hash": row["password_hash"],
        "created_at": str(row["created_at"]),
    }


def get_user_by_id(user_id: int) -> dict[str, Any] | None:
    """Fetch a public user profile by ID, or None if not found."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, username, full_name, role, created_at
                FROM pg_users
                WHERE id = %s
                """,
                (user_id,),
            )
            row = cur.fetchone()
    if row is None:
        return None
    return {
        "id": row["id"],
        "username": row["username"],
        "full_name": row["full_name"],
        "role": row["role"],
        "created_at": str(row["created_at"]),
    }


def delete_user(user_id: int) -> bool:
    """Delete a user account by ID and return True if removed."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM pg_users WHERE id = %s RETURNING id", (user_id,))
            return cur.fetchone() is not None


def create_session(user_id: int, token: str) -> None:
    """Persist an authentication session token for a user."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO user_sessions (token, user_id)
                VALUES (%s, %s)
                """,
                (token, user_id),
            )


def get_user_by_token(token: str) -> dict[str, Any] | None:
    """Resolve an active, unexpired session token to its public user profile."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT u.id, u.username, u.full_name, u.role, u.created_at
                FROM user_sessions s
                JOIN pg_users u ON u.id = s.user_id
                WHERE s.token = %s AND s.expires_at > NOW()
                """,
                (token,),
            )
            row = cur.fetchone()
    if row is None:
        return None
    return {
        "id": row["id"],
        "username": row["username"],
        "full_name": row["full_name"],
        "role": row["role"],
        "created_at": str(row["created_at"]),
    }


def delete_session(token: str) -> None:
    """Revoke a session token on logout."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM user_sessions WHERE token = %s", (token,))


def record_student_activity(
    student_id: int,
    activity_type: str,
    lesson_id: int | None = None,
    details: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Record a learning history event and active day for a student."""
    today = date.today()
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO student_activity_days (student_id, activity_date)
                VALUES (%s, %s)
                ON CONFLICT (student_id, activity_date) DO NOTHING
                """,
                (student_id, today),
            )
            cur.execute(
                """
                INSERT INTO student_history (student_id, lesson_id, activity_type, details)
                VALUES (%s, %s, %s, %s)
                RETURNING id, student_id, lesson_id, activity_type, details, created_at
                """,
                (student_id, lesson_id, activity_type, Jsonb(details or {})),
            )
            row = cur.fetchone()
    return {
        "id": row["id"],
        "student_id": row["student_id"],
        "lesson_id": row["lesson_id"],
        "activity_type": row["activity_type"],
        "details": row["details"],
        "created_at": str(row["created_at"]),
    }


def get_student_streak(student_id: int) -> int:
    """Compute a student's consecutive-day study streak."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT activity_date
                FROM student_activity_days
                WHERE student_id = %s
                ORDER BY activity_date ASC
                """,
                (student_id,),
            )
            rows = cur.fetchall()
    days = [row["activity_date"] for row in rows]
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


def get_student_history(student_id: int) -> dict[str, Any] | None:
    """Return full quiz attempts, doubts, timeline events, and stats for a student."""
    user = get_user_by_id(student_id)
    if user is None or user["role"] != "student":
        return None

    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT a.id AS attempt_id, a.quiz_id, a.lesson_id,
                       COALESCE(l.title, 'Deleted lesson') AS lesson_title,
                       a.score, a.total_questions, a.topic_scores, a.created_at
                FROM attempts a
                LEFT JOIN lessons l ON l.id = a.lesson_id
                WHERE a.student_id = %s
                ORDER BY a.created_at ASC, a.id ASC
                """,
                (student_id,),
            )
            attempt_rows = cur.fetchall()

            cur.execute(
                """
                SELECT d.id AS doubt_id, d.lesson_id,
                       l.title AS lesson_title,
                       d.question, d.mode, d.answer, d.helpful, d.created_at
                FROM doubts d
                LEFT JOIN lessons l ON l.id = d.lesson_id
                WHERE d.student_id = %s
                ORDER BY d.created_at DESC, d.id DESC
                """,
                (student_id,),
            )
            doubt_rows = cur.fetchall()

            cur.execute(
                """
                SELECT h.id, h.lesson_id, l.title AS lesson_title,
                       h.activity_type, h.details, h.created_at
                FROM student_history h
                LEFT JOIN lessons l ON l.id = h.lesson_id
                WHERE h.student_id = %s
                ORDER BY h.created_at DESC, h.id DESC
                LIMIT 100
                """,
                (student_id,),
            )
            timeline_rows = cur.fetchall()

    attempts = [
        {
            "attempt_id": row["attempt_id"],
            "quiz_id": row["quiz_id"],
            "lesson_id": row["lesson_id"],
            "lesson_title": row["lesson_title"],
            "score": float(row["score"]),
            "total_questions": row["total_questions"],
            "topic_scores": row["topic_scores"],
            "date": str(row["created_at"]),
        }
        for row in attempt_rows
    ]
    doubts = [
        {
            "doubt_id": row["doubt_id"],
            "lesson_id": row["lesson_id"],
            "lesson_title": row["lesson_title"],
            "question": row["question"],
            "mode": row["mode"],
            "explanation": str((row["answer"] or {}).get("explanation", "")),
            "helpful": row["helpful"],
            "date": str(row["created_at"]),
        }
        for row in doubt_rows
    ]
    timeline = [
        {
            "id": row["id"],
            "lesson_id": row["lesson_id"],
            "lesson_title": row["lesson_title"],
            "activity_type": row["activity_type"],
            "details": row["details"] or {},
            "created_at": str(row["created_at"]),
        }
        for row in timeline_rows
    ]

    streak_days = get_student_streak(student_id)
    avg_score = (
        round(sum(a["score"] for a in attempts) / len(attempts), 2)
        if attempts
        else 0.0
    )

    return {
        "student": user,
        "attempts": attempts,
        "doubts": doubts,
        "timeline": timeline,
        "streak_days": streak_days,
        "average_score": avg_score,
    }


def list_students_overview(search: str | None = None) -> list[dict[str, Any]]:
    """Return summary metrics for every registered student, optionally filtered by search."""
    term = (search or "").strip()
    with get_connection() as conn:
        with conn.cursor() as cur:
            if term:
                pattern = f"%{term}%"
                cur.execute(
                    """
                    SELECT
                        u.id,
                        u.username,
                        u.full_name,
                        COUNT(DISTINCT a.id) AS total_quizzes,
                        COALESCE(ROUND(AVG(a.score)::numeric, 2), 0) AS average_score,
                        COUNT(DISTINCT d.id) AS total_doubts,
                        MAX(GREATEST(
                            COALESCE(a.created_at, u.created_at),
                            COALESCE(d.created_at, u.created_at)
                        )) AS last_active
                    FROM pg_users u
                    LEFT JOIN attempts a ON a.student_id = u.id
                    LEFT JOIN doubts d ON d.student_id = u.id
                    WHERE u.role = 'student'
                      AND (u.username ILIKE %s OR u.full_name ILIKE %s)
                    GROUP BY u.id, u.username, u.full_name
                    ORDER BY u.id DESC
                    """,
                    (pattern, pattern),
                )
            else:
                cur.execute(
                    """
                    SELECT
                        u.id,
                        u.username,
                        u.full_name,
                        COUNT(DISTINCT a.id) AS total_quizzes,
                        COALESCE(ROUND(AVG(a.score)::numeric, 2), 0) AS average_score,
                        COUNT(DISTINCT d.id) AS total_doubts,
                        MAX(GREATEST(
                            COALESCE(a.created_at, u.created_at),
                            COALESCE(d.created_at, u.created_at)
                        )) AS last_active
                    FROM pg_users u
                    LEFT JOIN attempts a ON a.student_id = u.id
                    LEFT JOIN doubts d ON d.student_id = u.id
                    WHERE u.role = 'student'
                    GROUP BY u.id, u.username, u.full_name
                    ORDER BY u.id DESC
                    """
                )
            rows = cur.fetchall()

    overview: list[dict[str, Any]] = []
    for row in rows:
        overview.append(
            {
                "id": row["id"],
                "username": row["username"],
                "full_name": row["full_name"],
                "total_quizzes": int(row["total_quizzes"]),
                "average_score": float(row["average_score"]),
                "total_doubts": int(row["total_doubts"]),
                "streak_days": get_student_streak(row["id"]),
                "last_active": str(row["last_active"]) if row["last_active"] else None,
            }
        )
    return overview


def delete_student_attempt(student_id: int, attempt_id: int) -> bool:
    """Delete a single quiz attempt belonging to a student."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "DELETE FROM attempts WHERE id = %s AND student_id = %s RETURNING id",
                (attempt_id, student_id),
            )
            return cur.fetchone() is not None


def delete_student_doubt(student_id: int, doubt_id: int) -> bool:
    """Delete a single doubt record belonging to a student."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "DELETE FROM doubts WHERE id = %s AND student_id = %s RETURNING id",
                (doubt_id, student_id),
            )
            return cur.fetchone() is not None


def delete_student_history_event(student_id: int, event_id: int) -> bool:
    """Delete a single timeline event belonging to a student."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "DELETE FROM student_history WHERE id = %s AND student_id = %s RETURNING id",
                (event_id, student_id),
            )
            return cur.fetchone() is not None


def clear_student_history(student_id: int) -> dict[str, int]:
    """Remove all stored history (attempts, doubts, timeline, activity days, badges) for a student."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM attempts WHERE student_id = %s", (student_id,))
            attempts_deleted = cur.rowcount or 0
            cur.execute("DELETE FROM doubts WHERE student_id = %s", (student_id,))
            doubts_deleted = cur.rowcount or 0
            cur.execute("DELETE FROM student_history WHERE student_id = %s", (student_id,))
            timeline_deleted = cur.rowcount or 0
            cur.execute("DELETE FROM student_activity_days WHERE student_id = %s", (student_id,))
            days_deleted = cur.rowcount or 0
            cur.execute("DELETE FROM badges WHERE student_id = %s", (student_id,))
            badges_deleted = cur.rowcount or 0
    return {
        "attempts_deleted": attempts_deleted,
        "doubts_deleted": doubts_deleted,
        "timeline_deleted": timeline_deleted,
        "activity_days_deleted": days_deleted,
        "badges_deleted": badges_deleted,
    }
