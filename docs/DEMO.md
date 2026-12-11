# DEMO.md

## 3-minute video
1. **0:00 Problem (20 s).** An ops executive retyping a PO into Excel. Stopwatch shows the measured manual time.
2. **0:20 Clean PO (40 s).** Drop the PO and the register. Rows come back Checked. Click Qty: the page scrolls and the number lights up.
3. **1:00 Bad PO (40 s).** US buyer, 50 DZ, date 03/04/2027. Row turns yellow: "50 DZ = 600 PCS" and "this buyer writes MM/DD, so 4 Mar 2027, please confirm". Approve with the fix.
4. **1:40 Wi-Fi off (30 s).** Switch to Local mode, turn Wi-Fi off on camera, process another PO.
5. **2:10 Proof (30 s).** Eval table: accuracy, mistakes caught, false passes 0. Minutes saved per 10 POs.
6. **2:40 Rollout (20 s).** Shadow week, one person, then the team.

## Demo data
Fixtures from `src/core/samples.ts`, all fictional. Keep two "hero" POs (one clean, one with planted mistakes) cached so the demo never waits on the API.

## Fallbacks
Cached results if Gemini rate-limits. Pre-pulled Ollama model before recording offline.
