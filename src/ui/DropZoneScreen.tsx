import React, { useRef, useState } from 'react';
import {
  Upload,
  FileSpreadsheet,
  Sparkles,
  FileText,
  AlertTriangle,
  WifiOff,
  Trash2,
  ArrowRight,
  Info,
  Clock,
} from 'lucide-react';
import { groupCheckNotes } from '../core/checks';
import type { DocumentResult, ProviderMode, RegisterLookup } from '../core/types';
import { ApprovalBadge, StatusBadge } from './StatusBadge';

interface DropZoneScreenProps {
  mode: ProviderMode;
  hasCloudKey: boolean;
  isHostedDemo?: boolean;
  isOnline: boolean;
  documents: DocumentResult[];
  isProcessing: boolean;
  progressText: string | null;
  stillWorkingText: string | null;
  registerFileName: string | null;
  registerLookup?: RegisterLookup;
  batchWarning: string | null;
  onFilesDropped: (pdfs: File[], xlsx: File | null) => void;
  onTrySamples: (count: 6 | 30) => void;
  onDownloadSampleRegister: () => void;
  onClearRegister: () => void;
  onClearBatch: () => void;
  onOpenReview: (docId?: string) => void;
  onOpenSettings: () => void;
}

export const DropZoneScreen: React.FC<DropZoneScreenProps> = ({
  mode,
  hasCloudKey,
  isHostedDemo = false,
  isOnline,
  documents,
  isProcessing,
  progressText,
  stillWorkingText,
  registerFileName,
  registerLookup,
  batchWarning,
  onFilesDropped,
  onTrySamples,
  onDownloadSampleRegister,
  onClearRegister,
  onClearBatch,
  onOpenReview,
  onOpenSettings,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const xlsxInputRef = useRef<HTMLInputElement>(null);

  const isProdDefault = import.meta.env.PROD;

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files);
    const pdfs = files.filter((f) => !f.name.toLowerCase().endsWith('.xlsx'));
    const xlsx = files.find((f) => f.name.toLowerCase().endsWith('.xlsx')) || null;
    if (pdfs.length > 0 || xlsx) {
      onFilesDropped(pdfs, xlsx);
    }
  };

  const rateLimitedDocs = documents.filter((d) => d.rateLimitedNotice);
  const passedCount = documents.filter((d) => d.status === 'checks_passed').length;
  const reviewCount = documents.filter((d) => d.status === 'needs_review').length;
  const manualEntryCount = documents.filter((d) => d.status === 'error').length;
  const pendingApprovalCount = documents.filter(
    (d) => d.status !== 'error' && d.approvalStatus === 'pending_approval',
  ).length;
  const approvedCount = documents.filter(
    (d) =>
      d.status !== 'error' &&
      (d.approvalStatus === 'approved' || d.approvalStatus === 'corrected'),
  ).length;
  const completedDurations = documents
    .filter((d) => d.durationMs > 0)
    .map((d) => d.durationMs / 1000);
  const avgSecPerDoc =
    completedDurations.length > 0
      ? completedDurations.reduce((a, b) => a + b, 0) / completedDurations.length
      : null;

  const primaryBtnClass =
    'inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium bg-[var(--accent)] text-white rounded-[4px] hover:bg-[#173B5C] disabled:opacity-50 ledger-transition';
  const secondaryBtnClass =
    'inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium bg-[var(--surface)] text-[var(--ink)] border border-[var(--rule)] rounded-[4px] hover:bg-[#F3F2ED] disabled:opacity-50 ledger-transition';

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      {!isOnline && mode === 'cloud' && (
        <div className="bg-[var(--review-bg)] border border-[#E8D5A7] rounded-[4px] px-4 py-3 flex items-center justify-between gap-4 text-[13px] text-[#6E4911]">
          <div className="flex items-center gap-2">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>
              You are offline. Cloud mode requires internet; switch to Local mode (Ollama) to keep
              working offline.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="px-3 py-1 bg-[var(--surface)] border border-[#D4B872] rounded-[4px] font-medium text-[var(--ink)] hover:bg-[#FAF6EA]"
          >
            Switch to Local
          </button>
        </div>
      )}

      {isHostedDemo && mode === 'local' && (
        <div className="bg-[var(--review-bg)] border border-[#E8D5A7] rounded-[4px] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[13px] text-[#6E4911]">
          <span>
            Local mode (Ollama) needs the app run locally on your office machine — see{' '}
            <a
              href="https://github.com/eka1357/Counterfoil#how-to-run"
              target="_blank"
              rel="noreferrer"
              className="underline font-medium text-[var(--accent)]"
            >
              How to run in README
            </a>
            .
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

      {mode === 'cloud' && !hasCloudKey && (
        <div className="bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] px-4 py-3 flex items-center justify-between gap-4 text-[13px]">
          <div className="flex items-center gap-2 text-[var(--ink)]">
            <Info className="w-4 h-4 text-[var(--accent)] shrink-0" />
            <span>
              No Gemini API key detected. Add{' '}
              <code className="font-mono-tabular">GEMINI_API_KEY</code> in Settings or{' '}
              <code className="font-mono-tabular">.env.local</code>, or switch to Local mode with
              Ollama.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="px-3 py-1 bg-[var(--surface)] border border-[var(--rule)] text-[var(--ink)] rounded-[4px] font-medium hover:bg-[#F3F2ED] shrink-0"
          >
            Open Settings
          </button>
        </div>
      )}

      {rateLimitedDocs.length > 0 && (
        <div className="bg-[var(--review-bg)] border border-[#E8D5A7] rounded-[4px] px-4 py-3 flex items-center gap-2 text-[13px] text-[#6E4911]">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            Rate limited, showing cached results for{' '}
            <span className="font-mono-tabular">{rateLimitedDocs.length}</span> PO(s).
          </span>
        </div>
      )}

      {stillWorkingText && (
        <div className="bg-[#F2F6FA] border border-[#C9D8E8] rounded-[4px] px-4 py-3 flex items-center gap-2 text-[13px] text-[var(--accent)]">
          <Clock className="w-4 h-4 shrink-0" />
          <span>{stillWorkingText}</span>
        </div>
      )}

      {batchWarning && (
        <div className="bg-[var(--error-bg)] border border-[#F2C6C3] rounded-[4px] px-4 py-3 text-[13px] text-[var(--error)]">
          {batchWarning}
        </div>
      )}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`bg-[var(--surface)] border-2 border-dashed rounded-[4px] p-8 text-center ledger-transition ${
          isDragging
            ? 'border-[var(--accent)] bg-[#F2F6FA]'
            : 'border-[var(--rule)] hover:border-[#C5C2B8]'
        }`}
      >
        <Upload className="w-8 h-8 text-[var(--accent)] mx-auto mb-3" />
        <h1 className="text-[20px] font-semibold text-[var(--ink)] mb-1">
          Drop PO PDFs here. Add your register (.xlsx) to append to it.
        </h1>
        <p className="text-[13px] text-[var(--ink-muted)] mb-5">
          PDF only, max 5 MB per file, up to 50 files per batch. Every extracted row starts as
          Pending approval until a person approves it.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3">
          {isProdDefault ? (
            <>
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => onTrySamples(6)}
                className={primaryBtnClass}
              >
                <Sparkles className="w-4 h-4" />
                <span>Try with sample POs</span>
              </button>
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => pdfInputRef.current?.click()}
                className={secondaryBtnClass}
              >
                <FileText className="w-4 h-4" />
                <span>Choose PO PDFs</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => pdfInputRef.current?.click()}
                className={primaryBtnClass}
              >
                <FileText className="w-4 h-4" />
                <span>Choose PO PDFs</span>
              </button>
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => onTrySamples(6)}
                className={secondaryBtnClass}
              >
                <Sparkles className="w-4 h-4" />
                <span>Try with sample POs</span>
              </button>
            </>
          )}
        </div>

        <input
          ref={pdfInputRef}
          type="file"
          multiple
          accept=".pdf,application/pdf"
          className="hidden"
          onChange={(e) => {
            const list = Array.from(e.target.files || []);
            if (list.length > 0) onFilesDropped(list, null);
            e.target.value = '';
          }}
        />
        <input
          ref={xlsxInputRef}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0] || null;
            if (file) onFilesDropped([], file);
            e.target.value = '';
          }}
        />
      </div>

      {/* Register bar */}
      <div className="bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-[13px]">
          <FileSpreadsheet className="w-4 h-4 text-[var(--ok)] shrink-0" />
          {registerFileName ? (
            <>
              <span className="font-medium text-[var(--ink)]">{registerFileName}</span>
              <span className="text-[var(--ink-muted)] text-[12px]">
                (<span className="font-mono-tabular">{registerLookup?.existingRowCount ?? 0}</span>{' '}
                existing rows ·{' '}
                <span className="font-mono-tabular">
                  {registerLookup?.existingPoNumbers.size ?? 0}
                </span>{' '}
                POs indexed for duplicate/price checks)
              </span>
            </>
          ) : (
            <span className="text-[var(--ink-muted)]">
              No existing register loaded — approved rows will create a fresh Order_Register.xlsx.
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={isProcessing}
            onClick={() => xlsxInputRef.current?.click()}
            className="text-[12px] font-medium text-[var(--ink)] border border-[var(--rule)] rounded-[4px] px-2.5 py-1 bg-[var(--surface)] hover:bg-[#F3F2ED] disabled:opacity-50"
          >
            {registerFileName ? 'Replace register (.xlsx)' : 'Add register (.xlsx)'}
          </button>
          <button
            type="button"
            onClick={onDownloadSampleRegister}
            className="text-[12px] text-[var(--accent)] hover:underline"
          >
            Download sample register (.xlsx)
          </button>
          {registerFileName && (
            <button
              type="button"
              onClick={onClearRegister}
              className="text-[12px] text-[var(--ink-muted)] hover:text-[var(--error)]"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Batch results queue */}
      {documents.length > 0 && (
        <section className="bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--rule)] flex flex-wrap items-center justify-between gap-3 bg-[#F7F6F2]">
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <span className="text-[13px] font-semibold text-[var(--ink)] mr-1">
                Batch (<span className="font-mono-tabular">{documents.length}</span> PO
                {documents.length === 1 ? '' : 's'})
              </span>

              {progressText && (
                <span className="px-2 py-0.5 rounded-[4px] border border-[#C9D8E8] bg-[#F2F6FA] text-[var(--accent)] font-medium">
                  {progressText}
                </span>
              )}

              <span className="px-2 py-0.5 rounded-[4px] border border-[var(--rule)] bg-[var(--surface)] text-[var(--ink)]">
                <span className="font-mono-tabular font-medium text-[var(--ok)]">
                  {passedCount}
                </span>{' '}
                checks passed
              </span>

              <span className="px-2 py-0.5 rounded-[4px] border border-[var(--rule)] bg-[var(--surface)] text-[var(--ink)]">
                <span className="font-mono-tabular font-medium text-[var(--review)]">
                  {reviewCount}
                </span>{' '}
                need review
              </span>

              {manualEntryCount > 0 && (
                <span className="px-2 py-0.5 rounded-[4px] border border-[var(--rule)] bg-[var(--surface)] text-[var(--ink)]">
                  <span className="font-mono-tabular font-medium text-[var(--error)]">
                    {manualEntryCount}
                  </span>{' '}
                  needs manual entry
                </span>
              )}

              <span className="px-2 py-0.5 rounded-[4px] border border-[var(--rule)] bg-[var(--surface)] text-[var(--ink)]">
                <span className="font-mono-tabular font-medium text-[var(--ok)]">
                  {approvedCount}
                </span>{' '}
                approved
              </span>

              <span className="px-2 py-0.5 rounded-[4px] border border-[var(--rule)] bg-[var(--surface)] text-[var(--ink)]">
                <span className="font-mono-tabular font-medium">{pendingApprovalCount}</span>{' '}
                pending approval
              </span>

              {avgSecPerDoc !== null && (
                <span className="px-2 py-0.5 rounded-[4px] border border-[var(--rule)] bg-[var(--surface)] text-[var(--ink-muted)]">
                  avg <span className="font-mono-tabular">{avgSecPerDoc.toFixed(2)}</span> s/doc
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClearBatch}
                disabled={isProcessing}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] border border-[var(--rule)] rounded-[4px] bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--error)] disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenReview()}
                className="inline-flex items-center gap-1 px-3 py-1 text-[12px] font-medium bg-[var(--accent)] text-white rounded-[4px] hover:bg-[#173B5C]"
              >
                <span>Open Review</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead className="border-b border-[var(--rule)] text-[12px] text-[var(--ink-muted)]">
                <tr>
                  <th className="px-4 py-2 font-medium">File</th>
                  <th className="px-4 py-2 font-medium">PO #</th>
                  <th className="px-4 py-2 font-medium">Buyer</th>
                  <th className="px-4 py-2 font-medium text-right">Lines</th>
                  <th className="px-4 py-2 font-medium">Check result</th>
                  <th className="px-4 py-2 font-medium">Approval</th>
                  <th className="px-4 py-2 font-medium">Notes / Flags</th>
                  <th className="px-4 py-2 font-medium text-right">Sec / doc</th>
                </tr>
              </thead>
              <tbody>
                {documents.map((doc) => (
                  <tr
                    key={doc.id}
                    onClick={() => onOpenReview(doc.id)}
                    className="border-b border-[var(--rule)] last:border-b-0 hover:bg-[#F7F6F2] cursor-pointer ledger-transition"
                  >
                    <td className="px-4 py-2 text-[13px] whitespace-nowrap">{doc.fileName}</td>
                    <td className="px-4 py-2 font-mono-tabular whitespace-nowrap">
                      {doc.groundedHeader.po_number?.sourceText || '—'}
                    </td>
                    <td className="px-4 py-2 whitespace-nowrap">
                      {doc.groundedHeader.buyer_name?.sourceText || '—'}
                    </td>
                    <td className="px-4 py-2 font-mono-tabular text-right">
                      {doc.groundedLines.length}
                    </td>
                    <td className="px-4 py-2 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <StatusBadge status={doc.status} compact />
                        {doc.fromCache && (
                          <span className="px-1.5 py-0.5 text-[10px] rounded-[3px] bg-[#F3F2ED] text-[var(--ink-muted)] border border-[var(--rule)]">
                            cached
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2 whitespace-nowrap">
                      <ApprovalBadge
                        approvalStatus={doc.approvalStatus}
                        docStatus={doc.status}
                        compact
                      />
                    </td>
                    <td className="px-4 py-2 text-[12px] min-w-[220px] max-w-md whitespace-normal">
                      {doc.status === 'error' ? (
                        <span
                          className="line-clamp-2 text-[var(--error)]"
                          title={doc.errorMessage || 'Needs manual entry'}
                        >
                          {doc.errorMessage || 'Needs manual entry'}
                        </span>
                      ) : doc.flags.length > 0 ? (
                        (() => {
                          const docWarnings = doc.flags.filter((f) => f.severity === 'warning');
                          if (docWarnings.length > 0) {
                            const text = docWarnings.map((f) => f.message).join(' · ');
                            return (
                              <span className="line-clamp-2 text-[var(--review)]" title={text}>
                                {text}
                              </span>
                            );
                          }
                          const groupedNotes = groupCheckNotes(doc.flags);
                          const text = groupedNotes
                            .map((n) => `${n.title}: ${n.message}`)
                            .join(' · ');
                          return (
                            <span className="line-clamp-2 text-[var(--ink-muted)]" title={text}>
                              {text}
                            </span>
                          );
                        })()
                      ) : doc.status === 'checks_passed' ? (
                        <span className="text-[var(--ink-muted)]">Checks passed</span>
                      ) : (
                        <span className="text-[var(--ink-muted)]">—</span>
                      )}
                    </td>
                    <td className="px-4 py-2 font-mono-tabular text-[12px] text-[var(--ink-muted)] text-right whitespace-nowrap">
                      {doc.durationMs ? `${(doc.durationMs / 1000).toFixed(2)}s` : '—'}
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
