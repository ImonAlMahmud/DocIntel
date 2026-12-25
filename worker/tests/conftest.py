"""Shared fixtures: tiny documents generated on the fly (no dependency on the big dataset)."""
import io
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

INVOICE_TEXT = """ACME Industrial Supplies Ltd
INVOICE
Invoice No: INV-1001
Date: 15/03/2025
Currency: USD
From: ACME Industrial Supplies Ltd
Bill To: Zenith Retail Group
Description Qty Unit Price Amount
Wireless Mouse 2 25.00 50.00
USB-C Cable 4 10.00 40.00
Subtotal: 90.00
Tax: 9.00
Total: 99.00
"""


def make_pdf(path, text=INVOICE_TEXT, pages=1):
    import pymupdf

    d = pymupdf.open()
    for _ in range(pages):
        p = d.new_page()
        y = 60
        for line in text.splitlines():
            p.insert_text((50, y), line, fontsize=11)
            y += 16
    d.save(path)
    d.close()
    return path


def make_image(path, text=INVOICE_TEXT):
    from PIL import Image, ImageDraw, ImageFont

    img = Image.new("RGB", (900, 40 + 30 * len(text.splitlines())), "white")
    dr = ImageDraw.Draw(img)
    try:
        font = ImageFont.truetype("arial.ttf", 22)
    except Exception:
        font = ImageFont.load_default()
    for i, line in enumerate(text.splitlines()):
        dr.text((30, 20 + 30 * i), line, fill="black", font=font)
    img.save(path)
    return path


@pytest.fixture
def invoice_pdf(tmp_path):
    return str(make_pdf(tmp_path / "inv.pdf"))


@pytest.fixture
def invoice_png(tmp_path):
    return str(make_image(tmp_path / "inv.png"))


@pytest.fixture
def good_invoice():
    return {"invoice_number": "INV-1", "invoice_date": "2025-03-15", "supplier_name": "ACME", "customer_name": "Zenith",
            "subtotal": 90.0, "tax": 9.0, "total": 99.0, "currency": "USD", "confidence": {},
            "line_items": [{"description": "A", "quantity": 2.0, "unit_price": 25.0, "amount": 50.0},
                           {"description": "B", "quantity": 4.0, "unit_price": 10.0, "amount": 40.0}]}
