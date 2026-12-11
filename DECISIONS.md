# DECISIONS.md

## D1 Build in Google AI Studio as a browser app (React + TypeScript)
Free, fast to iterate, and Gemini is native there. Python was the first plan but AI Studio Build generates web apps. Consequence: PDF handling via pdf.js, Excel via exceljs, no server.

## D2 The model points, code reads
LLM returns exact printed text per field; code parses and checks. Alternatives rejected: letting the model normalise values (silent conversions, e.g. DZ to PCS, MM/DD to DD/MM) and using model confidence scores (not calibrated). Consequence: every value is grounded on the page and checks are deterministic and testable.

## D3 Hosting and the API key (RESOLVED — Vercel Hobby + `/api/extract`)
A key in client code is exposed.
- **Dev (`npm run dev`)**: Vite injects `GEMINI_API_KEY` from `.env.local` in dev only; `vite build` emits an empty string so no developer key is ever bundled into `dist/`.
- **Production (Vercel Hobby, free)**: Exported to GitHub (`eka1357/Counterfoil`) and deployed via `vercel.json` with one serverless function ([api/extract.ts](api/extract.ts)) holding `process.env.GEMINI_API_KEY` server-side.
- **Controls on `/api/extract`**: `POST` only, 200 KB max request body (`413`), per-IP in-memory rate limiting of 20 requests per 10 minutes (`429`), key never logged or returned. In hosted production builds, Cloud mode calls `/api/extract`, hides the browser API-key field, keeps the made-up-data banner, and notes that Local mode requires running the app locally.

## D4 Local mode via Ollama from the browser
Answers "data leaving the office" and gives the Wi-Fi-off demo. Needs `OLLAMA_ORIGINS` set. Accuracy and speed are reported honestly next to Cloud mode.

## D5 Excel in, Excel out
User uploads the register they already use and gets it back with rows appended, rather than a new dashboard. Reason: the unhappy-user brief ("no time for another app").

## D6 Models & Build Decisions
- **Gemini model**: `gemini-3.5-flash-lite` (editable in Settings and via `GEMINI_MODEL`). Checked live on 11 Dec 2026: `gemini-2.5-flash` returned HTTP 404 (`no longer available to new users`), while `gemini-3.5-flash-lite` achieved 100.0% field accuracy, 100.0% line accuracy, 9/9 planted mistakes caught, 0 false passes, and 1.91 s/doc across the 30-PO suite (`docs/EVAL.md`).
- **Ollama model**: `qwen2.5:7b` (editable in Settings and via `OLLAMA_MODEL`), using Ollama `/api/chat` with `format` set to the JSON schema, `temperature: 0`, and `keep_alive: '10m'`. Tested live on 11 Dec 2026 (running 96% CPU / 4% GPU on dev machine): 72.3% field accuracy, 31.6% line-item accuracy, 9/9 planted mistakes caught, **0 false passes**, 4/30 timeout/fetch errors, 261.99 s/doc (`docs/EVAL.md`). Grounding + deterministic checks + mandatory approval gate caught every error with zero false passes.
- **Fonts & offline CSS**: Bundled `@fontsource/ibm-plex-sans` and `@fontsource/ibm-plex-mono` directly into Vite assets rather than Google Fonts CDN so Local mode works identically with Wi-Fi off.
- **Dev vs Prod env handling**: `vite.config.ts` injects `.env.local`'s `GEMINI_API_KEY` only during `vite serve` (`command === 'serve'`) and emits an empty string in `vite build`, ensuring a production bundle never embeds a developer's key. Users on static builds can paste a key into Settings (stored only in browser `localStorage`) or use Local mode.

## D7 Mandatory human approval gate & weekly owner savings (Day-2)
- Automated check results (`Checks passed` / `Needs review`) are strictly separate from human approval (`Pending approval` / `Approved` / `Corrected` / `Rejected`). `register.ts` enforces this in `src/core/` by refusing to write any row without a valid approval record (`UnapprovedRowError`).
- Weekly hours-saved telemetry (`OwnerReviewEvent`) is persisted in IndexedDB across sessions and aggregated by ISO week (Monday start) in `src/core/ownerStats.ts`, with a `"Weekly savings"` sheet written into every downloaded `.xlsx` workbook and CSV export.
