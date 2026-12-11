import { fieldsConfig } from '../config';
import { normaliseWs } from './ground';
import { generateHoldoutFixtures, getHoldoutBaselineLookup } from './holdout';
import { processSinglePo } from './pipeline';
import type { ExtractionProvider } from './providers/types';
import {
  generateSampleFixtures,
  getSampleBaselineLookup,
  type GeneratedSample,
  type SampleGroundTruth,
} from './samples';
import type { CheckId, DocumentResult } from './types';

export type EvalSetName = 'main' | 'holdout';

export interface EvalDocOutcome {
  id: string;
  fileName: string;
  buyerKey: string;
  plantedMistake: CheckId | null;
  status: DocumentResult['status'];
  fieldsMatched: number;
  fieldsTotal: number;
  linesMatched: number;
  linesTotal: number;
  mistakeCaught: boolean | null;
  falsePassRows: number;
  flags: CheckId[];
  durationMs: number;
  errorMessage?: string;
}

export interface EvalReport {
  set: EvalSetName;
  mode: 'cloud' | 'local';
  model: string;
  ranAt: string;
  totalDocs: number;
  totalLines: number;
  fieldAccuracyPct: number;
  lineAccuracyPct: number;
  plantedMistakesTotal: number;
  plantedMistakesCaught: number;
  plantedMistakesMissed: number;
  falsePasses: number;
  secondsPerDoc: number;
  totalDurationMs: number;
  outcomes: EvalDocOutcome[];
}

function scoreSingleDocument(
  sample: GeneratedSample,
  doc: DocumentResult,
): EvalDocOutcome {
  const gt: SampleGroundTruth = sample.groundTruth;
  let fieldsMatched = 0;
  let fieldsTotal = 0;

  // Score header fields that are printed in GT
  for (const def of fieldsConfig.header) {
    const gtVal = gt.header[def.id as keyof typeof gt.header];
    if (gtVal !== undefined) {
      fieldsTotal += 1;
      const got = normaliseWs(doc.groundedHeader[def.id]?.sourceText || '');
      if (got === normaliseWs(gtVal)) {
        fieldsMatched += 1;
      }
    }
  }

  // Score line items
  let linesMatched = 0;
  const linesTotal = gt.lines.length;
  for (let i = 0; i < gt.lines.length; i++) {
    const gtLine = gt.lines[i];
    const gotLine = doc.groundedLines[i];
    let allLineFieldsOk = Boolean(gotLine);

    for (const def of fieldsConfig.line) {
      const gtVal = gtLine[def.id as keyof typeof gtLine];
      fieldsTotal += 1;
      const got = gotLine ? normaliseWs(gotLine[def.id]?.sourceText || '') : '';
      if (got === normaliseWs(gtVal)) {
        fieldsMatched += 1;
      } else {
        allLineFieldsOk = false;
      }
    }

    if (allLineFieldsOk) {
      linesMatched += 1;
    }
  }

  const flagIds = doc.flags.map((f) => f.id);
  let mistakeCaught: boolean | null = null;
  if (gt.plantedMistake) {
    mistakeCaught =
      doc.status === 'needs_review' &&
      (flagIds.includes(gt.plantedMistake.checkId) ||
        (gt.plantedMistake.checkId === 'date_ambiguous' && flagIds.includes('unknown_buyer')));
  }

  // False pass: rows marked Checks passed that contain a wrong value or missed planted mistake
  let falsePassRows = 0;
  if (doc.status === 'checks_passed') {
    const headerMismatch = fieldsConfig.header.some((def) => {
      const gtVal = gt.header[def.id as keyof typeof gt.header];
      if (gtVal === undefined) return false;
      return normaliseWs(doc.groundedHeader[def.id]?.sourceText || '') !== normaliseWs(gtVal);
    });

    if (gt.plantedMistake || gt.expectedStatus === 'needs_review' || headerMismatch) {
      falsePassRows = Math.max(1, gt.lines.length);
    } else {
      for (let i = 0; i < gt.lines.length; i++) {
        const gtLine = gt.lines[i];
        const gotLine = doc.groundedLines[i];
        const lineWrong =
          !gotLine ||
          fieldsConfig.line.some((def) => {
            const gtVal = gtLine[def.id as keyof typeof gtLine];
            return normaliseWs(gotLine[def.id]?.sourceText || '') !== normaliseWs(gtVal);
          });
        if (lineWrong) falsePassRows += 1;
      }
    }
  }

  return {
    id: gt.id,
    fileName: gt.fileName,
    buyerKey: gt.buyerKey,
    plantedMistake: gt.plantedMistake?.checkId ?? null,
    status: doc.status,
    fieldsMatched,
    fieldsTotal,
    linesMatched,
    linesTotal,
    mistakeCaught,
    falsePassRows,
    flags: Array.from(new Set(flagIds)),
    durationMs: doc.durationMs,
    errorMessage: doc.errorMessage,
  };
}

