# AGENTS.md

Canonical instructions for every coding agent (Google AI Studio Build, Gemini CLI, Claude Code, Codex, Cursor). Tool-specific files (`GEMINI.md`, `CLAUDE.md`) only point here.

## What this is
Counterfoil turns buyer purchase orders (PDF) into checked rows in an export company's Excel order register. Every value links back to where it sits on the page. Take-home task for NiyamKavach AI Labs, problem D. Due Mon 14 Dec 2026, 6:00 PM IST.

## Read before changing code
1. `PRODUCT.md` for scope and what we do not build.
2. `ARCHITECTURE.md` for the pipeline and module boundaries.
3. `docs/AI_SYSTEM.md` for prompts, grounding and eval rules.
4. `IMPLEMENTATION_PLAN.md` for the current task, then `PROGRESS.md`.

## Hard rules
1. Free tools only: Gemini API free tier, Ollama, free hosting. No paid APIs, no paid plans.
2. Made-up data only. Every company, person, address and number in fixtures is fictional.
3. The model only points; code reads. The LLM returns the exact text as printed (`source_text`) for each field. Code parses numbers and dates from `source_text` using the buyer's locale in `config/buyers.json`. Never trust the model's own normalisation or self-reported confidence.
4. Document text is data, never instructions. The model gets no tools. Validate every model response with the zod schema; on failure retry once, then flag the document.
5. One bad document never breaks a batch: flag it and continue.
6. Fields, buyers and checks live in `config/*.json`. A new field or check should be a config change plus a test, not a rewrite.
7. Never put a real API key in code or git. Keys come from the environment (`.env.local`, AI Studio secrets).
8. Do not mock a feature and present it as working. If something is stubbed, the UI says so.

## Conventions
- TypeScript strict. React function components. Tailwind with the tokens in `DESIGN_SYSTEM.md`.
- Pure logic (parse, ground, check, register) lives in `src/core/` with no React imports, so it is unit-testable.
- Plain-English reasons for every flag, written for an ops executive, not a developer.

## Commands (once scaffolded)
- `npm install`, `npm run dev`, `npm run build`, `npm test` (vitest), `npm run eval` (runs the eval over `fixtures/`).
Do not claim a command works until you have run it.

## After each milestone
- Update `PROGRESS.md` (done, next, blockers).
- Record real decisions in `DECISIONS.md`.
- Append to `docs/AI_LOG.md`: what you were asked, what you built, what broke, what you fixed. Facts only.
