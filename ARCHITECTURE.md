# ARCHITECTURE.md

## Shape
Single-page web app, built in Google AI Studio Build (React + TypeScript + Vite + Tailwind). No backend database. Everything runs in the browser except the model call.

```
PO PDF ──pdf.js──► page text + item boxes
                     │
                     ▼
         Model (Gemini or Ollama) returns {field: source_text}
                     │   validated with zod
                     ▼
     Grounding: find each source_text in the page items ─► highlight boxes
                     │   not found ⇒ flag "not on the page"
                     ▼
     Parse: numbers/dates/units from source_text using buyer locale
                     │
                     ▼
     Checks (config/checks.json) ─► Checked | Needs review + reasons
                     │
                     ▼
     Review screen: page with highlights beside fields; approve or correct
                     │
                     ▼
     Register: append rows to uploaded .xlsx (exceljs) ─► download + audit.json
```

## Modules (`src/`)
- `core/pdf.ts` text and item positions via pdfjs-dist.
- `core/extract.ts` builds the prompt from `config/fields.json`, calls the provider, validates with zod.
- `core/providers/gemini.ts`, `core/providers/ollama.ts` same interface: `extract(text, schema) => Promise<RawExtraction>`.
- `core/ground.ts` whitespace-normalised exact match; on several matches prefer the one nearest the field label or line.
- `core/parse.ts` locale-aware numbers and dates; returns `ambiguous` instead of guessing.
- `core/checks.ts` one function per check id, reasons in plain English.
- `core/register.ts` read existing workbook, append rows, style status, add Why and Source columns.
- `core/eval.ts` runs the pipeline over `fixtures/` and scores against ground truth.
- `core/samples.ts` jsPDF generator for fixture POs plus ground truth JSON.
- `ui/` Upload, Review, Register, Proof (eval + time saved), Settings (mode, model).

## Providers
- **Cloud**: `@google/genai`, model name from settings. Free tier only; on 429 show a clear message and use cached results for fixtures.
- **Local**: `fetch` to `http://localhost:11434/api/chat` with `format` set to the JSON schema. Requires Ollama with `OLLAMA_ORIGINS` allowing the app origin. Works offline when the app is served locally (`npm run dev`).

## Caching
Results cached in IndexedDB by SHA-256 of the file, so reviewers clicking fixtures do not burn quota.

## Why no backend
Nothing to store server-side, and keeping documents in the browser (plus Local mode) answers the owner's data worry. The one exception is keeping the Gemini key off the client in a public deployment; see `DECISIONS.md` D3.