export async function runEvalSuite(options: {
  provider: ExtractionProvider;
  set?: EvalSetName;
  bypassCache?: boolean;
  onProgress?: (completed: number, total: number, currentFile: string) => void;
}): Promise<EvalReport> {
  const set: EvalSetName = options.set === 'holdout' ? 'holdout' : 'main';
  const samples = set === 'holdout' ? generateHoldoutFixtures() : generateSampleFixtures();
  const lookup = set === 'holdout' ? getHoldoutBaselineLookup() : getSampleBaselineLookup();
  const outcomes: EvalDocOutcome[] = [];
  const suiteStart = performance.now();

  for (let i = 0; i < samples.length; i++) {
    const sample = samples[i];
    options.onProgress?.(i, samples.length, sample.groundTruth.fileName);

    const doc = await processSinglePo({
      id: sample.groundTruth.id,
      fileName: sample.groundTruth.fileName,
      pdfBytes: sample.pdfBytes,
      provider: options.provider,
      registerLookup: lookup,
      bypassCache: options.bypassCache,
    });

    outcomes.push(scoreSingleDocument(sample, doc));
  }
  options.onProgress?.(samples.length, samples.length, 'Done');

  const totalDurationMs = Math.round(performance.now() - suiteStart);
  const totalFieldsMatched = outcomes.reduce((s, o) => s + o.fieldsMatched, 0);
  const totalFields = outcomes.reduce((s, o) => s + o.fieldsTotal, 0);
  const totalLinesMatched = outcomes.reduce((s, o) => s + o.linesMatched, 0);
  const totalLines = outcomes.reduce((s, o) => s + o.linesTotal, 0);
  const mistakeOutcomes = outcomes.filter((o) => o.plantedMistake !== null);
  const plantedMistakesCaught = mistakeOutcomes.filter((o) => o.mistakeCaught).length;
  const falsePasses = outcomes.reduce((s, o) => s + o.falsePassRows, 0);

  return {
    set,
    mode: options.provider.mode,
    model: options.provider.model,
    ranAt: new Date().toISOString(),
    totalDocs: samples.length,
    totalLines,
    fieldAccuracyPct: totalFields > 0 ? Number(((totalFieldsMatched / totalFields) * 100).toFixed(1)) : 0,
    lineAccuracyPct: totalLines > 0 ? Number(((totalLinesMatched / totalLines) * 100).toFixed(1)) : 0,
    plantedMistakesTotal: mistakeOutcomes.length,
    plantedMistakesCaught,
    plantedMistakesMissed: mistakeOutcomes.length - plantedMistakesCaught,
    falsePasses,
    secondsPerDoc: Number((totalDurationMs / samples.length / 1000).toFixed(2)),
    totalDurationMs,
    outcomes,
  };
}

export function formatHoldoutEvalMarkdown(report: EvalReport): string {
  const lines: string[] = [
    '## Held-out set',
    '',
    `_Generated automatically on ${report.ranAt} (seed \`20261211\`, 10 unseen POs, single run with no post-eval tuning). Never hand-edit these numbers._`,
    '',
    '### Summary (Held-out set)',
    '',
    '| Metric | Result |',
    '|---|---|',
    `| Mode | ${report.mode} |`,
    `| Model | \`${report.model}\` |`,
    `| Documents evaluated | ${report.totalDocs} (${report.totalLines} line items) |`,
    `| Field accuracy | ${report.fieldAccuracyPct.toFixed(1)}% |`,
    `| Line-item accuracy | ${report.lineAccuracyPct.toFixed(1)}% |`,
    `| Planted mistakes caught | ${report.plantedMistakesCaught} / ${report.plantedMistakesTotal} (missed: ${report.plantedMistakesMissed}) |`,
    `| **False passes** (Checked with wrong value) | **${report.falsePasses}** |`,
    `| Seconds per document | ${report.secondsPerDoc.toFixed(2)} s |`,
    '',
    '### Per-document breakdown (Held-out set)',
    '',
    '| Document | Buyer | Planted mistake | Status | Fields | Lines | Flags | False passes |',
    '|---|---|---|---|---|---|---|---|',
  ];

  for (const o of report.outcomes) {
    lines.push(
      `| ${o.fileName} | ${o.buyerKey} | ${o.plantedMistake || '—'} | ${o.status} | ${o.fieldsMatched}/${o.fieldsTotal} | ${o.linesMatched}/${o.linesTotal} | ${o.flags.join(', ') || '—'} | ${o.falsePassRows} |`,
    );
  }

  return lines.join('\n') + '\n';
}

