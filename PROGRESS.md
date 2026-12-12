# PROGRESS.md

_Last updated: 12 Dec 2026_

## Done
- Problem D picked and confirmed to NiyamKavach (10 Dec).
- Planning docs and config created.
- **M0–M6**: Scaffolded React+TS+Tailwind app, 30-PO fictional sample generator (with `Kaveri Knit Exports Pvt Ltd` Supplier block, Indian Ports of Loading, foreign `port_of_discharge`, Harbor Lane `DZ`/`PCS` mix & `03/04/2027` date), `pdfjs-dist` extraction, Gemini + Ollama providers, grounding, locale parsing, all 11 checks, ExcelJS register append + `audit.json`, Proof page + `npm run eval`, IndexedDB cache + 429 fallback.
- **M7 (Day-2 change request)**:
  - Enforced mandatory human approval gate in `src/core/approval.ts` & `src/core/register.ts` (`UnapprovedRowError` on unapproved/rejected rows, required Approver name in Settings, Approve / Correct then approve / Reject with reason / Approve all rows that passed checks, approved-only Excel download + pending counts).
  - Added weekly owner hours-saved tracking (`src/core/ownerStats.ts`, persisted in IndexedDB, **Owner** tab grouped by ISO Monday week, `"Weekly savings"` Excel worksheet, CSV export, `"Needs baseline, not calculated"` when stopwatch baseline is unset).
  - Updated `DEFAULT_GEMINI_MODEL` to `gemini-3.5-flash-lite` after live API returned 404 on `gemini-2.5-flash` for new users.
  - **Tests**: 18 → 23 → 27 → 28 → 30 → 31 → **35 tests** passing across 7 files (`npx vitest run --configLoader native`) + `npx tsc --noEmit` (0 errors) + `npx vite build` passing + end-to-end browser verification via `agent-browser` (desktop & mobile, 0 console/page errors).
  - **Vercel `/api/extract` serverless proxy (resolves D3)**:
    - Added [api/extract.ts](api/extract.ts) (`POST` `{ documentText, schema, model }`, 200 KB body cap -> `413`, 20 req / 10 min per-IP rate limit -> `429`, server-side `process.env.GEMINI_API_KEY` never logged or returned) and [vercel.json](vercel.json).
    - Updated `GeminiProvider` in production builds (`import.meta.env.PROD`) to call `/api/extract`; dev (`npm run dev`) and Local mode (Ollama) remain unchanged.
    - Hosted demo hides the browser API key input in Settings, keeps the `"Made-up data only"` banner, and shows a note linking to `README#how-to-run` for Local mode.
    - Updated `DECISIONS.md` D3 and `README.md` deployment instructions.
  - **Baseline wiring, grouped notes & plain-English provider errors**:
    - Wired `checksConfig.time.manual_minutes_per_po` + `_note` as the shipped default baseline (still `null` until stopwatch measurement `X` is supplied), with Settings override & reset and note display on Owner/Proof.
    - Added `groupCheckNotes` (`2 lines converted from dozens: 20 DZ = 240 PCS, 30 DZ = 360 PCS`), 2-line wrap on batch Notes (`line-clamp-2`), and non-truncated document selector in Review.
    - Added plain-English provider error mapping (`src/core/providers/errors.ts`, `ProviderConfigError`, `isNonRetryableProviderError`) for missing/invalid Gemini keys, retired/missing models, rate limits, timeouts, offline/Ollama CORS errors, 5xx outages, and unreadable AI JSON.
  - **UX & robustness polish (A4–A6, B7–B14)**:
    - **A4**: Error rows labeled `Needs manual entry`, non-approvable, excluded from bulk approval and `pendingCount` (`partitionRegisterDocuments` splits out `errorCount`/`errorRowsCount`).
    - **A5**: Single editable manual baseline in Settings; read-only in Owner and Proof with link to Settings.
    - **A6**: Ollama 10-minute `AbortController` timeout (`OLLAMA_TIMEOUT_MS`, `ProviderTimeoutError`, no retry on timeout) and live `"Still working"` elapsed-time message during slow extraction.
    - **B7–B14**: 3-step primary nav (`1. Drop POs`, `2. Review`, `3. Register`) + secondary group (`Owner`, `Proof`, `Settings`) + mobile menu; single primary Drop-zone button defaulting to `"Try with sample POs"` in production; `"Generate samples"` moved to Proof; plain batch chips & single-row-per-PO table; PDF zoom controls, click-to-zoom on highlights, and `"Next that needs a look"`; reordered Register preview columns; owner-language Owner tab (`Week of ...`); Proof showing saved `docs/EVAL.md` benchmarks by default; `font-mono-tabular` restricted to numbers and printed text.
    - Fixed `vite.config.ts` so `vite build` never bakes `.env.local`'s `GEMINI_MODEL` override into production bundles.
  - **Checks severity (`warning` vs `note`), Saved-as preview & active review timer**:
    - Finished separating blocking warnings (`severity: 'warning'`) from informational notes (`severity: 'note'`) via `hasBlockingWarnings` (`src/core/checks.ts`, `pipeline.ts`, `App.tsx`, `ReviewScreen.tsx`, `DropZoneScreen.tsx`). Valid `DZ -> PCS` conversions and known-buyer ambiguous dates stay `checks_passed` with calm notes, while `PCS` printed at 12x per-dozen baseline price (`HL-2795`) triggers a blocking `unit_dz_pcs` warning.
    - Added `"Saved as"` normalized preview column (`formatSavedAsValue`) and human-readable local timestamps (`formatLocalDateTime`) in Review and Register preview, plus active visible review-time tracking (`activeReviewMs` / `accumulateActiveReviewMs`) in `approval.ts` & `ReviewScreen.tsx`.
  - **Live Cloud eval** (`gemini-3.5-flash-lite`, post-severity update): main 30 POs 100.0% field/line accuracy, 9/9 caught, 0 false passes, 1.67 s/doc; held-out 10 POs 100.0% field/line accuracy, 3/3 caught, 0 false passes, 1.72 s/doc ([docs/EVAL.md](docs/EVAL.md)).
  - **Live Local eval** (`npm run eval -- --mode local` on `qwen2.5:7b`, 96% CPU): 72.3% field accuracy, 31.6% line accuracy, 9/9 planted mistakes caught, **0 false passes**, 4/30 errors, 261.99 s/doc ([docs/EVAL.md](docs/EVAL.md)).
  - **Label-prefix & Local mode hardening**: deterministic leading-label stripping (`stripLeadingFieldLabel` in `src/core/ground.ts`, recorded in `strippedPrefix` & `audit.json`), worked example in `extract.ts`, Ollama `temperature: 0` + `keep_alive: '10m'`, and `Sec / doc` + average `s/doc` in batch table.
  - Updated `CHANGELOG.md`, `PRODUCT.md`, `DECISIONS.md`, `.gitignore`, and `docs/AI_LOG.md`.

  - **Inline approver prompt & live link**:
    - Added inline `"Who's approving?"` prompt in the Review action bar (`ReviewScreen.tsx` & `App.tsx`) on first Approve / Correct / Reject / Approve-all when no approver name is set — saves the name to Settings and completes the action in one click, while keeping `MissingApproverError` enforcement intact.
    - Added live deployment URL `https://counterfoil-gray.vercel.app/` to `README.md`.
  - **Automated 3-minute demo video pipeline (`scripts/video/record.ts`, `scripts/video/build.ts`)**:
    - Recorded real live runs from `http://localhost:5173` (Cloud `gemini-3.5-flash-lite`: 6 POs in `2.26 s/doc` avg; Local Ollama `qwen2.5:7b` on `PO-8812_DuplicatePO.pdf`: `199.65s`, network audit confirmed only `localhost:5173` and `localhost:11434` contacted).
    - Built `demo/counterfoil-demo.mp4` (1920x1080, 30 fps, H.264 CRF 20, `150.60s`, `5.77 MB`, silent), `demo/captions.srt`, `demo/voiceover.md`, `demo/scenes.json`, and `demo/README.md`; ignored `demo/*.mp4`, `demo/*.webm`, and `demo/frames/` in `.gitignore`.

## Next
- **M8**: Record narration from `demo/voiceover.md` (`voice.m4a` -> mux), add video link to `README.md`, send outreach.

## Blockers / open
- Measure stopwatch manual minutes/PO over 10 fixtures and enter in `config/checks.json` + `src/config/checks.json` (`docs/BASELINE.md`).
