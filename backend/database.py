"""SQLite database connection management, schema initialization, and lesson CRUD."""

from contextlib import contextmanager
import json
from pathlib import Path
import sqlite3
from typing import Any, Iterator

import config


def _get_db_path() -> Path:
    """Return the active SQLite database path."""
    return Path(config.DATABASE_PATH)


@contextmanager
def get_connection() -> Iterator[sqlite3.Connection]:
    """Yield a SQLite connection with row factory and foreign keys enabled."""
    db_path = _get_db_path()
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    """Create all core SQLite tables if they do not already exist."""
    with get_connection() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS lessons (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                source_type TEXT NOT NULL,
                content TEXT NOT NULL,
                chunks_json TEXT NOT NULL,
                chunk_count INTEGER NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS summaries (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                lesson_id INTEGER NOT NULL,
                length TEXT NOT NULL DEFAULT 'short',
                summary_json TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (lesson_id) REFERENCES lessons(id) ON DELETE CASCADE,
                UNIQUE (lesson_id, length)
            );

            CREATE TABLE IF NOT EXISTS quizzes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                lesson_id INTEGER NOT NULL,
                difficulty TEXT NOT NULL DEFAULT 'medium',
                questions_json TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (lesson_id) REFERENCES lessons(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS attempts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                quiz_id INTEGER NOT NULL,
                lesson_id INTEGER NOT NULL,
                answers_json TEXT NOT NULL,
                score REAL NOT NULL,
                total_questions INTEGER NOT NULL,
                topic_breakdown_json TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (quiz_id) REFERENCES quizzes(id) ON DELETE CASCADE,
                FOREIGN KEY (lesson_id) REFERENCES lessons(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS doubts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                lesson_id INTEGER,
                question TEXT NOT NULL,
                answer TEXT NOT NULL,
                simpler_answer TEXT,
                mode TEXT NOT NULL DEFAULT 'normal',
                helpful INTEGER,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (lesson_id) REFERENCES lessons(id) ON DELETE SET NULL
            );

            CREATE TABLE IF NOT EXISTS lesson_faqs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                lesson_id INTEGER NOT NULL UNIQUE,
                faq_json TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (lesson_id) REFERENCES lessons(id) ON DELETE CASCADE
            );
            """
        )
        # Ensure existing databases created before Module 5 receive the helpful column.
        cols = {
            row["name"]
            for row in conn.execute("PRAGMA table_info(doubts)").fetchall()
        }
        if "helpful" not in cols:
            conn.execute("ALTER TABLE doubts ADD COLUMN helpful INTEGER")


def save_lesson(
    title: str,
    source_type: str,
    content: str,
    chunks: list[str],
) -> int:
    """Persist a processed lesson and its chunks, returning the new lesson ID."""
    init_db()
    with get_connection() as conn:
        cursor = conn.execute(
            """
            INSERT INTO lessons (title, source_type, content, chunks_json, chunk_count)
            VALUES (?, ?, ?, ?, ?)
            """,
            (title, source_type, content, json.dumps(chunks), len(chunks)),
        )
        return int(cursor.lastrowid)


def list_lessons() -> list[dict[str, Any]]:
    """Return all saved lessons ordered from newest to oldest."""
    init_db()
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT id, title, source_type, content, chunk_count, created_at
            FROM lessons
            ORDER BY id DESC
            """
        ).fetchall()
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


def get_lesson(lesson_id: int) -> dict[str, Any] | None:
    """Return a single lesson with parsed chunks, or None if not found."""
    init_db()
    with get_connection() as conn:
        row = conn.execute(
            """
            SELECT id, title, source_type, content, chunks_json, chunk_count, created_at
            FROM lessons
            WHERE id = ?
            """,
            (lesson_id,),
        ).fetchone()
    if row is None:
        return None
    return {
        "id": row["id"],
        "title": row["title"],
        "source_type": row["source_type"],
        "content": row["content"],
        "chunks": json.loads(row["chunks_json"]),
        "chunk_count": row["chunk_count"],
        "created_at": str(row["created_at"]),
    }


def get_summary(lesson_id: int, length: str) -> dict[str, Any] | None:
    """Return a cached summary for a lesson and length, or None if not cached."""
    init_db()
    with get_connection() as conn:
        row = conn.execute(
            """
            SELECT summary_json
            FROM summaries
            WHERE lesson_id = ? AND length = ?
            """,
            (lesson_id, length),
        ).fetchone()
    if row is None:
        return None
    return json.loads(row["summary_json"])


def save_summary(
    lesson_id: int,
    length: str,
    summary_data: dict[str, Any],
) -> None:
    """Cache or update a generated summary in SQLite for offline reuse."""
    init_db()
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO summaries (lesson_id, length, summary_json)
            VALUES (?, ?, ?)
            ON CONFLICT(lesson_id, length) DO UPDATE SET
                summary_json = excluded.summary_json,
                created_at = CURRENT_TIMESTAMP
            """,
            (lesson_id, length, json.dumps(summary_data)),
        )


def save_quiz(
    lesson_id: int,
    questions: list[dict[str, Any]],
    difficulty: str = "mixed",
) -> int:
    """Persist a generated quiz in SQLite and return the new quiz ID."""
    init_db()
    with get_connection() as conn:
        cursor = conn.execute(
            """
            INSERT INTO quizzes (lesson_id, difficulty, questions_json)
            VALUES (?, ?, ?)
            """,
            (lesson_id, difficulty, json.dumps(questions)),
        )
        return int(cursor.lastrowid)


def get_quiz(quiz_id: int) -> dict[str, Any] | None:
    """Return a saved quiz by ID with parsed questions, or None if not found."""
    init_db()
    with get_connection() as conn:
        row = conn.execute(
            """
            SELECT id, lesson_id, difficulty, questions_json, created_at
            FROM quizzes
            WHERE id = ?
            """,
            (quiz_id,),
        ).fetchone()
    if row is None:
        return None
    questions = json.loads(row["questions_json"])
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
) -> dict[str, Any]:
    """Persist a graded quiz attempt with topic scores and return ID and timestamp."""
    init_db()
    with get_connection() as conn:
        cursor = conn.execute(
            """
            INSERT INTO attempts (
                quiz_id, lesson_id, answers_json, score, total_questions, topic_breakdown_json
            )
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                quiz_id,
                lesson_id,
                json.dumps(answers),
                score,
                total_questions,
                json.dumps(topic_scores),
            ),
        )
        attempt_id = int(cursor.lastrowid)
        row = conn.execute(
            "SELECT created_at FROM attempts WHERE id = ?",
            (attempt_id,),
        ).fetchone()
    return {
        "attempt_id": attempt_id,
        "date": str(row["created_at"]) if row else "",
    }


