import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type BrowserContext, type Locator, type Page } from 'playwright';
import { buildSampleRegisterXlsx } from '../../src/core/register.ts';
import { generateSampleFixtures } from '../../src/core/samples.ts';

export interface ProofTabMetrics {
  label: string;
  fieldAccuracy: string;
  lineAccuracy: string;
  mistakesCaught: string;
  falsePasses: string;
  secondsPerDoc: string;
}

export interface HostContactRecord {
  host: string;
  count: number;
  sampleUrls: string[];
}

export interface RecordedSceneEntry {
  id: number;
  name: string;
  kind: 'static' | 'video';
  durationSec?: number;
  cardPath?: string;
  startSec?: number;
  endSec?: number;
  subCues?: Record<string, number>;
}

export interface ScenesManifest {
  rawVideoPath: string;
  rawVideoDurationSec: number;
  captureMode: 'playwright' | 'gdigrab';
  recordedAt: string;
  zoomFactor: number;
  metrics: {
    measuredAvgSecPerDoc: number;
    measuredAvgSecText: string;
    proofTabs: ProofTabMetrics[];
    localHosts: HostContactRecord[];
    localWaitRawSec: number;
    localPoDurationText: string;
    localPoStatusText: string;
  };
  scenes: RecordedSceneEntry[];
}

const APP_URL = 'http://localhost:5173';
const OLLAMA_URL = 'http://localhost:11434';
const EXPECTED_CLOUD_MODEL = 'gemini-3.5-flash-lite';
const EXPECTED_LOCAL_MODEL = 'qwen2.5:7b';
const ALLOWED_LOCAL_HOSTS = new Set(['localhost:5173', 'localhost:11434']);
const PAGE_ZOOM = 1.1;

function parseCaptureMode(): 'playwright' | 'gdigrab' {
  const args = process.argv.slice(2);
  const idx = args.indexOf('--capture');
  if (idx !== -1 && args[idx + 1] === 'gdigrab') {
    return 'gdigrab';
  }
  return 'playwright';
}

function checkFfmpegInstalled(): void {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'pipe' });
  } catch {
    console.error(
      'ffmpeg is not installed or not on PATH.\nInstall it on Windows with:\n  winget install Gyan.FFmpeg',
    );
    process.exit(1);
  }
}

