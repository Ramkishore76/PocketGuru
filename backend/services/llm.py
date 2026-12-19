"""Unified Gemini LLM client wrapper returning validated JSON dictionaries."""

import json
import re
from typing import Any, TypeVar

from google import genai
from google.genai import types
from pydantic import BaseModel, ValidationError

import config

SchemaT = TypeVar("SchemaT", bound=BaseModel)


class LLMError(RuntimeError):
    """Raised when Gemini API calls or JSON validation fail after retrying."""


def _strip_code_fences(raw_text: str) -> str:
    """Remove surrounding markdown JSON code fences if present."""
    text = raw_text.strip()
    fence_match = re.match(r"^```(?:json)?\s*(.*?)\s*```$", text, re.DOTALL | re.IGNORECASE)
    if fence_match:
        return fence_match.group(1).strip()
    return text


def _parse_and_validate(
    raw_text: str,
    schema: type[SchemaT] | None = None,
) -> dict[str, Any]:
    """Parse JSON text into a dictionary and optionally validate against a Pydantic model."""
    cleaned = _strip_code_fences(raw_text)
    data = json.loads(cleaned)
    if not isinstance(data, dict):
        raise ValueError("Expected a JSON object at the top level.")
    if schema is not None:
        validated = schema.model_validate(data)
        return validated.model_dump()
    return data


def ask_json(
    prompt: str,
    schema: type[SchemaT] | None = None,
    model: str | None = None,
) -> dict[str, Any]:
    """Send a prompt to Gemini expecting a JSON object, retrying once on invalid JSON."""
    if not prompt or not prompt.strip():
        raise ValueError("Prompt must not be empty.")

    try:
        api_key = config.get_gemini_api_key()
    except ValueError as exc:
        raise LLMError(str(exc)) from exc

    client = genai.Client(api_key=api_key)
    model_name = model or config.GEMINI_MODEL
    last_error: Exception | None = None
    current_prompt = prompt

    for attempt in range(2):
        try:
            response = client.models.generate_content(
                model=model_name,
                contents=current_prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json"
                ),
            )
            raw_text = getattr(response, "text", None) or ""
            return _parse_and_validate(raw_text, schema=schema)
        except (json.JSONDecodeError, ValidationError, ValueError) as exc:
            last_error = exc
            if attempt == 0:
                current_prompt = (
                    f"{prompt}\n\n"
                    "IMPORTANT: Your previous response was not valid JSON "
                    f"({exc}). Return ONLY a valid JSON object with no extra text."
                )
        except Exception as exc:
            raise LLMError(f"Gemini API request failed: {exc}") from exc

    raise LLMError(f"Invalid JSON returned by Gemini after retry: {last_error}")
