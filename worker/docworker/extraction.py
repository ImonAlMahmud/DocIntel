"""Task 2 - AI Information extraction (Groq / Cloudflare Workers AI / Gemini) with anti-hallucination grounding."""
from __future__ import annotations

import json
import re
from datetime import datetime
from decimal import Decimal, InvalidOperation
from typing import Optional

import httpx
from dateutil import parser as dateparser

from . import config

FIELDS = ["invoice_number", "invoice_date", "supplier_name", "customer_name",
          "subtotal", "tax", "total", "currency"]
NUM_FIELDS = {"subtotal", "tax", "total"}

CURRENCY_SYMBOLS = {"$": "USD", "€": "EUR", "£": "GBP", "৳": "BDT", "₹": "INR", "¥": "JPY", "Tk": "BDT"}
CURRENCY_CODES = {"USD", "EUR", "GBP", "BDT", "INR", "JPY", "CAD", "AUD", "SGD", "AED", "CHF", "CNY"}


class ExtractionError(Exception):
    """LLM extraction failed or no LLM provider is configured."""


# ------------------------------------------------------------------ parsing
def parse_number(s) -> Optional[Decimal]:
    """'1,234.56' / '1.234,56' / '$ 1 234,50' / '(12.00)' -> Decimal. None if not numeric."""
    if s is None:
        return None
    if isinstance(s, (int, float, Decimal)):
        return Decimal(str(s))
    t = str(s).strip()
    if not t:
        return None
    neg = t.startswith("(") and t.endswith(")") or t.startswith("-")
    t = re.sub(r"[^\d,.\s]", "", t).replace(" ", "")
    if not t or not re.search(r"\d", t):
        return None
    if "," in t and "." in t:
        if t.rfind(",") > t.rfind("."):
            t = t.replace(".", "").replace(",", ".")
        else:
            t = t.replace(",", "")
    elif "," in t:
        head, _, tail = t.rpartition(",")
        t = head.replace(",", "") + "." + tail if len(tail) in (1, 2) else t.replace(",", "")
    try:
        d = Decimal(t)
    except InvalidOperation:
        return None
    return -d if neg else d


def parse_date(s) -> Optional[str]:
    if not s:
        return None
    s = str(s).strip()
    try:
        if re.match(r"^\d{4}-\d{2}-\d{2}$", s):
            return datetime.strptime(s, "%Y-%m-%d").date().isoformat()
        return dateparser.parse(s, dayfirst=True, fuzzy=False).date().isoformat()
    except Exception:
        return None


# ----------------------------------------------------------------- LLM path
PROMPT = """You are a financial document information extraction engine.
Extract data ONLY from the document text below. Rules:
- Classify document_type as one of: "invoice", "receipt", "payroll", "ledger", "other".
- Never invent or guess values. If a field is absent or unclear, use null.
- Dates as ISO YYYY-MM-DD. Amounts as plain numbers (no currency symbols or thousand separators).
- currency is a 3-letter ISO code only if explicit in the text (symbol or code), else null.
- line_items: every item/row with description (e.g. item or person name), quantity (null if not a single qty), unit_price (null if not applicable), amount (use the row's line total / total amount / net payable if present).
- summary: a concise 1-sentence description of what this document is.
- confidence: 0..1 for each of invoice_number, invoice_date, supplier_name, customer_name, subtotal, tax, total, currency.
Return a single JSON object with keys: document_type, summary, invoice_number, invoice_date, supplier_name, customer_name, subtotal, tax, total, currency, line_items, confidence.

DOCUMENT TEXT:
"""


def active_provider() -> str:
    p = config.LLM_PROVIDER
    if p in ("groq", "cloudflare", "gemini"):
        return p
    if config.GROQ_API_KEY:
        return "groq"
    if config.CF_ACCOUNT_ID and config.CF_API_TOKEN:
        return "cloudflare"
    if config.GEMINI_API_KEY:
        return "gemini"
    raise ExtractionError("No LLM API key configured (set GROQ_API_KEY, CF_ACCOUNT_ID+CF_API_TOKEN, or GEMINI_API_KEY)")


