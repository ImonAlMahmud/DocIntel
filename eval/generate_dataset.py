"""Generates a synthetic LABELED invoice dataset (ground truth in labels.json) for tests + evaluation.

Covers: digital PDFs (3 layouts), scanned PDFs, PNG/JPG/TIFF (noisy/rotated), XLSX (multi-sheet, multi-invoice),
CSV, a 40-page multi-invoice PDF, invoices with injected arithmetic errors, duplicates, and corrupted files.
"""
import io
import json
import random
import sys
from datetime import date, timedelta
from pathlib import Path

import pymupdf as fitz
from PIL import Image, ImageFilter
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

OUT = Path(__file__).parent / "dataset"
random.seed(7)

SUPPLIERS = ["Acme Industrial Supplies Ltd", "Bright Future Trading", "Delta Office Solutions", "Nordic Tech Components",
             "Green Valley Foods Co", "Skyline Logistics Inc", "Pioneer Printing House", "Orion Electronics Pvt Ltd"]
CUSTOMERS = ["Zenith Retail Group", "Horizon Healthcare", "Lotus Consulting", "Metro Builders Ltd", "Apex Solutions", "Sunrise Bakery"]
ITEMS = ["A4 Copy Paper (box)", "Wireless Mouse", "LED Monitor 24in", "Ink Cartridge Black", "Office Chair", "USB-C Cable 2m",
         "Network Switch 8-port", "Whiteboard Markers", "Laptop Stand", "Packaging Tape", "Standing Desk", "Webcam HD"]
CURS = [("USD", "$"), ("EUR", "€"), ("GBP", "£"), ("BDT", "BDT")]


def money(v, sym, style):
    s = f"{v:,.2f}"
    return f"{sym}{s}" if sym in "$€£" else s


def make_invoice(i, currency=None, n_items=None, error=None):
    cur, sym = currency or random.choice(CURS)
    n = n_items or random.randint(2, 6)
    items = []
    for d in random.sample(ITEMS, min(n, len(ITEMS))):
        q = random.randint(1, 20)
        u = round(random.uniform(3, 400), 2)
        items.append({"description": d, "quantity": float(q), "unit_price": u, "amount": round(q * u, 2)})
    sub = round(sum(x["amount"] for x in items), 2)
    tax = round(sub * random.choice([0.05, 0.075, 0.10, 0.15]), 2)
    total = round(sub + tax, 2)
    inv = {"invoice_number": f"INV-{2025}{i:04d}", "invoice_date": (date(2025, 1, 5) + timedelta(days=random.randint(0, 330))).isoformat(),
           "supplier_name": random.choice(SUPPLIERS), "customer_name": random.choice(CUSTOMERS),
           "subtotal": sub, "tax": tax, "total": total, "currency": cur, "line_items": items, "_sym": sym}
    if error == "total":
        inv["total"] = round(total + random.choice([10, 25.5, 100]), 2)
    elif error == "subtotal":
        inv["subtotal"] = round(sub + random.choice([5, 17.25]), 2)
        inv["total"] = round(inv["subtotal"] + tax, 2)  # internally consistent total, but ≠ sum of lines
    elif error == "line":
        inv["line_items"][0]["amount"] = round(items[0]["amount"] + 12.5, 2)
    return inv


def fmt_date(iso, layout):
    d = date.fromisoformat(iso)
    return {0: d.strftime("%d/%m/%Y"), 1: d.strftime("%d %b %Y"), 2: d.strftime("%B %d, %Y")}[layout % 3]


