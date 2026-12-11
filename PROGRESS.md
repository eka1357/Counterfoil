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
  - **Tests**: 18 → 23 → 27 → **28 tests** passing across 6 files (`npx vitest run --configLoader native`) + `npx tsc --noEmit` (0 errors) + `npx vite build` passing.
  - **Checks severity (`warning` vs `note`), Saved-as preview & active review timer**:
    - Finished separating blocking warnings (`severity: 'warning'`) from informational notes (`severity: 'note'`) via `hasBlockingWarnings` (`src/core/checks.ts`, `pipeline.ts`, `App.tsx`, `ReviewScreen.tsx`, `DropZoneScreen.tsx`). Valid `DZ -> PCS` conversions and known-buyer ambiguous dates stay `checks_passed` with calm notes, while `PCS` printed at 12x per-dozen baseline price (`HL-2795`) triggers a blocking `unit_dz_pcs` warning.
    - Added `"Saved as"` normalized preview column (`formatSavedAsValue`) and human-readable local timestamps (`formatLocalDateTime`) in Review and Register preview, plus active visible review-time tracking (`activeReviewMs` / `accumulateActiveReviewMs`) in `approval.ts` & `ReviewScreen.tsx`.
  - **Live Cloud eval** (`gemini-3.5-flash-lite`, post-severity update): main 30 POs 100.0% field/line accuracy, 9/9 caught, 0 false passes, 1.67 s/doc; held-out 10 POs 100.0% field/line accuracy, 3/3 caught, 0 false passes, 1.72 s/doc ([docs/EVAL.md](docs/EVAL.md)).
  - **Live Local eval** (`npm run eval -- --mode local` on `qwen2.5:7b`, 96% CPU): 72.3% field accuracy, 31.6% line accuracy, 9/9 planted mistakes caught, **0 false passes**, 4/30 errors, 261.99 s/doc ([docs/EVAL.md](docs/EVAL.md)).
  - **Label-prefix & Local mode hardening**: deterministic leading-label stripping (`stripLeadingFieldLabel` in `src/core/ground.ts`, recorded in `strippedPrefix` & `audit.json`), worked example in `extract.ts`, Ollama `temperature: 0` + `keep_alive: '10m'`, and `Sec / doc` + average `s/doc` in batch table.
  - Updated `CHANGELOG.md`, `PRODUCT.md`, `DECISIONS.md`, `.gitignore`, and `docs/AI_LOG.md`.

## Next
- **M8**: Live deployment (D3), README completion, demo video, outreach.

## Blockers / open
- D3: how to host without exposing the key on a free plan (verify in AI Studio or Vercel `/api/extract`).
- Windows sandbox blocks `.git` creation/writes inside `run_command` (`Permission denied`); if git push cannot run from the sandbox, Eka will run the exact git commands locally.
- Measure stopwatch manual minutes/PO over 10 fixtures and enter in Settings / `config/checks.json`.
