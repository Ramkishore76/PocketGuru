"""Lesson summarization service with fast single-pass, stanza-wise detailed mode, and DB caching."""

from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
import json
import re
from typing import Any

import config
import database
from models.schemas import SummaryLLMOutput
from services.llm import ask_json

LENGTH_WORD_LIMITS: dict[str, int] = {
    "short": 120,
    "detailed": 360,
}

# Gemini Flash has a 1M-token context window, so sending the whole lesson in 1 pass
# avoids 20+ parallel calls, 429 rate limits, and 60s serverless timeouts.
FAST_SINGLE_PASS_CHARS = 150000
PARALLEL_CHUNK_WORKERS = 4
MAX_MEGA_CHUNKS = 4

DETAILED_FORMAT_RULES = (
    '- Format "summary" strictly as TOPIC STANZAS separated by a single blank line (\\n\\n).\n'
    '- Write 3 to 5 topics covering the whole lesson.\n'
    '- Each stanza MUST have:\n'
    '  * First line: a short topic title ending with a colon (e.g., "TCP and UDP Protocols:")\n'
    '  * Next EXACTLY 4 short, clear lines (separated by single newline \\n, one simple fact/sentence per line, no bullet symbols).'
)

SHORT_FORMAT_RULES = (
    '- Format "summary" as one concise, friendly paragraph (no headings or bullet points).'
)


class LessonNotFoundError(LookupError):
    """Raised when the requested lesson ID does not exist in PostgreSQL."""


@lru_cache(maxsize=1)
def _load_prompt_template() -> str:
    """Load the summarizer prompt template from backend/prompts/summarizer.txt."""
    prompt_path = config.PROMPTS_DIR / "summarizer.txt"
    return prompt_path.read_text(encoding="utf-8")


def _limit_words(text: str, max_words: int) -> str:
    """Truncate text at max_words while preserving stanza newlines and formatting."""
    cleaned = str(text or "").replace("\r\n", "\n").replace("\r", "\n").strip()
    total_words = len(cleaned.split())
    if total_words <= max_words:
        return cleaned

    remaining = max_words
    out_lines: list[str] = []
    for raw_line in cleaned.split("\n"):
        line = raw_line.strip()
        if not line:
            if out_lines and out_lines[-1] != "":
                out_lines.append("")
            continue
        words = line.split()
        if remaining <= 0:
            break
        if len(words) <= remaining:
            out_lines.append(line)
            remaining -= len(words)
        else:
            truncated = " ".join(words[:remaining]).rstrip(",;:") + "."
            out_lines.append(truncated)
            remaining = 0
            break

    while out_lines and out_lines[-1] == "":
        out_lines.pop()
    return "\n".join(out_lines)


def _normalize_stanzas(text: str) -> str:
    """Clean excessive blank lines and bullet prefixes inside stanza-wise summaries."""
    cleaned = str(text or "").replace("\r\n", "\n").replace("\r", "\n").strip()
    blocks = re.split(r"\n\s*\n", cleaned)
    normalized_blocks: list[str] = []
    for block in blocks:
        lines = []
        for raw_line in block.split("\n"):
            line = re.sub(r"^\s*[-*•]+\s*", "", raw_line).strip()
            if line:
                lines.append(line)
        if lines:
            normalized_blocks.append("\n".join(lines))
    return "\n\n".join(normalized_blocks)


def _is_stanza_formatted(text: str) -> bool:
    """Return True if a detailed summary already uses multi-line topic stanzas."""
    if not text:
        return False
    return "\n\n" in text and text.count("\n") >= 4


def _normalize_summary_payload(
    raw: dict[str, Any],
    max_words: int,
    length: str = "short",
) -> dict[str, Any]:
    """Enforce word, key term, main point, and stanza formatting constraints."""
    raw_summary = str(raw["summary"])
    if length == "detailed":
        raw_summary = _normalize_stanzas(raw_summary)
    return {
        "summary": _limit_words(raw_summary, max_words),
        "key_terms": [str(term).strip() for term in raw["key_terms"] if str(term).strip()][:8],
        "main_points": [str(pt).strip() for pt in raw["main_points"]][:5],
    }


def _build_prompt(task_instruction: str, length: str, max_words: int, content: str) -> str:
    """Render the summarizer prompt template with task-specific parameters."""
    template = _load_prompt_template()
    format_rules = DETAILED_FORMAT_RULES if length == "detailed" else SHORT_FORMAT_RULES
    return template.format(
        task_instruction=task_instruction,
        length=length,
        max_words=max_words,
        format_rules=format_rules,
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
    return _normalize_summary_payload(chunk_raw, LENGTH_WORD_LIMITS["detailed"], length="detailed")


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
        return _normalize_summary_payload(raw, target_words, length=length)

    # Only massive lessons (>150k chars) use map-reduce, grouped into at most 4 mega-chunks.
    chunk_size = max(1, (len(chunks) + MAX_MEGA_CHUNKS - 1) // MAX_MEGA_CHUNKS)
    mega_chunks = [
        "\n\n".join(chunks[i : i + chunk_size])
        for i in range(0, len(chunks), chunk_size)
    ]
    total = len(mega_chunks)
    with ThreadPoolExecutor(max_workers=min(PARALLEL_CHUNK_WORKERS, total)) as executor:
        futures = [
            executor.submit(_summarize_single_chunk, idx, total, chunk)
            for idx, chunk in enumerate(mega_chunks, start=1)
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
    return _normalize_summary_payload(merged_raw, target_words, length=length)


def get_or_create_summary(
    lesson_id: int,
    length: str = "short",
    force_refresh: bool = False,
) -> dict[str, Any]:
    """Return a cached summary (or regenerate if missing, forced, or legacy flat detailed format)."""
    if length not in LENGTH_WORD_LIMITS:
        raise ValueError("length must be 'short' or 'detailed'.")

    lesson = database.get_lesson(lesson_id)
    if lesson is None:
        raise LessonNotFoundError(f"Lesson {lesson_id} not found.")

    if not force_refresh:
        cached = database.get_summary(lesson_id, length)
        if cached is not None:
            # Automatically upgrade old single-paragraph detailed summaries to topic stanzas.
            if length != "detailed" or _is_stanza_formatted(str(cached.get("summary", ""))):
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
