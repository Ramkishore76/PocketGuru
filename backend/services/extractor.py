"""Text extraction service for PDFs (PyMuPDF or pypdf fallback), images (pytesseract), and text files."""

import io
from pathlib import Path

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
    """Extract text content from all pages of a PDF byte buffer via PyMuPDF or pypdf."""
    try:
        import pymupdf  # type: ignore[import-not-found]
    except ImportError:
        pymupdf = None

    if pymupdf is not None:
        try:
            doc = pymupdf.open(stream=data, filetype="pdf")
        except Exception as exc:
            raise ExtractionError(f"Could not open PDF file: {exc}") from exc

        try:
            pages = [page.get_text("text") for page in doc]
        finally:
            doc.close()

        return "\n\n".join(page for page in pages if page and page.strip())

    try:
        from pypdf import PdfReader  # type: ignore[import-not-found]
    except ImportError as exc:
        raise ExtractionError(
            "PDF extraction library is not installed on this server."
        ) from exc

    try:
        reader = PdfReader(io.BytesIO(data))
        pages = [(page.extract_text() or "") for page in reader.pages]
    except Exception as exc:
        raise ExtractionError(f"Could not open PDF file: {exc}") from exc

    return "\n\n".join(page for page in pages if page and page.strip())


def extract_from_image(data: bytes) -> str:
    """Extract text from an image byte buffer using Pillow and pytesseract OCR."""
    try:
        from PIL import Image, UnidentifiedImageError
        import pytesseract
    except ImportError as exc:
        raise ExtractionError(
            "Tesseract OCR is not installed in this deployment environment. "
            "Please upload a PDF or paste text instead."
        ) from exc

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


def extract_text(filename: str, data: bytes) -> tuple[str, str]:
    """Dispatch extraction by file extension and return (raw_text, source_type)."""
    if not data:
        raise ExtractionError("Uploaded file is empty.")

    ext = Path(filename or "").suffix.lower()
    if ext in PDF_EXTENSIONS:
        text = extract_from_pdf(data)
        return text, "pdf"
    if ext in IMAGE_EXTENSIONS:
        text = extract_from_image(data)
        return text, "image"
    if ext in TEXT_EXTENSIONS:
        text = _decode_text_bytes(data)
        return text, "text"

    raise ExtractionError(
        f"Unsupported file type '{ext or 'unknown'}'. Upload a PDF, PNG/JPG image, or TXT file."
    )