function probeVideoDurationSec(filePath: string): number {
  const out = execFileSync(
    'ffprobe',
    [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      filePath,
    ],
    { encoding: 'utf8' },
  ).trim();
  const parsed = Number.parseFloat(out);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Could not probe valid duration for ${filePath}: "${out}"`);
  }
  return parsed;
}

async function checkPrerequisites(): Promise<void> {
  checkFfmpegInstalled();

  try {
    const res = await fetch(APP_URL, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
  } catch (err) {
    console.error(
      `Dev server at ${APP_URL} is not reachable (${err instanceof Error ? err.message : String(err)}).\n` +
        'Start it with: npm run dev (in Cloud mode with GEMINI_MODEL=gemini-3.5-flash-lite).',
    );
    process.exit(1);
  }

  try {
    const res = await fetch(`${OLLAMA_URL}/api/tags`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = (await res.json()) as { models?: Array<{ name?: string }> };
    const names = (data.models ?? []).map((m) => m.name ?? '').filter(Boolean);
    const hasQwen = names.some((n) => n === EXPECTED_LOCAL_MODEL || n.startsWith(`${EXPECTED_LOCAL_MODEL}:`));
    if (!hasQwen) {
      console.error(
        `Ollama at ${OLLAMA_URL} is up, but "${EXPECTED_LOCAL_MODEL}" was not found.\n` +
          `Installed models: ${names.join(', ') || '(none)'}\n` +
          `Run: ollama pull ${EXPECTED_LOCAL_MODEL}`,
      );
      process.exit(1);
    }
  } catch (err) {
    console.error(
      `Ollama at ${OLLAMA_URL} is not reachable (${err instanceof Error ? err.message : String(err)}).\n` +
        'Start Ollama with OLLAMA_ORIGINS=http://localhost:5173 and ensure qwen2.5:7b is pulled.',
    );
    process.exit(1);
  }
}

async function renderStaticCards(framesDir: string): Promise<void> {
  console.log('Rendering static ledger-paper title, problem, and end cards...');
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
  });

  try {
    const page = await context.newPage();
    await page.goto(APP_URL, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);

    // 1. Title card (Scene 1)
    await page.setContent(
      `<!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <style>
            * { box-sizing: border-box; margin: 0; padding: 0; }
            body {
              width: 1920px;
              height: 1080px;
              background: #FAFAF7;
              color: #1C2430;
              font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif;
              display: flex;
              align-items: center;
              justify-content: center;
            }
            .card {
              width: 1240px;
              background: #FFFFFF;
              border: 1px solid #E3E1DA;
              border-top: 6px solid #1F4E79;
              border-radius: 4px;
              padding: 72px 84px;
              box-shadow: 0 2px 10px rgba(28, 36, 48, 0.05);
            }
            .eyebrow {
              font-family: "IBM Plex Mono", Consolas, monospace;
              font-size: 18px;
              letter-spacing: 0.08em;
              text-transform: uppercase;
              color: #1F4E79;
              margin-bottom: 22px;
            }
            h1 {
              font-size: 52px;
              line-height: 1.2;
              font-weight: 600;
              color: #1C2430;
              margin-bottom: 28px;
            }
            .rule {
              height: 1px;
              background: #E3E1DA;
              margin-bottom: 24px;
            }
            .sub {
              font-size: 24px;
              color: #5B6573;
              font-weight: 400;
            }
          </style>
        </head>
        <body>
          <div class="card">
            <div class="eyebrow">Order Register Automation</div>
            <h1>Counterfoil: buyer POs into a checked Excel register</h1>
            <div class="rule"></div>
            <div class="sub">NiyamKavach take-home, problem D · Eka</div>
          </div>
        </body>
      </html>`,
      { waitUntil: 'load' },
    );
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(framesDir, 'card-title.png') });

    // 2. Problem card (Scene 2): Page 1 of HL-2701 rendered via pdf.js beside empty register table
    await page.goto(APP_URL, { waitUntil: 'networkidle' });
    const samples = generateSampleFixtures();
    const hl2701 = samples[0];
    if (!hl2701) {
      throw new Error('Sample fixture HL-2701 not found');
    }

    await page.evaluate(
      async ({ pdfArray, fileName }) => {
        const imp = new Function('m', 'return import(m)') as (m: string) => Promise<Record<string, unknown>>;
        const [pdfMod, workerMod] = await Promise.all([
          imp('/src/core/pdf.ts'),
          imp('/src/ui/pdfWorker.ts'),
        ]);
        const openPdfDocument = pdfMod.openPdfDocument as (
          bytes: Uint8Array,
        ) => Promise<{
          getPage: (n: number) => Promise<{
            getViewport: (opts: { scale: number }) => { width: number; height: number };
            render: (opts: {
              canvasContext: CanvasRenderingContext2D;
              viewport: unknown;
            }) => { promise: Promise<void> };
          }>;
          destroy: () => Promise<void>;
        }>;
        const initPdfWorker = workerMod.initPdfWorker as () => void;
        initPdfWorker();
        const bytes = new Uint8Array(pdfArray);
        const pdfDoc = await openPdfDocument(bytes);
        const pdfPage = await pdfDoc.getPage(1);
        const viewport = pdfPage.getViewport({ scale: 1.8 });

        document.head.innerHTML = `
          <meta charset="utf-8" />
          <style>
            * { box-sizing: border-box; margin: 0; padding: 0; }
            body {
              width: 1920px;
              height: 1080px;
              background: #FAFAF7;
              color: #1C2430;
              font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif;
              padding: 44px 56px 128px 56px;
              display: flex;
              flex-direction: column;
              gap: 20px;
            }
            .header {
              display: flex;
              align-items: baseline;
              justify-content: space-between;
              border-bottom: 1px solid #E3E1DA;
              padding-bottom: 14px;
            }
            .header h1 { font-size: 28px; font-weight: 600; }
            .header .tag {
              font-family: "IBM Plex Mono", monospace;
              font-size: 16px;
              color: #5B6573;
            }
            .grid {
              flex: 1;
              display: grid;
              grid-template-columns: 560px 120px 1fr;
              align-items: stretch;
              gap: 16px;
              min-height: 0;
            }
            .panel {
              background: #FFFFFF;
              border: 1px solid #E3E1DA;
              border-radius: 4px;
              display: flex;
              flex-direction: column;
              overflow: hidden;
            }
            .panel-head {
              background: #F3F2ED;
              border-bottom: 1px solid #E3E1DA;
              padding: 12px 18px;
              font-size: 16px;
              font-weight: 600;
              display: flex;
              justify-content: space-between;
              align-items: center;
            }
            .panel-head span.muted {
              font-weight: 400;
              font-size: 14px;
              color: #5B6573;
              font-family: "IBM Plex Mono", monospace;
            }
            .pdf-wrap {
              flex: 1;
              background: #EFECE4;
              padding: 16px;
              display: flex;
              align-items: center;
              justify-content: center;
              overflow: hidden;
            }
            canvas {
              max-width: 100%;
              max-height: 100%;
              width: auto;
              height: auto;
              background: #FFFFFF;
              border: 1px solid #E3E1DA;
              box-shadow: 0 2px 8px rgba(28, 36, 48, 0.08);
            }
            .arrow-col {
              display: flex;
              flex-direction: column;
              align-items: center;
              justify-content: center;
              gap: 10px;
              color: #1F4E79;
              font-size: 15px;
              font-weight: 600;
              text-align: center;
            }
            .arrow-box {
              background: #FFFFFF;
              border: 1px solid #E3E1DA;
              border-radius: 4px;
              padding: 12px 10px;
            }
            .arrow-sym { font-size: 28px; line-height: 1; margin-bottom: 6px; }
            table {
              width: 100%;
              border-collapse: collapse;
              font-size: 14px;
            }
            thead th {
              background: #F7F6F2;
              border-bottom: 2px solid #1F4E79;
              border-right: 1px solid #E3E1DA;
              padding: 10px 10px;
              text-align: left;
              font-weight: 600;
              color: #1C2430;
              white-space: nowrap;
            }
            thead th:last-child { border-right: none; }
            tbody td {
              height: 48px;
              border-bottom: 1px solid #E3E1DA;
              border-right: 1px solid #E3E1DA;
              padding: 8px 10px;
              color: #5B6573;
            }
            tbody td:last-child { border-right: none; }
            .empty-note {
              padding: 18px;
              text-align: center;
              font-size: 15px;
              color: #5B6573;
              background: #FAFAF7;
              border-top: 1px solid #E3E1DA;
              margin-top: auto;
            }
          </style>
        `;

        document.body.innerHTML = `
          <div class="header">
            <h1>Before Counterfoil: manual retyping from buyer PDFs</h1>
            <span class="tag">Every buyer uses a different layout</span>
          </div>
          <div class="grid">
            <div class="panel">
              <div class="panel-head">
                <span>${fileName}</span>
                <span class="muted">Page 1</span>
              </div>
              <div class="pdf-wrap"><canvas id="po-canvas"></canvas></div>
            </div>
            <div class="arrow-col">
              <div class="arrow-box">
                <div class="arrow-sym">→</div>
                <div>Retyped<br/>by hand</div>
              </div>
            </div>
            <div class="panel">
              <div class="panel-head">
                <span>Order_Register.xlsx</span>
                <span class="muted">0 new rows</span>
              </div>
              <table>
                <thead>
                  <tr>
                    <th>Status</th>
                    <th>PO #</th>
                    <th>Buyer</th>
                    <th>PO Date</th>
                    <th>Ship Date</th>
                    <th>Style</th>
                    <th>Qty</th>
                    <th>Unit</th>
                    <th>Unit Price</th>
                    <th>Line Amount</th>
                    <th>Total</th>
                  </tr>
                </thead>
                <tbody>
                  ${Array.from({ length: 11 })
                    .map(
                      () =>
                        '<tr><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>',
                    )
                    .join('')}
                </tbody>
              </table>
              <div class="empty-note">
                20 to 50 POs a day: dozens vs pieces, MM/DD vs DD/MM, and totals checked by eye.
              </div>
            </div>
          </div>
        `;

        const canvas = document.getElementById('po-canvas') as HTMLCanvasElement;
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas 2D context unavailable');
        await pdfPage.render({ canvasContext: ctx, viewport }).promise;
        await pdfDoc.destroy();
        await document.fonts.ready;
      },
      { pdfArray: Array.from(hl2701.pdfBytes), fileName: hl2701.groundTruth.fileName },
    );
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(framesDir, 'card-problem.png') });

    // 3. End card (Scene 10)
    await page.setContent(
      `<!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <style>
            * { box-sizing: border-box; margin: 0; padding: 0; }
            body {
              width: 1920px;
              height: 1080px;
              background: #FAFAF7;
              color: #1C2430;
              font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif;
              display: flex;
              align-items: center;
              justify-content: center;
            }
            .card {
              width: 1240px;
              background: #FFFFFF;
              border: 1px solid #E3E1DA;
              border-top: 6px solid #1F4E79;
              border-radius: 4px;
              padding: 68px 80px;
              box-shadow: 0 2px 10px rgba(28, 36, 48, 0.05);
            }
            .rollout {
              font-size: 32px;
              font-weight: 500;
              color: #1C2430;
              margin-bottom: 20px;
            }
            .mantra {
              font-size: 46px;
              font-weight: 600;
              color: #1F4E79;
              margin-bottom: 36px;
            }
            .rule {
              height: 1px;
              background: #E3E1DA;
              margin-bottom: 28px;
            }
            .links {
              display: flex;
              flex-direction: column;
              gap: 12px;
              font-family: "IBM Plex Mono", Consolas, monospace;
              font-size: 22px;
              color: #1C2430;
            }
            .link-row span.label {
              display: inline-block;
              width: 140px;
              color: #5B6573;
              font-family: "IBM Plex Sans", sans-serif;
              font-size: 18px;
            }
          </style>
        </head>
        <body>
          <div class="card">
            <div class="rollout">Shadow week, then one person, then the whole team.</div>
            <div class="mantra">The AI points. Code checks. A person approves.</div>
            <div class="rule"></div>
            <div class="links">
              <div class="link-row"><span class="label">Live demo</span>https://counterfoil-gray.vercel.app</div>
              <div class="link-row"><span class="label">Source code</span>https://github.com/eka1357/Counterfoil</div>
            </div>
          </div>
        </body>
      </html>`,
      { waitUntil: 'load' },
    );
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(framesDir, 'card-end.png') });
  } finally {
    await context.close();
    await browser.close();
  }
}

class MouseDriver {
  private curX = 960;
  private curY = 540;

  constructor(private readonly page: Page) {}

  async moveTo(targetX: number, targetY: number, steps = 26): Promise<void> {
    const startX = this.curX;
    const startY = this.curY;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const x = startX + (targetX - startX) * eased;
      const y = startY + (targetY - startY) * eased;
      await this.page.mouse.move(x, y);
      await this.page.waitForTimeout(14);
    }
    this.curX = targetX;
    this.curY = targetY;
  }

  private async centerOf(locator: Locator): Promise<{ x: number; y: number }> {
    await locator.scrollIntoViewIfNeeded();
    const box = await locator.boundingBox();
    if (!box) {
      throw new Error('Target element has no bounding box');
    }
    return {
      x: box.x + box.width / 2,
      y: box.y + box.height / 2,
    };
  }

  async hover(locator: Locator, pauseAfterMs = 1400): Promise<void> {
    const { x, y } = await this.centerOf(locator);
    await this.moveTo(x, y);
    if (pauseAfterMs > 0) {
      await this.page.waitForTimeout(pauseAfterMs);
    }
  }

  async click(locator: Locator, pauseAfterMs = 1400): Promise<void> {
    const { x, y } = await this.centerOf(locator);
    await this.moveTo(x, y);
    await this.page.waitForTimeout(90);
    await this.page.mouse.down();
    await this.page.waitForTimeout(80);
    await this.page.mouse.up();
    if (pauseAfterMs > 0) {
      await this.page.waitForTimeout(pauseAfterMs);
    }
  }
}

async function installCursorAndZoomInitScript(context: BrowserContext, zoom: number): Promise<void> {
  await context.addInitScript((zoomVal: number) => {
    const g = globalThis as unknown as { __name?: (fn: unknown) => unknown };
    if (!g.__name) g.__name = (fn: unknown) => fn;
    const setup = () => {
      document.documentElement.style.zoom = String(zoomVal);

      if (document.getElementById('cf-demo-cursor-style')) return;
      const style = document.createElement('style');
      style.id = 'cf-demo-cursor-style';
      style.textContent = `
        #cf-demo-cursor {
          position: fixed;
          left: -40px;
          top: -40px;
          width: 18px;
          height: 18px;
          margin-left: -9px;
          margin-top: -9px;
          border-radius: 9999px;
          background: rgba(31, 78, 121, 0.9);
          border: 2.5px solid #FFFFFF;
          box-shadow: 0 2px 6px rgba(28, 36, 48, 0.35);
          pointer-events: none;
          z-index: 2147483647;
        }
        .cf-demo-ripple {
          position: fixed;
          width: 24px;
          height: 24px;
          margin-left: -12px;
          margin-top: -12px;
          border-radius: 9999px;
          border: 2.5px solid #1F4E79;
          background: rgba(31, 78, 121, 0.18);
          pointer-events: none;
          z-index: 2147483646;
          animation: cfDemoRipple 520ms ease-out forwards;
        }
        @keyframes cfDemoRipple {
          0% { transform: scale(0.6); opacity: 0.95; }
          100% { transform: scale(2.4); opacity: 0; }
        }
      `;
      document.head.appendChild(style);

      const dot = document.createElement('div');
      dot.id = 'cf-demo-cursor';
      document.body.appendChild(dot);

      // Compensate fixed overlay coordinates for documentElement CSS zoom
      const toCssCoord = (v: number) => v / zoomVal;

      window.addEventListener(
        'mousemove',
        (e) => {
          dot.style.left = `${toCssCoord(e.clientX)}px`;
          dot.style.top = `${toCssCoord(e.clientY)}px`;
        },
        { passive: true, capture: true },
      );

      window.addEventListener(
        'mousedown',
        (e) => {
          const ripple = document.createElement('div');
          ripple.className = 'cf-demo-ripple';
          ripple.style.left = `${toCssCoord(e.clientX)}px`;
          ripple.style.top = `${toCssCoord(e.clientY)}px`;
          document.body.appendChild(ripple);
          setTimeout(() => ripple.remove(), 550);
        },
        { passive: true, capture: true },
      );
    };

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', setup, { once: true });
    } else {
      setup();
    }
  }, zoom);
}

async function readEvalSummaryFromDom(page: Page, label: string): Promise<ProofTabMetrics> {
  const section = page.locator('section:has(h2:has-text("Evaluation summary"))');
  const getRowVal = async (name: string) => {
    const row = section.locator(`tbody tr:has(td:first-child:has-text("${name}"))`);
    return (await row.locator('td').nth(1).innerText()).replace(/\s+/g, ' ').trim();
  };
  return {
    label,
    fieldAccuracy: await getRowVal('Field accuracy'),
    lineAccuracy: await getRowVal('Line-item accuracy'),
    mistakesCaught: await getRowVal('Planted mistakes caught'),
    falsePasses: await getRowVal('False passes'),
    secondsPerDoc: await getRowVal('Seconds per document'),
  };
}

async function main(): Promise<void> {
  const captureMode = parseCaptureMode();
  await checkPrerequisites();

  const demoDir = path.resolve(process.cwd(), 'demo');
  const framesDir = path.join(demoDir, 'frames');
  fs.mkdirSync(demoDir, { recursive: true });
  fs.mkdirSync(framesDir, { recursive: true });

  await renderStaticCards(framesDir);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'counterfoil-demo-'));
  const sampleRegisterPath = path.join(tmpDir, 'Sample_Order_Register.xlsx');
  fs.writeFileSync(sampleRegisterPath, await buildSampleRegisterXlsx());

  const allSamples = generateSampleFixtures();
  const po8812 = allSamples.find((s) => s.groundTruth.header.po_number === 'PO-8812');
  if (!po8812) {
    throw new Error('Could not generate PO-8812 sample PDF');
  }
  const po8812Path = path.join(tmpDir, po8812.groundTruth.fileName);
  fs.writeFileSync(po8812Path, po8812.pdfBytes);

  const rawVideoPath =
    captureMode === 'gdigrab'
      ? path.join(demoDir, 'raw-recording.mp4')
      : path.join(demoDir, 'raw-recording.webm');
  // Remove any leftover Playwright random-named webm files before starting
  for (const entry of fs.readdirSync(demoDir)) {
    if (entry.endsWith('.webm')) {
      fs.unlinkSync(path.join(demoDir, entry));
    }
  }

  console.log(`Starting live UI recording (capture mode: ${captureMode})...`);

  let gdigrabProc: ChildProcess | null = null;
  const browser = await chromium.launch(
    captureMode === 'gdigrab'
      ? {
          headless: false,
          args: ['--window-position=0,0', '--window-size=1920,1080', '--kiosk'],
        }
      : { headless: true },
  );

  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
    acceptDownloads: true,
    ...(captureMode === 'playwright'
      ? { recordVideo: { dir: demoDir, size: { width: 1920, height: 1080 } } }
      : {}),
  });

  await installCursorAndZoomInitScript(context, PAGE_ZOOM);
  const page = await context.newPage();
  const mouse = new MouseDriver(page);

  let recordingStartWallMs = 0;
  let recordingEndWallMs = 0;
  const wallMarks: Record<string, number> = {};
  const mark = (name: string) => {
    wallMarks[name] = Date.now();
  };

  let measuredAvgSecPerDoc = 0;
  let measuredAvgSecText = '';
  const proofTabs: ProofTabMetrics[] = [];
  const hostMap = new Map<string, { count: number; urls: Set<string> }>();
  let localPoDurationText = '';
  let localPoStatusText = '';
  let trackLocalNetwork = false;

  const onRequest = (req: { url: () => string }) => {
    if (!trackLocalNetwork) return;
    const rawUrl = req.url();
    if (rawUrl.startsWith('data:') || rawUrl.startsWith('blob:')) return;
    try {
      const parsed = new URL(rawUrl);
      const host = parsed.host;
      const entry = hostMap.get(host) ?? { count: 0, urls: new Set<string>() };
      entry.count += 1;
      if (entry.urls.size < 5) entry.urls.add(rawUrl);
      hostMap.set(host, entry);
    } catch {
      // Ignore malformed URLs
    }
  };
  context.on('request', onRequest);

  try {
    await page.goto(APP_URL, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);

    // Ensure Cloud mode + gemini-3.5-flash-lite
    const modeBadge = page.locator('header button[title="Click to switch mode or model"]');
    const badgeText = (await modeBadge.innerText()).trim();
    if (!badgeText.includes('Cloud') || !badgeText.includes(EXPECTED_CLOUD_MODEL)) {
      throw new Error(
        `Expected Cloud · ${EXPECTED_CLOUD_MODEL} in fresh context, got "${badgeText}". Check .env.local.`,
      );
    }

    if (captureMode === 'gdigrab') {
      gdigrabProc = spawn(
        'ffmpeg',
        [
          '-y',
          '-f',
          'gdigrab',
          '-framerate',
          '30',
          '-offset_x',
          '0',
          '-offset_y',
          '0',
          '-video_size',
          '1920x1080',
          '-i',
          'desktop',
          '-c:v',
          'libx264',
          '-crf',
          '12',
          '-preset',
          'ultrafast',
          '-pix_fmt',
          'yuv420p',
          rawVideoPath,
        ],
        { stdio: ['pipe', 'ignore', 'ignore'] },
      );
      await page.waitForTimeout(500);
    }

    recordingStartWallMs = Date.now();
    await page.waitForTimeout(450);

    // === Scene 3: Add POs ===
    mark('scene3Start');
    const [xlsxChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      mouse.click(page.locator('button:has-text("Add register (.xlsx)")'), 300),
    ]);
    await xlsxChooser.setFiles(sampleRegisterPath);
    await page.locator('text=Sample_Order_Register.xlsx').waitFor({ timeout: 10_000 });
    await page.waitForTimeout(1300);

    await mouse.click(page.locator('button:has-text("Try with sample POs")'), 500);

    // Wait for all 6 POs to finish processing
    const avgBadge = page.locator('span', { hasText: /avg\s+\d+\.\d+\s+s\/doc/ }).first();
    await page.waitForFunction(
      () => {
        const processing = Array.from(document.querySelectorAll('span')).some((el) =>
          /Processing\s+\d+\s+of\s+\d+/i.test(el.textContent || ''),
        );
        const rows = document.querySelectorAll('table tbody tr');
        if (rows.length !== 6 || processing) return false;
        return Array.from(rows).every((r) => {
          const cells = r.querySelectorAll('td');
          const last = cells[cells.length - 1]?.textContent?.trim() || '';
          return last !== '' && last !== '—';
        });
      },
      undefined,
      { timeout: 120_000, polling: 300 },
    );

    const errorBadges = await page.locator('tbody tr:has-text("Needs manual entry")').count();
    if (errorBadges > 0) {
      throw new Error('Cloud batch produced a "Needs manual entry" error row; aborting.');
    }
    const rateLimited = await page.locator('text=Rate limited').count();
    if (rateLimited > 0) {
      throw new Error('Cloud batch hit rate limit (429); aborting so we never record stale/cached fallback.');
    }

    measuredAvgSecText = (await avgBadge.innerText()).replace(/\s+/g, ' ').trim();
    const avgMatch = measuredAvgSecText.match(/(\d+\.\d+)/);
    if (!avgMatch) {
      throw new Error(`Could not parse measured average s/doc from "${measuredAvgSecText}"`);
    }
    measuredAvgSecPerDoc = Number.parseFloat(avgMatch[1]);
    console.log(`Scene 3 measured average: ${measuredAvgSecPerDoc} s/doc (${measuredAvgSecText})`);
    await page.waitForTimeout(2000);
    mark('scene3End');

    // === Scene 4: Review (HL-2701) ===
    mark('scene4Start');
    await mouse.click(page.locator('tbody tr:has-text("HL-2701_HarborLane.pdf")'), 1500);
    await page.locator('canvas').first().waitFor({ timeout: 15_000 });
    const qtyHighlight = page.locator('button[title="L1 qty (click to zoom)"]').first();
    await qtyHighlight.waitFor({ state: 'visible', timeout: 15_000 });
    await page.waitForTimeout(1300);

    // Click line 1 Qty cell in Line items table
    const line1QtyCell = page
      .locator('section:has(h2:has-text("Line items")) tbody tr')
      .nth(0)
      .locator('td')
      .nth(3);
    await mouse.click(line1QtyCell, 1000);

    // Click highlight box on PDF to zoom to 165%
    await mouse.click(qtyHighlight, 2600);

    mark('scene4bStart');
    await mouse.click(page.locator('button[aria-label="Reset PDF zoom"]'), 700);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(200);
    const poDateRow = page.locator(
      'section:has(h2:has-text("Header fields")) tbody tr:has-text("PO Date")',
    );
    await mouse.click(poDateRow, 800);
    await page.evaluate(() => window.scrollTo(0, 0));
    const savedAsCell = poDateRow.locator('td').nth(2);
    const savedAsText = (await savedAsCell.innerText()).trim();
    if (!savedAsText.includes('4 Mar 2027')) {
      throw new Error(`Expected PO Date Saved as "4 Mar 2027", got "${savedAsText}"`);
    }
    await mouse.hover(savedAsCell, 3200);
    mark('scene4End');

    // === Scene 5: Real problem ===
    mark('scene5Start');
    await mouse.click(page.locator('button:has-text("Next that needs a look")'), 1500);
    await page.evaluate(() => window.scrollTo(0, 0));
    const selectedOptionText = await page
      .locator('select[aria-label="Select purchase order"] option:checked')
      .innerText();
    if (!selectedOptionText.includes('NW-2791_LineMathError.pdf')) {
      throw new Error(`Expected NW-2791_LineMathError.pdf, got "${selectedOptionText}"`);
    }
    const lineMathBtn = page
      .locator('section:has(h2:has-text("Checks")) ul li button')
      .first();
    await mouse.click(lineMathBtn, 1600);
    await mouse.hover(lineMathBtn, 2800);
    mark('scene5End');

    // === Scene 6: Day-2 change ===
    mark('scene6Start');
    await mouse.click(
      page.locator('button:has-text("Approve all rows that passed checks")'),
      1300,
    );
    const approverInput = page.locator('#inline-approver-name');
    await approverInput.waitFor({ state: 'visible', timeout: 5000 });
    await mouse.click(approverInput, 350);
    await approverInput.type('Eka', { delay: 110 });
    await page.waitForTimeout(900);
    await mouse.click(page.locator('button:has-text("Save and approve")'), 1800);
    await page.locator('text=/Approved .*approver: Eka\\)/').waitFor({ timeout: 5000 });

    mark('scene6bStart');
    await mouse.click(page.locator('nav[aria-label="Primary"] button:has-text("3. Register")'), 1700);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      mouse.click(page.locator('button:has-text("Download approved")'), 500),
    ]);
    const downloadedXlsxPath = path.join(tmpDir, download.suggestedFilename());
    await download.saveAs(downloadedXlsxPath);
    if (!fs.existsSync(downloadedXlsxPath) || fs.statSync(downloadedXlsxPath).size === 0) {
      throw new Error('Downloaded register .xlsx is empty');
    }
    await page.waitForTimeout(2000);
    mark('scene6End');

    // === Scene 7: Owner ===
    mark('scene7Start');
    await mouse.click(page.locator('nav[aria-label="Primary"] button:has-text("Owner")'), 1500);
    await page.locator('text=Needs baseline, not calculated').first().waitFor({ timeout: 5000 });
    await mouse.hover(
      page.locator('div:has(> div:text-is("Time spent reviewing"))').first(),
      2200,
    );
    await mouse.hover(
      page.locator('div:has(> div:text-is("Total hours saved"))').first(),
      3000,
    );
    await mouse.hover(page.locator('section:has(h2:has-text("Weekly summary"))'), 1800);
    mark('scene7End');

    // === Scene 8: Proof ===
    mark('scene8Start');
    await mouse.click(page.locator('nav[aria-label="Primary"] button:has-text("Proof")'), 1500);
    mark('proofTab1Start');
    proofTabs.push(await readEvalSummaryFromDom(page, 'Cloud · 30 POs'));
    await mouse.hover(
      page.locator('section:has(h2:has-text("Evaluation summary")) tbody tr:has-text("False passes")'),
      3800,
    );

    mark('proofTab2Start');
    await mouse.click(page.locator('button:has-text("Cloud · 10 Held-out POs")'), 1400);
    proofTabs.push(await readEvalSummaryFromDom(page, 'Cloud · 10 Held-out POs'));
    await mouse.hover(page.locator('section:has(h2:has-text("Evaluation summary"))'), 3800);

    mark('proofTab3Start');
    await mouse.click(page.locator('button:has-text("Local · 30 POs")'), 1400);
    proofTabs.push(await readEvalSummaryFromDom(page, 'Local · 30 POs'));
    await mouse.hover(
      page.locator('section:has(h2:has-text("Evaluation summary")) tbody tr:has-text("False passes")'),
      4400,
    );
    mark('scene8End');

    // === Scene 9: Local mode ===
    trackLocalNetwork = true;
    mark('scene9Start');
    await mouse.click(page.locator('nav[aria-label="Primary"] button:has-text("Settings")'), 1200);
    await mouse.click(page.locator('button:has-text("Local mode (Ollama)")'), 1300);
    const localBadge = (await modeBadge.innerText()).trim();
    if (!localBadge.includes('Local') || !localBadge.includes(EXPECTED_LOCAL_MODEL)) {
      throw new Error(`Expected Local · ${EXPECTED_LOCAL_MODEL} badge, got "${localBadge}"`);
    }

    await mouse.click(page.locator('nav[aria-label="Primary"] button:has-text("1. Drop POs")'), 1000);
    const [poChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      mouse.click(page.locator('button:has-text("Choose PO PDFs")'), 300),
    ]);
    await poChooser.setFiles(po8812Path);

    await page.waitForTimeout(250);
    mark('localWaitStart');
    console.log('Scene 9: Waiting for Local Ollama (qwen2.5:7b) on PO-8812_DuplicatePO.pdf (up to 12 min)...');

    const waitDeadline = Date.now() + 720_000;
    let lastLog = Date.now();
    while (Date.now() < waitDeadline) {
      const done = await page.evaluate(() => {
        const processing = Array.from(document.querySelectorAll('span')).some((el) =>
          /Processing\s+\d+\s+of\s+\d+/i.test(el.textContent || ''),
        );
        const rows = Array.from(document.querySelectorAll('table tbody tr'));
        const poRow = rows.find((r) => (r.textContent || '').includes('PO-8812_DuplicatePO.pdf'));
        if (!poRow || processing) return false;
        const cells = poRow.querySelectorAll('td');
        const last = cells[cells.length - 1]?.textContent?.trim() || '';
        return last !== '' && last !== '—';
      });
      if (done) break;

      if (Date.now() - lastLog >= 15_000) {
        const elapsed = Math.round((Date.now() - wallMarks.localWaitStart) / 1000);
        console.log(`  ...still running Ollama (${elapsed}s elapsed)`);
        lastLog = Date.now();
      }
      await page.waitForTimeout(1000);
    }

    mark('localWaitEnd');

    const localRow = page.locator('tbody tr:has-text("PO-8812_DuplicatePO.pdf")').first();
    localPoDurationText = (await localRow.locator('td').last().innerText()).trim();
    localPoStatusText = (await localRow.locator('td').nth(4).innerText()).replace(/\s+/g, ' ').trim();
    if (!localPoDurationText || localPoDurationText === '—') {
      throw new Error('Local PO-8812 did not complete within 12 minutes.');
    }
    if (localPoStatusText.includes('Needs manual entry')) {
      const errText = await localRow.locator('td').nth(6).innerText();
      throw new Error(`Local PO-8812 failed with Needs manual entry: ${errText}`);
    }
    console.log(
      `Scene 9 Local PO-8812 finished in ${localPoDurationText} (status: ${localPoStatusText})`,
    );

    // Strict network host check
    const localHosts: HostContactRecord[] = Array.from(hostMap.entries()).map(([host, info]) => ({
      host,
      count: info.count,
      sampleUrls: Array.from(info.urls),
    }));
    const unexpectedHosts = localHosts.filter((h) => !ALLOWED_LOCAL_HOSTS.has(h.host));
    if (unexpectedHosts.length > 0) {
      console.error('UNEXPECTED NETWORK HOSTS IN LOCAL MODE:');
      for (const h of unexpectedHosts) {
        console.error(`  - ${h.host} (${h.count} reqs): ${h.sampleUrls.join(', ')}`);
      }
      throw new Error(
        `Local mode contacted unexpected host(s): ${unexpectedHosts.map((h) => h.host).join(', ')}`,
      );
    }

    await page.waitForTimeout(2000);

    // Inject bottom-right ledger card showing only actually contacted hosts
    await page.evaluate(
      ({ hosts, zoomVal }) => {
        const existing = document.getElementById('cf-hosts-overlay');
        if (existing) existing.remove();
        const box = document.createElement('div');
        box.id = 'cf-hosts-overlay';
        box.style.position = 'fixed';
        box.style.right = `${28 / zoomVal}px`;
        box.style.bottom = `${112 / zoomVal}px`;
        box.style.background = '#FFFFFF';
        box.style.border = '1px solid #E3E1DA';
        box.style.borderLeft = '4px solid #2E7D4F';
        box.style.borderRadius = '4px';
        box.style.padding = '14px 18px';
        box.style.boxShadow = '0 4px 16px rgba(28, 36, 48, 0.14)';
        box.style.fontFamily = '"IBM Plex Sans", system-ui, sans-serif';
        box.style.color = '#1C2430';
        box.style.zIndex = '2147483640';
        box.style.minWidth = '340px';

        const rowsHtml = hosts
          .map(
            (h) => `
              <div style="display:flex;justify-content:space-between;gap:20px;padding:4px 0;font-size:13px;">
                <span style="font-family:'IBM Plex Mono',monospace;font-weight:600;color:#1C2430;">${h.host}</span>
                <span style="font-family:'IBM Plex Mono',monospace;color:#5B6573;">${h.count} req${h.count === 1 ? '' : 's'}</span>
              </div>`,
          )
          .join('');

        box.innerHTML = `
          <div style="font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.06em;color:#2E7D4F;margin-bottom:6px;">
            Network audit · Local mode
          </div>
          <div style="font-size:13px;color:#5B6573;margin-bottom:8px;">
            Hosts contacted during upload &amp; extraction:
          </div>
          ${rowsHtml}
          <div style="margin-top:8px;padding-top:8px;border-top:1px solid #E3E1DA;font-size:12px;font-weight:600;color:#2E7D4F;">
            External hosts contacted: 0
          </div>
        `;
        document.body.appendChild(box);
      },
      { hosts: localHosts, zoomVal: PAGE_ZOOM },
    );
    await page.waitForTimeout(5500);
    mark('scene9End');
    recordingEndWallMs = Date.now();

    if (gdigrabProc && gdigrabProc.stdin) {
      gdigrabProc.stdin.write('q');
      await new Promise<void>((resolve) => {
        gdigrabProc?.once('exit', () => resolve());
        setTimeout(() => {
          gdigrabProc?.kill();
          resolve();
        }, 5000);
      });
    }

    const pwVideo = page.video();
    await page.close();
    await context.close();

    if (captureMode === 'playwright') {
      if (!pwVideo) {
        throw new Error('Playwright video handle unavailable');
      }
      const origPath = await pwVideo.path();
      await pwVideo.saveAs(rawVideoPath);
      if (origPath && fs.existsSync(origPath) && path.resolve(origPath) !== path.resolve(rawVideoPath)) {
        fs.unlinkSync(origPath);
      }
    }
    await browser.close();

    const actualVideoDurationSec = probeVideoDurationSec(rawVideoPath);
    const totalWallSec = (recordingEndWallMs - recordingStartWallMs) / 1000;
    const offsetSec = Math.max(0, totalWallSec - actualVideoDurationSec);
    const toVideoSec = (markName: string) => {
      const raw = (wallMarks[markName] - recordingStartWallMs) / 1000 - offsetSec;
      return Number(Math.max(0, Math.min(actualVideoDurationSec, raw)).toFixed(3));
    };

    const localHostsFinal: HostContactRecord[] = Array.from(hostMap.entries()).map(
      ([host, info]) => ({
        host,
        count: info.count,
        sampleUrls: Array.from(info.urls),
      }),
    );

    const localWaitRawSec = Number(
      (toVideoSec('localWaitEnd') - toVideoSec('localWaitStart')).toFixed(3),
    );

    const manifest: ScenesManifest = {
      rawVideoPath: path.relative(process.cwd(), rawVideoPath).replace(/\\/g, '/'),
      rawVideoDurationSec: Number(actualVideoDurationSec.toFixed(3)),
      captureMode,
      recordedAt: new Date().toISOString(),
      zoomFactor: PAGE_ZOOM,
      metrics: {
        measuredAvgSecPerDoc,
        measuredAvgSecText,
        proofTabs,
        localHosts: localHostsFinal,
        localWaitRawSec,
        localPoDurationText,
        localPoStatusText,
      },
      scenes: [
        {
          id: 1,
          name: 'Title card',
          kind: 'static',
          durationSec: 4,
          cardPath: 'demo/frames/card-title.png',
        },
        {
          id: 2,
          name: 'Problem',
          kind: 'static',
          durationSec: 10,
          cardPath: 'demo/frames/card-problem.png',
        },
        {
          id: 3,
          name: 'Add POs',
          kind: 'video',
          startSec: toVideoSec('scene3Start'),
          endSec: toVideoSec('scene3End'),
        },
        {
          id: 4,
          name: 'Review',
          kind: 'video',
          startSec: toVideoSec('scene4Start'),
          endSec: toVideoSec('scene4End'),
          subCues: {
            scene4bSec: toVideoSec('scene4bStart'),
          },
        },
        {
          id: 5,
          name: 'Real problem',
          kind: 'video',
          startSec: toVideoSec('scene5Start'),
          endSec: toVideoSec('scene5End'),
        },
        {
          id: 6,
          name: 'Day-2 change',
          kind: 'video',
          startSec: toVideoSec('scene6Start'),
          endSec: toVideoSec('scene6End'),
          subCues: {
            scene6bSec: toVideoSec('scene6bStart'),
          },
        },
        {
          id: 7,
          name: 'Owner',
          kind: 'video',
          startSec: toVideoSec('scene7Start'),
          endSec: toVideoSec('scene7End'),
        },
        {
          id: 8,
          name: 'Proof',
          kind: 'video',
          startSec: toVideoSec('scene8Start'),
          endSec: toVideoSec('scene8End'),
          subCues: {
            proofTab1Sec: toVideoSec('proofTab1Start'),
            proofTab2Sec: toVideoSec('proofTab2Start'),
            proofTab3Sec: toVideoSec('proofTab3Start'),
          },
        },
        {
          id: 9,
          name: 'Local mode',
          kind: 'video',
          startSec: toVideoSec('scene9Start'),
          endSec: toVideoSec('scene9End'),
          subCues: {
            localWaitStartSec: toVideoSec('localWaitStart'),
            localWaitEndSec: toVideoSec('localWaitEnd'),
          },
        },
        {
          id: 10,
          name: 'End card',
          kind: 'static',
          durationSec: 8,
          cardPath: 'demo/frames/card-end.png',
        },
      ],
    };

    const scenesPath = path.join(demoDir, 'scenes.json');
    fs.writeFileSync(scenesPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
    console.log(`Saved ${scenesPath} and ${rawVideoPath} (${actualVideoDurationSec.toFixed(2)}s).`);
  } catch (err) {
    if (gdigrabProc) {
      gdigrabProc.kill();
    }
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
    throw err;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('Recording failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
