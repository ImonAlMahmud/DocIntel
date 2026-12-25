from decimal import Decimal
import pytest

from docworker import config, extraction as ex
from conftest import INVOICE_TEXT


def test_parse_number_formats():
    assert ex.parse_number("1,234.56") == Decimal("1234.56")
    assert ex.parse_number("1.234,56") == Decimal("1234.56")
    assert ex.parse_number("$ 99.00") == Decimal("99.00")
    assert ex.parse_number("(12.00)") == Decimal("-12.00")
    assert ex.parse_number("abc") is None and ex.parse_number("") is None


def test_parse_date_formats():
    assert ex.parse_date("15/03/2025") == "2025-03-15"
    assert ex.parse_date("15 Mar 2025") == "2025-03-15"
    assert ex.parse_date("March 15, 2025") == "2025-03-15"
    assert ex.parse_date("garbage") is None


def test_no_llm_key_raises_without_fallback(monkeypatch):
    monkeypatch.setattr(config, "LLM_PROVIDER", "")
    monkeypatch.setattr(config, "GROQ_API_KEY", "")
    monkeypatch.setattr(config, "CF_API_TOKEN", "")
    monkeypatch.setattr(config, "GEMINI_API_KEY", "")
    with pytest.raises(ex.ExtractionError):
        ex.extract_invoice(INVOICE_TEXT)


def test_llm_failure_propagates_without_fallback(monkeypatch):
    monkeypatch.setattr(ex, "llm_extract", lambda t: (_ for _ in ()).throw(TimeoutError("boom")))
    with pytest.raises(TimeoutError):
        ex.extract_invoice(INVOICE_TEXT)


def test_llm_extraction_all_fields_grounded(monkeypatch):
    mocked = {
        "invoice_number": "INV-1001", "invoice_date": "2025-03-15",
        "supplier_name": "ACME Industrial Supplies Ltd", "customer_name": "Zenith Retail Group",
        "subtotal": 90.0, "tax": 9.0, "total": 99.0, "currency": "USD",
        "line_items": [
            {"description": "Wireless Mouse", "quantity": 2, "unit_price": 25.0, "amount": 50.0},
            {"description": "USB-C Cable", "quantity": 4, "unit_price": 10.0, "amount": 40.0},
        ],
        "confidence": {"invoice_number": 0.99, "total": 0.98},
    }
    monkeypatch.setattr(ex, "llm_extract", lambda t: (mocked, "groq:llama-3.3-70b-versatile"))
    r = ex.extract_invoice(INVOICE_TEXT)
    assert r["extraction_method"] == "groq:llama-3.3-70b-versatile"
    assert r["invoice_number"] == "INV-1001" and r["total"] == 99.0 and r["currency"] == "USD"
    assert len(r["line_items"]) == 2 and r["line_items"][0]["amount"] == 50.0


def test_missing_information_is_null_not_invented():
    out = ex.finalize({}, "Thank you for your business.", "groq:test")
    assert out["invoice_number"] is None and out["total"] is None and out["currency"] is None
    assert out["confidence"]["total"] == 0.0


def test_grounding_discards_hallucinated_values():
    """Simulates an LLM inventing values that are not in the document."""
    fake_llm = {"invoice_number": "INV-9999", "supplier_name": "Totally Made Up Inc", "total": 12345.67, "currency": "EUR",
                "invoice_date": "2024-01-01", "line_items": [{"description": "x", "quantity": 1, "unit_price": 5, "amount": 777.0}]}
    out = ex.finalize(fake_llm, INVOICE_TEXT, "groq:test")
    assert out["invoice_number"] is None and out["supplier_name"] is None
    assert out["total"] is None and out["currency"] is None and out["invoice_date"] is None
    assert out["line_items"][0]["amount"] is None
    assert len(out["grounding_notes"]) >= 5


def test_segmentation_splits_multi_invoice_pdf():
    from docworker.ingestion import Page

    pages = [Page(1, "Invoice No: A-1\nx", "digital"), Page(2, "continued", "digital"), Page(3, "Invoice No: A-2\ny", "digital")]
    segs = ex.segment_pages(pages)
    assert [len(s) for s in segs] == [2, 1]


def test_tabular_spreadsheet_grouping():
    from docworker.ingestion import Table

    t = Table("S", [["Invoice Number", "Supplier", "Description", "Quantity", "Unit Price", "Amount", "Total"],
                    ["I1", "Acme", "Pen", "2", "5", "10", "10"], ["I1", "Acme", "Ink", "1", "5", "5", "15"], ["I2", "Beta", "Cup", "1", "3", "3", "3"]])
    out = ex.extract_from_table(t)
    assert [i["invoice_number"] for i in out] == ["I1", "I2"] and len(out[0]["line_items"]) == 2
