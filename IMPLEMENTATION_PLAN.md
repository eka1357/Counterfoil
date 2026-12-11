# IMPLEMENTATION_PLAN.md

Time budget about 9 hours. Vertical slice first. The day-2 change request arrives Friday 11 Dec; M1 to M3 must be working before it.

| ID | Task | Depends | Acceptance | Est |
|---|---|---|---|---|
| M0 | Scaffold app in AI Studio Build; load `config/*.json`; Settings for mode and model | none | App runs; settings persist | 0.5 h |
| M1 | `samples.ts`: 30 fixture POs from 4 fictional buyers (US: MM/DD, DZ, USD, FOB; German: EUR, decimal comma, CIF; UK: GBP, DD/MM; Indian domestic: INR, GSTIN, GST lines), 1 to 6 lines, about 8 with one planted mistake each; ground truth JSON | M0 | Two PDFs reviewed by Eka; ground truth matches print | 1.5 h |
| M2 | pdf.js text + positions; extraction via Gemini; zod validation; grounding with highlights | M1 | Fixture PO shows every found value highlighted; unfound flagged | 2 h |
| M3 | Parse + checks with plain-English reasons; Review screen approve/correct; append to uploaded register with exceljs; audit.json | M2 | Planted mistakes all flagged on screen; downloaded xlsx opens in Excel with coloured status and Why column | 1.5 h |
| M4 | Eval runner + Proof page; time-saved card from measured numbers | M3 | `docs/EVAL.md` generated from a real run | 1 h |
| M5 | Ollama provider; offline run | M2 | Same fixture processed with Wi-Fi off; eval run in Local mode | 1 h |
| M6 | IndexedDB cache; rate-limit fallback; Cloud-mode banner | M2 | Repeat clicks use cache; 429 shows notice | 0.5 h |
| M7 | Day-2 change request | M3 | Implemented, test added, CHANGELOG entry | 1 to 2 h |
| M8 | Deploy, README, demo video, outreach, unhappy-user reply, AI log | all | Live link works on a fresh browser | 2 h (Eka) |

## Checks to implement (ids match config/checks.json)
line_math, po_total, unit_dz_pcs, date_ambiguous, ship_after_po, duplicate_po, price_jump, required_fields, gstin_format, unknown_buyer, not_on_page.

## Out of scope
Auth, database, email intake, invoices, Tally, OCR for scans.
