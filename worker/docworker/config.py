"""Runtime configuration (environment variables, see .env.example)."""
import os
from pathlib import Path

try:  # optional .env loader
    from dotenv import load_dotenv  # type: ignore

    load_dotenv(Path(__file__).resolve().parents[2] / ".env")
except Exception:  # pragma: no cover
    pass

DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://postgres@localhost:5432/docintel")
REDIS_HOST = os.getenv("REDIS_HOST", "localhost")
REDIS_PORT = int(os.getenv("REDIS_PORT", "6379"))
QUEUE_NAME = os.getenv("QUEUE_NAME", "documents")
QDRANT_URL = os.getenv("QDRANT_URL", "http://localhost:6333")
QDRANT_COLLECTION = os.getenv("QDRANT_COLLECTION", "invoices")

LLM_PROVIDER = os.getenv("LLM_PROVIDER", "").strip().lower()
GROQ_API_KEY = os.getenv("GROQ_API_KEY", "").strip()
GROQ_MODEL = os.getenv("GROQ_MODEL", "openai/gpt-oss-20b")

CF_ACCOUNT_ID = os.getenv("CF_ACCOUNT_ID", "").strip()
CF_API_TOKEN = os.getenv("CF_API_TOKEN", "").strip()
CF_MODEL = os.getenv("CF_MODEL", "@cf/meta/llama-3.1-8b-instruct")
CF_EMBED_MODEL = os.getenv("CF_EMBED_MODEL", "@cf/baai/bge-base-en-v1.5")

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
GEMINI_EMBED_MODEL = os.getenv("GEMINI_EMBED_MODEL", "gemini-embedding-001")
EMBED_DIM = int(os.getenv("EMBED_DIM", "256"))  # hash fallback dimension

OCR_DPI = int(os.getenv("OCR_DPI", "200"))
OCR_THREADS = int(os.getenv("OCR_THREADS", "3"))
MIN_PAGE_TEXT_CHARS = int(os.getenv("MIN_PAGE_TEXT_CHARS", "25"))
LOW_OCR_CONFIDENCE = float(os.getenv("LOW_OCR_CONFIDENCE", "0.70"))
MAX_LLM_CHARS = int(os.getenv("MAX_LLM_CHARS", "24000"))
TOLERANCE = float(os.getenv("AMOUNT_TOLERANCE", "0.02"))
