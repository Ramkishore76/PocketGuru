"""Text extraction service for PDFs (PyMuPDF), images (pytesseract), and text files."""

import io
from pathlib import Path

import pymupdf
from PIL import Image, UnidentifiedImageError
import pytesseract

IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg"}
TEXT_EXTENSIONS = {".txt", ".md"}
PDF_EXTENSIONS = {".pdf"}


class ExtractionError(ValueError):
    """Raised when a lesson file is unsupported, empty, or unreadable."""


def _decode_text_bytes(data: bytes) -> str:
    """Decode raw text bytes using UTF-8 with Latin-1 fallback."""
    for encoding in ("utf-8-sig", "utf-8", "latin-1"):
        try:
            return data.decode(encoding)
        except UnicodeDecodeError:
            continue
    raise ExtractionError("Could not decode text file encoding.")


def extract_from_pdf(data: bytes) -> str:
    """Extract text content from all pages of a PDF byte buffer via PyMuPDF."""
    try:
        doc = pymupdf.open(stream=data, filetype="pdf")
    except Exception as exc:
        raise ExtractionError(f"Could not open PDF file: {exc}") from exc

    try:
        pages = [page.get_text("text") for page in doc]
    finally:
        doc.close()

    return "\n\n".join(page for page in pages if page and page.strip())


def extract_from_image(data: bytes) -> str:
    """Extract text from an image byte buffer using Pillow and pytesseract OCR."""
    try:
        with Image.open(io.BytesIO(data)) as image:
            rgb_image = image.convert("RGB")
            text = pytesseract.image_to_string(rgb_image)
    except UnidentifiedImageError as exc:
        raise ExtractionError("Uploaded image file is invalid or corrupted.") from exc
    except pytesseract.TesseractNotFoundError as exc:
        raise ExtractionError(
            "Tesseract OCR binary is not installed or not found on PATH."
        ) from exc
    except Exception as exc:
        raise ExtractionError(f"OCR text extraction failed: {exc}") from exc

    return text


def extract_text(filename: str | None, data: bytes) -> tuple[str, str]:
    """Extract text from a PDF, image, or text payload and return (text, source_type)."""
    if not data:
        raise ExtractionError("Uploaded file is empty.")

    ext = Path(filename or "pasted.txt").suffix.lower()

    if ext in PDF_EXTENSIONS:
        return extract_from_pdf(data), "pdf"
    if ext in IMAGE_EXTENSIONS:
        return extract_from_image(data), "image"
    if ext in TEXT_EXTENSIONS or not ext:
        return _decode_text_bytes(data), "text"

    raise ExtractionError(
        f"Unsupported file type '{ext}'. Upload a PDF, PNG/JPG image, or TXT file."
    )
