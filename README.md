# Counterfoil

Forward a purchase order and Counterfoil keeps a checked record in your Excel, with every number linked back to the original.

**Task:** NiyamKavach AI Labs take-home, problem D (AI adoption in a 50-person export company).

- **Live link:** TODO
- **Demo video (3 min):** TODO
- **Repository docs:** [PRODUCT](PRODUCT.md) · [ARCHITECTURE](ARCHITECTURE.md) · [AI system](docs/AI_SYSTEM.md) · [Eval results](docs/EVAL.md) · [Decisions](DECISIONS.md)

## How to run
Cloud mode (demo data only):
1. `cp .env.example .env.local` and add a free Gemini API key from https://aistudio.google.com/apikey
2. `npm install && npm run dev`

Local mode (real data, works offline):
1. Install Ollama from https://ollama.com and pull the model named in `DECISIONS.md` D6.
2. Allow the app origin: set `OLLAMA_ORIGINS=http://localhost:5173` and restart Ollama.
3. `npm run dev`, open Settings, choose Local.

Exact commands are confirmed in `PROGRESS.md` once tested.

## The problem and who has it
See [PRODUCT.md](PRODUCT.md). TODO: Eka's own summary in two paragraphs.

## What Counterfoil does and doesn't do
See [PRODUCT.md](PRODUCT.md#what-counterfoil-does).

## How we'd know it works
See [docs/EVAL.md](docs/EVAL.md) and the time-saved measurement. TODO.

## Rollout plan
See [PRODUCT.md](PRODUCT.md#rollout-plan).

## Maintenance and change log
See [CHANGELOG.md](CHANGELOG.md). TODO: day-2 change request and how I'd keep it running for a real client.

## Reaching users
TODO: 10 Bengaluru exporters (decision-maker role, public contact route), one WhatsApp message, one email, 60-second demo script.

## Talking to users
TODO: reply to "I tried your app yesterday. It's confusing and I don't have time for another app. Why should I use this?" and what I'd change.

## AI log
See [docs/AI_LOG.md](docs/AI_LOG.md).
