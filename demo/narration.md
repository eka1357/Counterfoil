# Counterfoil demo video: narration

Final cut: `demo/counterfoil-demo-final.mp4` (not in git), 2:37 long, 1920x1080, 30 fps.

- 0:00 to 0:30: intro made with Arcade AI Video (free plan, "Made with Arcade" watermark), voice "Waverly".
- 0:30 to the end: the real app, re-cut from `demo/raw-recording.webm` with zooms and captions.
  Narration made with Kokoro-82M, an open-source text-to-speech model (Apache-2.0), run locally and free.
  Voice: an even blend of Kokoro's af_heart and af_bella voices, picked as the closest match to Waverly
  by pitch and timbre, then EQ'd and loudness-matched to the intro (-16.4 LUFS).
  The local-model wait is sped up 32x and labelled on screen.

| Starts at | Line |
|---|---|
| 0:30.5 | Here's the real app, with made-up data. The team's existing Excel register is loaded, and I add six sample orders from four buyers. Each one is read in about two seconds. |
| 0:45.9 | Every value links back to the text printed on the PDF. Click one, and the page zooms straight to it. The model only points at the text. Code does the reading, in each buyer's format, so this month-first date is saved as the fourth of March. |
| 1:05.9 | Harmless changes stay as notes. Yellow means something is actually wrong, like this line total that doesn't add up. |
| 1:15.7 | On day two, the owner asked for one rule: nothing goes into Excel until a person approves it. Approving asks for a name, and only approved rows can be downloaded. |
| 1:30.5 | The owner's tab shows how long review takes. Hours saved stays blank until the team times its manual work in week one. |
| 1:41.4 | I tested it on thirty sample orders with nine planted mistakes, then on ten held-out orders, run once. In cloud mode, every field was right and every mistake was caught. The local model is less accurate, but no run ever marked a wrong value as checked. |
| 2:01.3 | When documents can't leave the office, switch to local mode. The model runs on this laptop with Ollama. It's slow on a CPU, so this part is sped up. |
| 2:16.1 | The shaky result goes to review, and the network check shows only local host was contacted. |
| 2:23.2 | Roll it out in three steps: a shadow week next to the manual process, then one person, then the whole team. The AI points. Code checks. A person approves. |
