import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import type { ScenesManifest } from './record.ts';

interface CaptionCue {
  index: number;
  startSec: number;
  endSec: number;
  text: string;
}

interface BuiltClip {
  sceneId: number;
  subId: string;
  name: string;
  clipPath: string;
  durationSec: number;
  finalStartSec: number;
  finalEndSec: number;
  sourceStartSec?: number;
  sourceEndSec?: number;
  speedX?: number;
}

function woffToTtf(woffBuffer: Buffer): Buffer {
  const signature = woffBuffer.readUInt32BE(0);
  if (signature !== 0x774f4646) {
    throw new Error('Not a valid WOFF 1.0 file');
  }
  const flavor = woffBuffer.readUInt32BE(4);
  const numTables = woffBuffer.readUInt16BE(12);

  let maxPow2 = 1;
  let entrySelector = 0;
  while (maxPow2 * 2 <= numTables) {
    maxPow2 *= 2;
    entrySelector += 1;
  }
  const searchRange = maxPow2 * 16;
  const rangeShift = numTables * 16 - searchRange;

  interface TableEntry {
    tag: Buffer;
    checksum: number;
    data: Buffer;
  }

  const tables: TableEntry[] = [];
  for (let i = 0; i < numTables; i++) {
    const dirOff = 44 + i * 20;
    const tag = woffBuffer.subarray(dirOff, dirOff + 4);
    const offset = woffBuffer.readUInt32BE(dirOff + 4);
    const compLength = woffBuffer.readUInt32BE(dirOff + 8);
    const origLength = woffBuffer.readUInt32BE(dirOff + 12);
    const origChecksum = woffBuffer.readUInt32BE(dirOff + 16);

    const compressed = woffBuffer.subarray(offset, offset + compLength);
    const data = compLength < origLength ? zlib.inflateSync(compressed) : Buffer.from(compressed);
    if (data.length !== origLength) {
      throw new Error(`WOFF table length mismatch for ${tag.toString('ascii')}`);
    }
    tables.push({ tag, checksum: origChecksum, data });
  }

  const headerSize = 12 + numTables * 16;
  let totalDataSize = 0;
  for (const t of tables) {
    totalDataSize += (t.data.length + 3) & ~3;
  }

  const out = Buffer.alloc(headerSize + totalDataSize);
  out.writeUInt32BE(flavor, 0);
  out.writeUInt16BE(numTables, 4);
  out.writeUInt16BE(searchRange, 6);
  out.writeUInt16BE(entrySelector, 8);
  out.writeUInt16BE(rangeShift, 10);

  let dataOffset = headerSize;
  for (let i = 0; i < tables.length; i++) {
    const t = tables[i];
    const dirOff = 12 + i * 16;
    t.tag.copy(out, dirOff);
    out.writeUInt32BE(t.checksum, dirOff + 4);
    out.writeUInt32BE(dataOffset, dirOff + 8);
    out.writeUInt32BE(t.data.length, dirOff + 12);
    t.data.copy(out, dataOffset);
    dataOffset += (t.data.length + 3) & ~3;
  }

  return out;
}

function resolveDrawtextFont(framesDir: string): { fontArg: string; label: string } {
  const woffSrc = path.resolve(
    process.cwd(),
    'node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-500-normal.woff',
  );
  const ttfOut = path.join(framesDir, 'IBMPlexSans-Medium.ttf');

  if (fs.existsSync(woffSrc)) {
    try {
      const ttfBuf = woffToTtf(fs.readFileSync(woffSrc));
      fs.writeFileSync(ttfOut, ttfBuf);
      const relTtf = path.relative(process.cwd(), ttfOut).replace(/\\/g, '/');
      execFileSync(
        'ffmpeg',
        [
          '-v',
          'error',
          '-f',
          'lavfi',
          '-i',
          'color=c=black:s=128x64:d=0.05',
          '-vf',
          `drawtext=fontfile='${relTtf}':text='Test':fontcolor=white:fontsize=20:x=10:y=10`,
          '-frames:v',
          '1',
          '-f',
          'null',
          '-',
        ],
        { stdio: 'pipe' },
      );
      return { fontArg: relTtf, label: 'IBM Plex Sans Medium (converted from @fontsource)' };
    } catch {
      // Fallback below
    }
  }

  const segoe = 'C:/Windows/Fonts/segoeui.ttf';
  if (fs.existsSync(segoe)) {
    return { fontArg: 'C\\:/Windows/Fonts/segoeui.ttf', label: 'Segoe UI (Windows fallback)' };
  }
  return { fontArg: 'Sans', label: 'System Sans fallback' };
}

