import React, { useEffect, useState } from 'react';
import { Play, Clock, Check, AlertTriangle, Download, FileText } from 'lucide-react';
import { formatEvalMarkdown, runEvalSuite, type EvalReport } from '../core/eval';
import type { ExtractionProvider } from '../core/providers/types';
import type { GeneratedSample } from '../core/samples';
import { SAVED_EVAL_SNAPSHOTS, type SavedEvalSnapshot } from '../core/savedEval';
import { getShippedBaselineNote, getShippedDefaultBaseline } from '../core/settings';
import { StatusBadge } from './StatusBadge';

interface ProofScreenProps {
  createProvider: () => ExtractionProvider;
  mode: 'cloud' | 'local';
  model: string;
  hasCloudKey: boolean;
  baselineMinutesPerPo: number | null;
  onGenerateSamples: () => GeneratedSample[];
  onOpenSettings: () => void;
}

function triggerPdfDownload(bytes: Uint8Array, fileName: string) {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const ProofScreen: React.FC<ProofScreenProps> = ({
  createProvider,
  mode,
  model,
  hasCloudKey,
  baselineMinutesPerPo,
  onGenerateSamples,
  onOpenSettings,
}) => {
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; file: string } | null>(
    null,
  );
  const [docStartedAtMs, setDocStartedAtMs] = useState<number | null>(null);
  const [docElapsedSec, setDocElapsedSec] = useState<number>(0);

  const [selectedSnapshotId, setSelectedSnapshotId] =
    useState<SavedEvalSnapshot['id']>('cloud-main');
  const [liveReport, setLiveReport] = useState<EvalReport | null>(null);
  const [viewingLive, setViewingLive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generatedList, setGeneratedList] = useState<GeneratedSample[] | null>(null);

  useEffect(() => {
    if (!running || docStartedAtMs === null) {
      setDocElapsedSec(0);
      return;
    }
    const timer = window.setInterval(() => {
      setDocElapsedSec(Math.floor((Date.now() - docStartedAtMs) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [running, docStartedAtMs]);

  const handleRunEval = async () => {
    setRunning(true);
    setError(null);
    setProgress({ done: 0, total: 30, file: 'Starting...' });
    setDocStartedAtMs(Date.now());
    setDocElapsedSec(0);
    try {
      const provider = createProvider();
      const res = await runEvalSuite({
        provider,
        bypassCache: true,
        onProgress: (done, total, file) => {
          setProgress({ done, total, file });
          setDocStartedAtMs(Date.now());
          setDocElapsedSec(0);
        },
      });
      setLiveReport(res);
      setViewingLive(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Eval failed');
    } finally {
      setRunning(false);
      setDocStartedAtMs(null);
      setDocElapsedSec(0);
    }
  };

  const savedSnapshot =
    SAVED_EVAL_SNAPSHOTS.find((s) => s.id === selectedSnapshotId) || SAVED_EVAL_SNAPSHOTS[0];
  const activeReport = viewingLive && liveReport ? liveReport : savedSnapshot.report;
  const isShowingSaved = !(viewingLive && liveReport);

  const handleDownloadEvalMd = () => {
    const md = formatEvalMarkdown(activeReport);
    const blob = new Blob([md], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'EVAL.md';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const hasValidManualMinutes =
    typeof baselineMinutesPerPo === 'number' &&
    Number.isFinite(baselineMinutesPerPo) &&
    baselineMinutesPerPo > 0;
  const shippedBaseline = getShippedDefaultBaseline();
  const shippedNote = getShippedBaselineNote();

  const counterfoilMinutes = activeReport.totalDurationMs / 60000;
  const manualTotalMinutes = hasValidManualMinutes
    ? baselineMinutesPerPo * activeReport.totalDocs
    : 0;
  const minutesSaved = hasValidManualMinutes ? manualTotalMinutes - counterfoilMinutes : 0;

  const stillWorking =
    running && progress && docElapsedSec >= 8
      ? `Still working on ${progress.file} (${docElapsedSec}s elapsed${
          mode === 'local' ? ' — local Ollama can take a few minutes per PO; 10-minute timeout' : ''
        })...`
      : null;

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <section className="bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[18px] font-semibold text-[var(--ink)]">
            Proof: Evaluation &amp; Sample POs
          </h1>
          <p className="text-[13px] text-[var(--ink-muted)] mt-0.5">
            Accuracy, planted mistakes caught, and false-pass checks across our fictional PO test
            sets (current provider: {mode} / {model}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={running}
            onClick={() => setGeneratedList((prev) => (prev ? null : onGenerateSamples()))}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium border border-[var(--rule)] rounded-[4px] bg-[var(--surface)] hover:bg-[#F3F2ED] disabled:opacity-50"
          >
            <FileText className="w-4 h-4" />
            <span>{generatedList ? 'Hide sample POs' : 'Generate samples'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadEvalMd}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium border border-[var(--rule)] rounded-[4px] bg-[var(--surface)] hover:bg-[#F3F2ED]"
          >
            <Download className="w-4 h-4" />
            <span>Export EVAL.md</span>
          </button>

          <button
            type="button"
            disabled={running}
            onClick={handleRunEval}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium bg-[var(--accent)] text-white rounded-[4px] hover:bg-[#173B5C] disabled:opacity-50"
          >
            <Play className="w-4 h-4" />
            <span>{running ? 'Running live eval...' : 'Run live eval (30 POs)'}</span>
          </button>
        </div>
      </section>

      {mode === 'cloud' && !hasCloudKey && (
        <div className="bg-[var(--review-bg)] border border-[#E8D5A7] rounded-[4px] px-4 py-3 flex items-center justify-between gap-3 text-[13px] text-[#6E4911]">
          <span>
            Showing saved benchmark results below. Add a Gemini API key in Settings (or switch to
            Local mode with Ollama) to run a live 30-PO evaluation.
          </span>
          <button
            type="button"
            onClick={onOpenSettings}
            className="px-3 py-1 bg-[var(--surface)] border border-[#D4B872] rounded-[4px] font-medium text-[var(--ink)] shrink-0"
          >
            Settings
          </button>
        </div>
      )}

      {running && progress && (
        <div className="bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] p-4 space-y-2">
          <div className="flex items-center justify-between text-[13px]">
            <span className="font-medium">
              Evaluating <span className="font-mono-tabular">{progress.done}</span>/
              <span className="font-mono-tabular">{progress.total}</span>: {progress.file}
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
          {stillWorking && (
            <p className="text-[12px] text-[var(--accent)] flex items-center gap-1.5 pt-1">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>{stillWorking}</span>
            </p>
          )}
        </div>
      )}

      {error && (
        <div className="bg-[var(--error-bg)] border border-[#F2C6C3] rounded-[4px] px-4 py-3 text-[13px] text-[var(--error)]">
          {error}
        </div>
      )}

      {/* Benchmark switcher */}
      <div className="bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]">
        <div className="flex flex-wrap items-center gap-1.5">
          {SAVED_EVAL_SNAPSHOTS.map((snap) => {
            const active = isShowingSaved && selectedSnapshotId === snap.id;
            return (
              <button
                key={snap.id}
                type="button"
                onClick={() => {
                  setSelectedSnapshotId(snap.id);
                  setViewingLive(false);
                }}
                className={`px-2.5 py-1 rounded-[4px] border ledger-transition ${
                  active
                    ? 'bg-[var(--accent)] text-white border-[var(--accent)] font-medium'
                    : 'bg-[var(--paper)] text-[var(--ink)] border-[var(--rule)] hover:bg-[#EFECE4]'
                }`}
              >
                {snap.label}
              </button>
            );
          })}
          {liveReport && (
            <button
              type="button"
              onClick={() => setViewingLive(true)}
              className={`px-2.5 py-1 rounded-[4px] border ledger-transition ${
                viewingLive
                  ? 'bg-[var(--ok)] text-white border-[var(--ok)] font-medium'
                  : 'bg-[var(--paper)] text-[var(--ink)] border-[var(--rule)] hover:bg-[#EFECE4]'
              }`}
            >
              Live run ({liveReport.model})
            </button>
          )}
        </div>
        <span className="text-[var(--ink-muted)]">
          {isShowingSaved
            ? `Saved benchmark (docs/EVAL.md · ${savedSnapshot.ranAtLabel})`
            : 'Live run from this browser session'}
        </span>
      </div>

      {/* Generate samples drawer (moved from Drop zone) */}
      {generatedList && (
        <section className="bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-semibold text-[var(--ink)]">
                30 Generated Fictional POs (4 buyers, 9 planted mistakes)
              </h2>
              <p className="text-[12px] text-[var(--ink-muted)]">
                All company names, GSTINs, POs, and prices are fictional. Download individual PDFs to
                test drag-and-drop.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setGeneratedList(null)}
              className="px-2 py-1 text-[12px] text-[var(--ink-muted)] hover:text-[var(--ink)]"
            >
              Hide
            </button>
          </div>

          <div className="max-h-64 overflow-y-auto border border-[var(--rule)] rounded-[4px]">
            <table className="w-full text-left border-collapse text-[12px]">
              <thead className="bg-[#F3F2ED] sticky top-0 border-b border-[var(--rule)]">
                <tr>
                  <th className="px-3 py-2 font-semibold">File</th>
                  <th className="px-3 py-2 font-semibold">Buyer</th>
                  <th className="px-3 py-2 font-semibold text-right">Lines</th>
                  <th className="px-3 py-2 font-semibold">Planted mistake</th>
                  <th className="px-3 py-2 font-semibold text-right">PDF</th>
                </tr>
              </thead>
              <tbody>
                {generatedList.map((item) => (
                  <tr
                    key={item.groundTruth.id}
                    className="border-b border-[var(--rule)] last:border-b-0"
                  >
                    <td className="px-3 py-1.5">{item.groundTruth.fileName}</td>
                    <td className="px-3 py-1.5">{item.groundTruth.header.buyer_name}</td>
                    <td className="px-3 py-1.5 font-mono-tabular text-right">
                      {item.groundTruth.lines.length}
                    </td>
                    <td className="px-3 py-1.5">
                      {item.groundTruth.plantedMistake ? (
                        <span className="text-[var(--review)] font-medium">
                          {item.groundTruth.plantedMistake.description}
                        </span>
                      ) : (
                        <span className="text-[var(--ink-muted)]">Clean PO</span>
                      )}
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          triggerPdfDownload(item.pdfBytes, item.groundTruth.fileName)
                        }
                        className="text-[var(--accent)] hover:underline"
                      >
                        Download
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Time-saved card (read-only baseline from Settings) */}
        <section className="lg:col-span-5 bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[var(--accent)]" />
              <h2 className="text-[15px] font-semibold">Time saved</h2>
            </div>
            <button
              type="button"
              onClick={onOpenSettings}
              className="text-[12px] text-[var(--accent)] hover:underline"
            >
              {hasValidManualMinutes ? 'Change in Settings' : 'Set in Settings'}
            </button>
          </div>

          <div className="bg-[var(--paper)] border border-[var(--rule)] rounded-[4px] px-3 py-2.5 text-[13px]">
            <div className="text-[12px] text-[var(--ink-muted)]">
              Manual baseline (from Settings, read-only)
            </div>
            <div className="font-semibold text-[var(--ink)] mt-0.5">
              {hasValidManualMinutes ? (
                <>
                  <span className="font-mono-tabular">{baselineMinutesPerPo}</span> min / PO
                </>
              ) : (
                <span className="text-[var(--review)] font-normal">
                  Needs baseline, not calculated
                </span>
              )}
            </div>
            {shippedNote && (
              <p className="text-[12px] text-[var(--ink-muted)] mt-1">
                {baselineMinutesPerPo === shippedBaseline
                  ? shippedNote
                  : `Overridden in Settings (default: ${shippedNote})`}
              </p>
            )}
          </div>

          <div className="border-t border-[var(--rule)] pt-3 space-y-2 text-[13px]">
            {!hasValidManualMinutes ? (
              <p className="text-[var(--ink-muted)]">
                Enter your stopwatch-measured manual minutes per PO once in Settings to compute
                machine time saved. Counterfoil never guesses this number.
              </p>
            ) : (
              <dl className="space-y-1.5">
                <div className="flex justify-between">
                  <dt className="text-[var(--ink-muted)]">
                    Manual (<span className="font-mono-tabular">{activeReport.totalDocs}</span> POs)
                  </dt>
                  <dd className="font-medium">
                    <span className="font-mono-tabular">{manualTotalMinutes.toFixed(1)}</span> min
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--ink-muted)]">Counterfoil extraction</dt>
                  <dd className="font-medium">
                    <span className="font-mono-tabular">{counterfoilMinutes.toFixed(2)}</span> min (
                    <span className="font-mono-tabular">
                      {activeReport.secondsPerDoc.toFixed(2)}
                    </span>
                    s / PO)
                  </dd>
                </div>
                <div className="flex justify-between pt-2 border-t border-[var(--rule)] text-[14px] font-semibold">
                  <dt>Net machine time saved</dt>
                  <dd className={minutesSaved >= 0 ? 'text-[var(--ok)]' : 'text-[var(--error)]'}>
                    <span className="font-mono-tabular">{minutesSaved.toFixed(1)}</span> min (
                    <span className="font-mono-tabular">
                      {((minutesSaved / manualTotalMinutes) * 100).toFixed(0)}%
                    </span>
                    )
                  </dd>
                </div>
              </dl>
            )}
          </div>
        </section>

        {/* Eval summary metrics */}
        <section className="lg:col-span-7 bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--rule)] bg-[#F7F6F2] flex items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold">Evaluation summary</h2>
            <span className="text-[12px] text-[var(--ink-muted)]">
              {isShowingSaved ? 'Saved benchmark' : 'Live run'} · {activeReport.totalDocs} POs (
              {activeReport.totalLines} lines)
            </span>
          </div>

          <table className="w-full text-left border-collapse text-[13px]">
            <tbody>
              <tr className="border-b border-[var(--rule)]">
                <td className="px-4 py-2 text-[var(--ink-muted)]">Provider &amp; model</td>
                <td className="px-4 py-2 text-right font-medium">
                  {activeReport.mode} · {activeReport.model}
                </td>
              </tr>
              <tr className="border-b border-[var(--rule)]">
                <td className="px-4 py-2 text-[var(--ink-muted)]">Field accuracy</td>
                <td className="px-4 py-2 font-mono-tabular font-semibold text-right">
                  {activeReport.fieldAccuracyPct.toFixed(1)}%
                </td>
              </tr>
              <tr className="border-b border-[var(--rule)]">
                <td className="px-4 py-2 text-[var(--ink-muted)]">Line-item accuracy</td>
                <td className="px-4 py-2 font-mono-tabular font-semibold text-right">
                  {activeReport.lineAccuracyPct.toFixed(1)}%
                </td>
              </tr>
              <tr className="border-b border-[var(--rule)]">
                <td className="px-4 py-2 text-[var(--ink-muted)]">Planted mistakes caught</td>
                <td className="px-4 py-2 text-right font-semibold">
                  <span className="font-mono-tabular">
                    {activeReport.plantedMistakesCaught} / {activeReport.plantedMistakesTotal}
                  </span>{' '}
                  <span className="text-[var(--ink-muted)] font-normal">
                    (missed:{' '}
                    <span className="font-mono-tabular">{activeReport.plantedMistakesMissed}</span>)
                  </span>
                </td>
              </tr>
              <tr className="border-b border-[var(--rule)]">
                <td className="px-4 py-2 font-medium text-[var(--ink)]">
                  False passes (Checked with wrong value · target{' '}
                  <span className="font-mono-tabular">0</span>)
                </td>
                <td className="px-4 py-2 font-mono-tabular font-semibold text-right">
                  {activeReport.falsePasses === 0 ? (
                    <span className="inline-flex items-center gap-1 text-[var(--ok)]">
                      <Check className="w-4 h-4" />
                      <span>0</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[var(--error)]">
                      <AlertTriangle className="w-4 h-4" />
                      <span>{activeReport.falsePasses}</span>
                    </span>
                  )}
                </td>
              </tr>
              <tr>
                <td className="px-4 py-2 text-[var(--ink-muted)]">Seconds per document</td>
                <td className="px-4 py-2 text-right">
                  <span className="font-mono-tabular">{activeReport.secondsPerDoc.toFixed(2)}</span>{' '}
                  s
                </td>
              </tr>
            </tbody>
          </table>
        </section>
      </div>

      {/* Per-document table */}
      <section className="bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[var(--rule)] bg-[#F7F6F2]">
          <h2 className="text-[14px] font-semibold">
            Per-document results (<span className="font-mono-tabular">{activeReport.totalDocs}</span>
            )
          </h2>
        </div>
        <div className="overflow-x-auto max-h-96">
          <table className="w-full text-left border-collapse text-[12px]">
            <thead className="bg-[#F3F2ED] sticky top-0 border-b border-[var(--rule)]">
              <tr>
                <th className="px-3 py-2 font-semibold">File</th>
                <th className="px-3 py-2 font-semibold">Buyer</th>
                <th className="px-3 py-2 font-semibold">Planted mistake</th>
                <th className="px-3 py-2 font-semibold">Status</th>
                <th className="px-3 py-2 font-semibold text-right">Fields</th>
                <th className="px-3 py-2 font-semibold text-right">Lines</th>
                <th className="px-3 py-2 font-semibold">Flags triggered</th>
                <th className="px-3 py-2 font-semibold text-right">False passes</th>
              </tr>
            </thead>
            <tbody>
              {activeReport.outcomes.map((o) => (
                <tr key={o.id} className="border-b border-[var(--rule)] last:border-b-0">
                  <td className="px-3 py-1.5">{o.fileName}</td>
                  <td className="px-3 py-1.5">{o.buyerKey}</td>
                  <td className="px-3 py-1.5">{o.plantedMistake || '—'}</td>
                  <td className="px-3 py-1.5">
                    <StatusBadge status={o.status} compact />
                  </td>
                  <td className="px-3 py-1.5 font-mono-tabular text-right">
                    {o.fieldsMatched}/{o.fieldsTotal}
                  </td>
                  <td className="px-3 py-1.5 font-mono-tabular text-right">
                    {o.linesMatched}/{o.linesTotal}
                  </td>
                  <td className="px-3 py-1.5 text-[var(--ink-muted)]">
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
    </div>
  );
};
