# Evaluation Results (`docs/EVAL.md`)

_Generated automatically on 2026-12-11T05:24:58.357Z. Never hand-edit these numbers._

## Summary

| Metric | Result |
|---|---|
| Mode | cloud |
| Model | `gemini-3.5-flash-lite` |
| Documents evaluated | 30 (79 line items) |
| Field accuracy | 100.0% |
| Line-item accuracy | 100.0% |
| Planted mistakes caught | 9 / 9 (missed: 0) |
| **False passes** (Checked with wrong value) | **0** |
| Seconds per document | 1.91 s |

## Per-document breakdown

| Document | Buyer | Planted mistake | Status | Fields | Lines | Flags | False passes |
|---|---|---|---|---|---|---|---|
| HL-2701_HarborLane.pdf | US | — | needs_review | 22/22 | 2/2 | unit_dz_pcs, date_ambiguous | 0 |
| HL-2702_HarborLane.pdf | US | — | needs_review | 34/34 | 4/4 | unit_dz_pcs | 0 |
| HL-2703_HarborLane.pdf | US | — | checks_passed | 16/16 | 1/1 | — | 0 |
| HL-2704_HarborLane.pdf | US | — | needs_review | 40/40 | 5/5 | unit_dz_pcs | 0 |
| HL-2705_HarborLane.pdf | US | — | needs_review | 28/28 | 3/3 | unit_dz_pcs | 0 |
| HL-2706_HarborLane.pdf | US | — | needs_review | 46/46 | 6/6 | unit_dz_pcs | 0 |
| NW-2711_Nordwerk.pdf | DE | — | checks_passed | 28/28 | 3/3 | — | 0 |
| NW-2712_Nordwerk.pdf | DE | — | checks_passed | 22/22 | 2/2 | — | 0 |
| NW-2713_Nordwerk.pdf | DE | — | checks_passed | 40/40 | 5/5 | — | 0 |
| NW-2714_Nordwerk.pdf | DE | — | checks_passed | 16/16 | 1/1 | — | 0 |
| NW-2715_Nordwerk.pdf | DE | — | checks_passed | 34/34 | 4/4 | — | 0 |
| KF-2721_KestrelFinch.pdf | GB | — | checks_passed | 22/22 | 2/2 | — | 0 |
| KF-2722_KestrelFinch.pdf | GB | — | checks_passed | 34/34 | 4/4 | — | 0 |
| KF-2723_KestrelFinch.pdf | GB | — | checks_passed | 28/28 | 3/3 | — | 0 |
| KF-2724_KestrelFinch.pdf | GB | — | checks_passed | 46/46 | 6/6 | — | 0 |
| KF-2725_KestrelFinch.pdf | GB | — | checks_passed | 16/16 | 1/1 | — | 0 |
| SG-2731_Saptagiri.pdf | IN | — | checks_passed | 22/22 | 2/2 | — | 0 |
| SG-2732_Saptagiri.pdf | IN | — | checks_passed | 28/28 | 3/3 | — | 0 |
| SG-2733_Saptagiri.pdf | IN | — | checks_passed | 34/34 | 4/4 | — | 0 |
| SG-2734_Saptagiri.pdf | IN | — | checks_passed | 16/16 | 1/1 | — | 0 |
| SG-2735_Saptagiri.pdf | IN | — | checks_passed | 40/40 | 5/5 | — | 0 |
| NW-2791_LineMathError.pdf | DE | line_math | needs_review | 28/28 | 3/3 | line_math | 0 |
| KF-2792_TotalMismatch.pdf | GB | po_total | needs_review | 22/22 | 2/2 | po_total | 0 |
| PO-8812_DuplicatePO.pdf | US | duplicate_po | needs_review | 16/16 | 1/1 | duplicate_po | 0 |
| MO-2794_AmbiguousDate.pdf | UNKNOWN | date_ambiguous | needs_review | 16/16 | 1/1 | unknown_buyer, date_ambiguous | 0 |
| HL-2795_DozensUnit.pdf | US | unit_dz_pcs | needs_review | 16/16 | 1/1 | unit_dz_pcs | 0 |
| KF-2796_PriceJump.pdf | GB | price_jump | needs_review | 16/16 | 1/1 | price_jump | 0 |
| SG-2797_MissingShipDate.pdf | IN | required_fields | needs_review | 15/15 | 1/1 | required_fields | 0 |
| SG-2798_InvalidGSTIN.pdf | IN | gstin_format | needs_review | 16/16 | 1/1 | gstin_format | 0 |
| NW-2799_ShipBeforePO.pdf | DE | ship_after_po | needs_review | 16/16 | 1/1 | ship_after_po | 0 |

## Held-out set

_Generated automatically on 2026-12-11T05:47:05.613Z (seed `20261211`, 10 unseen POs, single run with no post-eval tuning). Never hand-edit these numbers._

### Summary (Held-out set)

| Metric | Result |
|---|---|
| Mode | cloud |
| Model | `gemini-3.5-flash-lite` |
| Documents evaluated | 10 (16 line items) |
| Field accuracy | 100.0% |
| Line-item accuracy | 100.0% |
| Planted mistakes caught | 3 / 3 (missed: 0) |
| **False passes** (Checked with wrong value) | **0** |
| Seconds per document | 1.73 s |

### Per-document breakdown (Held-out set)

| Document | Buyer | Planted mistake | Status | Fields | Lines | Flags | False passes |
|---|---|---|---|---|---|---|---|
| HO-9101_HarborLane.pdf | US | — | needs_review | 28/28 | 3/3 | unit_dz_pcs | 0 |
| HO-9102_Nordwerk.pdf | DE | — | checks_passed | 22/22 | 2/2 | — | 0 |
| HO-9103_KestrelFinch.pdf | GB | — | checks_passed | 22/22 | 2/2 | — | 0 |
| HO-9104_Saptagiri.pdf | IN | — | checks_passed | 22/22 | 2/2 | — | 0 |
| HO-9105_HarborLane.pdf | US | — | checks_passed | 16/16 | 1/1 | — | 0 |
| HO-9106_Nordwerk.pdf | DE | — | checks_passed | 16/16 | 1/1 | — | 0 |
| HO-9107_Saptagiri.pdf | IN | — | checks_passed | 16/16 | 1/1 | — | 0 |
| HO-9108_LineMathError.pdf | US | line_math | needs_review | 22/22 | 2/2 | line_math | 0 |
| HO-9109_AmbiguousDate.pdf | UNKNOWN | date_ambiguous | needs_review | 16/16 | 1/1 | unknown_buyer, date_ambiguous | 0 |
| HO-9110_PriceJump.pdf | GB | price_jump | needs_review | 16/16 | 1/1 | price_jump | 0 |
