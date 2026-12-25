"""Task 1 - Document processing: PDF (digital + scanned), images, XLSX/XLS/CSV."""
from __future__ import annotations

import csv
import io
import threading
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Iterator, Optional

from . import config


class CorruptFileError(Exception):
    """File is unreadable / not a valid document."""


class UnsupportedFileError(Exception):
    pass


@dataclass
class Page:
    no: int
    text: str
    method: str  # digital | ocr | sheet
    confidence: Optional[float] = None


@dataclass
class Table:
    name: str
    rows: list  # list[list[str]]


@dataclass
class Extracted:
    kind: str  # pdf | image | xlsx | xls | csv
    pages: list = field(default_factory=list)
    tables: list = field(default_factory=list)
    warnings: list = field(default_factory=list)

    @property
    def page_count(self) -> int:
        return len(self.pages)

    @property
    def full_text(self) -> str:
        return "\n".join(p.text for p in self.pages)


# ----------------------------------------------------------------- detection
def sniff_type(path: str) -> str:
    """Detect type from magic bytes (never trust the extension alone)."""
    p = Path(path)
    with open(p, "rb") as f:
        head = f.read(4096)
    if not head:
        raise CorruptFileError("File is empty")
    if head.startswith(b"%PDF"):
        return "pdf"
    if head.startswith(b"\xff\xd8\xff"):
        return "image"
    if head.startswith(b"\x89PNG"):
        return "image"
    if head[:4] in (b"II*\x00", b"MM\x00*"):
        return "image"
    if head.startswith(b"PK\x03\x04"):
        import zipfile

        try:
            with zipfile.ZipFile(p) as z:
                if any(n.startswith("xl/") for n in z.namelist()):
                    return "xlsx"
        except zipfile.BadZipFile as e:
            raise CorruptFileError(f"Corrupted zip/xlsx: {e}")
        raise UnsupportedFileError("ZIP archive is not an Excel workbook")
    if head.startswith(b"\xd0\xcf\x11\xe0"):
        return "xls"
    if p.suffix.lower() in (".csv", ".txt", ".tsv"):
        if b"\x00" in head:
            raise CorruptFileError("Binary data in CSV file")
        return "csv"
    raise UnsupportedFileError(f"Unsupported file type: {p.suffix or 'unknown'}")


# ----------------------------------------------------------------------- OCR
_ocr_lock = threading.Lock()
_ocr_engine = None


def _get_ocr():
    global _ocr_engine
    with _ocr_lock:
        if _ocr_engine is None:
            from rapidocr_onnxruntime import RapidOCR

            _ocr_engine = RapidOCR()
        return _ocr_engine


def preprocess_image(img):
    """Improve poor-quality images before OCR: grayscale, contrast, upscale."""
    from PIL import ImageOps, ImageFilter

    img = img.convert("L")
    img = ImageOps.autocontrast(img, cutoff=1)
    if min(img.size) < 1000:
        scale = 1000 / min(img.size)
        img = img.resize((int(img.width * scale), int(img.height * scale)))
    img = img.filter(ImageFilter.MedianFilter(3))
    return img


def ocr_image(img) -> tuple[str, float]:
    """Run OCR, rebuild reading order into lines. Returns (text, mean confidence)."""
    import numpy as np

    arr = np.array(preprocess_image(img).convert("RGB"))
    engine = _get_ocr()
    with _ocr_lock:  # onnx session is not guaranteed thread-safe
        result, _ = engine(arr)
    if not result:
        return "", 0.0
    items = []
    for box, text, conf in result:
        ys = [pt[1] for pt in box]
        xs = [pt[0] for pt in box]
        items.append((sum(ys) / 4, min(xs), max(ys) - min(ys), text, float(conf)))
    items.sort(key=lambda t: (t[0], t[1]))
    lines: list = []
    for cy, x, h, text, conf in items:
        if lines and abs(lines[-1]["cy"] - cy) < max(h, 8) * 0.6:
            lines[-1]["parts"].append((x, text))
        else:
            lines.append({"cy": cy, "parts": [(x, text)]})
    out = []
    for ln in lines:
        ln["parts"].sort()
        out.append("  ".join(t for _, t in ln["parts"]))
    return "\n".join(out), sum(i[4] for i in items) / len(items)


