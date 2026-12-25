# DocIntel — Natural Walkthrough Script (English)

**Target Duration:** ~80–90 seconds  
**Voice:** User's ElevenLabs Cloned Voice (conversational pacing with natural pauses & fillers)

---

## Scene 1 — Introduction & Dashboard (`s1`)
> "Hey everyone, I'm Mahmudur Rahman Imon. So, uh... today I want to walk you through DocIntel — an AI-powered Document Intelligence System I built for automating, uh... document ingestion, extraction, validation, and semantic search."

## Scene 2 — Multi-Format Upload & Background Pipeline (`s2`)
> "So here on the main dashboard... you can batch-upload PDFs, scanned images, Excel workbooks, and CSV files. And, uh... behind the scenes, every file is verified by magic bytes, queued in Redis using BullMQ, and then... processed asynchronously by a Python worker with PyMuPDF, RapidOCR, and pandas."

## Scene 3 — PDF Extraction & Anti-Hallucination Grounding (`s3`)
> "Now let's open a processed PDF. As you can see... it shows the original document right next to the extracted fields. Using Groq LLM with source-text grounding, every value is checked against the actual text so it, uh... never invents missing fields. And if needed, you can edit any field inline and hit save to re-validate instantly."

## Scene 4 — Multi-Sheet Excel & Document-Type Awareness (`s4`)
> "Also, not every file is an invoice, right? So, uh... for multi-sheet Excel files like this mentor payment workbook, it parses every sheet into a clean table viewer... and classifies the records as payroll or ledger data, without throwing fake invoice errors."

## Scene 5 — Hybrid Search & Cross-Verification (`s5`)
> "Then over here in Search... you can combine PostgreSQL keyword filtering with Qdrant semantic search. And in Cross-verify... you can compare PDF-to-PDF or PDF-to-Excel records to catch any mismatches right away."

## Scene 6 — Testing, Evaluation & Closing (`s6`)
> "Everything is backed by 39 passing automated tests, and, uh... evaluated on a labeled dataset with 96.5% field accuracy and 100% document success rate. So yeah, that's DocIntel — thanks for watching, and you can check out more at imonmrahman.com."