export function formatEvalMarkdown(report: EvalReport): string {
  const lines: string[] = [
    '# Evaluation Results (`docs/EVAL.md`)',
    '',
    `_Generated automatically on ${report.ranAt}. Never hand-edit these numbers._`,
    '',
    '## Summary',
    '',
    '| Metric | Result |',
    '|---|---|',
    `| Mode | ${report.mode} |`,
    `| Model | \`${report.model}\` |`,
    `| Documents evaluated | ${report.totalDocs} (${report.totalLines} line items) |`,
    `| Field accuracy | ${report.fieldAccuracyPct.toFixed(1)}% |`,
    `| Line-item accuracy | ${report.lineAccuracyPct.toFixed(1)}% |`,
    `| Planted mistakes caught | ${report.plantedMistakesCaught} / ${report.plantedMistakesTotal} (missed: ${report.plantedMistakesMissed}) |`,
    `| **False passes** (Checked with wrong value) | **${report.falsePasses}** |`,
    `| Seconds per document | ${report.secondsPerDoc.toFixed(2)} s |`,
    '',
    '## Per-document breakdown',
    '',
    '| Document | Buyer | Planted mistake | Status | Fields | Lines | Flags | False passes |',
    '|---|---|---|---|---|---|---|---|',
  ];

  for (const o of report.outcomes) {
    lines.push(
      `| ${o.fileName} | ${o.buyerKey} | ${o.plantedMistake || '—'} | ${o.status} | ${o.fieldsMatched}/${o.fieldsTotal} | ${o.linesMatched}/${o.linesTotal} | ${o.flags.join(', ') || '—'} | ${o.falsePassRows} |`,
    );
  }

  return lines.join('\n') + '\n';
}

export function formatLocalEvalMarkdown(report: EvalReport): string {
  const lines: string[] = [
    '## Local mode (Ollama)',
    '',
    `_Generated automatically on ${report.ranAt} (${report.set} set, single run as is). Never hand-edit these numbers._`,
    '',
    '### Summary (Local mode)',
    '',
    '| Metric | Result |',
    '|---|---|',
    `| Mode | ${report.mode} |`,
    `| Model | \`${report.model}\` |`,
    `| Set | ${report.set} |`,
    `| Documents evaluated | ${report.totalDocs} (${report.totalLines} line items) |`,
    `| Field accuracy | ${report.fieldAccuracyPct.toFixed(1)}% |`,
    `| Line-item accuracy | ${report.lineAccuracyPct.toFixed(1)}% |`,
    `| Planted mistakes caught | ${report.plantedMistakesCaught} / ${report.plantedMistakesTotal} (missed: ${report.plantedMistakesMissed}) |`,
    `| **False passes** (Checked with wrong value) | **${report.falsePasses}** |`,
    `| Seconds per document | ${report.secondsPerDoc.toFixed(2)} s |`,
    '',
    '### Per-document breakdown (Local mode)',
    '',
    '| Document | Buyer | Planted mistake | Status | Fields | Lines | Flags | False passes |',
    '|---|---|---|---|---|---|---|---|',
  ];

  for (const o of report.outcomes) {
    lines.push(
      `| ${o.fileName} | ${o.buyerKey} | ${o.plantedMistake || '—'} | ${o.status} | ${o.fieldsMatched}/${o.fieldsTotal} | ${o.linesMatched}/${o.linesTotal} | ${o.flags.join(', ') || '—'} | ${o.falsePassRows} |`,
    );
  }

  return lines.join('\n') + '\n';
}
