import pytest

from docworker import ingestion


def test_sniff_detects_by_content_not_extension(tmp_path, invoice_pdf):
    renamed = tmp_path / "looks_like.csv"
    renamed.write_bytes(open(invoice_pdf, "rb").read())
    assert ingestion.sniff_type(str(renamed)) == "pdf"


def test_digital_pdf_text_extraction(invoice_pdf):
    ex = ingestion.process_file(invoice_pdf)
    assert ex.kind == "pdf" and ex.page_count == 1
    assert ex.pages[0].method == "digital"
    assert "INV-1001" in ex.full_text


def test_multipage_pdf_progress_callback(tmp_path):
    from conftest import make_pdf

    p = make_pdf(tmp_path / "big.pdf", pages=120)
    calls = []
    ex = ingestion.process_file(str(p), lambda d, t: calls.append((d, t)))
    assert ex.page_count == 120
    assert calls and calls[-1] == (120, 120)


def test_scanned_pdf_falls_back_to_ocr(tmp_path, invoice_png):
    import pymupdf

    d = pymupdf.open()
    pg = d.new_page(width=900, height=500)
    pg.insert_image(pg.rect, filename=invoice_png)
    path = tmp_path / "scan.pdf"
    d.save(path)
    ex = ingestion.process_file(str(path))
    assert ex.pages[0].method == "ocr"
    assert "1001" in ex.full_text


def test_image_ocr(invoice_png):
    ex = ingestion.process_file(invoice_png)
    assert ex.kind == "image" and ex.pages[0].method == "ocr"
    assert "INV-1001" in ex.full_text.replace(" ", "") or "1001" in ex.full_text


def test_multipage_tiff(tmp_path, invoice_png):
    from PIL import Image

    a = Image.open(invoice_png).convert("RGB")
    path = tmp_path / "multi.tiff"
    a.save(path, save_all=True, append_images=[a.copy()])
    ex = ingestion.process_file(str(path))
    assert ex.page_count == 2


def test_poor_quality_image_does_not_crash_and_warns(tmp_path):
    from PIL import Image

    Image.new("RGB", (60, 40), "white").save(tmp_path / "blank.png")
    ex = ingestion.process_file(str(tmp_path / "blank.png"))
    assert any("no text" in w or "low OCR" in w for w in ex.warnings)


def test_csv_parsing_with_semicolons(tmp_path):
    f = tmp_path / "a.csv"
    f.write_text("Invoice Number;Total\nINV-1;10.50\n", encoding="utf-8")
    ex = ingestion.process_file(str(f))
    assert ex.kind == "csv" and ex.tables[0].rows[1] == ["INV-1", "10.50"]


def test_xlsx_multiple_sheets(tmp_path):
    import pandas as pd

    f = tmp_path / "m.xlsx"
    with pd.ExcelWriter(f) as w:
        pd.DataFrame({"Invoice Number": ["A"], "Total": [1]}).to_excel(w, sheet_name="S1", index=False)
        pd.DataFrame({"Invoice Number": ["B"], "Total": [2]}).to_excel(w, sheet_name="S2", index=False)
    ex = ingestion.process_file(str(f))
    assert [t.name for t in ex.tables] == ["S1", "S2"]


# ------------------------------------------------------------ failure scenarios
def test_truncated_pdf_is_corrupt(tmp_path, invoice_pdf):
    p = tmp_path / "t.pdf"
    p.write_bytes(open(invoice_pdf, "rb").read()[:120])
    with pytest.raises(ingestion.CorruptFileError):
        ingestion.process_file(str(p))


def test_empty_file(tmp_path):
    p = tmp_path / "e.csv"
    p.write_bytes(b"")
    with pytest.raises(ingestion.CorruptFileError):
        ingestion.process_file(str(p))


def test_garbage_png(tmp_path):
    p = tmp_path / "g.png"
    p.write_bytes(b"\x89PNG\r\n\x1a\n" + b"\x01" * 50)
    with pytest.raises(ingestion.CorruptFileError):
        ingestion.process_file(str(p))


def test_corrupt_xlsx(tmp_path):
    p = tmp_path / "c.xlsx"
    p.write_bytes(b"PK\x03\x04junk" * 20)
    with pytest.raises(ingestion.CorruptFileError):
        ingestion.process_file(str(p))


def test_unsupported_type(tmp_path):
    p = tmp_path / "x.exe"
    p.write_bytes(b"MZ\x00\x00")
    with pytest.raises(ingestion.UnsupportedFileError):
        ingestion.process_file(str(p))
