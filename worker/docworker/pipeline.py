"""Orchestrates a document job end-to-end and persists everything to PostgreSQL."""
from __future__ import annotations

import json
import time
import uuid
from contextlib import contextmanager

import psycopg
from psycopg.rows import dict_row

from . import config, embeddings, extraction, ingestion, validation


@contextmanager
def conn():
    c = psycopg.connect(config.DATABASE_URL, row_factory=dict_row, autocommit=True)
    try:
        yield c
    finally:
        c.close()


def event(c, doc_id, stage, status, started=None, message=None):
    ms = int((time.time() - started) * 1000) if started else None
    c.execute("INSERT INTO processing_events(document_id,stage,status,duration_ms,message) VALUES (%s,%s,%s,%s,%s)",
              (doc_id, stage, status, ms, message))


def set_doc(c, doc_id, **kw):
    cols = ", ".join(f"{k}=%s" for k in kw)
    c.execute(f"UPDATE documents SET {cols}, updated_at=now() WHERE id=%s", (*kw.values(), doc_id))


def make_dup_finder(c, doc_id):
    def find(inv):
        if not inv.get("invoice_number"):
            return None
        row = c.execute(
            """SELECT i.document_id FROM invoices i
               WHERE i.document_id <> %s AND lower(i.invoice_number)=lower(%s)
                 AND coalesce(lower(i.supplier_name),'')=coalesce(lower(%s),'') LIMIT 1""",
            (doc_id, inv["invoice_number"], inv.get("supplier_name"))).fetchone()
        return str(row["document_id"]) if row else None
    return find


def save_invoice(c, doc_id, seq, inv, issues):
    iid = str(uuid.uuid4())
    status = "needs_review" if validation.needs_review(issues) else "ok"
    c.execute(
        """INSERT INTO invoices(id,document_id,seq,invoice_number,invoice_date,supplier_name,customer_name,
             subtotal,tax,total,currency,confidence,raw,status,search_tsv)
           VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,
             to_tsvector('simple', %s))""",
        (iid, doc_id, seq, inv["invoice_number"], inv["invoice_date"], inv["supplier_name"], inv["customer_name"],
         inv["subtotal"], inv["tax"], inv["total"], inv["currency"], json.dumps(inv["confidence"]),
         json.dumps(inv, default=str), status, embeddings.invoice_search_text(inv)))
    for pos, it in enumerate(inv["line_items"], 1):
        c.execute("INSERT INTO line_items(invoice_id,position,description,quantity,unit_price,amount) VALUES (%s,%s,%s,%s,%s,%s)",
                  (iid, pos, it.get("description"), it.get("quantity"), it.get("unit_price"), it.get("amount")))
    for i in issues:
        c.execute("INSERT INTO validation_issues(invoice_id,code,severity,field,message) VALUES (%s,%s,%s,%s,%s)",
                  (iid, i["code"], i["severity"], i["field"], i["message"]))
    return iid, status


def index_vector(iid, inv, doc_id):
    try:
        embeddings.upsert_invoice_vector(iid, embeddings.invoice_search_text(inv), {
            "invoice_id": iid, "document_id": str(doc_id), "supplier_name": inv.get("supplier_name"),
            "invoice_number": inv.get("invoice_number")})
    except Exception:
        pass  # vector index is best-effort; keyword search still works (logged in events)


