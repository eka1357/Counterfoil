import fs from 'node:fs';
import path from 'node:path';
import { formatEvalMarkdown, runEvalSuite } from '../src/core/eval';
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

async function main() {
  const args = process.argv.slice(2);
  const modeArgIdx = args.indexOf('--mode');
  const mode = modeArgIdx !== -1 && args[modeArgIdx + 1] === 'local' ? 'local' : 'cloud';
  const modelArgIdx = args.indexOf('--model');
  const cliModel = modelArgIdx !== -1 ? args[modelArgIdx + 1] : undefined;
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

  console.log(`Running Counterfoil eval in ${provider.mode} mode using ${provider.model}...`);
  const report = await runEvalSuite({
    provider,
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
  const md = formatEvalMarkdown(report);
  const outPath = path.resolve(process.cwd(), 'docs', 'EVAL.md');
  fs.writeFileSync(outPath, md, 'utf8');
  console.log(`Wrote ${outPath}`);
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