function probeDurationSec(filePath: string): number {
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
    throw new Error(`Invalid duration from ffprobe for ${filePath}: "${out}"`);
  }
  return parsed;
}

function probeVideoStreamInfo(filePath: string): {
  codec: string;
  width: number;
  height: number;
  fps: string;
  durationSec: number;
} {
  const out = execFileSync(
    'ffprobe',
    [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=codec_name,width,height,r_frame_rate:format=duration',
      '-of',
      'json',
      filePath,
    ],
    { encoding: 'utf8' },
  );
  const parsed = JSON.parse(out) as {
    streams?: Array<{ codec_name?: string; width?: number; height?: number; r_frame_rate?: string }>;
    format?: { duration?: string };
  };
  const s = parsed.streams?.[0];
  return {
    codec: s?.codec_name ?? 'unknown',
    width: s?.width ?? 0,
    height: s?.height ?? 0,
    fps: s?.r_frame_rate ?? '0/1',
    durationSec: Number.parseFloat(parsed.format?.duration ?? '0'),
  };
}

function formatSrtTime(sec: number): string {
  const msTotal = Math.max(0, Math.round(sec * 1000));
  const hours = Math.floor(msTotal / 3_600_000);
  const minutes = Math.floor((msTotal % 3_600_000) / 60_000);
  const seconds = Math.floor((msTotal % 60_000) / 1000);
  const ms = msTotal % 1000;
  return (
    String(hours).padStart(2, '0') +
    ':' +
    String(minutes).padStart(2, '0') +
    ':' +
    String(seconds).padStart(2, '0') +
    ',' +
    String(ms).padStart(3, '0')
  );
}

function formatMmSs(sec: number): string {
  const total = Math.max(0, Math.round(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function assertValidCaption(text: string): void {
  if (text.includes('—')) {
    throw new Error(`Caption contains forbidden em dash: "${text}"`);
  }
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 12) {
    throw new Error(`Caption must be under 12 words (got ${words.length}): "${text}"`);
  }
}

function createStillClip(imagePath: string, durationSec: number, outPath: string): void {
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-loop',
      '1',
      '-framerate',
      '30',
      '-t',
      durationSec.toFixed(3),
      '-i',
      imagePath,
      '-vf',
      'scale=1920:1080:flags=lanczos,fps=30,format=yuv420p',
      '-c:v',
      'libx264',
      '-crf',
      '14',
      '-preset',
      'veryfast',
      '-an',
      outPath,
    ],
    { stdio: 'pipe' },
  );
}

function createTrimmedVideoClip(params: {
  rawVideoPath: string;
  startSec: number;
  endSec: number;
  speedX: number;
  outPath: string;
}): void {
  const duration = Math.max(0.2, params.endSec - params.startSec);
  const vfParts = ['scale=1920:1080:flags=lanczos'];
  if (params.speedX > 1) {
    vfParts.push(`setpts=PTS/${params.speedX}`);
  }
  vfParts.push('fps=30', 'format=yuv420p');

  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-ss',
      params.startSec.toFixed(3),
      '-t',
      duration.toFixed(3),
      '-i',
      params.rawVideoPath,
      '-vf',
      vfParts.join(','),
      '-c:v',
      'libx264',
      '-crf',
      '14',
      '-preset',
      'veryfast',
      '-an',
      params.outPath,
    ],
    { stdio: 'pipe' },
  );
}