def _extract_json(raw: str) -> dict:
    raw = raw.strip()
    if raw.startswith("```"):
        raw = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw, flags=re.S).strip()
    return json.loads(raw)


def _openai_compat(url: str, key: str, model: str, text: str, json_mode: bool = True) -> dict:
    import time

    payload: dict = {
        "model": model,
        "temperature": 0,
        "messages": [{"role": "user", "content": PROMPT + text[: config.MAX_LLM_CHARS]}],
    }
    if json_mode:
        payload["response_format"] = {"type": "json_object"}
    for attempt in range(5):
        r = httpx.post(url, headers={"Authorization": f"Bearer {key}"}, json=payload, timeout=60)
        if r.status_code == 429 and attempt < 4:
            wait = float(r.headers.get("retry-after") or (2 ** (attempt + 1)))
            time.sleep(min(wait, 20.0))
            continue
        r.raise_for_status()
        return _extract_json(r.json()["choices"][0]["message"]["content"])
    r.raise_for_status()
    return {}


def llm_extract(text: str) -> tuple[dict, str]:
    prov = active_provider()
    if prov == "groq":
        if not config.GROQ_API_KEY:
            raise ExtractionError("GROQ_API_KEY is not set")
        return _openai_compat("https://api.groq.com/openai/v1/chat/completions", config.GROQ_API_KEY, config.GROQ_MODEL, text), f"groq:{config.GROQ_MODEL}"
    if prov == "cloudflare":
        if not (config.CF_ACCOUNT_ID and config.CF_API_TOKEN):
            raise ExtractionError("CF_ACCOUNT_ID and CF_API_TOKEN must be set")
        url = f"https://api.cloudflare.com/client/v4/accounts/{config.CF_ACCOUNT_ID}/ai/v1/chat/completions"
        return _openai_compat(url, config.CF_API_TOKEN, config.CF_MODEL, text, json_mode=False), f"cloudflare:{config.CF_MODEL}"
    if not config.GEMINI_API_KEY:
        raise ExtractionError("GEMINI_API_KEY is not set")
    from google import genai
    from google.genai import types

    client = genai.Client(api_key=config.GEMINI_API_KEY)
    resp = client.models.generate_content(
        model=config.GEMINI_MODEL,
        contents=PROMPT + text[: config.MAX_LLM_CHARS],
        config=types.GenerateContentConfig(temperature=0, response_mime_type="application/json"),
    )
    return _extract_json(resp.text), f"gemini:{config.GEMINI_MODEL}"


# ------------------------------------------------------------- grounding
def _norm(s: str) -> str:
    return re.sub(r"[\s,]+", "", str(s)).lower()


def _num_in_text(n: Decimal, text: str) -> bool:
    """Is this number printed in the source (any common formatting)?"""
    forms = {f"{n:.2f}", f"{n:,.2f}", f"{n:.2f}".replace(".", ","), f"{n:.0f}", f"{n:,.0f}",
             f"{n:.2f}".rstrip("0").rstrip("."), f"{n:,.2f}".replace(",", " ")}
    compact = re.sub(r"[\s,]", "", text)
    return any(re.sub(r"[\s,]", "", f) in compact for f in forms)


