"""Task 3 - Validation rules + cross-document verification."""
from __future__ import annotations

import re
from typing import Callable, Optional

from . import config

REQUIRED = ["invoice_number", "invoice_date", "supplier_name", "total"]
CURRENCIES = {"USD", "EUR", "GBP", "BDT", "INR", "JPY", "CAD", "AUD", "SGD", "AED", "CHF", "CNY"}


def _close(a: float, b: float, tol: float = None) -> bool:
    tol = config.TOLERANCE if tol is None else tol
    return abs(a - b) <= tol + 1e-9


def validate_invoice(inv: dict, find_duplicate: Optional[Callable[[dict], Optional[str]]] = None) -> list:
    """Returns list of issues: {code, severity, field, message}. Any 'error' => manual review."""
    issues = []
    doc_type = (inv.get("document_type") or "invoice").lower()

    def add(code, sev, field, msg):
        issues.append({"code": code, "severity": sev, "field": field, "message": msg})

    if doc_type == "invoice":
        for f in REQUIRED:
            if inv.get(f) in (None, ""):
                add("MISSING_FIELD", "error", f, f"Required field '{f}' is missing")
        for f in ["customer_name", "currency"]:
            if inv.get(f) in (None, ""):
                add("MISSING_FIELD", "warning", f, f"Field '{f}' is missing")
        if not inv.get("line_items"):
            add("NO_LINE_ITEMS", "warning", "line_items", "No line items were extracted")
    elif doc_type == "receipt":
        for f in ["supplier_name", "total"]:
            if inv.get(f) in (None, ""):
                add("MISSING_FIELD", "error", f, f"Required field '{f}' is missing")
        if not inv.get("line_items"):
            add("NO_LINE_ITEMS", "warning", "line_items", "No line items were extracted")
    else:
        # Non-invoice documents (payroll, ledger, general spreadsheets, other): don't require invoice-only fields
        if inv.get("total") is None and not inv.get("line_items"):
            add("NO_DATA", "warning", "total", "No totals or line items were extracted")

    for f in ["subtotal", "tax", "total"]:
        v = inv.get(f)
        if v is not None and v < 0:
            add("NEGATIVE_AMOUNT", "error", f, f"{f} is negative ({v})")
    if inv.get("currency") and inv["currency"] not in CURRENCIES:
        add("UNKNOWN_CURRENCY", "warning", "currency", f"Unrecognised currency code '{inv['currency']}'")
    if inv.get("invoice_date") and re.match(r"\d{4}", inv["invoice_date"]):
        y = int(inv["invoice_date"][:4])
        if y < 1990 or y > 2100:
            add("IMPLAUSIBLE_DATE", "warning", "invoice_date", f"Date {inv['invoice_date']} looks implausible")

    items = inv.get("line_items") or []
    for i, it in enumerate(items, 1):
        q, u, a = it.get("quantity"), it.get("unit_price"), it.get("amount")
        if a is None and (q is None or u is None):
            add("LINE_ITEM_INCOMPLETE", "warning", f"line_items[{i}]", f"Line {i}: amount cannot be determined")
        if q is not None and q <= 0:
            add("BAD_NUMBER", "error", f"line_items[{i}].quantity", f"Line {i}: quantity {q} is not positive")
        if q is not None and u is not None and a is not None and not _close(q * u, a, max(config.TOLERANCE, abs(a) * 0.001)):
            add("LINE_MISMATCH", "error", f"line_items[{i}]", f"Line {i}: qty×price = {q * u:.2f} but amount = {a:.2f}")

    amounts = [it["amount"] for it in items if it.get("amount") is not None]
    st, tax, tot = inv.get("subtotal"), inv.get("tax"), inv.get("total")
    if doc_type in ("invoice", "receipt"):
        if st is not None and amounts and len(amounts) == len(items) and not _close(sum(amounts), st):
            add("SUBTOTAL_MISMATCH", "error", "subtotal", f"Sum of line items {sum(amounts):.2f} ≠ subtotal {st:.2f}")
        if st is not None and tax is not None and tot is not None and not _close(st + tax, tot):
            add("TOTAL_MISMATCH", "error", "total", f"subtotal {st:.2f} + tax {tax:.2f} = {st + tax:.2f} ≠ total {tot:.2f}")
        elif st is None and tax is None and tot is not None and amounts and len(amounts) == len(items) and not _close(sum(amounts), tot):
            add("TOTAL_MISMATCH", "error", "total", f"Sum of line items {sum(amounts):.2f} ≠ total {tot:.2f}")
        if tot is not None and st is not None and tax is None and not _close(st, tot):
            add("TOTAL_MISMATCH", "warning", "total", f"subtotal {st:.2f} ≠ total {tot:.2f} and no tax was extracted")

    low = [f for f, c in (inv.get("confidence") or {}).items() if inv.get(f) is not None and c < 0.5]
    if low:
        add("LOW_CONFIDENCE", "warning", ",".join(low), f"Low confidence on: {', '.join(low)}")

    if find_duplicate:
        dup = find_duplicate(inv)
        if dup:
            add("DUPLICATE_INVOICE", "error", "invoice_number", f"Duplicate of existing document {dup}")
    return issues


def needs_review(issues: list, warnings: list = None) -> bool:
    return any(i["severity"] == "error" for i in issues)


def reconcile(a_list: list, b_list: list) -> list:
    """Cross-verify two sets of invoices (PDF↔PDF, PDF↔Excel) matched on invoice number."""
    bmap = {str(i["invoice_number"]).strip().lower(): i for i in b_list if i.get("invoice_number")}
    out = []
    for a in a_list:
        key = str(a.get("invoice_number") or "").strip().lower()
        b = bmap.pop(key, None) if key else None
        if b is None:
            out.append({"invoice_number": a.get("invoice_number"), "status": "missing_in_b", "differences": []})
            continue
        diffs = []
        for f in ["total", "subtotal", "tax"]:
            x, y = a.get(f), b.get(f)
            if x is not None and y is not None and not _close(x, y):
                diffs.append({"field": f, "a": x, "b": y})
        for f in ["supplier_name", "customer_name", "currency", "invoice_date"]:
            x, y = a.get(f), b.get(f)
            if x and y and str(x).strip().lower() != str(y).strip().lower():
                diffs.append({"field": f, "a": x, "b": y})
        out.append({"invoice_number": a.get("invoice_number"), "status": "mismatch" if diffs else "match", "differences": diffs})
    for b in bmap.values():
        out.append({"invoice_number": b.get("invoice_number"), "status": "missing_in_a", "differences": []})
    return out
