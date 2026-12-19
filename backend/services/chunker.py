"""Text cleaning and paragraph-boundary chunking utilities for lessons."""

import re

_LONE_PAGE_NUM_RE = re.compile(
    r"^\s*(?:page\s*)?\d+\s*(?:(?:/|of)\s*\d+)?\s*$|^\s*-\s*\d+\s*-\s*$",
    re.IGNORECASE,
)


def clean_text(raw_text: str) -> str:
    """Normalize whitespace and strip lone page-number lines from lesson text."""
    normalized = raw_text.replace("\r\n", "\n").replace("\r", "\n")
    cleaned_lines: list[str] = []

    for line in normalized.split("\n"):
        if _LONE_PAGE_NUM_RE.match(line):
            continue
        collapsed_line = re.sub(r"[ \t]+", " ", line).strip()
        cleaned_lines.append(collapsed_line)

    joined = "\n".join(cleaned_lines)
    joined = re.sub(r"\n{3,}", "\n\n", joined)
    return joined.strip()


def _split_long_paragraph(paragraph: str, max_chars: int) -> list[str]:
    """Split a single oversized paragraph at sentence or word boundaries."""
    sentences = re.split(r"(?<=[.!?])\s+", paragraph)
    parts: list[str] = []
    current = ""

    for sentence in sentences:
        if len(sentence) > max_chars:
            if current:
                parts.append(current)
                current = ""
            words = sentence.split(" ")
            for word in words:
                candidate = f"{current} {word}".strip() if current else word
                if len(candidate) <= max_chars:
                    current = candidate
                else:
                    if current:
                        parts.append(current)
                    current = word
            continue

        candidate = f"{current} {sentence}".strip() if current else sentence
        if len(candidate) <= max_chars:
            current = candidate
        else:
            if current:
                parts.append(current)
            current = sentence

    if current:
        parts.append(current)
    return parts


def chunk_text(text: str, max_chars: int = 3000) -> list[str]:
    """Clean text and split it into ~max_chars chunks at paragraph boundaries."""
    cleaned = clean_text(text)
    if not cleaned:
        return []

    paragraphs = [p.strip() for p in re.split(r"\n{2,}", cleaned) if p.strip()]
    chunks: list[str] = []
    current = ""

    for paragraph in paragraphs:
        if len(paragraph) > max_chars:
            if current:
                chunks.append(current)
                current = ""
            chunks.extend(_split_long_paragraph(paragraph, max_chars))
            continue

        candidate = f"{current}\n\n{paragraph}" if current else paragraph
        if len(candidate) <= max_chars:
            current = candidate
        else:
            chunks.append(current)
            current = paragraph

    if current:
        chunks.append(current)

    return chunks
