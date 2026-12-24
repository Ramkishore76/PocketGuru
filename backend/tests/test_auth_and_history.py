"""Tests for separate Student/Updater login and per-student history tracking."""

from pathlib import Path
import sys
from unittest.mock import MagicMock
import uuid

from fastapi.testclient import TestClient
import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import config  # noqa: E402
import database  # noqa: E402
from main import app  # noqa: E402
from services.auth import hash_password, verify_password  # noqa: E402


def _has_live_database_url() -> bool:
    """Return True if DATABASE_URL is configured."""
    try:
        config.get_database_url()
        return True
    except ValueError:
        return False


def test_password_hashing_and_verification() -> None:
    """Verify salted PBKDF2 password hashing and verification."""
    hashed = hash_password("Secret123!")
    assert hashed != "Secret123!"
    assert "$" in hashed
    assert verify_password("Secret123!", hashed) is True
    assert verify_password("WrongPass!", hashed) is False


def test_history_management_endpoints_mocked(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify search, delete attempt/doubt/timeline, clear history, and delete student endpoints."""
    updater_user = {
        "id": 1,
        "username": "teacher1",
        "full_name": "Prof. Rao",
        "role": "updater",
        "created_at": "2026-12-24T00:00:00+00:00",
    }
    student_user = {
        "id": 2,
        "username": "aarav1",
        "full_name": "Aarav Kumar",
        "role": "student",
        "created_at": "2026-12-24T00:00:00+00:00",
    }

    monkeypatch.setattr(database, "open_pool", lambda: None)
    monkeypatch.setattr(database, "close_pool", lambda: None)
    monkeypatch.setattr(database, "init_db", lambda: None)
    monkeypatch.setattr(
        database,
        "get_user_by_token",
        lambda token: updater_user if token == "upd-tok" else student_user if token == "stu-tok" else None,
    )
    monkeypatch.setattr(
        database,
        "get_user_by_id",
        lambda uid: student_user if uid == 2 else updater_user if uid == 1 else None,
    )

    seen_search: list[str | None] = []

    def fake_overview(search: str | None = None) -> list[dict]:
        seen_search.append(search)
        return [
            {
                "id": 2,
                "username": "aarav1",
                "full_name": "Aarav Kumar",
                "total_quizzes": 2,
                "average_score": 85.0,
                "total_doubts": 1,
                "streak_days": 3,
                "last_active": "2026-12-24T00:00:00+00:00",
            }
        ]

    monkeypatch.setattr(database, "list_students_overview", fake_overview)
    monkeypatch.setattr(database, "delete_student_attempt", lambda student_id, attempt_id: (student_id, attempt_id) == (2, 10))
    monkeypatch.setattr(database, "delete_student_doubt", lambda student_id, doubt_id: (student_id, doubt_id) == (2, 20))
    monkeypatch.setattr(database, "delete_student_history_event", lambda student_id, event_id: (student_id, event_id) == (2, 30))
    monkeypatch.setattr(
        database,
        "clear_student_history",
        lambda student_id: {
            "attempts_deleted": 2,
            "doubts_deleted": 1,
            "timeline_deleted": 3,
            "activity_days_deleted": 1,
            "badges_deleted": 1,
        },
    )
    monkeypatch.setattr(database, "delete_user", lambda user_id: user_id == 2)

    with TestClient(app) as client:
        # Search students (updater allowed, student forbidden)
        assert client.get("/students/history?search=aarav", headers={"Authorization": "Bearer stu-tok"}).status_code == 403
        ov = client.get("/students/history?search=aarav", headers={"Authorization": "Bearer upd-tok"})
        assert ov.status_code == 200
        assert seen_search == ["aarav"]
        assert ov.json()[0]["username"] == "aarav1"

        # Student cannot delete history records
        assert client.delete("/students/2/attempts/10", headers={"Authorization": "Bearer stu-tok"}).status_code == 403
        assert client.delete("/students/2/history", headers={"Authorization": "Bearer stu-tok"}).status_code == 403
        assert client.delete("/students/2", headers={"Authorization": "Bearer stu-tok"}).status_code == 403

        # Updater deletes individual records
        r_att = client.delete("/students/2/attempts/10", headers={"Authorization": "Bearer upd-tok"})
        assert r_att.status_code == 200 and r_att.json()["record_type"] == "attempt"
        assert client.delete("/students/2/attempts/999", headers={"Authorization": "Bearer upd-tok"}).status_code == 404

        r_dbt = client.delete("/students/2/doubts/20", headers={"Authorization": "Bearer upd-tok"})
        assert r_dbt.status_code == 200 and r_dbt.json()["record_type"] == "doubt"

        r_evt = client.delete("/students/2/timeline/30", headers={"Authorization": "Bearer upd-tok"})
        assert r_evt.status_code == 200 and r_evt.json()["record_type"] == "timeline"

        # Updater clears all history for student
        r_clr = client.delete("/students/2/history", headers={"Authorization": "Bearer upd-tok"})
        assert r_clr.status_code == 200
        assert r_clr.json()["attempts_deleted"] == 2
        assert r_clr.json()["doubts_deleted"] == 1

        # Updater cannot target an updater account as a student
        assert client.delete("/students/1", headers={"Authorization": "Bearer upd-tok"}).status_code == 404

        # Updater removes student account
        r_del = client.delete("/students/2", headers={"Authorization": "Bearer upd-tok"})
        assert r_del.status_code == 200 and r_del.json()["record_type"] == "student"


@pytest.mark.skipif(
    not _has_live_database_url(),
    reason="DATABASE_URL is not configured.",
)
def test_separate_logins_and_per_student_history_live(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify separate Student & Updater logins, role checks, and isolated student histories."""
    suffix = uuid.uuid4().hex[:8]
    updater_username = f"upd_{suffix}"
    student_a_username = f"stua_{suffix}"
    student_b_username = f"stub_{suffix}"

    created_user_ids: list[int] = []
    created_lesson_id: int | None = None

    monkeypatch.setattr(
        "services.doubt_tutor.ask_json",
        MagicMock(
            return_value={
                "explanation": "Oxidation means gaining oxygen.",
                "example": "Iron rusting is an example.",
                "check_question": "What does a substance gain in oxidation?",
            }
        ),
    )

    try:
        with TestClient(app) as client:
            # 1. Register Lesson Updater and two Students
            r_upd = client.post(
                "/auth/register",
                json={
                    "username": updater_username,
                    "full_name": "Ms. Teacher",
                    "password": "pass1234",
                    "role": "updater",
                },
            )
            assert r_upd.status_code == 200
            upd_token = r_upd.json()["token"]
            created_user_ids.append(r_upd.json()["user"]["id"])

            r_a = client.post(
                "/auth/register",
                json={
                    "username": student_a_username,
                    "full_name": "Student Alice",
                    "password": "pass1234",
                    "role": "student",
                },
            )
            assert r_a.status_code == 200
            a_token = r_a.json()["token"]
            a_id = r_a.json()["user"]["id"]
            created_user_ids.append(a_id)

            r_b = client.post(
                "/auth/register",
                json={
                    "username": student_b_username,
                    "full_name": "Student Bob",
                    "password": "pass1234",
                    "role": "student",
                },
            )
            assert r_b.status_code == 200
            b_token = r_b.json()["token"]
            b_id = r_b.json()["user"]["id"]
            created_user_ids.append(b_id)

            # 2. Enforce separate login roles
            wrong_role_upd = client.post(
                "/auth/login",
                json={"username": updater_username, "password": "pass1234", "role": "student"},
            )
            assert wrong_role_upd.status_code == 403

            wrong_role_stu = client.post(
                "/auth/login",
                json={"username": student_a_username, "password": "pass1234", "role": "updater"},
            )
            assert wrong_role_stu.status_code == 403

            ok_login = client.post(
                "/auth/login",
                json={"username": student_a_username, "password": "pass1234", "role": "student"},
            )
            assert ok_login.status_code == 200

            # 3. Student cannot upload lessons or list all students' history
            stu_upload = client.post(
                "/lessons/upload",
                headers={"Authorization": f"Bearer {a_token}"},
                data={"text": "A long enough chemical reaction lesson for student testing."},
            )
            assert stu_upload.status_code == 403

            stu_all_hist = client.get(
                "/students/history",
                headers={"Authorization": f"Bearer {a_token}"},
            )
            assert stu_all_hist.status_code == 403

            # 4. Lesson Updater uploads a lesson
            upd_upload = client.post(
                "/lessons/upload",
                headers={"Authorization": f"Bearer {upd_token}"},
                data={
                    "title": f"Redox {suffix}",
                    "text": "Oxidation is the gain of oxygen or loss of hydrogen during a chemical reaction.",
                },
            )
            assert upd_upload.status_code == 200
            created_lesson_id = upd_upload.json()["lesson_id"]

            quiz_id = database.save_quiz(
                lesson_id=created_lesson_id,
                questions=[
                    {
                        "id": 1,
                        "topic": "Redox",
                        "question": "What is oxidation?",
                        "options": ["Gain oxygen", "Lose oxygen", "Gain water", "Freeze"],
                        "correct_index": 0,
                        "explanation": "Oxidation is the gain of oxygen.",
                        "difficulty": "easy",
                    }
                ],
            )

            # 5. Student A scores 100% and asks a doubt; Student B scores 0%
            sub_a = client.post(
                f"/quizzes/{quiz_id}/submit",
                headers={"Authorization": f"Bearer {a_token}"},
                json={"answers": {"1": 0}},
            )
            assert sub_a.status_code == 200
            assert sub_a.json()["score"] == 100.0

            doubt_a = client.post(
                f"/lessons/{created_lesson_id}/doubts",
                headers={"Authorization": f"Bearer {a_token}"},
                json={"question": "What is oxidation?", "level": "normal"},
            )
            assert doubt_a.status_code == 200

            sub_b = client.post(
                f"/quizzes/{quiz_id}/submit",
                headers={"Authorization": f"Bearer {b_token}"},
                json={"answers": {"1": 1}},
            )
            assert sub_b.status_code == 200
            assert sub_b.json()["score"] == 0.0

            # 6. Verify isolated per-student histories
            hist_a = client.get(
                "/students/me/history",
                headers={"Authorization": f"Bearer {a_token}"},
            )
            assert hist_a.status_code == 200
            ha = hist_a.json()
            assert ha["stats"]["total_quizzes"] == 1
            assert ha["stats"]["average_score"] == 100.0
            assert ha["stats"]["total_doubts"] == 1
            assert ha["stats"]["streak_days"] >= 1
            assert "Topic Master" in ha["stats"]["badges"]
            assert len(ha["attempts"]) == 1
            assert len(ha["doubts"]) == 1
            assert [e["activity_type"] for e in ha["timeline"]] == [
                "doubt_asked",
                "quiz_submitted",
            ]

            hist_b = client.get(
                "/students/me/history",
                headers={"Authorization": f"Bearer {b_token}"},
            )
            assert hist_b.status_code == 200
            hb = hist_b.json()
            assert hb["stats"]["total_quizzes"] == 1
            assert hb["stats"]["average_score"] == 0.0
            assert hb["stats"]["total_doubts"] == 0

            # Student A cannot inspect Student B's history
            cross_view = client.get(
                f"/students/{b_id}/history",
                headers={"Authorization": f"Bearer {a_token}"},
            )
            assert cross_view.status_code == 403

            # 7. Lesson Updater can view all students' history overview and drill down
            overview_resp = client.get(
                "/students/history",
                headers={"Authorization": f"Bearer {upd_token}"},
            )
            assert overview_resp.status_code == 200
            by_username = {row["username"]: row for row in overview_resp.json()}
            assert by_username[student_a_username]["average_score"] == 100.0
            assert by_username[student_b_username]["average_score"] == 0.0

            drill_a = client.get(
                f"/students/{a_id}/history",
                headers={"Authorization": f"Bearer {upd_token}"},
            )
            assert drill_a.status_code == 200
            assert drill_a.json()["student"]["username"] == student_a_username
    finally:
        database.open_pool()
        try:
            if created_lesson_id is not None:
                database.delete_lesson(created_lesson_id)
            for uid in created_user_ids:
                database.delete_user(uid)
        finally:
            database.close_pool()
