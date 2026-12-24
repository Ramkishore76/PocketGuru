"""Tests for PocketGuru PostgreSQL (psycopg 3 + ConnectionPool) database layer."""

from contextlib import contextmanager
from datetime import date
from pathlib import Path
import sys
from unittest.mock import MagicMock

from fastapi.testclient import TestClient
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import config  # noqa: E402
import database  # noqa: E402
from main import app  # noqa: E402


def _has_live_database_url() -> bool:
    """Return True only if a non-placeholder DATABASE_URL is configured."""
    try:
        config.get_database_url()
        return True
    except ValueError:
        return False


def test_open_pool_uses_dict_row_and_prepare_threshold_none(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify ConnectionPool is configured with dict_row and prepare_threshold=None."""
    monkeypatch.setenv(
        "DATABASE_URL",
        "postgresql://postgres:secret@localhost:5432/postgres",
    )
    monkeypatch.setattr(database, "_pool", None)

    created_kwargs: dict = {}

    class FakePool:
        closed = False

        def __init__(self, **kwargs):
            created_kwargs.update(kwargs)

        def open(self):
            pass

        def close(self):
            self.closed = True

    monkeypatch.setattr(database, "ConnectionPool", FakePool)
    pool = database.open_pool()
    assert created_kwargs["kwargs"]["row_factory"] is dict_row
    assert created_kwargs["kwargs"]["prepare_threshold"] is None
    assert pool is database._pool
    database.close_pool()
    assert database._pool is None


def test_database_error_redacts_secrets(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify missing DATABASE_URL and psycopg errors never leak credentials."""
    monkeypatch.setenv("DATABASE_URL", "")
    monkeypatch.setattr(config, "DATABASE_URL", "")
    monkeypatch.setattr(database, "_pool", None)

    with pytest.raises(database.DatabaseError):
        database.open_pool()

    leaked = Exception("connection failed for postgresql://postgres:supersecret@db.example.com:5432/postgres")
    sanitized = database._sanitize_error(leaked)
    assert "supersecret" not in sanitized
    assert "[REDACTED]" in sanitized


def test_health_check_and_endpoint(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify health_check() runs SELECT 1 and GET /health exposes database status."""
    executed_sql: list[str] = []

    class FakeCursor:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            pass

        def execute(self, sql, params=None):
            executed_sql.append(sql.strip().lower())

        def fetchone(self):
            return {"ok": 1}

    class FakeConn:
        def cursor(self):
            return FakeCursor()

    @contextmanager
    def fake_get_connection():
        yield FakeConn()

    monkeypatch.setattr(database, "get_connection", fake_get_connection)
    assert database.health_check() is True
    assert executed_sql == ["select 1 as ok"]

    monkeypatch.setattr(database, "open_pool", MagicMock())
    monkeypatch.setattr(database, "init_db", MagicMock())
    monkeypatch.setattr(database, "close_pool", MagicMock())

    with TestClient(app) as client:
        resp = client.get("/health")
        assert resp.status_code == 200
        assert resp.json() == {
            "status": "ok",
            "app": "PocketGuru API",
            "database": True,
        }


def test_jsonb_parameterized_helpers_and_client_uuid_idempotency(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify Jsonb wrapping, parameterized %s SQL, and client_uuid deduplication."""
    calls: list[tuple[str, tuple | None]] = []
    attempts_by_uuid: dict[str, dict] = {}
    activity_dates: set[date] = set()

    class FakeCursor:
        def __init__(self):
            self._result = None
            self._results = []

        def __enter__(self):
            return self

        def __exit__(self, *args):
            pass

        def execute(self, sql, params=None):
            calls.append((sql, params))
            normalized = " ".join(sql.split()).lower()

            if normalized.startswith("insert into attempts"):
                c_uuid, q_id, l_id, s_id, ans, sc, tq, ts = params
                if c_uuid not in attempts_by_uuid:
                    attempts_by_uuid[c_uuid] = {
                        "id": len(attempts_by_uuid) + 1,
                        "client_uuid": c_uuid,
                        "quiz_id": q_id,
                        "lesson_id": l_id,
                        "student_id": s_id,
                        "answers": ans.obj,
                        "score": sc,
                        "total_questions": tq,
                        "topic_scores": ts.obj,
                        "created_at": "2026-12-19T12:00:00Z",
                    }
            elif "from attempts where client_uuid = %s" in normalized:
                self._result = attempts_by_uuid[params[0]]
            elif "from attempts where lesson_id = %s" in normalized:
                self._results = [
                    a for a in attempts_by_uuid.values() if a["lesson_id"] == params[0]
                ]
            elif normalized.startswith("insert into activity_days"):
                activity_dates.add(params[0])
            elif "from activity_days where activity_date = %s" in normalized:
                self._result = {
                    "id": 1,
                    "activity_date": params[0],
                    "created_at": "2026-12-19T12:00:00Z",
                }
            elif "select activity_date from activity_days" in normalized:
                self._results = [
                    {"activity_date": d} for d in sorted(activity_dates)
                ]

        def fetchone(self):
            return self._result

        def fetchall(self):
            return self._results

    class FakeConn:
        def cursor(self):
            return FakeCursor()

    @contextmanager
    def fake_get_connection():
        yield FakeConn()

    monkeypatch.setattr(database, "get_connection", fake_get_connection)

    first = database.save_attempt(
        quiz_id=5,
        lesson_id=1,
        answers={"1": 2},
        score=100.0,
        total_questions=1,
        topic_scores={"Redox": {"score": 100.0}},
        client_uuid="uuid-123",
    )
    second = database.save_attempt(
        quiz_id=5,
        lesson_id=1,
        answers={"1": 2},
        score=100.0,
        total_questions=1,
        topic_scores={"Redox": {"score": 100.0}},
        client_uuid="uuid-123",
    )
    assert first["id"] == second["id"]
    assert len(database.list_attempts_for_lesson(1)) == 1

    # Confirm Jsonb wrapper was passed to psycopg.
    insert_params = calls[0][1]
    assert isinstance(insert_params[4], Jsonb)
    assert isinstance(insert_params[7], Jsonb)

    # Verify streak helpers
    database.record_activity_day(date(2026, 12, 17))
    database.record_activity_day(date(2026, 12, 18))
    database.record_activity_day(date(2026, 12, 19))
    assert database.get_streak() == 3


@pytest.mark.skipif(
    not _has_live_database_url(),
    reason="DATABASE_URL is not configured; set Supabase password in .env to run live Postgres test.",
)
def test_postgres_crud_and_idempotency_live() -> None:
    """Live Supabase Postgres test: lesson, summary, quiz, duplicate attempt, delete."""
    database.open_pool()
    try:
        database.init_db()
        assert database.health_check() is True

        lesson_id = database.save_lesson(
            title="Live Test Lesson",
            source_type="text",
            content="Photosynthesis converts light energy into chemical energy in plants.",
            chunks=["Photosynthesis converts light energy into chemical energy in plants."],
        )
        fetched_lesson = database.get_lesson(lesson_id)
        assert fetched_lesson is not None
        assert isinstance(fetched_lesson["chunks"], list)

        summary_payload = {
            "summary": "Plants use sunlight to make food.",
            "key_terms": ["photosynthesis", "chloroplast"],
            "main_points": ["P1", "P2", "P3", "P4", "P5"],
        }
        database.save_summary(lesson_id, "short", summary_payload)
        fetched_summary = database.get_summary(lesson_id, "short")
        assert fetched_summary == summary_payload

        quiz_id = database.save_quiz(
            lesson_id=lesson_id,
            questions=[
                {
                    "id": 1,
                    "topic": "Photosynthesis",
                    "question": "Where does photosynthesis occur?",
                    "options": ["Root", "Chloroplast", "Nucleus", "Stem"],
                    "correct_index": 1,
                    "explanation": "It occurs in chloroplasts.",
                    "difficulty": "easy",
                }
            ],
        )
        fetched_quiz = database.get_quiz(quiz_id)
        assert fetched_quiz is not None
        assert fetched_quiz["quiz_id"] == quiz_id

        attempt_uuid = "live-test-attempt-uuid-1"
        a1 = database.save_attempt(
            quiz_id=quiz_id,
            lesson_id=lesson_id,
            answers={"1": 1},
            score=100.0,
            total_questions=1,
            topic_scores={"Photosynthesis": {"score": 100.0, "correct": 1, "total": 1, "status": "strong", "suggestion": "..."}},
            client_uuid=attempt_uuid,
        )
        a2 = database.save_attempt(
            quiz_id=quiz_id,
            lesson_id=lesson_id,
            answers={"1": 1},
            score=100.0,
            total_questions=1,
            topic_scores={"Photosynthesis": {"score": 100.0, "correct": 1, "total": 1, "status": "strong", "suggestion": "..."}},
            client_uuid=attempt_uuid,
        )
        assert a1["id"] == a2["id"]
        attempts = database.list_attempts_for_lesson(lesson_id)
        assert len(attempts) == 1

        assert database.delete_lesson(lesson_id) is True
        assert database.get_lesson(lesson_id) is None
    finally:
        database.close_pool()
