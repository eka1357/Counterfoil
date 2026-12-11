import React, { useState } from 'react';
import { Play, Clock, Check, AlertTriangle, Download } from 'lucide-react';
import { formatEvalMarkdown, runEvalSuite, type EvalReport } from '../core/eval';
import type { ExtractionProvider } from '../core/providers/types';
import { StatusBadge } from './StatusBadge';

interface ProofScreenProps {
  createProvider: () => ExtractionProvider;
  mode: 'cloud' | 'local';
  model: string;
  hasCloudKey: boolean;
  onOpenSettings: () => void;
}

export const ProofScreen: React.FC<ProofScreenProps> = ({
  createProvider,
  mode,
  model,
  hasCloudKey,
  onOpenSettings,
}) => {
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; file: string } | null>(
    null,
  );
  const [report, setReport] = useState<EvalReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  // MUST start blank until user enters a measured stopwatch number; never invented.
  const [manualMinutesInput, setManualMinutesInput] = useState<string>('');

  const handleRunEval = async () => {
    setRunning(true);
    setError(null);
    setProgress({ done: 0, total: 30, file: 'Starting...' });
    try {
      const provider = createProvider();
      const res = await runEvalSuite({
        provider,
        bypassCache: true,
        onProgress: (done, total, file) => setProgress({ done, total, file }),
      });
      setReport(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Eval failed');
    } finally {
      setRunning(false);
    }
  };

  const handleDownloadEvalMd = () => {
    if (!report) return;
    const md = formatEvalMarkdown(report);
    const blob = new Blob([md], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'EVAL.md';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const manualMinutes = Number(manualMinutesInput);
  const hasValidManualMinutes =
    manualMinutesInput.trim() !== '' && Number.isFinite(manualMinutes) && manualMinutes > 0;

  const counterfoilMinutes = report ? report.totalDurationMs / 60000 : 0;
  const manualTotalMinutes = report && hasValidManualMinutes ? manualMinutes * report.totalDocs : 0;
  const minutesSaved = hasValidManualMinutes && report ? manualTotalMinutes - counterfoilMinutes : 0;

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <section className="bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[18px] font-semibold text-[var(--ink)]">
            Proof: 30-PO Evaluation &amp; Time Saved
          </h1>
          <p className="text-[13px] text-[var(--ink-muted)] mt-0.5">
            Runs the full pipeline across 30 fictional POs (4 buyers, 9 planted mistakes) using{' '}
            <span className="font-mono-tabular text-[var(--ink)]">
              {mode} / {model}
            </span>
            .
          </p>
        </div>

        <div className="flex items-center gap-2">
          {report && (
            <button
              type="button"
              onClick={handleDownloadEvalMd}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium border border-[var(--rule)] rounded-[4px] bg-[var(--surface)] hover:bg-[#F3F2ED]"
            >
              <Download className="w-4 h-4" />
              <span>Export EVAL.md</span>
            </button>
          )}
          <button
            type="button"
            disabled={running}
            onClick={handleRunEval}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium bg-[var(--accent)] text-white rounded-[4px] hover:bg-[#173B5C] disabled:opacity-50"
          >
            <Play className="w-4 h-4" />
            <span>{running ? 'Running eval...' : 'Run eval (30 POs)'}</span>
          </button>
        </div>
      </section>

      {mode === 'cloud' && !hasCloudKey && (
        <div className="bg-[var(--review-bg)] border border-[#E8D5A7] rounded-[4px] px-4 py-3 flex items-center justify-between gap-3 text-[13px] text-[#6E4911]">
          <span>
            Configure a Gemini API key in Settings (or switch to Local mode with Ollama) before
            running the live 30-PO eval.
          </span>
          <button
            type="button"
            onClick={onOpenSettings}
            className="px-3 py-1 bg-[var(--surface)] border border-[#D4B872] rounded-[4px] font-medium text-[var(--ink)]"
          >
            Settings
          </button>
        </div>
      )}

      {running && progress && (
        <div className="bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] p-4 space-y-2">
          <div className="flex items-center justify-between text-[13px]">
            <span className="font-medium">
              Evaluating {progress.done}/{progress.total}:{' '}
              <span className="font-mono-tabular">{progress.file}</span>
            </span>
            <span className="font-mono-tabular text-[var(--ink-muted)]">
              {Math.round((progress.done / progress.total) * 100)}%
            </span>
          </div>
          <div className="h-2 bg-[#EFECE4] rounded-[2px] overflow-hidden">
            <div
              className="h-full bg-[var(--accent)] ledger-transition"
              style={{ width: `${(progress.done / progress.total) * 100}%` }}
            />
          </div>
        </div>
      )}

      {error && (
        <div className="bg-[var(--error-bg)] border border-[#F2C6C3] rounded-[4px] px-4 py-3 text-[13px] text-[var(--error)]">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Time-saved card */}
        <section className="lg:col-span-5 bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-[var(--accent)]" />
            <h2 className="text-[15px] font-semibold">Time saved</h2>
          </div>

          <div>
            <label
              htmlFor="manual-minutes"
              className="block text-[12px] font-medium text-[var(--ink)] mb-1"
            >
              Measured manual minutes per PO (blank until measured)
            </label>
            <input
              id="manual-minutes"
              type="number"
              min="0"
              step="0.1"
              placeholder="e.g. 4.5"
              value={manualMinutesInput}
              onChange={(e) => setManualMinutesInput(e.target.value)}
              className="w-full max-w-[180px] px-3 py-1.5 text-[14px] font-mono-tabular border border-[var(--rule)] rounded-[4px] bg-[var(--surface)]"
            />
            <p className="text-[12px] text-[var(--ink-muted)] mt-1">
              Enter your stopwatch average for typing one PO manually into Excel. Counterfoil never
              invents this number.
            </p>
          </div>

          <div className="border-t border-[var(--rule)] pt-3 space-y-2 text-[13px]">
            {!hasValidManualMinutes ? (
              <p className="text-[var(--ink-muted)]">
                Enter your measured manual minutes per PO above to calculate time saved.
              </p>
            ) : !report ? (
              <p className="text-[var(--ink-muted)]">
                Run the 30-PO eval to measure Counterfoil&apos;s actual processing time alongside your{' '}
                <span className="font-mono-tabular">{manualMinutes} min/PO</span> baseline.
              </p>
            ) : (
              <dl className="space-y-1.5">
                <div className="flex justify-between">
                  <dt className="text-[var(--ink-muted)]">Manual ({report.totalDocs} POs)</dt>
                  <dd className="font-mono-tabular font-medium">
                    {manualTotalMinutes.toFixed(1)} min
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--ink-muted)]">Counterfoil extraction</dt>
                  <dd className="font-mono-tabular font-medium">
                    {counterfoilMinutes.toFixed(2)} min ({report.secondsPerDoc.toFixed(2)}s / PO)
                  </dd>
                </div>
                <div className="flex justify-between pt-2 border-t border-[var(--rule)] text-[14px] font-semibold">
                  <dt>Net machine time saved</dt>
                  <dd className={minutesSaved >= 0 ? 'text-[var(--ok)] font-mono-tabular' : 'text-[var(--error)] font-mono-tabular'}>
                    {minutesSaved.toFixed(1)} min ({((minutesSaved / manualTotalMinutes) * 100).toFixed(0)}%)
                  </dd>
                </div>
              </dl>
            )}
          </div>
        </section>

        {/* Eval summary metrics */}
        <section className="lg:col-span-7 bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--rule)] bg-[#F7F6F2]">
            <h2 className="text-[15px] font-semibold">Evaluation summary</h2>
          </div>

          {!report ? (
            <div className="p-6 text-[13px] text-[var(--ink-muted)]">
              Click <strong>Run eval (30 POs)</strong> to measure field accuracy, line accuracy,
              planted mistakes caught, and false passes on your selected model.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-[13px]">
              <tbody>
                <tr className="border-b border-[var(--rule)]">
                  <td className="px-4 py-2 text-[var(--ink-muted)]">Provider &amp; model</td>
                  <td className="px-4 py-2 font-mono-tabular text-right">
                    {report.mode} · {report.model}
                  </td>
                </tr>
                <tr className="border-b border-[var(--rule)]">
                  <td className="px-4 py-2 text-[var(--ink-muted)]">Field accuracy</td>
                  <td className="px-4 py-2 font-mono-tabular font-semibold text-right">
                    {report.fieldAccuracyPct.toFixed(1)}%
                  </td>
                </tr>
                <tr className="border-b border-[var(--rule)]">
                  <td className="px-4 py-2 text-[var(--ink-muted)]">Line-item accuracy</td>
                  <td className="px-4 py-2 font-mono-tabular font-semibold text-right">
                    {report.lineAccuracyPct.toFixed(1)}%
                  </td>
                </tr>
                <tr className="border-b border-[var(--rule)]">
                  <td className="px-4 py-2 text-[var(--ink-muted)]">Planted mistakes caught</td>
                  <td className="px-4 py-2 font-mono-tabular font-semibold text-right">
                    {report.plantedMistakesCaught} / {report.plantedMistakesTotal}{' '}
                    <span className="text-[var(--ink-muted)] font-normal">
                      (missed: {report.plantedMistakesMissed})
                    </span>
                  </td>
                </tr>
                <tr className="border-b border-[var(--rule)]">
                  <td className="px-4 py-2 font-medium text-[var(--ink)]">
                    False passes (Checked with wrong value · target 0)
                  </td>
                  <td className="px-4 py-2 font-mono-tabular font-semibold text-right">
                    {report.falsePasses === 0 ? (
                      <span className="inline-flex items-center gap-1 text-[var(--ok)]">
                        <Check className="w-4 h-4" />
                        <span>0</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[var(--error)]">
                        <AlertTriangle className="w-4 h-4" />
                        <span>{report.falsePasses}</span>
                      </span>
                    )}
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-2 text-[var(--ink-muted)]">Seconds per document</td>
                  <td className="px-4 py-2 font-mono-tabular text-right">
                    {report.secondsPerDoc.toFixed(2)} s
                  </td>
                </tr>
              </tbody>
            </table>
          )}
        </section>
      </div>

      {/* Per-document table */}
      {report && (
        <section className="bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[var(--rule)] bg-[#F7F6F2]">
            <h2 className="text-[14px] font-semibold">Per-document results ({report.totalDocs})</h2>
          </div>
          <div className="overflow-x-auto max-h-96">
            <table className="w-full text-left border-collapse text-[12px]">
              <thead className="bg-[#F3F2ED] sticky top-0 border-b border-[var(--rule)]">
                <tr>
                  <th className="px-3 py-2 font-semibold">File</th>
                  <th className="px-3 py-2 font-semibold">Buyer</th>
                  <th className="px-3 py-2 font-semibold">Planted mistake</th>
                  <th className="px-3 py-2 font-semibold">Status</th>
                  <th className="px-3 py-2 font-semibold">Fields</th>
                  <th className="px-3 py-2 font-semibold">Lines</th>
                  <th className="px-3 py-2 font-semibold">Flags triggered</th>
                  <th className="px-3 py-2 font-semibold text-right">False passes</th>
                </tr>
              </thead>
              <tbody>
                {report.outcomes.map((o) => (
                  <tr key={o.id} className="border-b border-[var(--rule)] last:border-b-0">
                    <td className="px-3 py-1.5 font-mono-tabular">{o.fileName}</td>
                    <td className="px-3 py-1.5">{o.buyerKey}</td>
                    <td className="px-3 py-1.5 font-mono-tabular">
                      {o.plantedMistake || '—'}
                    </td>
                    <td className="px-3 py-1.5">
                      <StatusBadge status={o.status} compact />
                    </td>
                    <td className="px-3 py-1.5 font-mono-tabular">
                      {o.fieldsMatched}/{o.fieldsTotal}
                    </td>
                    <td className="px-3 py-1.5 font-mono-tabular">
                      {o.linesMatched}/{o.linesTotal}
                    </td>
                    <td className="px-3 py-1.5 font-mono-tabular text-[var(--ink-muted)]">
                      {o.errorMessage ? o.errorMessage : o.flags.join(', ') || '—'}
                    </td>
                    <td
                      className={`px-3 py-1.5 font-mono-tabular text-right font-semibold ${
                        o.falsePassRows > 0 ? 'text-[var(--error)]' : 'text-[var(--ok)]'
                      }`}
                    >
                      {o.falsePassRows}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
