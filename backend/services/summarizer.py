"""Lesson summarization service with fast single-pass, parallel chunk merge, and DB caching."""

from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
import json
from typing import Any

import config
import database
from models.schemas import SummaryLLMOutput
from services.llm import ask_json

LENGTH_WORD_LIMITS: dict[str, int] = {
    "short": 120,
    "detailed": 300,
}

# Gemini Flash handles large inputs in a single request much faster than N+1 serial calls.
FAST_SINGLE_PASS_CHARS = 18000
PARALLEL_CHUNK_WORKERS = 4


class LessonNotFoundError(LookupError):
    """Raised when the requested lesson ID does not exist in PostgreSQL."""


@lru_cache(maxsize=1)
def _load_prompt_template() -> str:
    """Load the summarizer prompt template from backend/prompts/summarizer.txt."""
    prompt_path = config.PROMPTS_DIR / "summarizer.txt"
    return prompt_path.read_text(encoding="utf-8")


def _limit_words(text: str, max_words: int) -> str:
    """Truncate text cleanly at max_words if it exceeds the target word budget."""
    words = text.split()
    if len(words) <= max_words:
        return text.strip()
    return " ".join(words[:max_words]).rstrip(",;:") + "."


def _normalize_summary_payload(
    raw: dict[str, Any],
    max_words: int,
) -> dict[str, Any]:
    """Enforce word, key term, and main point constraints on validated output."""
    return {
        "summary": _limit_words(str(raw["summary"]), max_words),
        "key_terms": [str(term).strip() for term in raw["key_terms"] if str(term).strip()][:8],
        "main_points": [str(pt).strip() for pt in raw["main_points"]][:5],
    }


def _build_prompt(task_instruction: str, length: str, max_words: int, content: str) -> str:
    """Render the summarizer prompt template with task-specific parameters."""
    template = _load_prompt_template()
    return template.format(
        task_instruction=task_instruction,
        length=length,
        max_words=max_words,
        content=content,
    )


def _summarize_single_chunk(index: int, total: int, chunk: str) -> dict[str, Any]:
    """Summarize one chunk of a very large lesson."""
    chunk_prompt = _build_prompt(
        task_instruction=(
            f"Summarize part {index} of {total} of a longer lesson "
            "without leaving out key concepts."
        ),
        length="detailed",
        max_words=LENGTH_WORD_LIMITS["detailed"],
        content=chunk,
    )
    chunk_raw = ask_json(chunk_prompt, schema=SummaryLLMOutput)
    return _normalize_summary_payload(chunk_raw, LENGTH_WORD_LIMITS["detailed"])


def summarize_chunks(chunks: list[str], length: str = "short") -> dict[str, Any]:
    """Summarize lesson chunks in one fast pass (or parallel chunk merge for huge lessons)."""
    if length not in LENGTH_WORD_LIMITS:
        raise ValueError("length must be 'short' or 'detailed'.")
    if not chunks:
        raise ValueError("Lesson has no content chunks to summarize.")

    target_words = LENGTH_WORD_LIMITS[length]
    combined = "\n\n".join(chunks).strip()

    if len(chunks) == 1 or len(combined) <= FAST_SINGLE_PASS_CHARS:
        prompt = _build_prompt(
            task_instruction="Summarize this lesson clearly for a school student.",
            length=length,
            max_words=target_words,
            content=combined,
        )
        raw = ask_json(prompt, schema=SummaryLLMOutput)
        return _normalize_summary_payload(raw, target_words)

    # Only very large multi-chunk lessons (>18k chars) use map-reduce, executed in parallel.
    total = len(chunks)
    with ThreadPoolExecutor(max_workers=min(PARALLEL_CHUNK_WORKERS, total)) as executor:
        futures = [
            executor.submit(_summarize_single_chunk, idx, total, chunk)
            for idx, chunk in enumerate(chunks, start=1)
        ]
        chunk_summaries = [future.result() for future in futures]

    merged_input = json.dumps(chunk_summaries)
    merge_prompt = _build_prompt(
        task_instruction=(
            "Merge these section summaries from one lesson into a single, "
            "unified summary with no repetition."
        ),
        length=length,
        max_words=target_words,
        content=merged_input,
    )
    merged_raw = ask_json(merge_prompt, schema=SummaryLLMOutput)
    return _normalize_summary_payload(merged_raw, target_words)


def get_or_create_summary(lesson_id: int, length: str = "short") -> dict[str, Any]:
    """Return a cached summary from PostgreSQL or generate, cache, and return a new one."""
    if length not in LENGTH_WORD_LIMITS:
        raise ValueError("length must be 'short' or 'detailed'.")

    lesson = database.get_lesson(lesson_id)
    if lesson is None:
        raise LessonNotFoundError(f"Lesson {lesson_id} not found.")

    cached = database.get_summary(lesson_id, length)
    if cached is not None:
        return {
            "lesson_id": lesson_id,
            "length": length,
            "cached": True,
            **cached,
        }

    generated = summarize_chunks(lesson["chunks"], length=length)
    database.save_summary(lesson_id, length, generated)
    return {
        "lesson_id": lesson_id,
        "length": length,
        "cached": False,
        **generated,
    }