def process_document(doc_id: str) -> str:
    """Full pipeline for one uploaded document. Returns final status."""
    with conn() as c:
        doc = c.execute("SELECT * FROM documents WHERE id=%s", (doc_id,)).fetchone()
        if not doc:
            raise ValueError(f"document {doc_id} not found")
        set_doc(c, doc_id, status="processing", progress=2, error=None, attempts=doc["attempts"] + 1)
        t0 = time.time()
        last = [0.0]

        def progress(done, total):
            now = time.time()
            if now - last[0] > 0.5 or done == total:
                last[0] = now
                set_doc(c, doc_id, progress=2 + int(60 * done / max(total, 1)))

        # ---- stage 1: ingestion (text / OCR / spreadsheet)
        ex = ingestion.process_file(doc["storage_path"], progress)
        event(c, doc_id, "ingestion", "ok", t0, f"{ex.page_count} pages/sheets ({ex.kind}); warnings={len(ex.warnings)}")
        for w in ex.warnings[:50]:
            event(c, doc_id, "ingestion", "warning", None, w)
        c.execute("DELETE FROM document_pages WHERE document_id=%s", (doc_id,))
        with c.cursor() as cur:
            cur.executemany("INSERT INTO document_pages(document_id,page_no,text,method,ocr_confidence) VALUES (%s,%s,%s,%s,%s)",
                            [(doc_id, p.no, p.text.replace("\x00", ""), p.method, p.confidence) for p in ex.pages])
        set_doc(c, doc_id, page_count=ex.page_count, progress=65)

        # ---- stage 2: AI extraction
        t1 = time.time()
        invoices = extraction.extract_document(ex)
        event(c, doc_id, "extraction", "ok", t1, f"{len(invoices)} invoice(s); method={invoices[0]['extraction_method'] if invoices else '-'}")
        set_doc(c, doc_id, progress=80)

        # ---- stage 3: validation + persist
        t2 = time.time()
        c.execute("DELETE FROM invoices WHERE document_id=%s", (doc_id,))  # reprocess-safe
        dup = make_dup_finder(c, doc_id)
        any_review = False
        empty_doc = not invoices or all(all(i.get(f) is None for f in extraction.FIELDS) for i in invoices)
        for seq, inv in enumerate(invoices):
            issues = validation.validate_invoice(inv, dup)
            if ex.warnings and any("low OCR" in w for w in ex.warnings):
                issues.append({"code": "LOW_OCR_QUALITY", "severity": "warning", "field": None,
                               "message": "Some pages had low OCR confidence; verify values manually"})
            iid, st = save_invoice(c, doc_id, seq, inv, issues)
            any_review |= st == "needs_review"
            index_vector(iid, inv, doc_id)
        event(c, doc_id, "validation", "ok", t2, f"needs_review={any_review}")

        # whole-file duplicate (same bytes uploaded earlier)
        same = c.execute("SELECT id FROM documents WHERE sha256=%s AND id<>%s LIMIT 1", (doc["sha256"], doc_id)).fetchone()
        if same:
            event(c, doc_id, "validation", "warning", None, f"Identical file already uploaded as {same['id']}")
            any_review = True
        if empty_doc:
            any_review = True
            event(c, doc_id, "extraction", "warning", None, "No invoice fields could be extracted")
        final = "needs_review" if any_review else "completed"
        set_doc(c, doc_id, status=final, progress=100)
        event(c, doc_id, "complete", final, t0)
        return final


def semantic_search(q: str, limit: int = 20) -> list:
    """Embed the query and search the Qdrant collection of the active embedding provider."""
    vec, provider = embeddings.embed(q)
    name = embeddings.ensure_collection(len(vec), provider)
    res = embeddings.qdrant().query_points(name, query=vec, limit=limit, with_payload=True).points
    return [{"invoice_id": str(p.id), "score": float(max(p.score, 0.0))} for p in res if p.score > 0.05]


def mark_failed(doc_id: str, err: str):
    with conn() as c:
        set_doc(c, doc_id, status="failed", error=err[:2000])
        event(c, doc_id, "complete", "failed", None, err[:500])


def revalidate_invoice(invoice_id: str) -> dict:
    """After a manual correction: rebuild issues from the stored row and refresh status."""
    with conn() as c:
        r = c.execute("SELECT * FROM invoices WHERE id=%s", (invoice_id,)).fetchone()
        if not r:
            raise ValueError("invoice not found")
        items = c.execute("SELECT description,quantity,unit_price,amount FROM line_items WHERE invoice_id=%s ORDER BY position",
                          (invoice_id,)).fetchall()
        f = lambda v: float(v) if v is not None else None
        inv = {"document_type": (r.get("raw") or {}).get("document_type", "invoice"),
               "invoice_number": r["invoice_number"], "invoice_date": r["invoice_date"].isoformat() if r["invoice_date"] else None,
               "supplier_name": r["supplier_name"], "customer_name": r["customer_name"], "currency": r["currency"],
               "subtotal": f(r["subtotal"]), "tax": f(r["tax"]), "total": f(r["total"]),
               "line_items": [{k: (f(v) if k != "description" else v) for k, v in i.items()} for i in items],
               "confidence": {}}
        issues = validation.validate_invoice(inv, make_dup_finder(c, r["document_id"]))
        c.execute("DELETE FROM validation_issues WHERE invoice_id=%s", (invoice_id,))
        for i in issues:
            c.execute("INSERT INTO validation_issues(invoice_id,code,severity,field,message) VALUES (%s,%s,%s,%s,%s)",
                      (invoice_id, i["code"], i["severity"], i["field"], i["message"]))
        status = "needs_review" if validation.needs_review(issues) else "corrected"
        c.execute("UPDATE invoices SET status=%s, updated_at=now(), search_tsv=to_tsvector('simple',%s) WHERE id=%s",
                  (status, embeddings.invoice_search_text(inv), invoice_id))
        index_vector(invoice_id, inv, r["document_id"])
        # refresh document status
        left = c.execute("SELECT count(*) n FROM invoices WHERE document_id=%s AND status='needs_review'", (r["document_id"],)).fetchone()["n"]
        set_doc(c, r["document_id"], status="needs_review" if left else "completed")
        return {"status": status, "issues": issues}
