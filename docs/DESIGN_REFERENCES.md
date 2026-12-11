# DESIGN_REFERENCES.md

**Research limitation:** these were chosen from knowledge of the libraries, not inspected live in this session. Verify components before use.

| Category | Pick | Why | Rejected |
|---|---|---|---|
| Foundation | Tailwind CSS (AI Studio default) + hand-built components using `DESIGN_SYSTEM.md` tokens | Few screens, dense tables; no library needed | Heavy kits add weight and a generic look |
| Component reference | shadcn/ui table, dialog, tabs patterns: https://ui.shadcn.com/docs/components/data-table | Accessible, unstyled enough to match ledger look | Aceternity, Magic UI: decorative, wrong tone |
| Inspiration | Mobbin, "data table" and "document review" flows in finance tools: https://mobbin.com/ | Real product UI, not marketing pages | Awwwards, Dribbble: style over function |
| Animation | None beyond CSS transitions | Tool for daily work | GSAP, Lenis, Motion: not needed |
| Specialised | pdf.js viewer with custom highlight layer: https://mozilla.github.io/pdf.js/ | Needed for page-level evidence | Full PDF viewer frameworks: too heavy |
| Fonts | IBM Plex Sans / Mono: https://fonts.google.com/specimen/IBM+Plex+Sans | Tabular figures, serious tone | |
| Icons | Lucide: https://lucide.dev/icons/ | Matches stroke weight of Plex | |
