"""Task 5 - Embeddings (Gemini if key, else local hashing embedder) + Qdrant vector store."""
from __future__ import annotations

import hashlib
import math
import re
from typing import Optional

from . import config

_STOP = {"the", "and", "of", "to", "a", "in", "for", "on", "is"}
# light synonym map so that the offline fallback still matches related business terms
_SYN = {"vendor": "supplier", "seller": "supplier", "client": "customer", "buyer": "customer",
        "bill": "invoice", "receipt": "invoice", "laptop": "computer", "notebook": "computer", "pc": "computer",
        "cost": "price", "amount": "price", "fee": "price", "charge": "price"}


def _tokens(text: str) -> list:
    toks = [t for t in re.findall(r"[a-z0-9]+", text.lower()) if t not in _STOP]
    return [_SYN.get(t, t) for t in toks]


def hash_embed(text: str, dim: int = None) -> list:
    """Deterministic offline embedding: hashed word + char-trigram bag, L2-normalised."""
    dim = dim or config.EMBED_DIM
    v = [0.0] * dim
    toks = _tokens(text)
    feats = list(toks) + [f"{a} {b}" for a, b in zip(toks, toks[1:])]
    for t in toks:
        padded = f"#{t}#"
        feats += [padded[i:i + 3] for i in range(max(1, len(padded) - 2))]
    for f in feats:
        h = int(hashlib.md5(f.encode()).hexdigest(), 16)
        v[h % dim] += 1.0 if (h >> 64) & 1 else -1.0
    n = math.sqrt(sum(x * x for x in v)) or 1.0
    return [x / n for x in v]


def embed(text: str) -> tuple[list, str]:
    """Returns (vector, provider)."""
    if config.CF_ACCOUNT_ID and config.CF_API_TOKEN:
        try:
            import httpx

            url = f"https://api.cloudflare.com/client/v4/accounts/{config.CF_ACCOUNT_ID}/ai/run/{config.CF_EMBED_MODEL}"
            r = httpx.post(url, headers={"Authorization": f"Bearer {config.CF_API_TOKEN}"}, json={"text": [text[:8000]]}, timeout=30)
            r.raise_for_status()
            return list(r.json()["result"]["data"][0]), "cloudflare"
        except Exception:
            pass
    if config.GEMINI_API_KEY:
        try:
            from google import genai

            c = genai.Client(api_key=config.GEMINI_API_KEY)
            r = c.models.embed_content(model=config.GEMINI_EMBED_MODEL, contents=text[:8000])
            return list(r.embeddings[0].values), "gemini"
        except Exception:
            pass
    return hash_embed(text), "hash"


_client = None


def qdrant():
    global _client
    if _client is None:
        from qdrant_client import QdrantClient

        _client = QdrantClient(url=config.QDRANT_URL)
    return _client


def ensure_collection(dim: int, provider: str):
    from qdrant_client.models import Distance, VectorParams

    c = qdrant()
    name = f"{config.QDRANT_COLLECTION}_{provider}"
    if not c.collection_exists(name):
        c.create_collection(name, vectors_config=VectorParams(size=dim, distance=Distance.COSINE))
    return name


def upsert_invoice_vector(invoice_id: str, text: str, payload: dict) -> Optional[str]:
    from qdrant_client.models import PointStruct

    vec, provider = embed(text)
    name = ensure_collection(len(vec), provider)
    qdrant().upsert(name, points=[PointStruct(id=invoice_id, vector=vec, payload=payload)])
    return provider


def invoice_search_text(inv: dict) -> str:
    items = "; ".join(str(i.get("description") or "") for i in inv.get("line_items") or [])
    return (f"Invoice {inv.get('invoice_number') or ''} from supplier {inv.get('supplier_name') or ''} "
            f"to customer {inv.get('customer_name') or ''} dated {inv.get('invoice_date') or ''} "
            f"total {inv.get('total') or ''} {inv.get('currency') or ''}. Items: {items}")
