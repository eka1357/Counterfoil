import React, { useRef, useState } from 'react';
import {
  Upload,
  FileSpreadsheet,
  Sparkles,
  FileText,
  Download,
  AlertTriangle,
  WifiOff,
  Trash2,
  ArrowRight,
  Info,
} from 'lucide-react';
import type { GeneratedSample } from '../core/samples';
import type { DocumentResult, ProviderMode, RegisterLookup } from '../core/types';
import { ApprovalBadge, StatusBadge } from './StatusBadge';

interface DropZoneScreenProps {
  mode: ProviderMode;
  hasCloudKey: boolean;
  isOnline: boolean;
  documents: DocumentResult[];
  isProcessing: boolean;
  progressText: string | null;
  registerFileName: string | null;
  registerLookup?: RegisterLookup;
  batchWarning: string | null;
  onFilesDropped: (pdfs: File[], xlsx: File | null) => void;
  onTrySamples: (count: 6 | 30) => void;
  onGenerateSamples: () => GeneratedSample[];
  onDownloadSampleRegister: () => void;
  onClearRegister: () => void;
  onClearBatch: () => void;
  onOpenReview: (docId?: string) => void;
  onOpenSettings: () => void;
}

function triggerDownload(bytes: Uint8Array, fileName: string, mime: string) {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const DropZoneScreen: React.FC<DropZoneScreenProps> = ({
  mode,
  hasCloudKey,
  isOnline,
  documents,
  isProcessing,
  progressText,
  registerFileName,
  registerLookup,
  batchWarning,
  onFilesDropped,
  onTrySamples,
  onGenerateSamples,
  onDownloadSampleRegister,
  onClearRegister,
  onClearBatch,
  onOpenReview,
  onOpenSettings,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [generatedList, setGeneratedList] = useState<GeneratedSample[] | null>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const xlsxInputRef = useRef<HTMLInputElement>(null);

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

  const handleGenerate = () => {
    const list = onGenerateSamples();
    setGeneratedList(list);
  };

  const rateLimitedDocs = documents.filter((d) => d.rateLimitedNotice);
  const passedCount = documents.filter((d) => d.status === 'checks_passed').length;
  const reviewCount = documents.filter((d) => d.status === 'needs_review').length;
  const errorCount = documents.filter((d) => d.status === 'error').length;
  const pendingApprovalCount = documents.filter(
    (d) => d.approvalStatus === 'pending_approval',
  ).length;
  const approvedCount = documents.filter(
    (d) => d.approvalStatus === 'approved' || d.approvalStatus === 'corrected',
  ).length;
  const completedDurations = documents
    .filter((d) => d.durationMs > 0)
    .map((d) => d.durationMs / 1000);
  const avgSecPerDoc =
    completedDurations.length > 0
      ? completedDurations.reduce((a, b) => a + b, 0) / completedDurations.length
      : null;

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

      {mode === 'cloud' && !hasCloudKey && (
        <div className="bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] px-4 py-3 flex items-center justify-between gap-4 text-[13px]">
          <div className="flex items-center gap-2 text-[var(--ink)]">
            <Info className="w-4 h-4 text-[var(--accent)] shrink-0" />
            <span>
              No Gemini API key detected. Add <code className="font-mono-tabular">GEMINI_API_KEY</code>{' '}
              in Settings or <code className="font-mono-tabular">.env.local</code>, or use Local mode
              with Ollama.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="px-3 py-1 bg-[var(--accent)] text-white rounded-[4px] font-medium shrink-0"
          >
            Open Settings
          </button>
        </div>
      )}

      {rateLimitedDocs.length > 0 && (
        <div className="bg-[var(--review-bg)] border border-[#E8D5A7] rounded-[4px] px-4 py-3 flex items-center gap-2 text-[13px] text-[#6E4911]">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>Rate limited, showing cached results for {rateLimitedDocs.length} PO(s).</span>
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
          <button
            type="button"
            disabled={isProcessing}
            onClick={() => pdfInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium bg-[var(--accent)] text-white rounded-[4px] hover:bg-[#173B5C] disabled:opacity-50 ledger-transition"
          >
            <FileText className="w-4 h-4" />
            <span>Choose PO PDFs</span>
          </button>

          <button
            type="button"
            disabled={isProcessing}
            onClick={() => xlsxInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium bg-[var(--surface)] text-[var(--ink)] border border-[var(--rule)] rounded-[4px] hover:bg-[#F3F2ED] disabled:opacity-50 ledger-transition"
          >
            <FileSpreadsheet className="w-4 h-4 text-[var(--ok)]" />
            <span>{registerFileName ? 'Replace register (.xlsx)' : 'Add register (.xlsx)'}</span>
          </button>

          <button
            type="button"
            disabled={isProcessing}
            onClick={() => onTrySamples(6)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium bg-[var(--surface)] text-[var(--accent)] border border-[var(--accent)] rounded-[4px] hover:bg-[#F2F6FA] disabled:opacity-50 ledger-transition"
          >
            <Sparkles className="w-4 h-4" />
            <span>Try sample POs</span>
          </button>

          <button
            type="button"
            disabled={isProcessing}
            onClick={handleGenerate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium bg-[var(--surface)] text-[var(--ink)] border border-[var(--rule)] rounded-[4px] hover:bg-[#F3F2ED] disabled:opacity-50 ledger-transition"
          >
            <Download className="w-4 h-4" />
            <span>Generate samples</span>
          </button>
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
          <FileSpreadsheet className="w-4 h-4 text-[var(--ok)]" />
          {registerFileName ? (
            <>
              <span className="font-medium text-[var(--ink)]">{registerFileName}</span>
              <span className="text-[var(--ink-muted)] font-mono-tabular text-[12px]">
                ({registerLookup?.existingRowCount ?? 0} existing rows ·{' '}
                {registerLookup?.existingPoNumbers.size ?? 0} POs indexed for duplicate/price checks)
              </span>
            </>
          ) : (
            <span className="text-[var(--ink-muted)]">
              No existing register loaded — approved rows will create a fresh{' '}
              <span className="font-mono-tabular">Order_Register.xlsx</span>.
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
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

      {/* Generated samples drawer */}
      {generatedList && (
        <section className="bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-semibold text-[var(--ink)]">
                30 Generated Fictional POs (4 buyers, 9 planted mistakes)
              </h2>
              <p className="text-[12px] text-[var(--ink-muted)]">
                All company names, GSTINs, POs and prices are fictional. Download individual PDFs or
                run them directly.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => onTrySamples(6)}
                className="px-3 py-1.5 text-[12px] font-medium bg-[var(--surface)] border border-[var(--accent)] text-[var(--accent)] rounded-[4px] hover:bg-[#F2F6FA]"
              >
                Run 6 demo POs
              </button>
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => onTrySamples(30)}
                className="px-3 py-1.5 text-[12px] font-medium bg-[var(--accent)] text-white rounded-[4px] hover:bg-[#173B5C]"
              >
                Run all 30 POs
              </button>
              <button
                type="button"
                onClick={() => setGeneratedList(null)}
                className="px-2 py-1 text-[12px] text-[var(--ink-muted)] hover:text-[var(--ink)]"
              >
                Hide
              </button>
            </div>
          </div>

          <div className="max-h-64 overflow-y-auto border border-[var(--rule)] rounded-[4px]">
            <table className="w-full text-left border-collapse text-[12px]">
              <thead className="bg-[#F3F2ED] sticky top-0 border-b border-[var(--rule)]">
                <tr>
                  <th className="px-3 py-2 font-semibold">File</th>
                  <th className="px-3 py-2 font-semibold">Buyer</th>
                  <th className="px-3 py-2 font-semibold">Lines</th>
                  <th className="px-3 py-2 font-semibold">Planted mistake</th>
                  <th className="px-3 py-2 font-semibold text-right">PDF</th>
                </tr>
              </thead>
              <tbody>
                {generatedList.map((item) => (
                  <tr key={item.groundTruth.id} className="border-b border-[var(--rule)] last:border-b-0">
                    <td className="px-3 py-1.5 font-mono-tabular">{item.groundTruth.fileName}</td>
                    <td className="px-3 py-1.5">{item.groundTruth.header.buyer_name}</td>
                    <td className="px-3 py-1.5 font-mono-tabular">{item.groundTruth.lines.length}</td>
                    <td className="px-3 py-1.5">
                      {item.groundTruth.plantedMistake ? (
                        <span className="text-[var(--review)] font-medium">
                          {item.groundTruth.plantedMistake.checkId}:{' '}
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
                          triggerDownload(item.pdfBytes, item.groundTruth.fileName, 'application/pdf')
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

      {/* Batch results queue */}
      {documents.length > 0 && (
        <section className="bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--rule)] flex flex-wrap items-center justify-between gap-3 bg-[#F7F6F2]">
            <div className="flex flex-wrap items-center gap-3 text-[13px]">
              <span className="font-semibold text-[var(--ink)]">
                Batch ({documents.length} PO{documents.length === 1 ? '' : 's'})
              </span>
              {progressText && (
                <span className="text-[var(--accent)] font-medium">{progressText}</span>
              )}
              <span className="text-[var(--ok)] font-mono-tabular">{passedCount} Checks passed</span>
              <span className="text-[var(--review)] font-mono-tabular">
                {reviewCount} Needs review
              </span>
              {errorCount > 0 && (
                <span className="text-[var(--error)] font-mono-tabular">{errorCount} Error</span>
              )}
              <span className="text-[var(--ink-muted)]">|</span>
              <span className="text-[var(--ok)] font-mono-tabular">{approvedCount} Approved</span>
              <span className="text-[var(--review)] font-mono-tabular">
                {pendingApprovalCount} Pending approval
              </span>
              {avgSecPerDoc !== null && (
                <>
                  <span className="text-[var(--ink-muted)]">|</span>
                  <span className="text-[var(--ink-muted)] font-mono-tabular">
                    avg {avgSecPerDoc.toFixed(2)} s/doc
                  </span>
                </>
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
                  <th className="px-4 py-2 font-medium">Lines</th>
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
                    <td className="px-4 py-2 font-mono-tabular text-[12px]">{doc.fileName}</td>
                    <td className="px-4 py-2 font-mono-tabular">
                      {doc.groundedHeader.po_number?.sourceText || '—'}
                    </td>
                    <td className="px-4 py-2">
                      {doc.groundedHeader.buyer_name?.sourceText || '—'}
                    </td>
                    <td className="px-4 py-2 font-mono-tabular">{doc.groundedLines.length}</td>
                    <td className="px-4 py-2">
                      <div className="flex items-center gap-1.5">
                        <StatusBadge status={doc.status} compact />
                        {doc.fromCache && (
                          <span className="px-1.5 py-0.5 text-[10px] font-mono-tabular rounded-[3px] bg-[#F3F2ED] text-[var(--ink-muted)] border border-[var(--rule)]">
                            cached
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2">
                      <ApprovalBadge approvalStatus={doc.approvalStatus} compact />
                    </td>
                    <td className="px-4 py-2 text-[12px] max-w-md truncate">
                      {doc.status === 'error' ? (
                        <span className="text-[var(--error)]">{doc.errorMessage}</span>
                      ) : doc.flags.length > 0 ? (
                        (() => {
                          const docWarnings = doc.flags.filter((f) => f.severity === 'warning');
                          const docNotes = doc.flags.filter((f) => f.severity === 'note');
                          if (docWarnings.length > 0) {
                            return (
                              <span className="text-[var(--review)]">
                                {docWarnings.map((f) => f.message).join(' · ')}
                              </span>
                            );
                          }
                          return (
                            <span className="text-[var(--ink-muted)]">
                              {docNotes.map((f) => f.message).join(' · ')}
                            </span>
                          );
                        })()
                      ) : doc.status === 'checks_passed' ? (
                        <span className="text-[var(--ink-muted)]">Checks passed</span>
                      ) : (
                        <span className="text-[var(--ink-muted)]">—</span>
                      )}
                    </td>
                    <td className="px-4 py-2 font-mono-tabular text-[12px] text-[var(--ink-muted)] text-right">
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
