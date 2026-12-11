# DESIGN_SYSTEM.md

## Direction: "ledger paper"
A working tool for people who live in Excel. Calm, dense, tabular, trustworthy. It should look like a well-kept register, not a marketing site. No gradients, no glass, no bento grids, no decorative animation.

## Tokens
| Token | Value | Use |
|---|---|---|
| `--paper` | #FAFAF7 | page background |
| `--surface` | #FFFFFF | panels |
| `--ink` | #1C2430 | text |
| `--ink-muted` | #5B6573 | secondary text |
| `--rule` | #E3E1DA | table lines, borders |
| `--accent` | #1F4E79 | primary actions, links (ledger blue) |
| `--ok` | #2E7D4F | Checked |
| `--review` | #B7791F | Needs review |
| `--review-bg` | #FFF4DC | review row / highlight fill |
| `--error` | #B42318 | failed document |

- Type: **IBM Plex Sans** for UI, **IBM Plex Mono** for numbers, PO numbers and source text (tabular figures). Scale 12 / 14 / 16 / 20 / 28.
- Spacing: 4 px base (4, 8, 12, 16, 24, 32). Radius 4 px max. Shadows: one level only, for the page viewer.
- Icons: lucide (check, alert-triangle, file-text, download, wifi-off).
- Motion: 150 ms fades for state changes only; respect `prefers-reduced-motion`.

## Key screens
1. **Drop zone**: "Drop PO PDFs here. Add your register (.xlsx) to append to it." Shows mode badge (Cloud or Local, with wifi-off icon).
2. **Review**: left, the PDF page with highlights (amber for flagged values, blue outline for the selected field); right, fields table and the reasons list. Clicking a field scrolls the page to its highlight. Keyboard: J/K next/previous document, A approve, E edit.
3. **Register**: preview of appended rows exactly as they will look in Excel, then Download.
4. **Proof**: eval table and minutes-saved card.

## States
Loading (per document progress), empty (sample POs button), error (document-level, batch continues), rate-limited (cached results notice), offline (Local mode only), partial (some fields not found).

## Accessibility
WCAG 2.2 AA contrast, visible focus rings in `--accent`, all actions reachable by keyboard, status never shown by colour alone (icon + word).
