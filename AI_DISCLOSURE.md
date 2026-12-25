# Disclosure of AI-Assisted Development

In accordance with the assessment deliverables, this document discloses how AI tools were used during development:

1. **AI Coding Assistant**: Used for architectural planning, scaffolding the NestJS API, Python worker modules, Next.js UI components, pytest test suites, and synthetic dataset/evaluation scripts.
2. **Runtime AI Models (Application)**:
   - **Extraction**: Groq API (`openai/gpt-oss-20b`, with optional Cloudflare Workers AI or Google Gemini support) at `temperature=0` with JSON mode and a source-text grounding post-processor (no rule-based regex fallback).
   - **Embeddings**: Cloudflare Workers AI (`@cf/baai/bge-base-en-v1.5`) or Google Gemini Embeddings (`gemini-embedding-001`), with a deterministic local n-gram/word hashing fallback when no embedding API key is configured.
   - **OCR**: `RapidOCR` (ONNX Runtime) for scanned PDFs and image files.
3. **Verification**: All backend unit tests, API end-to-end tests, and evaluation metrics were executed locally against the actual codebase and measured directly.
