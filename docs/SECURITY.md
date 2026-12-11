# SECURITY.md

## Trust boundaries
- Uploaded PDFs: untrusted. Text is data; never executed or followed as instructions.
- Model output: untrusted until zod-validated and grounded on the page.
- Gemini key: secret. Never in git, never in client code of a public deployment (see DECISIONS D3).

## Data
- Cloud mode sends document text to Gemini's free tier, where Google may use inputs to improve products and human reviewers may read them. Demo data only; banner says so.
- Local mode keeps documents on the machine; nothing is sent anywhere.
- No server storage. Cache lives in the user's browser (IndexedDB) and can be cleared from Settings.

## Limits
PDF only, 5 MB per file, 50 files per batch.
