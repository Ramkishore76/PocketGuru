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
GEMINI_MODEL: str = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip()
DATABASE_PATH: Path = Path(
    os.getenv("DATABASE_PATH", str(BACKEND_DIR / "pocketguru.db"))
)
PROMPTS_DIR: Path = BACKEND_DIR / "prompts"


def get_gemini_api_key() -> str:
    """Return the configured Gemini API key or raise ValueError if missing."""
    key = os.getenv("GEMINI_API_KEY", GEMINI_API_KEY).strip()
    if not key or key == "your_key_here":
        raise ValueError(
            "GEMINI_API_KEY is not configured. Set a valid key in .env."
        )
    return key
