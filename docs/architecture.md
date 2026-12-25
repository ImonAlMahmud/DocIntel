# System Architecture — DocIntel

## 1. High-Level Architecture

DocIntel is a decoupled, queue-backed document intelligence platform designed to handle high-volume financial documents (digital PDFs, scanned PDFs up to ~1,000 pages, images, Excel workbooks, and CSVs).

```mermaid
flowchart LR
  User([User / Browser]) --> Web[Next.js Frontend :3000]
  Web -->|/backend/* proxy| API[NestJS REST API :4000]
  API -->|Store metadata & files| PG[(PostgreSQL 16)]
  API -->|Enqueue jobs| Redis[(Redis 8 / BullMQ)]
  Redis -->|Consume jobs| Worker[Python Worker]
  Worker -->|1. Text / OCR / Sheet| Ing[PyMuPDF + RapidOCR + pandas]
  Ing -->|2. Structured JSON + Grounding| Ext[Gemini LLM / Rule Fallback]
  Ext -->|3. Arithmetic & Duplicate Checks| Val[Validation Engine]
  Val -->|Persist results & issues| PG
  Val -->|Upsert embeddings| Qdrant[(Qdrant Vector DB :6333)]
  API -->|Keyword / Filter| PG
  API -->|Semantic Search RPC| Worker
  Worker -->|Vector query| Qdrant
```

## 2. Design Decisions & Trade-offs

| Component | Choice | Rationale |
|---|---|---|
| **API Gateway** | NestJS (TypeScript) | Strong modularity, validation, rate-limiting (`@nestjs/throttler`), security headers (`helmet`), and native BullMQ integration. |
| **Processing Worker** | Python (`docworker`) | Best-in-class ecosystem for PDFs (`PyMuPDF`), OCR (`RapidOCR` / ONNX), and spreadsheets (`pandas`, `openpyxl`, `xlrd`). Consumes BullMQ jobs directly from Redis. |
| **Queue** | Redis + BullMQ | Reliable background processing with exponential backoff retries (3 attempts), priority RPC for re-validation/semantic search, and horizontal worker scaling. |
| **Primary DB** | PostgreSQL 16 | ACID transactions, `JSONB` for confidence/raw payloads, `GIN` + `tsvector` for fast full-text keyword search, and relational integrity for line items, validation issues, and audit logs. |
| **Vector DB** | Qdrant | Dedicated high-speed cosine-similarity vector store (`invoices` collection) for semantic search, decoupled from relational storage. |
| **Anti-Hallucination** | Grounding Post-Check | Every extracted field (strings, dates, numbers, currency) is verified against the normalized source text; ungrounded values are discarded (`null`) rather than invented. |
| **Large PDFs (~1,000 pages)** | Streaming + Threaded OCR | Pages are inspected individually for digital text first; only pages lacking a text layer are rendered and OCR'd via a thread pool, with live progress updates every 0.5s. |

## 3. Database Schema

See [schema.sql](./schema.sql) for the full DDL.

```mermaid
erDiagram
  documents ||--o{ document_pages : has
  documents ||--o{ invoices : yields
  documents ||--o{ processing_events : logs
  invoices ||--o{ line_items : contains
  invoices ||--o{ validation_issues : flags
  invoices ||--o{ corrections : audits
```

- `documents`: File metadata, SHA-256 hash (for exact-file duplicate detection), status (`queued | processing | completed | needs_review | failed`), progress (`0-100`), attempts, and error message.
- `document_pages`: Per-page extracted text, extraction method (`digital | ocr | sheet`), and OCR confidence score.
- `invoices`: Structured invoice fields, `confidence` JSONB, `status` (`ok | needs_review | corrected`), and `search_tsv` (`TSVECTOR` with GIN index).
- `line_items`: Position-ordered line items (`description`, `quantity`, `unit_price`, `amount`).
- `validation_issues`: Rule violations (`MISSING_FIELD`, `SUBTOTAL_MISMATCH`, `TOTAL_MISMATCH`, `LINE_MISMATCH`, `DUPLICATE_INVOICE`, `NEGATIVE_AMOUNT`, etc.) with severity (`error | warning`).
- `processing_events`: Stage-level audit log with `duration_ms` for observability and metrics.
- `corrections`: Field-level audit trail for manual user edits.