def ground(result: dict, text: str) -> tuple[dict, list]:
    """Drop any value that cannot be found in the source text (anti-hallucination)."""
    notes = []
    ntext = _norm(text)
    for f in ["invoice_number", "supplier_name", "customer_name"]:
        v = result.get(f)
        if v is not None and _norm(v) not in ntext:
            notes.append(f"{f}: value '{v}' not found in source -> discarded")
            result[f] = None
    if result.get("invoice_date"):
        d = parse_date(result["invoice_date"])
        result["invoice_date"] = d
        if d:
            y, m, dd = d.split("-")
            variants = [d, f"{dd}/{m}/{y}", f"{int(dd)}/{int(m)}/{y}", f"{dd}-{m}-{y}", f"{m}/{dd}/{y}", f"{dd}.{m}.{y}",
                        datetime.strptime(d, "%Y-%m-%d").strftime("%d %b %Y"), datetime.strptime(d, "%Y-%m-%d").strftime("%b %d, %Y"),
                        datetime.strptime(d, "%Y-%m-%d").strftime("%d %B %Y"), datetime.strptime(d, "%Y-%m-%d").strftime("%B %d, %Y"),
                        datetime.strptime(d, "%Y-%m-%d").strftime("%d-%b-%Y"), f"{int(dd)} {datetime.strptime(d, '%Y-%m-%d').strftime('%b %Y')}",
                        f"{int(dd)} {datetime.strptime(d, '%Y-%m-%d').strftime('%B %Y')}"]
            if not any(_norm(v) in ntext for v in variants):
                notes.append("invoice_date not found in source -> discarded")
                result["invoice_date"] = None
    for f in NUM_FIELDS:
        v = parse_number(result.get(f))
        if v is not None and not _num_in_text(v, text):
            notes.append(f"{f}: {v} not found in source -> discarded")
            v = None
        result[f] = float(v) if v is not None else None
    cur = result.get("currency")
    if cur:
        cur = str(cur).upper().strip()
        sym_ok = any(s in text for s, c in CURRENCY_SYMBOLS.items() if c == cur)
        if not (re.search(rf"\b{cur}\b", text) or sym_ok):
            notes.append(f"currency {cur} not found in source -> discarded")
            cur = None
        result["currency"] = cur
    clean_items = []
    for it in result.get("line_items") or []:
        ci = {"description": it.get("description"),
              "quantity": _f(it.get("quantity")), "unit_price": _f(it.get("unit_price")), "amount": _f(it.get("amount"))}
        if ci["amount"] is not None and not _num_in_text(Decimal(str(ci["amount"])), text):
            notes.append(f"line item amount {ci['amount']} not in source -> discarded")
            ci["amount"] = None
        clean_items.append(ci)
    result["line_items"] = clean_items
    return result, notes


def _f(v):
    n = parse_number(v)
    return float(n) if n is not None else None


def finalize(result: dict, text: str, method: str) -> dict:
    out = {f: result.get(f) for f in FIELDS}
    out["line_items"] = result.get("line_items") or []
    for f in NUM_FIELDS:
        n = parse_number(out[f])
        out[f] = float(n) if n is not None else None
    out["invoice_date"] = parse_date(out["invoice_date"]) if out["invoice_date"] else None
    out, notes = ground(out, text)
    conf = {}
    given = result.get("confidence") or {}
    for f in FIELDS:
        if out[f] is None:
            conf[f] = 0.0
        else:
            c = given.get(f)
            conf[f] = float(c) if isinstance(c, (int, float)) else 0.9
    out["confidence"] = conf
    doc_type = str(result.get("document_type") or "invoice").strip().lower()
    if doc_type not in ("invoice", "receipt", "payroll", "ledger", "other"):
        doc_type = "other"
    out["document_type"] = doc_type
    out["summary"] = result.get("summary")
    out["extraction_method"] = method
    out["grounding_notes"] = notes
    return out


def extract_invoice(text: str) -> dict:
    """Extract structured invoice JSON via LLM (no rule-based fallback)."""
    raw, method = llm_extract(text)
    return finalize(raw, text, method)


# ------------------------------------------------------ segmentation / sheets
INV_NO_RE = re.compile(r"invoice\s*(?:no\.?|number|num|#)\s*[:#\-]?\s*([A-Za-z0-9][\w\-/]*)", re.I)