# ----------------------------------------------------------------------- PDF
def process_pdf(path: str, progress: Optional[Callable[[int, int], None]] = None) -> Extracted:
    """Stream pages (works for ~1000 pages): digital text first, OCR fallback per page."""
    import pymupdf as fitz

    try:
        doc = fitz.open(path)
    except Exception as e:
        raise CorruptFileError(f"Cannot open PDF: {e}")
    if doc.needs_pass:
        raise CorruptFileError("PDF is password protected")
    n = doc.page_count
    if n == 0:
        raise CorruptFileError("PDF has no pages")

    out = Extracted(kind="pdf")
    pages: dict = {}
    pending_ocr: list = []
    done = 0

    def do_ocr(idx: int):
        import pymupdf as _f
        from PIL import Image

        # each thread opens its own handle: fitz documents are not thread-safe
        d = _f.open(path)
        try:
            pix = d[idx].get_pixmap(dpi=config.OCR_DPI)
            img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
        finally:
            d.close()
        return idx, ocr_image(img)

    for i in range(n):
        try:
            text = doc[i].get_text("text") or ""
        except Exception as e:
            out.warnings.append(f"page {i + 1}: text extraction failed ({e})")
            text = ""
        if len(text.strip()) >= config.MIN_PAGE_TEXT_CHARS:
            pages[i] = Page(i + 1, text, "digital", 1.0)
            done += 1
            if progress and (done % 10 == 0 or done == n):
                progress(done, n)
        else:
            pending_ocr.append(i)
    doc.close()

    if pending_ocr:
        with ThreadPoolExecutor(max_workers=config.OCR_THREADS) as ex:
            for idx, (text, conf) in ex.map(do_ocr, pending_ocr):
                pages[idx] = Page(idx + 1, text, "ocr", conf)
                if conf < config.LOW_OCR_CONFIDENCE:
                    out.warnings.append(f"page {idx + 1}: low OCR confidence {conf:.2f}")
                if not text.strip():
                    out.warnings.append(f"page {idx + 1}: no text recognised")
                done += 1
                if progress and (done % 5 == 0 or done == n):
                    progress(done, n)
    out.pages = [pages[i] for i in sorted(pages)]
    return out


# --------------------------------------------------------------------- image
def process_image(path: str, progress=None) -> Extracted:
    from PIL import Image, ImageSequence

    try:
        im = Image.open(path)
        im.load()
    except Exception as e:
        raise CorruptFileError(f"Cannot open image: {e}")
    out = Extracted(kind="image")
    frames = [f.copy() for f in ImageSequence.Iterator(im)]  # multi-page TIFF
    for i, fr in enumerate(frames):
        text, conf = ocr_image(fr)
        out.pages.append(Page(i + 1, text, "ocr", conf))
        if conf < config.LOW_OCR_CONFIDENCE:
            out.warnings.append(f"page {i + 1}: low OCR confidence {conf:.2f}")
        if not text.strip():
            out.warnings.append(f"page {i + 1}: no text recognised")
        if progress:
            progress(i + 1, len(frames))
    return out


# --------------------------------------------------------------- spreadsheet
def _cell(v) -> str:
    import pandas as pd

    if v is None or (isinstance(v, float) and v != v) or v is pd.NaT:
        return ""
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    if hasattr(v, "strftime"):
        return v.strftime("%Y-%m-%d")
    return str(v).strip()


def _table_to_text(name: str, rows: list) -> str:
    lines = [f"[Sheet: {name}]"]
    for r in rows:
        if any(c for c in r):
            lines.append(" | ".join(r))
    return "\n".join(lines)


def process_spreadsheet(path: str, kind: str, progress=None) -> Extracted:
    import pandas as pd

    out = Extracted(kind=kind)
    try:
        if kind == "csv":
            raw = Path(path).read_bytes()
            try:
                import chardet

                enc = (chardet.detect(raw[:100000])["encoding"] or "utf-8")
            except Exception:
                enc = "utf-8"
            text = raw.decode(enc, errors="replace")
            try:
                dialect = csv.Sniffer().sniff(text[:5000], delimiters=",;\t|")
            except csv.Error:
                dialect = csv.excel
            rows = [[c.strip() for c in r] for r in csv.reader(io.StringIO(text), dialect)]
            sheets = {"csv": rows}
        else:
            engine = "openpyxl" if kind == "xlsx" else "xlrd"
            frames = pd.read_excel(path, sheet_name=None, header=None, engine=engine, dtype=object)
            sheets = {n: [[_cell(v) for v in row] for row in df.itertuples(index=False)] for n, df in frames.items()}
    except (CorruptFileError, UnsupportedFileError):
        raise
    except Exception as e:
        raise CorruptFileError(f"Cannot parse spreadsheet: {e}")

    for i, (name, rows) in enumerate(sheets.items(), 1):
        rows = [r for r in rows if any(c for c in r)]
        if not rows:
            out.warnings.append(f"sheet '{name}' is empty")
            continue
        out.tables.append(Table(name, rows))
        out.pages.append(Page(i, _table_to_text(name, rows), "sheet", 1.0))
        if progress:
            progress(i, len(sheets))
    if not out.pages:
        raise CorruptFileError("Spreadsheet contains no data")
    return out


# ---------------------------------------------------------------- dispatcher
def process_file(path: str, progress=None) -> Extracted:
    kind = sniff_type(path)
    if kind == "pdf":
        return process_pdf(path, progress)
    if kind == "image":
        return process_image(path, progress)
    return process_spreadsheet(path, kind, progress)
