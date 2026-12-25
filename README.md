# DocIntel — AI-Powered Document Intelligence System

An end-to-end, production-oriented document intelligence platform that automates ingestion, OCR, LLM-powered structured extraction, financial validation, cross-document reconciliation, and hybrid (keyword + semantic) search for business documents.

---

## Demo & Walkthrough

- **Recorded Walkthrough (Full System Demo):** [Watch on YouTube](https://youtu.be/5YoffTwqUas)
- **SaaS Promo Video:** [Watch on YouTube](https://youtu.be/aTswRqWFBgY)

| Recorded Walkthrough | SaaS Promo |
|---|---|
| [![DocIntel Walkthrough](https://img.youtube.com/vi/5YoffTwqUas/hqdefault.jpg)](https://youtu.be/5YoffTwqUas) | [![DocIntel Promo](https://img.youtube.com/vi/aTswRqWFBgY/hqdefault.jpg)](https://youtu.be/aTswRqWFBgY) |

---

## Key Features

- **Multi-Format Ingestion Pipeline**
  - Supports **PDF** (digital text + scanned), **Images** (`JPG`, `PNG`, `TIFF` including multi-page TIFF), **Excel** (`XLSX`, `XLS` with multiple sheets), and **CSV** (encoding + delimiter auto-detection).
  - Validates true file types via **magic-byte sniffing** (rejecting spoofed extensions and corrupted files cleanly).
  - Streams large multi-page PDFs (designed for ~1,000-page batches) using digital extraction first and threaded `RapidOCR` fallback only on image/scanned pages, with real-time progress updates.
- **LLM Extraction + Anti-Hallucination Grounding**
  - Extracts `invoice_number`, `invoice_date`, `supplier_name`, `customer_name`, `subtotal`, `tax`, `total`, `currency`, and `line_items` into strict JSON with per-field confidence scores.
  - Supports **Groq API** (`openai/gpt-oss-20b`), **Cloudflare Workers AI**, and **Google Gemini** (`temperature=0`), with `429` rate-limit backoff.
  - **Source-Text Grounding:** Every extracted string, date, numeric value, and currency is verified against the source text; ungrounded values are discarded (`null`) rather than hallucinated.
- **Financial Validation & Cross-Verification**
  - Checks missing required fields, negative/invalid numbers, `qty × unit_price = amount`, `sum(line_items) = subtotal`, `subtotal + tax = total` (within rounding tolerance), implausible dates, and duplicate invoices (by invoice number + supplier and SHA-256 file hash).
  - **PDF ↔ PDF & PDF ↔ Excel Reconciliation:** Matches documents on invoice number and highlights exact field differences.
- **REST API, Background Queue & Hybrid Search**
  - **NestJS** REST API (`/api/v1`) backed by **Redis + BullMQ** (3x exponential backoff retries + priority RPC).
  - **PostgreSQL 16** (`TSVECTOR` + `GIN` index for full-text keyword filtering, `JSONB` confidence, audit trails for manual corrections and stage-by-stage processing history).
  - **Qdrant** vector database for cosine-similarity semantic search, combined with keyword scoring in `hybrid` mode.
  - Security: magic-byte validation, `helmet` headers, `@nestjs/throttler` rate limiting, CORS allow-list, and optional constant-time `x-api-key` authentication.
- **Interactive Next.js Web Interface**
  - Batch drag-and-drop upload with live progress bars and status KPI cards.
  - Side-by-side original document preview (images & PDFs) with inline invoice & line-item editor, validation alerts, and instant re-validation.
  - Hybrid/Keyword/Semantic search with multi-field filters and a Cross-Verification comparison view.

---

## Architecture

```mermaid
flowchart LR
  User([User / Browser]) --> Web[Next.js Frontend :3000]
  Web -->|/backend/* proxy| API[NestJS REST API :4000]
  API -->|Metadata & files| PG[(PostgreSQL 16)]
  API -->|Enqueue jobs| Redis[(Redis 8 / BullMQ)]
  Redis -->|Consume jobs| Worker[Python Worker]
  Worker -->|1. Text / OCR / Sheet| Ing[PyMuPDF + RapidOCR + pandas]
  Ing -->|2. JSON + Grounding| LLM[Groq / Cloudflare AI / Gemini]
  LLM -->|3. Rules & Duplicates| Val[Validation Engine]
  Val -->|Persist results| PG
  Val -->|Upsert vectors| Qdrant[(Qdrant Vector DB :6333)]
  API -->|Keyword / Filters| PG
  API -->|Semantic Search RPC| Worker
  Worker -->|Vector Query| Qdrant
```

See [docs/architecture.md](docs/architecture.md) for detailed design decisions and [docs/schema.sql](docs/schema.sql) for the full PostgreSQL schema.

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | Next.js 16 (React 19, TypeScript, Tailwind CSS v4, Lucide Icons) |
| **Backend API** | NestJS 12 (TypeScript, BullMQ, Helmet, Throttler, Multer) |
| **Background Worker** | Python (`bullmq`, `PyMuPDF`, `RapidOCR`, `pandas`, `openpyxl`, `xlrd`, `httpx`) |
| **LLM & Embeddings** | Groq API (`openai/gpt-oss-20b`), Cloudflare Workers AI, Google Gemini |
| **Database** | PostgreSQL 16 (`TSVECTOR`, `JSONB`, relational audit tables) |
| **Queue & Vector Store** | Redis 8 (BullMQ) + Qdrant (`invoices` cosine collection) |

---

## Quick Start (Local Setup)

### 1. Prerequisites
- **Python 3.11+** (tested on 3.14) with virtual environment (`.venv`)
- **Node.js 20+** (tested on 24)
- **PostgreSQL 16**, **Redis 7/8**, and **Qdrant** (portable Windows binaries can be launched via `scripts/start-services.ps1`)

### 2. Environment Configuration
Copy `.env.example` to `.env` and configure your LLM API key (`GROQ_API_KEY`, `CF_ACCOUNT_ID` + `CF_API_TOKEN`, or `GEMINI_API_KEY`):

```powershell
Copy-Item .env.example .env
```

### 3. Start Infrastructure Services
```powershell
powershell -ExecutionPolicy Bypass -File scripts\start-services.ps1
```
Apply the database schema (first run only):
```powershell
tools\pg\pgsql\bin\psql.exe -U postgres -d docintel -f docs\schema.sql
```

### 4. Start the Application (3 Terminals)

**Terminal 1 — Python Worker:**
```powershell
$env:PYTHONPATH = "worker"
.\.venv\Scripts\python -m docworker.main
```

**Terminal 2 — NestJS API (`:4000`):**
```powershell
cd apps\api
npm install
npm run build
node dist/main.js
```

**Terminal 3 — Next.js Frontend (`:3000`):**
```powershell
cd apps\web
npm install
npm run dev
```

Open **http://localhost:3000** in your browser.

---

## API Reference (`/api/v1`)

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/documents` | Multi-file upload (`files` field), magic-byte verified & queued |
| `GET` | `/documents` | List documents with status, progress, invoice & error counts |
| `GET` | `/documents/:id` | Document metadata & stage-by-stage processing history |
| `GET` | `/documents/:id/result` | Extracted structured invoices, line items & validation issues |
| `GET` | `/documents/:id/text` | Per-page extracted text & OCR confidence |
| `GET` | `/documents/:id/file` | Stream original uploaded document |
| `POST` | `/documents/:id/reprocess` | Re-queue a failed or completed document |
| `POST` | `/documents/actions/reprocess-failed` | Re-queue all failed documents |
| `PATCH` | `/invoices/:id` | Manual field/line-item correction (audited + re-validated) |
| `GET` | `/search` | `mode=hybrid \| keyword \| semantic` + structured filters |
| `POST` | `/reconcile` | Cross-verify two documents (`{ "a": "<docId>", "b": "<docId>" }`) |
| `GET` | `/metrics` | Processing latency and document/invoice status breakdown |
| `GET` | `/health` | Service health check |

---

## Testing & Evaluation

### Automated Tests (`pytest`)
```powershell
cd worker
..\.venv\Scripts\python -m pytest -q
```
- **39/39 tests passing**: 33 unit tests (`test_ingestion.py`, `test_extraction.py`, `test_validation.py`) + 6 live API end-to-end tests (`test_api_e2e.py`).

### Labeled Dataset Evaluation
```powershell
.\.venv\Scripts\python eval\generate_dataset.py
.\.venv\Scripts\python eval\evaluate.py
```
Measured results using **Groq (`openai/gpt-oss-20b`) + anti-hallucination grounding** on 43 labeled files (38 valid, 5 intentionally corrupt/unsupported; 81 pages/sheets):

| Metric | Measured Result |
|---|---|
| Document success rate (valid files) | **100.0% (38/38)** |
| Document failure rate (valid files) | **0.0% (0/38)** |
| Corrupt/unsupported files rejected | **5/5** |
| Overall field-level accuracy | **96.5%** |
| Line-item accuracy | **97.4%** |
| Manual-review flagging (precision / recall) | **62% / 83%** |

Full per-field and per-category breakdown: [EVALUATION.md](EVALUATION.md).

---

## Deliverables & Documentation

- [docs/architecture.md](docs/architecture.md) — System architecture diagram & design decisions
- [docs/schema.sql](docs/schema.sql) — PostgreSQL database schema
- [EVALUATION.md](EVALUATION.md) — Measured evaluation metrics on the labeled dataset
- [PROMPTS.md](PROMPTS.md) — LLM extraction prompt & grounding rules
- [AI_DISCLOSURE.md](AI_DISCLOSURE.md) — Disclosure of AI-assisted development
- **Recorded Walkthrough:** [https://youtu.be/5YoffTwqUas](https://youtu.be/5YoffTwqUas)
- **Promo Video:** [https://youtu.be/aTswRqWFBgY](https://youtu.be/aTswRqWFBgY)

---

## Author

Project by **Mahmudur Rahman Imon** — [www.imonmrahman.com](https://www.imonmrahman.com)
