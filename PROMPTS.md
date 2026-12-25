# AI Prompts

## 1. Invoice Information Extraction Prompt (`worker/docworker/extraction.py`)

Used by the configured LLM provider (Groq `openai/gpt-oss-20b`, Cloudflare Workers AI, or Gemini) with `temperature=0` and JSON output mode (no rule-based regex fallback):

```text
You are an invoice information extraction engine.
Extract data ONLY from the document text below. Rules:
- Never invent or guess values. If a field is absent or unclear, use null.
- Dates as ISO YYYY-MM-DD. Amounts as plain numbers (no currency symbols or thousand separators).
- currency is a 3-letter ISO code only if explicit in the text (symbol or code), else null.
- line_items: every purchased row with description, quantity, unit_price, amount (null where missing).
- confidence: 0..1 for each of invoice_number, invoice_date, supplier_name, customer_name, subtotal, tax, total, currency.
Return a single JSON object with keys: invoice_number, invoice_date, supplier_name, customer_name, subtotal, tax, total, currency, line_items, confidence.

DOCUMENT TEXT:
<extracted text up to MAX_LLM_CHARS>
```

### Anti-Hallucination Grounding
All LLM outputs pass through `ground(result, source_text)` in `worker/docworker/extraction.py`, which checks that every extracted string, date (across common formats), numeric value, and currency appears in the source text. Any ungrounded value is discarded (`null`) and logged in `grounding_notes`.