def draw_pdf(inv, layout, c, x0=0):
    """Draw one invoice page on canvas c in one of three layouts."""
    W, H = A4
    s = inv["_sym"]
    cur = inv["currency"]
    m = lambda v: money(v, s, layout)
    L = layout % 3
    if L == 0:
        c.setFont("Helvetica-Bold", 20); c.drawString(50, H - 60, "INVOICE")
        c.setFont("Helvetica", 11)
        c.drawString(50, H - 90, f"Invoice No: {inv['invoice_number']}")
        c.drawString(50, H - 105, f"Date: {fmt_date(inv['invoice_date'], L)}")
        c.drawString(50, H - 120, f"Currency: {cur}")
        c.drawString(300, H - 90, f"From: {inv['supplier_name']}")
        c.drawString(300, H - 105, f"Bill To: {inv['customer_name']}")
        y = H - 170
        c.setFont("Helvetica-Bold", 10)
        for x, t in [(50, "Description"), (300, "Qty"), (370, "Unit Price"), (470, "Amount")]:
            c.drawString(x, y, t)
        c.setFont("Helvetica", 10)
        for it in inv["line_items"]:
            y -= 18
            c.drawString(50, y, it["description"]); c.drawString(300, y, f"{it['quantity']:.0f}")
            c.drawString(370, y, m(it["unit_price"])); c.drawString(470, y, m(it["amount"]))
        y -= 40
        for lab, v in [("Subtotal", inv["subtotal"]), ("Tax", inv["tax"]), ("Total", inv["total"])]:
            c.drawString(370, y, f"{lab}:"); c.drawString(470, y, m(v)); y -= 16
    elif L == 1:
        c.setFont("Helvetica-Bold", 18); c.drawString(50, H - 55, inv["supplier_name"])
        c.setFont("Helvetica", 10); c.drawString(50, H - 70, "123 Business Avenue, Commerce City")
        c.setFont("Helvetica-Bold", 14); c.drawString(50, H - 110, "TAX INVOICE")
        c.setFont("Helvetica", 11)
        c.drawString(50, H - 135, f"Invoice Number: {inv['invoice_number']}")
        c.drawString(50, H - 150, f"Invoice Date: {fmt_date(inv['invoice_date'], L)}")
        c.drawString(50, H - 165, f"Client: {inv['customer_name']}")
        y = H - 210
        for x, t in [(50, "Item"), (300, "Quantity"), (380, "Rate"), (470, "Line Total")]:
            c.drawString(x, y, t)
        for it in inv["line_items"]:
            y -= 18
            c.drawString(50, y, it["description"]); c.drawString(300, y, f"{it['quantity']:.0f}")
            c.drawString(380, y, m(it["unit_price"])); c.drawString(470, y, m(it["amount"]))
        y -= 40
        for lab, v in [("Subtotal", inv["subtotal"]), ("VAT", inv["tax"]), ("Grand Total", inv["total"])]:
            c.drawString(340, y, lab); c.drawString(470, y, f"{cur} {v:,.2f}"); y -= 16
    else:
        c.setFont("Helvetica-Bold", 16); c.drawString(50, H - 60, f"Invoice # {inv['invoice_number']}")
        c.setFont("Helvetica", 11)
        c.drawString(50, H - 85, f"Date: {fmt_date(inv['invoice_date'], L)}")
        c.drawString(50, H - 105, f"Vendor: {inv['supplier_name']}")
        c.drawString(50, H - 120, f"Customer: {inv['customer_name']}")
        y = H - 170
        for it in inv["line_items"]:
            c.drawString(50, y, it["description"]); c.drawString(300, y, f"{it['quantity']:.0f}")
            c.drawString(360, y, m(it["unit_price"])); c.drawString(460, y, m(it["amount"])); y -= 18
        y -= 30
        for lab, v in [("Sub-total", inv["subtotal"]), ("Sales Tax", inv["tax"]), ("Total Due", inv["total"])]:
            c.drawString(340, y, f"{lab}:"); c.drawString(460, y, m(v)); y -= 16


def write_pdf(path, invs, layout):
    c = canvas.Canvas(str(path), pagesize=A4)
    for inv in invs:
        draw_pdf(inv, layout, c)
        c.showPage()
        # layout 2 prints no currency code; for symbol-less currencies (BDT) it is not on the page,
        # so the ground truth must be null (a system must not invent it).
        if layout % 3 == 2 and inv["_sym"] not in "$€£":
            inv["currency"] = None
    c.save()


