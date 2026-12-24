"""Unified Gemini LLM client wrapper returning validated JSON dictionaries."""

from functools import lru_cache
import json
import re
import time
from typing import Any, TypeVar

from google import genai
from google.genai import types
from pydantic import BaseModel, ValidationError

import config

SchemaT = TypeVar("SchemaT", bound=BaseModel)

FALLBACK_MODELS: tuple[str, ...] = (
    "gemini-3.1-flash-lite",
    "gemini-3.5-flash-lite",
    "gemini-3.5-flash",
    "gemini-3.6-flash",
)


@lru_cache(maxsize=4)
def _get_client(api_key: str) -> genai.Client:
    """Reuse a cached Gemini client per API key to avoid cold init overhead."""
    return genai.Client(api_key=api_key)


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


def _is_transient_or_model_error(exc: Exception) -> bool:
    """Return True if an exception is a temporary 503/429 spike or 404 model issue."""
    msg = str(exc).upper()
    return any(
        token in msg
        for token in ("503", "UNAVAILABLE", "429", "RESOURCE_EXHAUSTED", "404", "NOT_FOUND")
    )


def _candidate_models(primary_model: str, explicit_model: bool) -> list[str]:
    """Build ordered list of candidate models starting with primary_model."""
    if explicit_model:
        return [primary_model]
    candidates = [primary_model]
    for fallback in FALLBACK_MODELS:
        if fallback not in candidates:
            candidates.append(fallback)
    return candidates


def _generate_content_with_fallback(
    client: genai.Client,
    models_to_try: list[str],
    prompt: str,
) -> str:
    """Call Gemini generate_content with backoff and fallback models on 503/429/404."""
    last_error: Exception | None = None

    for model_idx, candidate_model in enumerate(models_to_try):
        for retry_idx in range(2):
            try:
                response = client.models.generate_content(
                    model=candidate_model,
                    contents=prompt,
                    config=types.GenerateContentConfig(
                        response_mime_type="application/json"
                    ),
                )
                return getattr(response, "text", None) or ""
            except Exception as exc:
                last_error = exc
                if not _is_transient_or_model_error(exc):
                    raise LLMError(f"Gemini API request failed: {exc}") from exc
                if retry_idx == 0 and "404" not in str(exc):
                    time.sleep(1.0)
                    continue
                break
        if model_idx + 1 < len(models_to_try):
            continue

    raise LLMError(
        "The AI tutor is temporarily busy due to high demand. "
        f"Please try again in a few seconds. ({last_error})"
    )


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

    client = _get_client(api_key)
    primary_model = model or config.GEMINI_MODEL
    models_to_try = _candidate_models(primary_model, explicit_model=model is not None)
    last_error: Exception | None = None
    current_prompt = prompt

    for attempt in range(2):
        raw_text = _generate_content_with_fallback(client, models_to_try, current_prompt)
        try:
            return _parse_and_validate(raw_text, schema=schema)
        except (json.JSONDecodeError, ValidationError, ValueError) as exc:
            last_error = exc
            if attempt == 0:
                current_prompt = (
                    f"{prompt}\n\n"
                    "IMPORTANT: Your previous response was not valid JSON "
                    f"({exc}). Return ONLY a valid JSON object with no extra text."
                )

    raise LLMError(f"Invalid JSON returned by Gemini after retry: {last_error}")
