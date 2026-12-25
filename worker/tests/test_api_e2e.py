"""API end-to-end tests. Require the running stack (API :4000 + worker + Postgres/Redis/Qdrant); skipped otherwise."""
import os
import time

import httpx
import pytest

API = os.getenv("API_URL", "http://localhost:4000")
H = {"x-api-key": os.getenv("API_KEY", "")} if os.getenv("API_KEY") else {}


def _up():
    try:
        return httpx.get(f"{API}/health", timeout=2).status_code == 200
    except Exception:
        return False


pytestmark = pytest.mark.skipif(not _up(), reason="API stack not running")


@pytest.fixture(scope="module")
def client():
    with httpx.Client(base_url=f"{API}/api/v1", headers=H, timeout=60) as c:
        yield c


def wait_done(c, doc_id, timeout=90):
    t = time.time()
    while time.time() - t < timeout:
        d = c.get(f"/documents/{doc_id}").json()
        if d["status"] not in ("queued", "processing"):
            return d
        time.sleep(1)
    raise AssertionError("timeout waiting for processing")


def upload(c, name, data, mime="application/octet-stream"):
    r = c.post("/documents", files=[("files", (name, data, mime))])
    assert r.status_code == 201 or r.status_code == 200, r.text
    return r.json()["documents"][0]


def test_upload_process_and_result(client, tmp_path):
    from conftest import make_pdf, INVOICE_TEXT

    text = INVOICE_TEXT.replace("INV-1001", f"INV-T{int(time.time())}")
    p = make_pdf(tmp_path / "t.pdf", text)
    d = upload(client, "api_test.pdf", open(p, "rb").read(), "application/pdf")
    assert d["accepted"] and d["status"] == "queued"
    final = wait_done(client, d["id"])
    assert final["status"] in ("completed", "needs_review") and final["progress"] == 100
    res = client.get(f"/documents/{d['id']}/result").json()
    inv = res["invoices"][0]
    assert inv["total"] == 99.0 and inv["currency"] == "USD" and len(inv["line_items"]) == 2
    assert inv["invoice_date"] == "2025-03-15"
    # keyword search finds it
    hits = client.get("/search", params={"q": inv["invoice_number"], "mode": "keyword"}).json()["results"]
    assert any(h["id"] == inv["id"] for h in hits)
    # manual correction is audited and re-validated
    r = client.patch(f"/invoices/{inv['id']}", json={"fields": {"customer_name": "Corrected Co"}})
    assert r.status_code == 200
    assert r.json()["invoice"]["customer_name"] == "Corrected Co"
    assert r.json()["invoice"]["corrections"][0]["field"] == "customer_name"
    client.delete(f"/documents/{d['id']}")


def test_unsupported_and_spoofed_files_rejected(client):
    assert upload(client, "evil.exe", b"MZ\x00")["accepted"] is False
    spoof = upload(client, "fake.pdf", b"this is not a pdf at all")
    assert spoof["accepted"] is False and "match" in spoof["error"]


def test_corrupt_file_fails_cleanly_and_can_be_reprocessed(client):
    d = upload(client, "broken.pdf", b"%PDF-1.4\n garbage garbage")
    final = wait_done(client, d["id"])
    assert final["status"] == "failed" and final["error"]
    r = client.post(f"/documents/{d['id']}/reprocess")
    assert r.status_code in (200, 201) and r.json()["status"] == "queued"
    assert wait_done(client, d["id"])["status"] == "failed"  # still corrupt, but handled
    client.delete(f"/documents/{d['id']}")


def test_invalid_inputs(client):
    assert client.get("/documents/not-a-uuid").status_code == 400
    assert client.get("/documents/00000000-0000-0000-0000-000000000000").status_code == 404
    assert client.post("/documents").status_code == 400
    assert client.patch("/invoices/00000000-0000-0000-0000-000000000000", json={}).status_code == 404


def test_correction_rejects_bad_values(client):
    docs = client.get("/documents").json()
    with_inv = next((d for d in docs if d["invoice_count"] > 0), None)
    if not with_inv:
        pytest.skip("no processed invoice available")
    inv = client.get(f"/documents/{with_inv['id']}/result").json()["invoices"][0]
    assert client.patch(f"/invoices/{inv['id']}", json={"fields": {"total": "abc"}}).status_code == 400
    assert client.patch(f"/invoices/{inv['id']}", json={"fields": {"id": "x"}}).status_code == 400
    assert client.patch(f"/invoices/{inv['id']}", json={"fields": {"invoice_date": "31/12/2025"}}).status_code == 400


def test_metrics_and_health(client):
    m = client.get("/metrics").json()
    assert "documents_by_status" in m and "processing" in m