def degrade(img, level):
    """level: 'clean' | 'noisy' | 'poor'"""
    if level == "clean":
        return img
    angle = random.uniform(-1.5, 1.5) if level == "noisy" else random.uniform(-3, 3)
    img = img.rotate(angle, expand=True, fillcolor="white")
    img = img.filter(ImageFilter.GaussianBlur(0.6 if level == "noisy" else 1.1))
    if level == "poor":
        img = img.resize((int(img.width * 0.6), int(img.height * 0.6)))
    px = img.load()
    for _ in range(img.width * img.height // (60 if level == "noisy" else 25)):
        x, y = random.randrange(img.width), random.randrange(img.height)
        v = random.randint(120, 255)
        px[x, y] = (v, v, v)
    return img


def render_png(pdf_path, dpi=150):
    d = fitz.open(pdf_path)
    pix = d[0].get_pixmap(dpi=dpi)
    img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
    d.close()
    return img


def main():
    import shutil

    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)
    labels = {}
    counter = [0]

    def nxt():
        counter[0] += 1
        return counter[0]

    def add(name, invs, kind, **meta):
        labels[name] = {"kind": kind, "expected_failure": meta.pop("expected_failure", False),
                        "invoices": [{k: v for k, v in i.items() if not k.startswith("_")} for i in invs], **meta}

    tmp = OUT / "_tmp.pdf"
    # 1) digital PDFs, 3 layouts
    for k in range(12):
        inv = make_invoice(nxt()); name = f"digital_{k:02d}.pdf"
        write_pdf(OUT / name, [inv], k); add(name, [inv], "pdf_digital")
    # 2) scanned PDFs + images (clean/noisy/poor)
    levels = ["clean", "clean", "noisy", "noisy", "poor"]
    for k in range(10):
        inv = make_invoice(nxt()); lvl = levels[k % 5]
        write_pdf(tmp, [inv], k)
        img = degrade(render_png(tmp), lvl)
        ext = ["png", "jpg", "tiff", "pdf", "png"][k % 5]
        name = f"scan_{lvl}_{k:02d}.{ext}"
        if ext == "pdf":  # image-only PDF (no text layer)
            buf = io.BytesIO(); img.save(buf, "JPEG", quality=85)
            d = fitz.open(); p = d.new_page(width=img.width, height=img.height); p.insert_image(p.rect, stream=buf.getvalue())
            d.save(OUT / name); d.close()
        elif ext == "jpg":
            img.save(OUT / name, quality=80)
        else:
            img.save(OUT / name)
        add(name, [inv], f"scan_{lvl}")
    # 3) XLSX: multi-sheet, multi-invoice (tabular)
    import pandas as pd

    def table_rows(invs):
        rows = []
        for inv in invs:
            for it in inv["line_items"]:
                rows.append({"Invoice Number": inv["invoice_number"], "Invoice Date": inv["invoice_date"], "Supplier": inv["supplier_name"],
                             "Customer": inv["customer_name"], "Currency": inv["currency"], "Description": it["description"],
                             "Quantity": it["quantity"], "Unit Price": it["unit_price"], "Amount": it["amount"],
                             "Subtotal": inv["subtotal"], "Tax": inv["tax"], "Total": inv["total"]})
        return pd.DataFrame(rows)

    for k in range(4):
        invs = [make_invoice(nxt()) for _ in range(3)]
        name = f"sheet_{k:02d}.xlsx"
        with pd.ExcelWriter(OUT / name) as w:
            table_rows(invs[:2]).to_excel(w, sheet_name="Q1", index=False)
            table_rows(invs[2:]).to_excel(w, sheet_name="Q2", index=False)
        add(name, invs, "xlsx")
    for k in range(3):
        invs = [make_invoice(nxt()) for _ in range(4)]
        name = f"sheet_{k:02d}.csv"
        table_rows(invs).to_csv(OUT / name, index=False); add(name, invs, "csv")
    # 4) validation-error invoices (arithmetic mistakes are PRINTED on the document)
    for k, err in enumerate(["total", "subtotal", "line", "total"]):
        inv = make_invoice(nxt(), error=err); name = f"error_{err}_{k}.pdf"
        write_pdf(OUT / name, [inv], k); add(name, [inv], "pdf_error", expect_issue=True)
    # 5) duplicate invoice (same invoice number+supplier, different file)
    base = make_invoice(nxt()); write_pdf(OUT / "dup_a.pdf", [base], 0); write_pdf(OUT / "dup_b.pdf", [base], 1)
    add("dup_a.pdf", [base], "pdf_digital"); add("dup_b.pdf", [base], "pdf_duplicate", expect_issue=True)
    # 6) cross-verification pair: PDF vs Excel with one differing total
    inv = make_invoice(nxt()); write_pdf(OUT / "xv_invoice.pdf", [inv], 0)
    inv2 = json.loads(json.dumps(inv)); inv2["total"] = round(inv["total"] + 50, 2)
    table_rows([inv2]).to_excel(OUT / "xv_ledger.xlsx", index=False)
    add("xv_invoice.pdf", [inv], "xv_pdf"); add("xv_ledger.xlsx", [inv2], "xv_xlsx", expect_issue=True)
    # 7) large multi-invoice PDF (scale test)
    big = [make_invoice(nxt()) for _ in range(int(sys.argv[1]) if len(sys.argv) > 1 else 40)]
    write_pdf(OUT / "large_multi.pdf", big, 0); add("large_multi.pdf", big, "pdf_large")
    # 8) corrupted / unsupported files
    (OUT / "corrupt_truncated.pdf").write_bytes((OUT / "digital_00.pdf").read_bytes()[:300])
    (OUT / "corrupt_garbage.png").write_bytes(b"\x89PNG\r\n\x1a\n" + bytes(random.getrandbits(8) for _ in range(200)))
    (OUT / "corrupt_empty.csv").write_bytes(b"")
    (OUT / "corrupt_bad.xlsx").write_bytes(b"PK\x03\x04" + b"not really a workbook" * 10)
    (OUT / "unsupported.docx.exe").write_bytes(b"MZ" + b"\x00" * 100)
    for n in ["corrupt_truncated.pdf", "corrupt_garbage.png", "corrupt_empty.csv", "corrupt_bad.xlsx", "unsupported.docx.exe"]:
        labels[n] = {"kind": "corrupt", "expected_failure": True, "invoices": []}
    tmp.unlink(missing_ok=True)
    (OUT / "labels.json").write_text(json.dumps(labels, indent=1))
    print(f"generated {len(labels)} files in {OUT}")


if __name__ == "__main__":
    main()
