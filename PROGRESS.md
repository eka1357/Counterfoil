# PROGRESS.md

_Last updated: 11 Dec 2026_

## Done
- Problem D picked and confirmed to NiyamKavach (10 Dec).
- Planning docs and config created.
- **M0–M6**: Scaffolded React+TS+Tailwind app, 30-PO fictional sample generator (with `Kaveri Knit Exports Pvt Ltd` Supplier block, Indian Ports of Loading, foreign `port_of_discharge`, Harbor Lane `DZ`/`PCS` mix & `03/04/2027` date), `pdfjs-dist` extraction, Gemini + Ollama providers, grounding, locale parsing, all 11 checks, ExcelJS register append + `audit.json`, Proof page + `npm run eval`, IndexedDB cache + 429 fallback.
- **M7 (Day-2 change request)**:
  - Enforced mandatory human approval gate in `src/core/approval.ts` & `src/core/register.ts` (`UnapprovedRowError` on unapproved/rejected rows, required Approver name in Settings, Approve / Correct then approve / Reject with reason / Approve all rows that passed checks, approved-only Excel download + pending counts).
  - Added weekly owner hours-saved tracking (`src/core/ownerStats.ts`, persisted in IndexedDB, **Owner** tab grouped by ISO Monday week, `"Weekly savings"` Excel worksheet, CSV export, `"Needs baseline, not calculated"` when stopwatch baseline is unset).
  - Updated `DEFAULT_GEMINI_MODEL` to `gemini-3.5-flash-lite` after live API returned 404 on `gemini-2.5-flash` for new users.
  - **Tests**: 18 → **23 tests** passing across 5 files (`npx vitest run --configLoader native`) + `npx tsc --noEmit` (0 errors).
  - **Live Cloud eval** (`npm run eval -- --mode cloud --model gemini-3.5-flash-lite`) wrote [docs/EVAL.md](docs/EVAL.md): 100.0% field accuracy, 100.0% line accuracy, 9/9 planted mistakes caught, **0 false passes**, 1.91 s/doc.
  - Updated `CHANGELOG.md`, `PRODUCT.md`, `DECISIONS.md`, `.gitignore`, and `docs/AI_LOG.md`.

## Next
- **M8**: Git commit & push to `https://github.com/eka1357/Counterfoil.git` (`main`), live deployment (D3), local Ollama offline eval (`npm run eval -- --mode local`), README completion, demo video, outreach.

## Blockers / open
- D3: how to host without exposing the key on a free plan (verify in AI Studio or Vercel `/api/extract`).
- Windows sandbox blocks `.git` creation/writes inside `run_command` (`Permission denied`); if git push cannot run from the sandbox, Eka will run the exact git commands locally.
- Measure stopwatch manual minutes/PO over 10 fixtures and enter in Settings / `config/checks.json`.
