import fs from 'node:fs';
import path from 'node:path';
import {
  formatEvalMarkdown,
  formatHoldoutEvalMarkdown,
  formatLocalEvalMarkdown,
  runEvalSuite,
  type EvalSetName,
} from '../src/core/eval';
import { GeminiProvider } from '../src/core/providers/gemini';
import { OllamaProvider } from '../src/core/providers/ollama';
import { DEFAULT_GEMINI_MODEL, DEFAULT_OLLAMA_MODEL, DEFAULT_OLLAMA_URL } from '../src/core/settings';

function loadDotEnvLocal(): Record<string, string> {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return {};
  const result: Record<string, string> = {};
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    result[key] = val;
  }
  return result;
}

function splitEvalSections(content: string): {
  cloudMain: string;
  holdout: string;
  local: string;
} {
  const holdoutHeading = '## Held-out set';
  const localHeading = '## Local mode (Ollama)';

  const hIdx = content.indexOf(holdoutHeading);
  const lIdx = content.indexOf(localHeading);

  const positions = [
    hIdx !== -1 ? { key: 'holdout' as const, idx: hIdx } : null,
    lIdx !== -1 ? { key: 'local' as const, idx: lIdx } : null,
  ]
    .filter((x): x is { key: 'holdout' | 'local'; idx: number } => Boolean(x))
    .sort((a, b) => a.idx - b.idx);

  const firstExtraIdx = positions[0]?.idx ?? content.length;
  const cloudMain = content.slice(0, firstExtraIdx).trim();

  let holdout = '';
  let local = '';
  for (let i = 0; i < positions.length; i++) {
    const start = positions[i].idx;
    const end = i + 1 < positions.length ? positions[i + 1].idx : content.length;
    const slice = content.slice(start, end).trim();
    if (positions[i].key === 'holdout') holdout = slice;
    else local = slice;
  }

  return { cloudMain, holdout, local };
}

async function main() {
  const args = process.argv.slice(2);
  const modeArgIdx = args.indexOf('--mode');
  const mode = modeArgIdx !== -1 && args[modeArgIdx + 1] === 'local' ? 'local' : 'cloud';
  const modelArgIdx = args.indexOf('--model');
  const cliModel = modelArgIdx !== -1 ? args[modelArgIdx + 1] : undefined;
  const setArgIdx = args.indexOf('--set');
  const evalSet: EvalSetName =
    setArgIdx !== -1 && args[setArgIdx + 1] === 'holdout' ? 'holdout' : 'main';
  const envLocal = loadDotEnvLocal();

  const provider =
    mode === 'local'
      ? new OllamaProvider({
          baseUrl: process.env.OLLAMA_URL || envLocal.OLLAMA_URL || DEFAULT_OLLAMA_URL,
          model: cliModel || process.env.OLLAMA_MODEL || envLocal.OLLAMA_MODEL || DEFAULT_OLLAMA_MODEL,
        })
      : new GeminiProvider({
          apiKey: process.env.GEMINI_API_KEY || envLocal.GEMINI_API_KEY || '',
          model: cliModel || process.env.GEMINI_MODEL || envLocal.GEMINI_MODEL || DEFAULT_GEMINI_MODEL,
        });

  console.log(
    `Running Counterfoil eval (${evalSet} set) in ${provider.mode} mode using ${provider.model}...`,
  );
  const report = await runEvalSuite({
    provider,
    set: evalSet,
    bypassCache: true,
    onProgress: (done, total, file) => {
      if (done < total) {
        process.stdout.write(`\r[${done + 1}/${total}] ${file}          `);
      } else {
        process.stdout.write('\n');
      }
    },
  });

  const errorCount = report.outcomes.filter((o) => o.status === 'error').length;
  const outPath = path.resolve(process.cwd(), 'docs', 'EVAL.md');
  const existing = fs.existsSync(outPath) ? fs.readFileSync(outPath, 'utf8') : '';
  const sections = splitEvalSections(existing);

  if (mode === 'local') {
    sections.local = formatLocalEvalMarkdown(report).trim();
  } else if (evalSet === 'holdout') {
    sections.holdout = formatHoldoutEvalMarkdown(report).trim();
  } else {
    sections.cloudMain = formatEvalMarkdown(report).trim();
  }

  const combined = [sections.cloudMain, sections.holdout, sections.local]
    .filter(Boolean)
    .join('\n\n')
    .concat('\n');

  fs.writeFileSync(outPath, combined, 'utf8');

  console.log(`Wrote ${outPath} (${mode} / ${evalSet} section)`);
  console.log(
    `Field accuracy: ${report.fieldAccuracyPct}% | Line accuracy: ${report.lineAccuracyPct}% | Caught: ${report.plantedMistakesCaught}/${report.plantedMistakesTotal} | False passes: ${report.falsePasses} | Errors: ${errorCount}/${report.totalDocs} | ${report.secondsPerDoc}s/doc`,
  );
  const firstErr = report.outcomes.find((o) => o.errorMessage);
  if (firstErr) {
    console.log(`Sample error: ${firstErr.errorMessage}`);
  }
}

main().catch((err) => {
  console.error('Eval failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