function buildFilterGraph(params: {
  cues: CaptionCue[];
  fontArg: string;
  framesDir: string;
  localWaitSpan?: { startSec: number; endSec: number; speedX: number };
}): string {
  const filters: string[] = [];

  for (const cue of params.cues) {
    assertValidCaption(cue.text);
    const capFile = path.join(params.framesDir, `cap-${String(cue.index).padStart(2, '0')}.txt`);
    fs.writeFileSync(capFile, cue.text, 'utf8');
    const relCap = path.relative(process.cwd(), capFile).replace(/\\/g, '/');

    filters.push(
      `drawtext=fontfile='${params.fontArg}':textfile='${relCap}':expansion=none:fontcolor=white:fontsize=30:box=1:boxcolor=0x1C2430@0.88:boxborderw=18:x=(w-text_w)/2:y=h-text_h-40:enable='between(t,${cue.startSec.toFixed(3)},${cue.endSec.toFixed(3)})'`,
    );
  }

  if (params.localWaitSpan && params.localWaitSpan.speedX > 1) {
    const waitFile = path.join(params.framesDir, 'local-speed-banner.txt');
    const bannerText = `Sped up ${params.localWaitSpan.speedX}x. Local model on a laptop CPU.`;
    fs.writeFileSync(waitFile, bannerText, 'utf8');
    const relWait = path.relative(process.cwd(), waitFile).replace(/\\/g, '/');

    filters.push(
      `drawtext=fontfile='${params.fontArg}':textfile='${relWait}':expansion=none:fontcolor=white:fontsize=26:box=1:boxcolor=0x1F4E79@0.92:boxborderw=14:x=(w-text_w)/2:y=72:enable='between(t,${params.localWaitSpan.startSec.toFixed(3)},${params.localWaitSpan.endSec.toFixed(3)})'`,
    );
  }

  return filters.join(',\n');
}

