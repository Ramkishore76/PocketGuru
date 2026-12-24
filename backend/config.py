"""Application configuration loaded from environment variables and .env files."""

from pathlib import Path
import os
from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BACKEND_DIR.parent

# Load .env from project root first, then allow backend/.env to override if present.
load_dotenv(PROJECT_ROOT / ".env")
load_dotenv(BACKEND_DIR / ".env", override=True)

GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "").strip()
GEMINI_MODEL: str = os.getenv("GEMINI_MODEL", "gemini-3.1-flash-lite").strip()
DATABASE_URL: str = os.getenv("DATABASE_URL", "").strip()
SCHEMA_PATH: Path = BACKEND_DIR / "schema.sql"
PROMPTS_DIR: Path = BACKEND_DIR / "prompts"


def get_gemini_api_key() -> str:
    """Return the configured Gemini API key or raise ValueError if missing."""
    key = os.getenv("GEMINI_API_KEY", GEMINI_API_KEY).strip()
    if not key or key == "your_key_here":
        raise ValueError(
            "GEMINI_API_KEY is not configured. Set a valid key in .env."
        )
    return key


def get_database_url() -> str:
    """Return the configured PostgreSQL DATABASE_URL or raise ValueError if missing."""
    url = os.getenv("DATABASE_URL", DATABASE_URL).strip()
    if not url or "your_password_here" in url or "[YOUR-DATABASE-PASSWORD]" in url:
        raise ValueError(
            "DATABASE_URL is not configured. Set a valid PostgreSQL connection string in .env."
        )
    return url
