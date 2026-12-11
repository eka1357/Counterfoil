import React, { useMemo, useState } from 'react';
import {
  Download,
  FileJson,
  FileSpreadsheet,
  Check,
  AlertTriangle,
  Clock,
  XCircle,
} from 'lucide-react';
import { partitionRegisterDocuments } from '../core/approval';
import { aggregateWeeklySavings } from '../core/ownerStats';
import { formatLocalDateTime } from '../core/parse';
import {
  appendToRegisterWorkbook,
  buildAuditLog,
  buildRegisterPreviewRows,
  getRegisterColumns,
} from '../core/register';
import type { DocumentResult, OwnerReviewEvent } from '../core/types';

interface RegisterScreenProps {
  documents: DocumentResult[];
  existingRegisterBytes: Uint8Array | null;
  registerFileName: string | null;
  ownerEvents: OwnerReviewEvent[];
  baselineMinutesPerPo: number | null;
  onGoToUpload: () => void;
  onOpenReview: () => void;
}

function downloadBlob(bytes: BlobPart, fileName: string, mime: string) {
  const blob = new Blob([bytes], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const RegisterScreen: React.FC<RegisterScreenProps> = ({
  documents,
  existingRegisterBytes,
  registerFileName,
  ownerEvents,
  baselineMinutesPerPo,
  onGoToUpload,
  onOpenReview,
}) => {
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const columns = useMemo(() => getRegisterColumns(), []);
  const previewRows = useMemo(() => buildRegisterPreviewRows(documents), [documents]);
  const partition = useMemo(() => partitionRegisterDocuments(documents), [documents]);

  const approvedRowsCount = previewRows.filter(
    (r) => r.approvalStatus === 'approved' || r.approvalStatus === 'corrected',
  ).length;

  const targetFileName = registerFileName
    ? registerFileName.replace(/\.xlsx$/i, '') + '_updated.xlsx'
    : 'Order_Register.xlsx';

  const handleDownloadRegister = async () => {
    setDownloading(true);
    setError(null);
    try {
      const weeklySavings = aggregateWeeklySavings(ownerEvents, baselineMinutesPerPo);
      const xlsxBytes = await appendToRegisterWorkbook({
        existingXlsxBytes: existingRegisterBytes,
        documents: partition.approved,
        weeklySavings,
        baselineMinutesPerPo,
      });
      const copy = new Uint8Array(xlsxBytes.byteLength);
      copy.set(xlsxBytes);
      downloadBlob(
        copy.buffer,
        targetFileName,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to build Excel workbook');
    } finally {
      setDownloading(false);
    }
  };

  const handleDownloadAudit = () => {
    const audit = buildAuditLog(documents, targetFileName);
    downloadBlob(JSON.stringify(audit, null, 2), 'audit.json', 'application/json');
  };

  if (documents.length === 0) {
    return (
      <div className="max-w-2xl mx-auto bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] p-8 text-center">
        <FileSpreadsheet className="w-8 h-8 text-[var(--ink-muted)] mx-auto mb-3" />
        <h2 className="text-[16px] font-semibold mb-1">No register rows yet</h2>
        <p className="text-[13px] text-[var(--ink-muted)] mb-4">
          Process one or more PO PDFs and approve them in Review, then download your updated Excel
          order register and audit log here.
        </p>
        <button
          type="button"
          onClick={onGoToUpload}
          className="px-4 py-2 text-[13px] font-medium bg-[var(--accent)] text-white rounded-[4px]"
        >
          Go to Drop POs
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-[1440px] mx-auto space-y-4">
      <div className="bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-[16px] font-semibold text-[var(--ink)]">
            Register preview ({previewRows.length} total row{previewRows.length === 1 ? '' : 's'})
          </h1>
          <p className="text-[12px] text-[var(--ink-muted)]">
            Target workbook:{' '}
            <span className="font-mono-tabular text-[var(--ink)]">{targetFileName}</span> ·{' '}
            <span className="text-[var(--ok)] font-mono-tabular">
              {approvedRowsCount} row{approvedRowsCount === 1 ? '' : 's'} approved for download
            </span>{' '}
            ·{' '}
            <span className="text-[var(--review)] font-mono-tabular font-medium">
              {partition.pendingRowsCount} row{partition.pendingRowsCount === 1 ? '' : 's'} (
              {partition.pendingCount} PO{partition.pendingCount === 1 ? '' : 's'}) pending approval
            </span>
            {partition.rejectedRowsCount > 0 && (
              <>
                {' '}
                ·{' '}
                <span className="text-[var(--error)] font-mono-tabular">
                  {partition.rejectedRowsCount} rejected
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {partition.pendingCount > 0 && (
            <button
              type="button"
              onClick={onOpenReview}
              className="px-3 py-2 text-[12px] font-medium border border-[var(--rule)] rounded-[4px] bg-[var(--surface)] hover:bg-[#F3F2ED]"
            >
              Review {partition.pendingCount} pending PO{partition.pendingCount === 1 ? '' : 's'}
            </button>
          )}

          <button
            type="button"
            onClick={handleDownloadAudit}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium border border-[var(--rule)] rounded-[4px] bg-[var(--surface)] text-[var(--ink)] hover:bg-[#F3F2ED] ledger-transition"
          >
            <FileJson className="w-4 h-4 text-[var(--ink-muted)]" />
            <span>Download audit.json</span>
          </button>

          <button
            type="button"
            disabled={downloading || approvedRowsCount === 0}
            onClick={handleDownloadRegister}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium bg-[var(--accent)] text-white rounded-[4px] hover:bg-[#173B5C] disabled:opacity-50 ledger-transition"
          >
            <Download className="w-4 h-4" />
            <span>
              {downloading
                ? 'Building .xlsx...'
                : `Download approved (${approvedRowsCount} row${approvedRowsCount === 1 ? '' : 's'})`}
            </span>
          </button>
        </div>
      </div>

      {partition.pendingRowsCount > 0 && (
        <div className="bg-[var(--review-bg)] border border-[#E8D5A7] rounded-[4px] px-4 py-2.5 text-[13px] text-[#6E4911]">
          Nothing the AI extracts goes into the downloaded sheet until a person approves it.{' '}
          <strong>
            {partition.pendingRowsCount} row{partition.pendingRowsCount === 1 ? '' : 's'} still
            pending approval
          </strong>{' '}
          will be excluded from the download until approved in Review.
        </div>
      )}

      {error && (
        <div className="bg-[var(--error-bg)] border border-[#F2C6C3] rounded-[4px] px-4 py-3 text-[13px] text-[var(--error)]">
          {error}
        </div>
      )}

      <div className="bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] overflow-hidden">
        <div className="overflow-x-auto max-h-[calc(100vh-280px)]">
          <table className="w-full text-left border-collapse text-[12px] whitespace-nowrap">
            <thead className="bg-[#F3F2ED] sticky top-0 z-10 border-b-2 border-[var(--accent)]">
              <tr>
                {columns.map((col) => (
                  <th
                    key={col.key}
                    className={`px-3 py-2 font-semibold text-[var(--ink)] border-r border-[var(--rule)] last:border-r-0 ${
                      col.isNumeric ? 'text-right' : ''
                    }`}
                  >
                    {col.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {previewRows.map((row, idx) => (
                <tr
                  key={`${row.docId}-${idx}`}
                  className={`border-b border-[var(--rule)] last:border-b-0 ${
                    row.approvalStatus === 'pending_approval' || row.approvalStatus === 'rejected'
                      ? 'opacity-75 bg-[#FAFAF7]'
                      : 'hover:bg-[#F7F6F2]'
                  }`}
                >
                  <td
                    className={`px-3 py-1.5 border-r border-[var(--rule)] font-semibold ${
                      row.checkLabel === 'Checks passed'
                        ? 'bg-[var(--ok-bg)] text-[var(--ok)]'
                        : 'bg-[var(--review-bg)] text-[var(--review)]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1">
                      {row.checkLabel === 'Checks passed' ? (
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{row.checkLabel}</span>
                    </span>
                  </td>

                  <td
                    className={`px-3 py-1.5 border-r border-[var(--rule)] font-semibold ${
                      row.approvalStatus === 'approved' || row.approvalStatus === 'corrected'
                        ? 'bg-[var(--ok-bg)] text-[var(--ok)]'
                        : row.approvalStatus === 'rejected'
                          ? 'bg-[var(--error-bg)] text-[var(--error)]'
                          : 'bg-[var(--review-bg)] text-[var(--review)]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1">
                      {row.approvalStatus === 'approved' || row.approvalStatus === 'corrected' ? (
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : row.approvalStatus === 'rejected' ? (
                        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{row.approvalLabel}</span>
                    </span>
                  </td>

                  <td className="px-3 py-1.5 border-r border-[var(--rule)]">{row.approver}</td>
                  <td className="px-3 py-1.5 border-r border-[var(--rule)] font-mono-tabular">
                    {row.approvedAt === '—' ? '—' : formatLocalDateTime(row.approvedAt)}
                  </td>
                  <td
                    className="px-3 py-1.5 border-r border-[var(--rule)] max-w-xs truncate"
                    title={row.why}
                  >
                    {row.why || '—'}
                  </td>
                  {columns
                    .filter(
                      (c) =>
                        c.key !== 'status' &&
                        c.key !== 'approval' &&
                        c.key !== 'approver' &&
                        c.key !== 'approved_at' &&
                        c.key !== 'why',
                    )
                    .map((col) => {
                      const val = row.values[col.key];
                      const display =
                        val === '' || val === undefined
                          ? '—'
                          : col.key === 'processed_at'
                            ? formatLocalDateTime(String(val))
                            : String(val);
                      return (
                        <td
                          key={col.key}
                          className={`px-3 py-1.5 border-r border-[var(--rule)] last:border-r-0 font-mono-tabular ${
                            col.isNumeric ? 'text-right' : ''
                          }`}
                        >
                          {display}
                        </td>
                      );
                    })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
