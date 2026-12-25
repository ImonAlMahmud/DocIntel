from docworker import validation as v


def codes(issues):
    return {i["code"] for i in issues}


def test_clean_invoice_has_no_errors(good_invoice):
    issues = v.validate_invoice(good_invoice)
    assert not v.needs_review(issues)


def test_missing_required_fields_flagged(good_invoice):
    good_invoice["invoice_number"] = None
    good_invoice["total"] = None
    issues = v.validate_invoice(good_invoice)
    assert "MISSING_FIELD" in codes(issues) and v.needs_review(issues)


def test_subtotal_vs_line_items_mismatch(good_invoice):
    good_invoice["subtotal"] = 100.0
    good_invoice["total"] = 109.0
    assert "SUBTOTAL_MISMATCH" in codes(v.validate_invoice(good_invoice))


def test_total_mismatch(good_invoice):
    good_invoice["total"] = 120.0
    assert "TOTAL_MISMATCH" in codes(v.validate_invoice(good_invoice))


def test_line_item_arithmetic(good_invoice):
    good_invoice["line_items"][0]["amount"] = 55.0
    assert "LINE_MISMATCH" in codes(v.validate_invoice(good_invoice))


def test_negative_and_bad_numbers(good_invoice):
    good_invoice["tax"] = -9.0
    good_invoice["line_items"][1]["quantity"] = 0
    c = codes(v.validate_invoice(good_invoice))
    assert "NEGATIVE_AMOUNT" in c and "BAD_NUMBER" in c


def test_rounding_tolerance(good_invoice):
    good_invoice["total"] = 99.01
    assert "TOTAL_MISMATCH" not in codes(v.validate_invoice(good_invoice))


def test_duplicate_detection(good_invoice):
    issues = v.validate_invoice(good_invoice, find_duplicate=lambda inv: "doc-123")
    assert "DUPLICATE_INVOICE" in codes(issues) and v.needs_review(issues)


def test_unknown_currency_and_implausible_date(good_invoice):
    good_invoice["currency"] = "ZZZ"
    good_invoice["invoice_date"] = "1850-01-01"
    c = codes(v.validate_invoice(good_invoice))
    assert {"UNKNOWN_CURRENCY", "IMPLAUSIBLE_DATE"} <= c


def test_reconcile_pdf_vs_excel():
    a = [{"invoice_number": "X1", "total": 100.0, "supplier_name": "A"}, {"invoice_number": "X2", "total": 5.0}]
    b = [{"invoice_number": "x1", "total": 150.0, "supplier_name": "A"}, {"invoice_number": "X3", "total": 1.0}]
    res = {r["invoice_number"]: r for r in v.reconcile(a, b)}
    assert res["X1"]["status"] == "mismatch" and res["X1"]["differences"][0]["field"] == "total"
    assert res["X2"]["status"] == "missing_in_b" and res["X3"]["status"] == "missing_in_a"
