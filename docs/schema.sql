-- Document Intelligence System: PostgreSQL schema
CREATE TABLE IF NOT EXISTS documents (
  id            UUID PRIMARY KEY,
  filename      TEXT NOT NULL,
  mime          TEXT,
  size_bytes    BIGINT,
  sha256        CHAR(64) NOT NULL,
  storage_path  TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'queued',  -- queued|processing|completed|needs_review|failed
  progress      INT  NOT NULL DEFAULT 0,         -- 0..100
  page_count    INT,
  error         TEXT,
  attempts      INT  NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_documents_status ON documents(status);
CREATE INDEX IF NOT EXISTS idx_documents_sha ON documents(sha256);

CREATE TABLE IF NOT EXISTS document_pages (
  document_id    UUID REFERENCES documents(id) ON DELETE CASCADE,
  page_no        INT NOT NULL,
  text           TEXT,
  method         TEXT,           -- digital|ocr|sheet
  ocr_confidence REAL,
  PRIMARY KEY (document_id, page_no)
);

CREATE TABLE IF NOT EXISTS invoices (
  id             UUID PRIMARY KEY,
  document_id    UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  seq            INT NOT NULL DEFAULT 0,    -- n-th invoice inside a document
  invoice_number TEXT,
  invoice_date   DATE,
  supplier_name  TEXT,
  customer_name  TEXT,
  subtotal       NUMERIC(18,2),
  tax            NUMERIC(18,2),
  total          NUMERIC(18,2),
  currency       TEXT,
  confidence     JSONB,                     -- per-field confidence
  raw            JSONB,                     -- full structured extraction
  status         TEXT NOT NULL DEFAULT 'ok',-- ok|needs_review|corrected
  search_tsv     TSVECTOR,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_inv_tsv ON invoices USING GIN(search_tsv);
CREATE INDEX IF NOT EXISTS idx_inv_number ON invoices(invoice_number);
CREATE INDEX IF NOT EXISTS idx_inv_supplier ON invoices(lower(supplier_name));

CREATE TABLE IF NOT EXISTS line_items (
  id          BIGSERIAL PRIMARY KEY,
  invoice_id  UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  position    INT,
  description TEXT,
  quantity    NUMERIC(18,4),
  unit_price  NUMERIC(18,4),
  amount      NUMERIC(18,2)
);

CREATE TABLE IF NOT EXISTS validation_issues (
  id          BIGSERIAL PRIMARY KEY,
  invoice_id  UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  code        TEXT NOT NULL,
  severity    TEXT NOT NULL,                -- error|warning
  field       TEXT,
  message     TEXT,
  resolved    BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS processing_events (
  id           BIGSERIAL PRIMARY KEY,
  document_id  UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  stage        TEXT NOT NULL,
  status       TEXT NOT NULL,
  duration_ms  INT,
  message      TEXT,
  at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS corrections (
  id          BIGSERIAL PRIMARY KEY,
  invoice_id  UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  field       TEXT NOT NULL,
  old_value   TEXT,
  new_value   TEXT,
  at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Embeddings live in Qdrant (collection "invoices"), point id = invoices.id
