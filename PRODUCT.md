# PRODUCT.md

## Problem (task D)
A 50-person export company's operations team spends hours every day copying details from purchase orders, invoices and emails into Excel. The owner wants to "use AI" but does not know where to start, and worries about mistakes and company data leaving the office.

## The one task we automate
**Buyer purchase orders into the order register.** Chosen because:
- It starts every order. A wrong quantity or ship date becomes a wrong shipment.
- Every buyer sends a different layout, which is where AI beats fixed templates.
- The data can be checked with arithmetic and rules, so mistakes are catchable.

Invoices and email amendments come later in the rollout, not in v1.

## Who has it
- **Ops executive (primary user).** Types 20 to 50 POs a day into the register. Measured on speed and zero mistakes. Does not want another app.
- **Owner (buyer of the solution).** Wants time back, fears silent mistakes and data leaks.

## How they cope today
Open the PDF, retype header and line items into Excel, eyeball totals, catch errors when the buyer complains. Common slips: dozens typed as pieces, US dates read as Indian dates, totals not re-added, the same PO entered twice.

## What Counterfoil does
1. Takes one or more PO PDFs (drag and drop) and optionally the team's existing register `.xlsx`.
2. Extracts header and line fields. Every value must be found word for word on the page, and is highlighted there.
3. Runs plain-English checks: line maths, PO total, DZ vs PCS, ambiguous dates by buyer locale, duplicate PO number, price jump against the last order, missing required fields, GSTIN format, unknown buyer.
4. Marks each row's check status as **Checks passed** or **Needs review** with the plain-English reason, and starts **every extracted row as Pending approval** — nothing the AI extracts enters the Excel sheet until a named person approves, corrects, or rejects it.
5. Returns the same register workbook with only approved rows appended (check status, approval record with approver & timestamp, Why column, source page reference), a **Weekly savings** sheet for the owner, and an audit log.
6. Runs in **Cloud mode** (Gemini free tier, demo data only) or **Local mode** (Ollama on the office laptop, works with Wi-Fi off).

## What it does not do (v1)
Scanned or handwritten POs (flagged for manual entry), PO changes sent as email text, invoices, posting into Tally, reading the inbox automatically.

## Answer to "I don't have time for another app"
Day to day there is nothing new to learn: drop the PO files and your register in, approve or fix rows in Review, get your register back. For clean batches, one click approves all rows that passed checks under your name. Next step is removing even that screen with an inbox forwarding rule.

## Success metrics
- Field accuracy on the fixture set (target 98% in Cloud mode; report Local honestly).
- **False passes: rows marked Checked that hold a wrong value. Target 0.** This is the metric that protects the owner.
- Planted mistakes caught (target 100%).
- Minutes saved: measured manual typing time per PO vs measured review time.

## Rollout plan
1. Shadow week: Counterfoil runs on the same POs the team types; nobody changes how they work; compare.
2. One ops executive, top three buyers, reviewing only yellow rows.
3. Whole team, then supplier invoices.
A field stays human-checked until it has a clean shadow week. Owner gets a weekly line: documents, auto-checked share, corrections, minutes saved.
