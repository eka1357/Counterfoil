# Counterfoil 3-Minute Demo Voiceover Script

Paced at roughly 130 words per minute, timed to `demo/counterfoil-demo.mp4`.

### Scene 1: Title card (00:00 - 00:04)
- **Line (~10 words):** "Counterfoil turns buyer purchase orders into a checked Excel register."

### Scene 2: The problem (00:04 - 00:14)
- **Line (~19 words):** "Operations teams at small exporters receive PDFs in different buyer layouts and retype every field into Excel by hand."

### Scene 3: Add POs (00:14 - 00:34)
- **Line (~22 words):** "Drop in your existing Excel register and a batch of purchase orders. Counterfoil reads all six POs in about 2.3 seconds each."

### Scene 4: Review & grounding (00:34 - 00:55)
- **Line (~28 words):** "Click any quantity and the PDF zooms straight to it. The AI only points at printed text; code parses the buyer date so 03/04/2027 becomes 4 March 2027."

### Scene 5: Real problem (00:55 - 01:05)
- **Line (~22 words):** "Harmless conversions stay green as notes, so yellow means something is actually wrong, like a line total that does not add up."

### Scene 6: Approval & Excel export (01:05 - 01:22)
- **Line (~28 words):** "On day two the owner asked for a strict rule: nothing enters Excel until a named person approves it. Only approved rows are written back to your workbook."

### Scene 7: Owner view (01:22 - 01:35)
- **Line (~20 words):** "The Owner tab tracks measured review time, while hours saved waits for the team manual baseline measured in week one."

### Scene 8: Proof (01:35 - 01:58)
- **Line (~27 words):** "Proof shows saved runs on Cloud 30 POs at 100.0%, 10 held-out POs at 100.0%, and Local 30 POs at 72.3%, with 0 wrong values marked Checked."

### Scene 9: Local mode (01:58 - 02:23)
- **Line (~28 words):** "Switch to Local mode with Ollama when documents cannot leave the office. Sped up 23x here on a laptop CPU. Only localhost is contacted; nothing leaves this laptop."

### Scene 10: Rollout & close (02:23 - 02:31)
- **Line (~20 words):** "Start with a shadow week, then one person, then the whole team. The AI points. Code checks. A person approves."

## Add your voice recording

Record `voice.m4a` and merge it with the silent video:

```bash
ffmpeg -i demo/counterfoil-demo.mp4 -i voice.m4a -c:v copy -c:a aac -shortest demo/counterfoil-demo-voice.mp4
```
