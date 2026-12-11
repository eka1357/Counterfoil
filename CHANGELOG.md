# CHANGELOG

## 0.2.0 — Day-2 change request (11 Dec 2026)
Requested by the owner: *"Nothing the AI extracts may go into the sheet until a person approves it. And show me, the owner, a weekly count of the hours it saves."*

### What changed
- **Mandatory approval gate (`src/core/approval.ts`, `src/core/register.ts`)**:
  - Separated automated check results (`Checks passed` / `Needs review` / `Error`) from human approval (`Pending approval` / `Approved` / `Corrected` / `Rejected`). Every extracted row now starts as `Pending approval`, including rows that pass all checks.
  - Enforced the gate in `src/core/register.ts`: `appendToRegisterWorkbook` validates every row via `assertAllApprovedForRegister` and throws a typed `UnapprovedRowError` if any unapproved or rejected row is passed.
  - Added full approval records (`approverName`, `timestamp`, `action`: `approved | corrected | rejected`, `reason`, and `edits` old → new). Editing any field logs the diff and resets approval to `Pending approval`.
  - Settings now requires a non-blank **Approver name** before anyone can approve, correct, or reject rows.
  - Review screen adds **Approve**, **Correct then approve**, **Reject (with reason)**, and **Approve all rows that passed checks** (which still records the approver and reports how many rows and POs it approved).
  - Register screen displays pending approval counts alongside approved counts, and **Download** exports only approved/corrected rows while telling the user how many rows remain pending.
- **Weekly hours saved for the owner (`src/core/ownerStats.ts`, `src/ui/OwnerScreen.tsx`)**:
  - Records review duration per document (from first open in Review to approval/rejection) in `audit.json` and persists review events in IndexedDB across browser sessions.
  - Added the **Owner** tab grouped by ISO week (Monday start): POs approved, rows approved, rows corrected, rows rejected, total review time, manual baseline minutes per PO (entered once in Settings as *"measured by stopwatch"*; shows `"Needs baseline, not calculated"` when unset), and `hours saved = (POs approved × baseline − review time) / 60`.
  - Added a `"Weekly savings"` worksheet to the downloaded `.xlsx` workbook and a **Export CSV** button on the Owner tab.

### How we checked nothing broke
- **Test counts**: before **18 tests** (4 files) → after **23 tests** (5 files) passing (`npx vitest run --configLoader native`), plus `npx tsc --noEmit` with 0 errors. New tests verify `UnapprovedRowError` enforcement on unapproved/rejected rows, required approver & rejection reason, bulk approval counts/approver recording, edit logging (`old -> new`), and weekly hours-saved maths (empty baseline, positive baseline, ISO Monday week boundaries).
- **Live Cloud eval (`npm run eval -- --mode cloud --model gemini-3.5-flash-lite`)** over all 30 fictional POs (79 line items) recorded in [docs/EVAL.md](docs/EVAL.md):
  - Field accuracy: **100.0%**
  - Line-item accuracy: **100.0%**
  - Planted mistakes caught: **9 / 9** (missed: 0)
  - False passes: **0**
  - Errors: **0 / 30**
  - Speed: **1.91 s/doc**

### Questions for the owner
1. **Who may approve?** Can any ops executive approve, or must a supervisor approve POs that had check flags or manual corrections?
2. **Bulk approval of all-green rows:** Does one-click *"Approve all rows that passed checks"* count for your sign-off rule, or should operators open every single PO individually?
3. **Week start day:** Is ISO Monday the right week boundary, or do your weekly reviews/payroll run on a different day (e.g., Sunday or Saturday)?
4. **Baseline scope:** Should the stopwatch manual minutes-per-PO baseline be one company-wide average, or tracked per ops executive / buyer?
5. **Delivery of weekly summary:** Is having the weekly hours-saved table in the Owner tab and the `"Weekly savings"` Excel sheet enough, or do you also want an automated weekly email/WhatsApp summary?

## 0.1.0
- First version: PO extraction with grounding, checks, review, register append, Cloud and Local modes.
