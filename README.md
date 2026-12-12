# Counterfoil

**Your purchase orders go in, your Excel comes back checked, and nothing is saved until a person approves it.**

Take-home task for NiyamKavach AI Labs (Associate, AI Enablement). I picked **problem D: AI adoption in a 50-person export company.**

| | |
|---|---|
| **Live demo** | https://counterfoil-gray.vercel.app/ (made-up sample data only: click **Try with sample POs**) |
| **Demo video (2:37)** | https://youtu.be/7UlpFRGUcZQ |
| **Run it yourself** | `npm install && npm run dev` (details in [How to run](#how-to-run)) |

## In 30 seconds

An export company's operations team retypes every buyer purchase order into an Excel order register. I picked the one task where AI helps most: **turning buyer PO PDFs into checked rows in that register.**

The AI is only allowed to point at text printed on the page. Plain code reads the numbers and runs the checks an ops person would: line maths, totals, dozens vs pieces, ambiguous dates, duplicate POs, price jumps. Every value is highlighted on the PDF, every problem comes with a plain-English reason, and **nothing reaches the sheet until a named person approves it.** You get your own Excel file back with the approved rows added, plus a weekly count of hours saved for the owner. It can also run on an office laptop with no internet.

| Test set | Model | Fields right | Lines right | Planted mistakes caught | **Wrong values marked "Checked"** | Speed |
|---|---|---|---|---|---|---|
| 30 sample POs | Gemini 3.5 Flash-Lite (cloud) | 100% | 100% | 9 / 9 | **0** | 1.7 s per PO |
| 10 held-out POs, run once | Gemini 3.5 Flash-Lite (cloud) | 100% | 100% | 3 / 3 | **0** | 1.7 s per PO |
| 30 sample POs | qwen2.5:7b (local, laptop CPU) | 72.3% | 31.6% | 9 / 9 | **0** | 262 s per PO |

The bold column is the one that matters: a wrong value that slips through marked as fine. It is zero in every run, including the weak local model, because grounding, checks and human approval catch what the model gets wrong. Full results: [docs/EVAL.md](docs/EVAL.md).

## Where each task item is

| Task item | Section |
|---|---|
| Problem picked, live link, how to run, video | Top of this page and [How to run](#how-to-run) |
| The problem and my solution | [1](#1-the-problem-and-who-has-it), [2](#2-what-counterfoil-does-and-doesnt-do), [3](#3-how-id-know-it-works), [4](#4-rollout-plan) |
| Working first version | Live link above, code in `src/` |
| Maintenance and the day-2 change | [5](#5-maintenance-the-day-2-change-and-keeping-it-running) |
| Reaching users | [6](#6-reaching-users) |
| Talking to users | [7](#7-talking-to-users) |
| AI log | [8](#8-ai-log) and [docs/AI_LOG.md](docs/AI_LOG.md) |

## 1. The problem and who has it

**Who has it:** the operations executives at a 50-person exporter. In Bengaluru that is often garments, incense, essential oils or engineering parts. Buyer POs arrive as PDF attachments, every buyer with its own layout, and each one is retyped into the order register: PO number, ship date, and every style, quantity and price. The owner wants to "use AI" but is afraid of two things: the AI making mistakes nobody notices, and company documents leaving the office.

**How they cope today:** open the PDF, retype it, eyeball the total, move on. The expensive errors are small ones: dozens typed as pieces, a US buyer's 03/04 read as 3 April when it means 4 March, a total nobody re-added, the same PO entered twice. They surface when goods ship wrong or the buyer complains.

**Why this task first:** it starts every order, so an error here becomes a wrong shipment. Every buyer's layout is different, which is where AI beats fixed templates. And the numbers can be checked with arithmetic, so mistakes are catchable. Invoices and emailed amendments come later in the rollout.

## 2. What Counterfoil does (and doesn't do)

**What it does**

1. Takes PO PDFs (drag and drop) and, optionally, your existing register `.xlsx`.
2. Asks the AI one narrow question per field: *where on the page is it printed?* The AI returns the exact text. It never converts, calculates or guesses. A value that can't be found word for word on the page is flagged.
3. Code reads the numbers using each buyer's habits (US dates are MM/DD, German decimals use commas) and runs checks with plain-English reasons, for example *"Line 3: 120 x 85,00 = 10.200,00 but the PO says 12.000,00"*. Harmless things, like a clean dozens-to-pieces conversion, appear as notes rather than warnings, so a yellow row means something is actually wrong.
4. Shows the PDF with every value highlighted, next to what will be saved ("03/04/2027" becomes "4 Mar 2027").
5. Requires a named person to approve, correct or reject. Approving all clean POs at once still records who approved.
6. Gives back **your own workbook** with the approved rows added, a "Weekly savings" sheet and an `audit.json`. Your original file is not overwritten.
7. Runs in **Cloud mode** (Gemini; on the live site the key stays on the server) or **Local mode** (Ollama on the office laptop, works with Wi-Fi off).

**What it doesn't do yet**

- Scanned or handwritten POs: these are marked "Needs manual entry".
- PO changes sent as email text, supplier invoices, posting into Tally, or reading the inbox on its own.
- Local mode works but is slow on a laptop CPU (about 4 minutes per PO). It needs an office PC with a GPU to be practical.

## 3. How I'd know it works

**Before go-live (done).** An eval runs the full pipeline on generated POs with known answers: 30 fictional POs from four buyers (plus one buyer with an unknown date format), each with its own layout, 9 of them with one planted mistake. A separate held-out set of 10 POs (new seed, new PO numbers and styles) was run once, after all tuning, with nothing changed afterwards. [docs/EVAL.md](docs/EVAL.md) is written only by the eval script, never by hand.

I track four numbers: field accuracy, line accuracy, planted mistakes caught, and **false passes**, meaning rows marked "Checked" that hold a wrong value. False passes are the ones that hurt the owner, so the target is zero.

**Time saved.** Counterfoil takes about 2 seconds to read a PO, and the app measures how long a person actually spends reviewing each one. The other half of the sum, how long the team takes to type a PO by hand today, should come from the client's own people rather than from me typing synthetic POs, so it is measured during the shadow week (section 4) and entered once in Settings. The app then calculates weekly hours saved as *(POs approved x manual minutes per PO - measured review time) / 60*. Until that baseline exists, it says "Needs baseline" instead of guessing.

**Honest limits.** Every test PO came from the same generator, so 100% means "accurate on clean digital POs it hasn't seen before", not "accurate on anything a buyer might send". I also adjusted the prompt and one sample price after early runs on the main set (recorded in the AI log); the held-out set was untouched. Real layouts and scans are the open risk, which is exactly what the shadow week below is for.

**After go-live.** Share of POs that pass checks, corrections per 100 POs (from the audit log), false passes found in spot checks (target 0), and minutes per PO from the Owner tab.

## 4. Rollout plan

1. **Shadow week.** Counterfoil runs on the same POs the team types by hand. Nobody changes how they work; I compare its rows with theirs. This measures accuracy and time saved on real POs.
2. **One person, top three buyers.** One ops executive uses it for real and only checks the yellow rows. A field stays fully human-checked until it has a clean shadow week.
3. **The whole team**, then supplier invoices.

The owner gets one line a week: POs processed, share that passed checks, corrections, hours saved. The data question is settled up front: real documents go through Local mode or a paid Gemini tier, whose terms exclude using them to improve Google's products. The free tier is for demo data only.

## 5. Maintenance: the day-2 change and keeping it running

**The change request:** *"Nothing the AI extracts may go into the sheet until a person approves it. And show me, the owner, a weekly count of the hours it saves."*

**What I changed.** Approval is now separate from the automated checks and enforced in the core code, not just on screen: the register writer refuses any row without an approval record. Every approval, correction (old value to new) and rejection is recorded with a name and time. A new Owner tab shows each week's POs approved, corrections, review time and hours saved, and the same table is written as a "Weekly savings" sheet in the downloaded workbook and as CSV. Details in [CHANGELOG.md](CHANGELOG.md).

**How I checked nothing broke.** Unit tests went from 18 to 23 with this change (35 today), and I re-ran the live eval on both the main and held-out sets: still 100% accuracy and zero false passes.

**What I'd ask the owner.** Who is allowed to approve? Does one click on "approve all clean POs" count as approval, or must each PO be opened? Which day does the week start? Should the baseline be per person or for the whole team? Do you want the weekly number on WhatsApp or email, or is the Excel sheet enough?

**Keeping it running for a real client.** This got tested for real during the build: Google retired `gemini-2.5-flash` for new keys and every call started failing. Because the model name is a setting, the fix was one line, and I re-ran both evals on `gemini-3.5-flash-lite` before switching. The app now tells the user in plain English that the AI model isn't available and where to change it, instead of showing an error code. For a client I would also:

- re-run the held-out eval on every model or prompt change, and block the release if false passes go above zero;
- review the audit log weekly, turning repeated corrections into new checks or config changes;
- add a new buyer by recording its date, number and unit habits in `config/buyers.json`, plus one sample PO and a test (fields and checks are config, not code);
- keep the API key on the server only, rate-limited, on a project without billing for demos;
- watch the "Needs manual entry" rate, the early sign that buyers have started sending scans or new layouts.

## 6. Reaching users

Ten real Bengaluru businesses that likely have this problem. Public information only; **none of them were contacted.** For firms this size the decision-maker is usually the owner or managing director, and the daily user would be the merchandising or export operations head.

| # | Business | What they export | Size | Decision-maker to reach | Public contact route |
|---|---|---|---|---|---|
| 1 | Camellia Clothing Ltd (RT Nagar) | Shirts for Indian and international brands, since 1991 | 51-200 | Managing Director | [camellia.co.in](https://www.camellia.co.in/) (office contact on home page) |
| 2 | Praana Textiles Pvt Ltd (BTM Layout head office, Tiruppur factory) | Private-label clothing | 51-200 | Founder / MD | [praanatextiles.com/contact](https://www.praanatextiles.com/contact) |
| 3 | Aay-Jay Exports | Women's fashion garments, mainly to Europe | 11-50 | Owner | [aayjayexports.in](http://www.aayjayexports.in/) (Contact) |
| 4 | Hula Global (Koramangala) | Apparel sourcing and manufacturing | 11-50 | Founder | [hulaglobal.com/pages/contact](https://hulaglobal.com/pages/contact) |
| 5 | Finesse Couture | Bridal and evening gowns, wholesale to buyers worldwide | about 40 | Owner | [finesse-couture.com contact page](https://finesse-couture.com/policies/contact-information) |
| 6 | Chamundi Agarbathi India Pvt Ltd (Magadi Main Road) | Incense sticks, cones and dhoop | Not public | Managing Director | [chamundiagarbathi.com/pages/contact](https://www.chamundiagarbathi.com/pages/contact) |
| 7 | Natura Ayur (Carmelaram) | Essential oils, bulk supply and export | Not public | Founder | [naturaayur.com](https://www.naturaayur.com/essential-oils) (sales contact on site) |
| 8 | Nisha Silk Exports | Spun silk yarn to the US, Canada, UK and Nepal | Not public | Proprietor | [nishasilkexports.com](https://nishasilkexports.com/) (Contact Us) |
| 9 | Precision Engineering Products Pvt Ltd (Peenya) | Machined components and presses | Not public | Managing Director | [precisionengineeringproducts.com/contact-us](https://precisionengineeringproducts.com/contact-us/) |
| 10 | Scion Agricos Pvt Ltd (Vignana Kendra) | Agricultural export, import and trade execution | about 20 | Director | [scionagricos.com contact page](https://www.scionagricos.com/blank-1) |

Sizes come from RevenueBase's public list of Bangalore clothing exporters (November 2026 snapshot) or LinkedIn company data where available.

**WhatsApp message**

> Hi, I'm Eka from Bengaluru. Does your team still retype buyer POs into Excel? I've built a small tool that fills your order sheet from the PO PDF, checks the totals, dozens vs pieces and dates, and saves nothing until your team approves it. Could I show you in 10 minutes using one of your POs? Happy to come to your office.

**Email**

> **Subject:** Retyping buyer POs into Excel? A 10-minute demo on one of yours
>
> Hello,
>
> I'm Eka, and I'm building Counterfoil in Bengaluru. Many export teams still copy every buyer PO into their order sheet by hand, and the costly mistakes are small ones: dozens typed as pieces, a US date read the Indian way, a total nobody re-added.
>
> Counterfoil reads the PO, fills the rows in your own Excel file, checks those things automatically, and marks anything doubtful with the reason. Nothing goes into your sheet until someone on your team approves it, and it can run on an office laptop without the internet, so your documents never leave the building.
>
> Could I show you in 10 minutes, using one of your own POs or a dummy one? If it doesn't save your team time, I'll tell you so.
>
> Thanks,
> Eka

**60-second demo script**

| Time | Say | Show |
|---|---|---|
| 0:00 | "Your team gets buyer POs as PDFs and types each one into this Excel, line by line. The costly mistakes are small ones." | A PO next to the register |
| 0:10 | "Watch. I drop today's POs and our register in." | Drop the files; rows appear in about 2 seconds each |
| 0:20 | "Green means every check passed. Click any number and it shows you exactly where it is on the PDF." | Click a quantity; the page zooms to it |
| 0:30 | "This one is yellow. Line 3 says 120 times 85 is 12,000. It's 10,200. It was caught before it reached your sheet." | The line-maths warning |
| 0:40 | "Nothing is saved until you approve. Approve, download, and it's your same Excel with the new rows." | Approve all clean POs, download |
| 0:50 | "And if documents can't leave the office, it runs on this laptop with Wi-Fi off. Shall we try it on your next ten POs?" | Local mode badge |

## 7. Talking to users

> "I tried your app yesterday. It's confusing and I don't have time for another app. Why should I use this?"

**My reply**

> Thank you for trying it, and for telling me straight. You're right: if it feels like one more app to learn, it isn't doing its job. It should take less of your time than typing, not more.
>
> Here's all it needs from you: drop today's PO PDFs and your order Excel in. It fills the rows and marks only the ones that need your eye in yellow, with the reason. You check those, click approve, and download your same Excel back. Nothing goes into your sheet until you say so.
>
> Could I sit with you for 15 minutes tomorrow and put your next five POs through it together? If it doesn't save you time on those, I'll say so and we'll stop.

**What I changed because of it (already in the build)**

- Cut the start screen to two buttons and numbered the flow: 1. Drop POs, 2. Review, 3. Register.
- Stopped flagging harmless things (clean dozens conversions, dates from buyers whose format we know) as problems, so yellow now means "look at this".
- Ask for the approver's name right where they click Approve, instead of sending them to Settings.
- Replaced error codes with plain English that says what to do next.

**What I'd change next**

- Take the app out of the daily path: forward POs to an email address and get the updated register back, opening Counterfoil only to check yellow rows.
- Sit with the user for their first ten POs and time it. The target is a clean PO approved in under 30 seconds.

## 8. AI log

**Tools and plans used**

- **Antigravity CLI 1.5.16** with Gemini 4 Hydrogen, signed in on a Google AI Pro trial account (not my main account). It wrote most of the code from my specs.
- **Claude (claude.ai, Pro plan)** helped me pick the problem, wrote the planning docs and build prompts, reviewed every build step and the live UI in a browser, found the 10 businesses above, and drafted this README.
- **Inside the product:** Gemini API free tier (`gemini-3.5-flash-lite`) for the demo, Ollama `qwen2.5:7b` for Local mode.

The rules asked for free plans only. Two of my tools were on paid tiers: Claude Pro, and a Google AI Pro trial for Antigravity. Everything inside the product runs on free tiers. I'm stating this plainly so you can judge it yourself.

**Key prompts:** the planning docs ([AGENTS.md](AGENTS.md), [PRODUCT.md](PRODUCT.md), [ARCHITECTURE.md](ARCHITECTURE.md), [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md)) and the build prompt ([AI_STUDIO_PROMPT.md](AI_STUDIO_PROMPT.md)) were the main instructions. Every later prompt and its outcome is in [docs/AI_LOG.md](docs/AI_LOG.md).

**What the AI got wrong (selected)**

- Generated sample POs with US ports as the port of loading (an Indian exporter loads at an Indian port) and no supplier on the PO. Caught in review and regenerated.
- Reported "100% accuracy" from an oracle run that never called a model. Replaced with live runs and a held-out set.
- Used a Gemini model that had been retired (HTTP 404). Switched and re-evaluated.
- Gemini added currency codes to totals until the prompt asked for numbers only. I changed that prompt and one sample price after early runs, as disclosed above.
- Flagged harmless dozens conversions as warnings, so most US POs turned yellow. Split checks into warnings and notes.
- Bulk approval logged zero review time, which overstated hours saved. It now measures real time on screen.
- A stale dev server kept serving an old file and the page went blank while all tests passed. Since then every change is checked in a browser, not just by tests.
- The build baked the developer's model name into the production bundle. Fixed in `vite.config.ts`.

**What I did myself**

- Picked problem D and decided to build a fresh project rather than reuse an older one.
- Chose to build locally in Antigravity instead of Google AI Studio, so the repo, tests, eval and a local model would all run on my own machine.
- Set up the Gemini key, installed Ollama with `qwen2.5:7b`, and ran Local mode and its eval on my laptop.
- Set up the GitHub repo and deployed the app on Vercel's free plan.
- Drove each build step, checked the result in the running app before moving on, and fixed environment problems along the way: a retired model name in my config, the wrong Ollama model tag, and a stale dev server.
- Decided to measure the manual baseline with the client's own team during the shadow week, rather than timing myself on synthetic POs.

## How to run

You need Node.js (LTS). For Cloud mode, get a free Gemini API key at https://aistudio.google.com/apikey.

```bash
npm install
cp .env.example .env.local      # Windows: copy .env.example .env.local
# put your key in GEMINI_API_KEY and set GEMINI_MODEL=gemini-3.5-flash-lite
npm run dev                     # open http://localhost:5173 and click "Try with sample POs"
```

**Local mode (offline):** install [Ollama](https://ollama.com), run `ollama pull qwen2.5:7b`, set the `OLLAMA_ORIGINS` environment variable to `http://localhost:5173` (Windows: `setx OLLAMA_ORIGINS "http://localhost:5173"`), restart Ollama, then choose Local in Settings.

**Tests and evals**

```bash
npm test                                     # unit tests
npm run eval -- --mode cloud                 # 30 sample POs
npm run eval -- --mode cloud --set holdout   # 10 held-out POs
npm run eval -- --mode local                 # Ollama (slow on a laptop CPU)
```

**Deploy (Vercel Hobby, free):** import this repository in Vercel, set `GEMINI_API_KEY` and `GEMINI_MODEL=gemini-3.5-flash-lite` as environment variables, and deploy. The browser never sees the key: [api/extract.ts](api/extract.ts) calls Gemini on the server, with a 200 KB request cap and 20 requests per 10 minutes per IP.

## Repository map

| Path | What's there |
|---|---|
| `src/core/` | The pipeline, with no UI code: PDF reading, extraction, grounding, parsing, checks, approval, register writing, owner stats, eval, sample and held-out generators |
| `src/ui/` | The screens: Drop POs, Review, Register, Owner, Proof, Settings |
| `api/extract.ts` | Server function that keeps the Gemini key off the browser |
| `config/` | Fields, buyers and checks as JSON, so most changes are config plus a test |
| `docs/EVAL.md` | Eval results, written only by the eval script |
| `docs/AI_LOG.md` | Every AI prompt, result, mistake and fix |
| `CHANGELOG.md`, `DECISIONS.md` | The day-2 change and the design decisions |
| `PRODUCT.md`, `ARCHITECTURE.md` | Product scope and system design |
