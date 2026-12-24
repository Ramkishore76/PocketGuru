"""Router for separate Student and Lesson Updater registration, login, and sessions."""

from fastapi import APIRouter, Depends, Header, HTTPException

from models.schemas import (
    AuthResponse,
    LoginRequest,
    RegisterRequest,
    UserPublic,
)
from services.auth import (
    AuthConflictError,
    InvalidCredentialsError,
    RoleMismatchError,
    _extract_bearer_token,
    get_current_user,
    login_user,
    logout_token,
    register_user,
)

router = APIRouter(prefix="/auth", tags=["Auth"])


@router.post("/register", response_model=AuthResponse)
def register(payload: RegisterRequest) -> AuthResponse:
    """Register a new Student or Lesson Updater account."""
    try:
        result = register_user(
            username=payload.username,
            full_name=payload.full_name,
            password=payload.password,
            role=payload.role,
        )
    except AuthConflictError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return AuthResponse(**result)


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest) -> AuthResponse:
    """Authenticate a user on either the Student or Lesson Updater login page."""
    try:
        result = login_user(
            username=payload.username,
            password=payload.password,
            role=payload.role,
        )
    except InvalidCredentialsError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    except RoleMismatchError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    return AuthResponse(**result)


@router.get("/me", response_model=UserPublic)
def me(user: dict = Depends(get_current_user)) -> UserPublic:
    """Return the currently authenticated user profile."""
    return UserPublic(**user)


@router.post("/logout")
def logout(authorization: str | None = Header(default=None)) -> dict[str, str]:
    """Invalidate the current session token."""
    token = _extract_bearer_token(authorization)
    if token:
        logout_token(token)
    return {"status": "logged_out"}