def list_attempts_for_lesson(lesson_id: int) -> list[dict[str, Any]]:
    """Return all quiz attempts for a lesson ordered chronologically."""
    init_db()
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT id, quiz_id, score, total_questions, topic_breakdown_json, created_at
            FROM attempts
            WHERE lesson_id = ?
            ORDER BY created_at ASC, id ASC
            """,
            (lesson_id,),
        ).fetchall()
    return [
        {
            "attempt_id": row["id"],
            "quiz_id": row["quiz_id"],
            "score": float(row["score"]),
            "total_questions": row["total_questions"],
            "topic_scores": json.loads(row["topic_breakdown_json"] or "{}"),
            "date": str(row["created_at"]),
        }
        for row in rows
    ]


def save_doubt(
    lesson_id: int,
    question: str,
    answer_data: dict[str, Any],
    mode: str = "normal",
) -> dict[str, Any]:
    """Persist a student doubt and structured answer, returning ID and timestamp."""
    init_db()
    serialized = json.dumps(answer_data)
    simpler_val = serialized if mode == "simpler" else None
    with get_connection() as conn:
        cursor = conn.execute(
            """
            INSERT INTO doubts (lesson_id, question, answer, simpler_answer, mode)
            VALUES (?, ?, ?, ?, ?)
            """,
            (lesson_id, question, serialized, simpler_val, mode),
        )
        doubt_id = int(cursor.lastrowid)
        row = conn.execute(
            "SELECT created_at FROM doubts WHERE id = ?",
            (doubt_id,),
        ).fetchone()
    return {
        "doubt_id": doubt_id,
        "created_at": str(row["created_at"]) if row else "",
    }


def get_latest_doubt_for_question(lesson_id: int, question: str) -> str | None:
    """Return the latest stored answer JSON for a question in a lesson, if any."""
    init_db()
    with get_connection() as conn:
        row = conn.execute(
            """
            SELECT answer
            FROM doubts
            WHERE lesson_id = ? AND LOWER(TRIM(question)) = LOWER(TRIM(?))
            ORDER BY id DESC
            LIMIT 1
            """,
            (lesson_id, question),
        ).fetchone()
    return str(row["answer"]) if row else None


def get_doubt(doubt_id: int) -> dict[str, Any] | None:
    """Return a stored doubt record by ID, or None if not found."""
    init_db()
    with get_connection() as conn:
        row = conn.execute(
            """
            SELECT id, lesson_id, question, answer, mode, helpful, created_at
            FROM doubts
            WHERE id = ?
            """,
            (doubt_id,),
        ).fetchone()
    if row is None:
        return None
    helpful_val = row["helpful"]
    return {
        "doubt_id": row["id"],
        "lesson_id": row["lesson_id"],
        "question": row["question"],
        "answer": json.loads(row["answer"]),
        "mode": row["mode"],
        "helpful": None if helpful_val is None else bool(helpful_val),
        "created_at": str(row["created_at"]),
    }


def update_doubt_feedback(doubt_id: int, helpful: bool) -> bool:
    """Record helpful (True/False) feedback on a stored doubt. Returns False if missing."""
    init_db()
    with get_connection() as conn:
        cursor = conn.execute(
            "UPDATE doubts SET helpful = ? WHERE id = ?",
            (1 if helpful else 0, doubt_id),
        )
        return cursor.rowcount > 0


def get_lesson_faq(lesson_id: int) -> list[dict[str, Any]] | None:
    """Return cached 5-item common doubts FAQ for a lesson, or None if not cached."""
    init_db()
    with get_connection() as conn:
        row = conn.execute(
            "SELECT faq_json FROM lesson_faqs WHERE lesson_id = ?",
            (lesson_id,),
        ).fetchone()
    if row is None:
        return None
    return json.loads(row["faq_json"])


def save_lesson_faq(lesson_id: int, faqs: list[dict[str, Any]]) -> None:
    """Store or update the 5-item common doubts FAQ for offline reuse."""
    init_db()
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO lesson_faqs (lesson_id, faq_json)
            VALUES (?, ?)
            ON CONFLICT(lesson_id) DO UPDATE SET
                faq_json = excluded.faq_json,
                created_at = CURRENT_TIMESTAMP
            """,
            (lesson_id, json.dumps(faqs)),
        )


def list_all_attempt_timestamps() -> list[str]:
    """Return all quiz attempt timestamps across lessons ordered chronologically."""
    init_db()
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT created_at
            FROM attempts
            ORDER BY created_at ASC, id ASC
            """
        ).fetchall()
    return [str(row["created_at"]) for row in rows]
