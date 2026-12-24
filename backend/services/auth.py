"""Authentication, role enforcement, and per-student history service."""

import hashlib
import hmac
import secrets
from typing import Any

from fastapi import Depends, Header, HTTPException

import database
from services.encourager import compute_badges


class AuthConflictError(ValueError):
    """Raised when registering a username that already exists."""


class InvalidCredentialsError(ValueError):
    """Raised when username or password is invalid."""


class RoleMismatchError(PermissionError):
    """Raised when a user logs into the wrong role-specific login page."""


class StudentNotFoundError(LookupError):
    """Raised when the requested student ID does not exist."""


def hash_password(password: str) -> str:
    """Hash a password using PBKDF2-HMAC-SHA256 with a random 16-byte salt."""
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt.encode("utf-8"),
        200_000,
    ).hex()
    return f"{salt}${digest}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a plaintext password against a stored PBKDF2-HMAC-SHA256 hash."""
    if "$" not in stored_hash:
        return False
    salt, expected_digest = stored_hash.split("$", 1)
    candidate_digest = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt.encode("utf-8"),
        200_000,
    ).hex()
    return hmac.compare_digest(candidate_digest, expected_digest)


def register_user(
    username: str,
    full_name: str,
    password: str,
    role: str,
) -> dict[str, Any]:
    """Register a student or lesson updater account and create an active session."""
    if role not in ("updater", "student"):
        raise ValueError("role must be 'updater' or 'student'.")

    existing = database.get_user_by_username(username)
    if existing is not None:
        raise AuthConflictError(f"Username '{username.strip().lower()}' is already taken.")

    user = database.create_user(
        username=username,
        full_name=full_name,
        role=role,
        password_hash=hash_password(password),
    )
    token = secrets.token_urlsafe(32)
    database.create_session(user_id=user["id"], token=token)
    return {"token": token, "user": user}


def login_user(username: str, password: str, role: str) -> dict[str, Any]:
    """Authenticate a user for a specific role login page and issue a session token."""
    user_record = database.get_user_by_username(username)
    if user_record is None or not verify_password(password, user_record["password_hash"]):
        raise InvalidCredentialsError("Invalid username or password.")

    if user_record["role"] != role:
        if role == "updater":
            raise RoleMismatchError(
                "This login is for Lesson Updaters only. Please use the Student Login."
            )
        raise RoleMismatchError(
            "This login is for Students only. Please use the Lesson Updater Login."
        )

    token = secrets.token_urlsafe(32)
    database.create_session(user_id=user_record["id"], token=token)
    public_user = {
        "id": user_record["id"],
        "username": user_record["username"],
        "full_name": user_record["full_name"],
        "role": user_record["role"],
        "created_at": user_record["created_at"],
    }
    return {"token": token, "user": public_user}


def logout_token(token: str) -> None:
    """Revoke an active session token."""
    database.delete_session(token)


def _extract_bearer_token(authorization: str | None) -> str | None:
    """Extract the Bearer token from an Authorization header if provided."""
    if not authorization:
        return None
    parts = authorization.strip().split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer" or not parts[1].strip():
        raise HTTPException(status_code=401, detail="Invalid Authorization header.")
    return parts[1].strip()


def get_optional_user(
    authorization: str | None = Header(default=None),
) -> dict[str, Any] | None:
    """Return the authenticated user if a Bearer token is provided, else None."""
    token = _extract_bearer_token(authorization)
    if token is None:
        return None
    user = database.get_user_by_token(token)
    if user is None:
        raise HTTPException(status_code=401, detail="Session expired or invalid token.")
    return user


def get_current_user(
    authorization: str | None = Header(default=None),
) -> dict[str, Any]:
    """Require and return the authenticated user from the Bearer token."""
    token = _extract_bearer_token(authorization)
    if token is None:
        raise HTTPException(status_code=401, detail="Authentication required.")
    user = database.get_user_by_token(token)
    if user is None:
        raise HTTPException(status_code=401, detail="Session expired or invalid token.")
    return user


def require_updater(
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Ensure the authenticated user has the Lesson Updater role."""
    if user["role"] != "updater":
        raise HTTPException(
            status_code=403,
            detail="Only Lesson Updaters can access this resource.",
        )
    return user


def require_student(
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Ensure the authenticated user has the Student role."""
    if user["role"] != "student":
        raise HTTPException(
            status_code=403,
            detail="Only Students can access this resource.",
        )
    return user


def build_student_history(student_id: int) -> dict[str, Any]:
    """Assemble full learning history, stats, streak, and badges for a student."""
    raw = database.get_student_history(student_id)
    if raw is None:
        raise StudentNotFoundError(f"Student {student_id} not found.")

    attempts = raw["attempts"]
    streak_days = raw["streak_days"]
    badges = compute_badges(attempts, streak_days=streak_days)

    return {
        "student": raw["student"],
        "stats": {
            "total_quizzes": len(attempts),
            "average_score": raw["average_score"],
            "total_doubts": len(raw["doubts"]),
            "streak_days": streak_days,
            "badges": badges,
        },
        "attempts": attempts,
        "doubts": raw["doubts"],
        "timeline": raw["timeline"],
    }