def segment_pages(pages: list) -> list:
    """Split a many-page PDF into invoice segments (new segment when a new invoice number appears)."""
    segs, cur, cur_no = [], [], None
    for p in pages:
        m = INV_NO_RE.search(p.text)
        no = m.group(1) if m else None
        if no and cur and cur_no and no != cur_no:
            segs.append(cur)
            cur = []
        if no:
            cur_no = no
        cur.append(p)
    if cur:
        segs.append(cur)
    return segs


HEADER_ALIASES = {
    "invoice_number": ["invoice number", "invoice no", "invoice #", "invoice_number", "inv no", "invoice id", "invoice"],
    "invoice_date": ["invoice date", "date", "invoice_date"],
    "supplier_name": ["supplier", "vendor", "supplier name", "supplier_name", "seller"],
    "customer_name": ["customer", "client", "customer name", "customer_name", "bill to", "buyer"],
    "currency": ["currency", "curr"],
    "subtotal": ["subtotal", "sub total", "sub-total", "net"],
    "tax": ["tax", "vat", "gst", "tax amount"],
    "total": ["total", "grand total", "invoice total", "total amount"],
    "description": ["description", "item", "item description", "product", "particulars"],
    "quantity": ["quantity", "qty"],
    "unit_price": ["unit price", "unit_price", "price", "rate"],
    "amount": ["amount", "line total", "line amount", "line_total"],
}


def _map_headers(row: list) -> dict:
    m = {}
    for i, c in enumerate(row):
        k = c.strip().lower()
        for field, aliases in HEADER_ALIASES.items():
            if k in aliases and field not in m:
                m[field] = i
    return m


def extract_from_table(table) -> Optional[list]:
    """Tabular spreadsheets: a header row + one row per line item (grouped by invoice number)."""
    for hi, row in enumerate(table.rows[:10]):
        m = _map_headers(row)
        if "invoice_number" in m and ("total" in m or "amount" in m):
            break
    else:
        return None
    groups: dict = {}
    order = []
    for r in table.rows[hi + 1:]:
        def g(f):
            i = m.get(f)
            return r[i].strip() if i is not None and i < len(r) and r[i].strip() else None
        no = g("invoice_number")
        if not no:
            continue
        if no not in groups:
            groups[no] = {"head": {}, "items": []}
            order.append(no)
        for f in ["invoice_date", "supplier_name", "customer_name", "currency", "subtotal", "tax", "total"]:
            if g(f) and f not in groups[no]["head"]:
                groups[no]["head"][f] = g(f)
        if g("description") or g("amount"):
            groups[no]["items"].append({"description": g("description"), "quantity": _f(g("quantity")),
                                        "unit_price": _f(g("unit_price")), "amount": _f(g("amount"))})
    out = []
    for no in order:
        h = groups[no]["head"]
        res = {"invoice_number": no, "invoice_date": h.get("invoice_date"), "supplier_name": h.get("supplier_name"),
               "customer_name": h.get("customer_name"), "currency": (h.get("currency") or "").upper() or None,
               "subtotal": h.get("subtotal"), "tax": h.get("tax"), "total": h.get("total"),
               "line_items": groups[no]["items"]}
        src = "\n".join(" | ".join(r) for r in table.rows)
        out.append(finalize(res, src, "table"))
    return out


def extract_document(ex) -> list:
    """Extracted document -> list of invoice dicts (each with source page range)."""
    results = []
    if ex.tables:
        for t in ex.tables:
            inv = extract_from_table(t)
            if inv is not None:
                for i in inv:
                    i["source"] = f"sheet:{t.name}"
                results.extend(inv)
            else:  # free-form sheet -> LLM
                r = extract_invoice("\n".join(" | ".join(x) for x in t.rows))
                r["source"] = f"sheet:{t.name}"
                results.append(r)
        return results
    for seg in segment_pages(ex.pages):
        text = "\n".join(p.text for p in seg)
        r = extract_invoice(text)
        r["source"] = f"pages:{seg[0].no}-{seg[-1].no}"
        results.append(r)
    return results