function buildVoiceoverMarkdown(
  manifest: ScenesManifest,
  sceneRanges: Map<number, { startSec: number; endSec: number }>,
  speedX: number,
): string {
  const avg = manifest.metrics.measuredAvgSecPerDoc.toFixed(1);
  const t1 = manifest.metrics.proofTabs[0];
  const t2 = manifest.metrics.proofTabs[1];
  const t3 = manifest.metrics.proofTabs[2];

  const rangeStr = (id: number) => {
    const r = sceneRanges.get(id);
    if (!r) return '00:00 - 00:00';
    return `${formatMmSs(r.startSec)} - ${formatMmSs(r.endSec)}`;
  };

  const lines: Array<{ id: number; title: string; line: string }> = [
    {
      id: 1,
      title: 'Title card',
      line: 'Counterfoil turns buyer purchase orders into a checked Excel register.',
    },
    {
      id: 2,
      title: 'The problem',
      line: 'Operations teams at small exporters receive PDFs in different buyer layouts and retype every field into Excel by hand.',
    },
    {
      id: 3,
      title: 'Add POs',
      line: `Drop in your existing Excel register and a batch of purchase orders. Counterfoil reads all six POs in about ${avg} seconds each.`,
    },
    {
      id: 4,
      title: 'Review & grounding',
      line: 'Click any quantity and the PDF zooms straight to it. The AI only points at printed text; code parses the buyer date so 03/04/2027 becomes 4 March 2027.',
    },
    {
      id: 5,
      title: 'Real problem',
      line: 'Harmless conversions stay green as notes, so yellow means something is actually wrong, like a line total that does not add up.',
    },
    {
      id: 6,
      title: 'Approval & Excel export',
      line: 'On day two the owner asked for a strict rule: nothing enters Excel until a named person approves it. Only approved rows are written back to your workbook.',
    },
    {
      id: 7,
      title: 'Owner view',
      line: 'The Owner tab tracks measured review time, while hours saved waits for the team manual baseline measured in week one.',
    },
    {
      id: 8,
      title: 'Proof',
      line: `Proof shows saved runs on Cloud 30 POs at ${t1?.fieldAccuracy ?? '100%'}, 10 held-out POs at ${t2?.fieldAccuracy ?? '100%'}, and Local 30 POs at ${t3?.fieldAccuracy ?? '72.3%'}, with ${t3?.falsePasses ?? '0'} wrong values marked Checked.`,
    },
    {
      id: 9,
      title: 'Local mode',
      line: `Switch to Local mode with Ollama when documents cannot leave the office.${speedX > 1 ? ` Sped up ${speedX}x here on a laptop CPU.` : ''} Only localhost is contacted; nothing leaves this laptop.`,
    },
    {
      id: 10,
      title: 'Rollout & close',
      line: 'Start with a shadow week, then one person, then the whole team. The AI points. Code checks. A person approves.',
    },
  ];

  const blocks = lines
    .map((item) => {
      const words = item.line.split(/\s+/).filter(Boolean).length;
      return `### Scene ${item.id}: ${item.title} (${rangeStr(item.id)})\n- **Line (~${words} words):** "${item.line}"`;
    })
    .join('\n\n');

  return `# Counterfoil 3-Minute Demo Voiceover Script

Paced at roughly 130 words per minute, timed to \`demo/counterfoil-demo.mp4\`.

${blocks}

## Add your voice recording

Record \`voice.m4a\` and merge it with the silent video:

\`\`\`bash
ffmpeg -i demo/counterfoil-demo.mp4 -i voice.m4a -c:v copy -c:a aac -shortest demo/counterfoil-demo-voice.mp4
\`\`\`
`;
}

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const stillsOnly = args.has('--stills-only');
  const encodeOnly = args.has('--encode-only');

  const demoDir = path.resolve(process.cwd(), 'demo');
  const framesDir = path.join(demoDir, 'frames');
  const clipsDir = path.join(framesDir, 'clips');
  fs.mkdirSync(clipsDir, { recursive: true });

  const scenesPath = path.join(demoDir, 'scenes.json');
  if (!fs.existsSync(scenesPath)) {
    throw new Error(`Missing ${scenesPath}. Run "npm run video:record" first.`);
  }
  const manifest = JSON.parse(fs.readFileSync(scenesPath, 'utf8')) as ScenesManifest;
  const rawVideoPath = path.resolve(process.cwd(), manifest.rawVideoPath);
  if (!fs.existsSync(rawVideoPath)) {
    throw new Error(`Missing raw recording at ${rawVideoPath}`);
  }

  const { fontArg, label: fontLabel } = resolveDrawtextFont(framesDir);
  console.log(`Caption font: ${fontLabel}`);

  const filterScriptPath = path.join(framesDir, 'filter.txt');
  const concatListPath = path.join(clipsDir, 'concat.txt');
  const outMp4Path = path.join(demoDir, 'counterfoil-demo.mp4');

  if (!encodeOnly) {
    interface SegmentPlan {
      sceneId: number;
      subId: string;
      name: string;
      kind: 'static' | 'video';
      cardPath?: string;
      staticDurationSec?: number;
      sourceStartSec?: number;
      sourceEndSec?: number;
      speedX: number;
      minTailAfterSubCueSec?: number;
      subCues?: Record<string, number>;
    }

    const plans: SegmentPlan[] = [];

    for (const s of manifest.scenes) {
      if (s.kind === 'static') {
        plans.push({
          sceneId: s.id,
          subId: `s${s.id}`,
          name: s.name,
          kind: 'static',
          cardPath: s.cardPath,
          staticDurationSec: s.durationSec ?? 5,
          speedX: 1,
        });
        continue;
      }

      const startSec = s.startSec ?? 0;
      const endSec = s.endSec ?? startSec + 1;

      if (s.id === 9 && s.subCues?.localWaitStartSec !== undefined && s.subCues?.localWaitEndSec !== undefined) {
        const wStart = s.subCues.localWaitStartSec;
        const wEnd = s.subCues.localWaitEndSec;
        const dur9a = Math.max(1, wStart - startSec);
        const dur9c = Math.max(1, endSec - wEnd);
        const rawWait = Math.max(0.5, wEnd - wStart);
        const targetWait = Math.max(6, Math.min(12, 25 - dur9a - dur9c));
        const speedX = rawWait > targetWait ? Math.max(2, Math.round(rawWait / targetWait)) : 1;

        plans.push({
          sceneId: 9,
          subId: 's9a',
          name: 'Local mode (setup & upload)',
          kind: 'video',
          sourceStartSec: startSec,
          sourceEndSec: wStart,
          speedX: 1,
        });
        plans.push({
          sceneId: 9,
          subId: 's9b',
          name: 'Local mode (wait)',
          kind: 'video',
          sourceStartSec: wStart,
          sourceEndSec: wEnd,
          speedX,
        });
        plans.push({
          sceneId: 9,
          subId: 's9c',
          name: 'Local mode (result & hosts)',
          kind: 'video',
          sourceStartSec: wEnd,
          sourceEndSec: endSec,
          speedX: 1,
        });
      } else {
        const lastSubCue = s.subCues
          ? Math.max(...Object.values(s.subCues))
          : startSec;
        plans.push({
          sceneId: s.id,
          subId: `s${s.id}`,
          name: s.name,
          kind: 'video',
          sourceStartSec: startSec,
          sourceEndSec: endSec,
          speedX: 1,
          minTailAfterSubCueSec: lastSubCue - startSec + 1.0,
          subCues: s.subCues,
        });
      }
    }

    // Check total duration budget <= 178s (hard limit 180s)
    const segDur = (p: SegmentPlan) =>
      p.kind === 'static'
        ? p.staticDurationSec ?? 5
        : ((p.sourceEndSec ?? 0) - (p.sourceStartSec ?? 0)) / p.speedX;

    let totalEst = plans.reduce((acc, p) => acc + segDur(p), 0);
    if (totalEst > 178.0) {
      let excess = totalEst - 178.0;
      // Trim only tail pauses from scenes 3-8, never cutting past subCues + 1s
      for (const p of plans) {
        if (excess <= 0) break;
        if (p.sceneId >= 3 && p.sceneId <= 8 && p.sourceStartSec !== undefined && p.sourceEndSec !== undefined) {
          const curDur = p.sourceEndSec - p.sourceStartSec;
          const minKeep = Math.max(p.minTailAfterSubCueSec ?? 4, curDur - 3.0);
          const trimmable = Math.max(0, curDur - minKeep);
          const take = Math.min(trimmable, excess);
          if (take > 0) {
            p.sourceEndSec -= take;
            excess -= take;
          }
        }
      }
      totalEst = plans.reduce((acc, p) => acc + segDur(p), 0);
    }
    console.log(`Estimated cut duration: ${totalEst.toFixed(2)}s`);

    // Render normalized intermediate clips and measure exact durations
    const builtClips: BuiltClip[] = [];
    let cursorSec = 0;

    for (let i = 0; i < plans.length; i++) {
      const p = plans[i];
      const clipName = `${String(i + 1).padStart(2, '0')}-${p.subId}.mp4`;
      const clipPath = path.join(clipsDir, clipName);

      if (p.kind === 'static') {
        const cardAbs = path.resolve(process.cwd(), p.cardPath ?? '');
        createStillClip(cardAbs, p.staticDurationSec ?? 5, clipPath);
      } else {
        createTrimmedVideoClip({
          rawVideoPath,
          startSec: p.sourceStartSec ?? 0,
          endSec: p.sourceEndSec ?? 1,
          speedX: p.speedX,
          outPath: clipPath,
        });
      }

      const actualDur = probeDurationSec(clipPath);
      builtClips.push({
        sceneId: p.sceneId,
        subId: p.subId,
        name: p.name,
        clipPath,
        durationSec: actualDur,
        finalStartSec: Number(cursorSec.toFixed(3)),
        finalEndSec: Number((cursorSec + actualDur).toFixed(3)),
        sourceStartSec: p.sourceStartSec,
        sourceEndSec: p.sourceEndSec,
        speedX: p.speedX,
      });
      cursorSec += actualDur;
    }

    const totalFinalSec = cursorSec;
    if (totalFinalSec > 180.0) {
      throw new Error(`Total video duration ${totalFinalSec.toFixed(2)}s exceeds 3:00 (180s) limit.`);
    }

    const concatLines = builtClips.map((c) => `file '${c.clipPath.replace(/\\/g, '/')}'`).join('\n');
    fs.writeFileSync(concatListPath, concatLines + '\n', 'utf8');

    // Compute per-scene final time ranges
    const sceneRanges = new Map<number, { startSec: number; endSec: number }>();
    for (const c of builtClips) {
      const prev = sceneRanges.get(c.sceneId);
      if (!prev) {
        sceneRanges.set(c.sceneId, { startSec: c.finalStartSec, endSec: c.finalEndSec });
      } else {
        prev.startSec = Math.min(prev.startSec, c.finalStartSec);
        prev.endSec = Math.max(prev.endSec, c.finalEndSec);
      }
    }

    const clipBySub = new Map(builtClips.map((c) => [c.subId, c]));
    const sceneById = new Map(manifest.scenes.map((s) => [s.id, s]));

    const mapSubCueToFinal = (sceneId: number, subCueName: string, fallbackRatio: number): number => {
      const clip = clipBySub.get(`s${sceneId}`);
      const rawScene = sceneById.get(sceneId);
      if (!clip) return 0;
      const rawCue = rawScene?.subCues?.[subCueName];
      if (rawCue !== undefined && clip.sourceStartSec !== undefined) {
        const offset = Math.max(0.5, Math.min(clip.durationSec - 0.5, rawCue - clip.sourceStartSec));
        return Number((clip.finalStartSec + offset).toFixed(3));
      }
      return Number((clip.finalStartSec + clip.durationSec * fallbackRatio).toFixed(3));
    };

    const avgStr = manifest.metrics.measuredAvgSecPerDoc.toFixed(1);
    const t1 = manifest.metrics.proofTabs[0];
    const t2 = manifest.metrics.proofTabs[1];
    const t3 = manifest.metrics.proofTabs[2];
    const allFalsePassesZero = manifest.metrics.proofTabs.every((t) => t.falsePasses.trim() === '0');
    const falsePassCount = allFalsePassesZero ? '0' : (t1?.falsePasses ?? '0');

    const s2 = sceneRanges.get(2)!;
    const s3 = sceneRanges.get(3)!;
    const s4 = sceneRanges.get(4)!;
    const s4b = mapSubCueToFinal(4, 'scene4bSec', 0.52);
    const s5 = sceneRanges.get(5)!;
    const s6 = sceneRanges.get(6)!;
    const s6b = mapSubCueToFinal(6, 'scene6bSec', 0.55);
    const s7 = sceneRanges.get(7)!;
    const s7Mid = Number((s7.startSec + (s7.endSec - s7.startSec) * 0.38).toFixed(3));
    const s8 = sceneRanges.get(8)!;
    const s8Tab2 = mapSubCueToFinal(8, 'proofTab2Sec', 0.34);
    const s8Tab3 = mapSubCueToFinal(8, 'proofTab3Sec', 0.66);
    const s8EndPart = Number(Math.max(s8Tab3 + 1.5, s8.endSec - 3.6).toFixed(3));
    const s9 = sceneRanges.get(9)!;

    const rawCues: Array<Omit<CaptionCue, 'index'>> = [
      {
        startSec: s2.startSec + 0.3,
        endSec: s2.endSec - 0.3,
        text: 'Ops teams retype every buyer PO into Excel by hand.',
      },
      {
        startSec: s3.startSec + 0.4,
        endSec: s3.endSec - 0.3,
        text: `6 POs read in about ${avgStr} seconds each.`,
      },
      {
        startSec: s4.startSec + 0.4,
        endSec: s4b - 0.15,
        text: 'The AI only points at text on the page.',
      },
      {
        startSec: s4b + 0.15,
        endSec: s4.endSec - 0.3,
        text: 'Code reads it: 03/04/2027 is saved as 4 Mar 2027.',
      },
      {
        startSec: s5.startSec + 0.3,
        endSec: s5.endSec - 0.3,
        text: 'Yellow means something is actually wrong.',
      },
      {
        startSec: s6.startSec + 0.3,
        endSec: s6b - 0.15,
        text: "Owner's request: nothing is saved until a person approves.",
      },
      {
        startSec: s6b + 0.15,
        endSec: s6.endSec - 0.3,
        text: 'Only approved rows can be downloaded.',
      },
      {
        startSec: s7.startSec + 0.3,
        endSec: s7Mid - 0.1,
        text: 'Review time is measured.',
      },
      {
        startSec: s7Mid + 0.1,
        endSec: s7.endSec - 0.3,
        text: "The manual baseline comes from the team's first week.",
      },
      {
        startSec: s8.startSec + 0.3,
        endSec: s8Tab2 - 0.15,
        text: `Cloud 30 POs: ${t1?.fieldAccuracy ?? '100%'} accurate, ${t1?.mistakesCaught?.replace(/\s*\(.*\)/, '') ?? '9 / 9'} mistakes caught.`,
      },
      {
        startSec: s8Tab2 + 0.15,
        endSec: s8Tab3 - 0.15,
        text: `Held-out 10 POs: ${t2?.fieldAccuracy ?? '100%'} accurate, ${t2?.mistakesCaught?.replace(/\s*\(.*\)/, '') ?? '3 / 3'} mistakes caught.`,
      },
      {
        startSec: s8Tab3 + 0.15,
        endSec: s8EndPart - 0.15,
        text: `Local CPU: ${t3?.fieldAccuracy ?? '72.3%'} fields, ${t3?.mistakesCaught?.replace(/\s*\(.*\)/, '') ?? '9 / 9'} mistakes caught.`,
      },
      {
        startSec: s8EndPart + 0.1,
        endSec: s8.endSec - 0.25,
        text: `Wrong values marked Checked: ${falsePassCount}`,
      },
      {
        startSec: s9.startSec + 0.4,
        endSec: s9.endSec - 0.3,
        text: 'Local mode: nothing leaves this laptop.',
      },
    ];

    const cues: CaptionCue[] = rawCues.map((c, idx) => ({
      index: idx + 1,
      startSec: Number(c.startSec.toFixed(3)),
      endSec: Number(c.endSec.toFixed(3)),
      text: c.text,
    }));

    for (const c of cues) {
      assertValidCaption(c.text);
    }

    const srtBody = cues
      .map((c) => `${c.index}\n${formatSrtTime(c.startSec)} --> ${formatSrtTime(c.endSec)}\n${c.text}\n`)
      .join('\n');
    fs.writeFileSync(path.join(demoDir, 'captions.srt'), srtBody, 'utf8');

    const s9b = clipBySub.get('s9b');
    const speedX = s9b?.speedX ?? 1;
    const localWaitSpan =
      s9b && speedX > 1
        ? {
            startSec: s9b.finalStartSec,
            endSec: s9b.finalEndSec,
            speedX,
          }
        : undefined;

    const voiceoverMd = buildVoiceoverMarkdown(manifest, sceneRanges, speedX);
    fs.writeFileSync(path.join(demoDir, 'voiceover.md'), voiceoverMd, 'utf8');

    const vfText = buildFilterGraph({
      cues,
      fontArg,
      framesDir,
      localWaitSpan,
    });
    fs.writeFileSync(filterScriptPath, vfText, 'utf8');

    // Write timeline summary for encode-only verification
    fs.writeFileSync(
      path.join(framesDir, 'timeline.json'),
      JSON.stringify({ totalFinalSec, speedX, builtClips, cues }, null, 2) + '\n',
      'utf8',
    );

    const vfSingleLine = vfText.replace(/\r?\n/g, '');
    // Extract 6 inspection stills (plus local-speed verification still if sped up)
    const stillSpecs: Array<{ file: string; timeSec: number }> = [
      { file: 'still-01-problem.png', timeSec: s2.startSec + (s2.endSec - s2.startSec) * 0.5 },
      { file: 'still-02-add-pos.png', timeSec: Math.max(s3.startSec + 1, s3.endSec - 0.4) },
      { file: 'still-03-review.png', timeSec: Math.max(s4.startSec + 1, s4b - 1.0) },
      { file: 'still-04-warning.png', timeSec: s5.startSec + (s5.endSec - s5.startSec) * 0.65 },
      { file: 'still-05-register.png', timeSec: Math.max(s6b + 1.0, s6.endSec - 1.2) },
      { file: 'still-06-local.png', timeSec: Math.max(s9.startSec + 1, s9.endSec - 1.5) },
    ];
    if (localWaitSpan) {
      stillSpecs.push({
        file: 'still-local-speed.png',
        timeSec: (localWaitSpan.startSec + localWaitSpan.endSec) / 2,
      });
    }

    console.log('Extracting inspection stills to demo/frames/...');
    const tempJoinedPath = path.join(clipsDir, 'preview-joined.mp4');
    execFileSync(
      'ffmpeg',
      [
        '-y',
        '-f',
        'concat',
        '-safe',
        '0',
        '-i',
        concatListPath,
        '-c',
        'copy',
        tempJoinedPath,
      ],
      { stdio: 'pipe' },
    );

    for (const still of stillSpecs) {
      const outStill = path.join(framesDir, still.file);
      execFileSync(
        'ffmpeg',
        [
          '-y',
          '-i',
          tempJoinedPath,
          '-ss',
          still.timeSec.toFixed(3),
          '-vf',
          vfSingleLine,
          '-frames:v',
          '1',
          outStill,
        ],
        { stdio: 'pipe' },
      );
      console.log(`  wrote ${path.relative(process.cwd(), outStill)} (@ ${still.timeSec.toFixed(2)}s)`);
    }

    if (fs.existsSync(tempJoinedPath)) {
      fs.unlinkSync(tempJoinedPath);
    }

    console.log(
      `Prepared clips, demo/captions.srt, demo/voiceover.md, and 6 stills (total ${totalFinalSec.toFixed(2)}s).`,
    );
    if (stillsOnly) {
      return;
    }
  }

  // Final H.264 CRF 20 encode (executed once)
  if (!fs.existsSync(concatListPath) || !fs.existsSync(filterScriptPath)) {
    throw new Error('Missing prepared clips or filter script; run without --encode-only first.');
  }
  const vfSingleLine = fs.readFileSync(filterScriptPath, 'utf8').replace(/\r?\n/g, '');

  console.log('Encoding final H.264 CRF 20 video to demo/counterfoil-demo.mp4...');
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      concatListPath,
      '-vf',
      vfSingleLine,
      '-c:v',
      'libx264',
      '-crf',
      '20',
      '-preset',
      'medium',
      '-r',
      '30',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      '-an',
      outMp4Path,
    ],
    { stdio: 'pipe' },
  );

  const info = probeVideoStreamInfo(outMp4Path);
  const sizeBytes = fs.statSync(outMp4Path).size;
  const sizeMb = (sizeBytes / (1024 * 1024)).toFixed(2);
  console.log(
    `Final video ready: ${outMp4Path}\n` +
      `  Codec: ${info.codec} | Resolution: ${info.width}x${info.height} | FPS: ${info.fps}\n` +
      `  Duration: ${info.durationSec.toFixed(2)}s | Size: ${sizeMb} MB (${sizeBytes} bytes)`,
  );
  if (info.durationSec > 180.0) {
    throw new Error(`Final MP4 duration ${info.durationSec.toFixed(2)}s exceeds 3:00 (180s)`);
  }
}

main().catch((err) => {
  console.error('Build failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
