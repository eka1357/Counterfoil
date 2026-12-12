# Counterfoil 3-Minute Demo Video

Automated pipeline that records the live Counterfoil app (`http://localhost:5173`) with Playwright and builds a captioned 1920x1080 30 fps H.264 MP4 with `ffmpeg`.

## Prerequisites

1. **`ffmpeg` and `ffprobe`** on `PATH` (Windows: `winget install Gyan.FFmpeg`).
2. **Playwright Chromium**: `npm install && npx playwright install chromium`.
3. **Counterfoil dev server** running in Cloud mode (`gemini-3.5-flash-lite`) at `http://localhost:5173`:
   ```bash
   # Ensure GEMINI_API_KEY and GEMINI_MODEL=gemini-3.5-flash-lite are in .env.local
   npm run dev
   ```
4. **Ollama** running at `http://localhost:11434` with `qwen2.5:7b` pulled and CORS enabled for `http://localhost:5173`:
   ```bash
   ollama pull qwen2.5:7b
   # Windows: setx OLLAMA_ORIGINS "http://localhost:5173" and restart Ollama
   ```

## Re-running

1. **Record the live app** (outputs `demo/raw-recording.webm`, `demo/scenes.json`, and ledger cards in `demo/frames/`):
   ```bash
   npm run video:record
   ```
   Optional crisp desktop capture on Windows if needed:
   ```bash
   npx tsx scripts/video/record.ts --capture gdigrab
   ```

2. **Build the captioned MP4, SRT, voiceover script, and inspection stills**:
   ```bash
   npm run video:build
   ```
   Or inspect stills first before encoding:
   ```bash
   npx tsx scripts/video/build.ts --stills-only
   npx tsx scripts/video/build.ts --encode-only
   ```

## Outputs

- `demo/counterfoil-demo.mp4` — final 1920x1080, 30 fps H.264 (CRF 20) video, at most 3:00, silent (ignored by git).
- `demo/captions.srt` — SubRip captions timed to `demo/counterfoil-demo.mp4`.
- `demo/voiceover.md` — scene-by-scene narration script (~130 wpm) with timestamps.
- `demo/scenes.json` — recorded scene boundaries and measured runtime metrics (`avg s/doc`, Proof metrics, Local mode network host audit).

## Adding your narration

Record `voice.m4a` following `demo/voiceover.md` and mux it into the video:

```bash
ffmpeg -i demo/counterfoil-demo.mp4 -i voice.m4a -c:v copy -c:a aac -shortest demo/counterfoil-demo-voice.mp4
```
