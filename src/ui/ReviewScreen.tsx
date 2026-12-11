import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCheck,
  AlertTriangle,
  Info,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Save,
  X,
  XCircle,
  FileText,
} from 'lucide-react';
import { checksConfig, fieldsConfig, findBuyerProfile } from '../config';
import { groupCheckNotes } from '../core/checks';
import {
  convertToRegisterQty,
  formatLocalDateTime,
  formatSavedAsValue,
  parseLocaleNumber,
} from '../core/parse';
import type { DocumentResult, GroundedField } from '../core/types';
import { PdfViewer } from './PdfViewer';
import { ApprovalBadge, StatusBadge } from './StatusBadge';

interface ReviewScreenProps {
  documents: DocumentResult[];
  selectedDocId: string | null;
  approverName: string;
  onSelectDoc: (docId: string) => void;
  onMarkOpenedInReview: (docId: string) => void;
  onAddActiveReviewTime: (docId: string, deltaMs: number) => void;
  onApproveDoc: (docId: string, approverOverride?: string) => { ok: boolean; message?: string };
  onRejectDoc: (
    docId: string,
    reason: string,
    approverOverride?: string,
  ) => { ok: boolean; message?: string };
  onBulkApprovePassed: (approverOverride?: string) => { ok: boolean; message: string };
  onEditField: (params: {
    docId: string;
    scope: 'header' | 'line';
    fieldId: string;
    lineIndex?: number;
    newValue: string;
  }) => void;
  onGoToUpload: () => void;
}

type PendingApproverAction =
  | { type: 'approve'; docId: string }
  | { type: 'reject'; docId: string; reason: string }
  | { type: 'bulk_approve' };

interface EditingTarget {
  scope: 'header' | 'line';
  fieldId: string;
  lineIndex?: number;
  fieldKey: string;
  draft: string;
}

export const ReviewScreen: React.FC<ReviewScreenProps> = ({
  documents,
  selectedDocId,
  approverName,
  onSelectDoc,
  onMarkOpenedInReview,
  onAddActiveReviewTime,
  onApproveDoc,
  onRejectDoc,
  onBulkApprovePassed,
  onEditField,
  onGoToUpload,
}) => {
  const [selectedFieldKey, setSelectedFieldKey] = useState<string | null>('po_number');
  const [editing, setEditing] = useState<EditingTarget | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [pendingApproverAction, setPendingApproverAction] =
    useState<PendingApproverAction | null>(null);
  const [approverDraft, setApproverDraft] = useState('');
  const [actionFeedback, setActionFeedback] = useState<{
    type: 'ok' | 'error';
    text: string;
  } | null>(null);

  const currentIdx = useMemo(() => {
    if (documents.length === 0) return -1;
    const found = documents.findIndex((d) => d.id === selectedDocId);
    return found === -1 ? 0 : found;
  }, [documents, selectedDocId]);

  const doc = currentIdx >= 0 ? documents[currentIdx] : undefined;

  useEffect(() => {
    setEditing(null);
    setRejecting(false);
    setRejectReason('');
    setPendingApproverAction(null);
    if (doc) {
      onMarkOpenedInReview(doc.id);
      const firstWarningKey = doc.flags.find((f) => f.severity === 'warning' && f.fieldKey)?.fieldKey;
      const firstFlagKey = firstWarningKey || doc.flags.find((f) => f.fieldKey)?.fieldKey;
      setSelectedFieldKey(firstFlagKey || 'po_number');
    }
  }, [doc?.id, onMarkOpenedInReview]);

  useEffect(() => {
    if (!doc || doc.status === 'error' || doc.approvalStatus !== 'pending_approval') return;
    let lastTick = typeof document !== 'undefined' && document.visibilityState === 'hidden' ? null : Date.now();

    const flush = () => {
      if (lastTick === null) return;
      const now = Date.now();
      const delta = now - lastTick;
      lastTick = now;
      if (delta > 0) {
        onAddActiveReviewTime(doc.id, delta);
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flush();
        lastTick = null;
      } else {
        lastTick = Date.now();
      }
    };

    const interval = window.setInterval(flush, 1000);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      flush();
    };
  }, [doc?.id, doc?.status, doc?.approvalStatus, onAddActiveReviewTime]);

  const flaggedFieldKeys = useMemo(() => {
    const set = new Set<string>();
    if (!doc) return set;
    for (const flag of doc.flags) {
      if (flag.severity === 'warning' && flag.fieldKey) set.add(flag.fieldKey);
    }
    return set;
  }, [doc]);

  const pendingPassedCount = useMemo(
    () =>
      documents.filter(
        (d) => d.status === 'checks_passed' && d.approvalStatus === 'pending_approval',
      ).length,
    [documents],
  );

  const needsLookQueueCount = useMemo(
    () =>
      documents.filter(
        (d) => d.status === 'needs_review' && d.approvalStatus === 'pending_approval',
      ).length,
    [documents],
  );

  const nextNeedsLookDoc = useMemo(() => {
    if (documents.length === 0 || currentIdx < 0) return undefined;
    for (let offset = 1; offset < documents.length; offset++) {
      const candidate = documents[(currentIdx + offset) % documents.length];
      if (candidate.status === 'needs_review' && candidate.approvalStatus === 'pending_approval') {
        return candidate;
      }
    }
    return undefined;
  }, [documents, currentIdx]);

  const startEditForKey = (fieldKey: string) => {
    if (!doc) return;
    if (fieldKey.startsWith('line:')) {
      const [, idxStr, fieldId] = fieldKey.split(':');
      const lineIndex = Number(idxStr);
      const gf = doc.groundedLines[lineIndex]?.[fieldId];
      setEditing({
        scope: 'line',
        fieldId,
        lineIndex,
        fieldKey,
        draft: gf?.sourceText || '',
      });
    } else {
      const gf = doc.groundedHeader[fieldKey];
      setEditing({
        scope: 'header',
        fieldId: fieldKey,
        fieldKey,
        draft: gf?.sourceText || '',
      });
    }
  };

  const commitEdit = () => {
    if (!doc || !editing) return;
    onEditField({
      docId: doc.id,
      scope: editing.scope,
      fieldId: editing.fieldId,
      lineIndex: editing.lineIndex,
      newValue: editing.draft,
    });
    setEditing(null);
    setActionFeedback({
      type: 'ok',
      text: 'Field updated and re-checked. Click "Correct then approve" to approve.',
    });
  };

  const handleApproveClick = () => {
    if (!doc) return;
    if (!approverName.trim()) {
      setPendingApproverAction({ type: 'approve', docId: doc.id });
      setApproverDraft('');
      return;
    }
    const res = onApproveDoc(doc.id);
    if (!res.ok && res.message) {
      setActionFeedback({ type: 'error', text: res.message });
    } else if (res.message) {
      setActionFeedback({ type: 'ok', text: res.message });
    }
  };

  const handleRejectSubmit = () => {
    if (!doc) return;
    const trimmedReason = rejectReason.trim();
    if (!trimmedReason) {
      setActionFeedback({
        type: 'error',
        text: 'A plain-English reason is required when rejecting a purchase order.',
      });
      return;
    }
    if (!approverName.trim()) {
      setPendingApproverAction({ type: 'reject', docId: doc.id, reason: trimmedReason });
      setApproverDraft('');
      return;
    }
    const res = onRejectDoc(doc.id, trimmedReason);
    if (!res.ok && res.message) {
      setActionFeedback({ type: 'error', text: res.message });
    } else {
      setRejecting(false);
      setRejectReason('');
      if (res.message) setActionFeedback({ type: 'ok', text: res.message });
    }
  };

  const handleBulkApprove = () => {
    if (!approverName.trim()) {
      setPendingApproverAction({ type: 'bulk_approve' });
      setApproverDraft('');
      return;
    }
    const res = onBulkApprovePassed();
    setActionFeedback({ type: res.ok ? 'ok' : 'error', text: res.message });
  };

  const handleSaveApproverAndComplete = () => {
    if (!pendingApproverAction) return;
    const name = approverDraft.trim();
    if (!name) {
      setActionFeedback({
        type: 'error',
        text: 'Enter your name before approving or rejecting.',
      });
      return;
    }

    if (pendingApproverAction.type === 'approve') {
      const res = onApproveDoc(pendingApproverAction.docId, name);
      setPendingApproverAction(null);
      if (!res.ok && res.message) {
        setActionFeedback({ type: 'error', text: res.message });
      } else if (res.message) {
        setActionFeedback({ type: 'ok', text: res.message });
      }
      return;
    }

    if (pendingApproverAction.type === 'reject') {
      const res = onRejectDoc(
        pendingApproverAction.docId,
        pendingApproverAction.reason,
        name,
      );
      setPendingApproverAction(null);
      if (!res.ok && res.message) {
        setActionFeedback({ type: 'error', text: res.message });
      } else {
        setRejecting(false);
        setRejectReason('');
        if (res.message) setActionFeedback({ type: 'ok', text: res.message });
      }
      return;
    }

    const res = onBulkApprovePassed(name);
    setPendingApproverAction(null);
    setActionFeedback({ type: res.ok ? 'ok' : 'error', text: res.message });
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!doc || documents.length === 0) return;

      const key = e.key.toLowerCase();
      if (key === 'j') {
        e.preventDefault();
        const next = Math.min(documents.length - 1, currentIdx + 1);
        onSelectDoc(documents[next].id);
      } else if (key === 'k') {
        e.preventDefault();
        const prev = Math.max(0, currentIdx - 1);
        onSelectDoc(documents[prev].id);
      } else if (key === 'a') {
        e.preventDefault();
        if (doc.status !== 'error') {
          handleApproveClick();
        }
      } else if (key === 'e') {
        e.preventDefault();
        if (selectedFieldKey) {
          startEditForKey(selectedFieldKey);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [doc, documents, currentIdx, selectedFieldKey, onSelectDoc, approverName]);

  if (documents.length === 0 || !doc) {
    return (
      <div className="max-w-2xl mx-auto bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] p-8 text-center">
        <FileText className="w-8 h-8 text-[var(--ink-muted)] mx-auto mb-3" />
        <h2 className="text-[16px] font-semibold mb-1">No purchase orders in the queue</h2>
        <p className="text-[13px] text-[var(--ink-muted)] mb-4">
          Drop PO PDFs or load the sample POs from the Drop zone to inspect fields and page
          highlights.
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

  const buyerProfile = findBuyerProfile(doc.groundedHeader.buyer_name?.sourceText);
  const pcsPerDz = checksConfig.checks.unit_dz_pcs.pcs_per_dz;
  const hasEdits = doc.edits.length > 0;
  const warnings = doc.flags.filter((f) => f.severity === 'warning');
  const groupedNotes = groupCheckNotes(doc.flags);
  const checksHeading =
    warnings.length === 0 && groupedNotes.length === 0
      ? 'Checks (All passed)'
      : warnings.length === 0
        ? `Checks (All passed · ${groupedNotes.length} note${groupedNotes.length === 1 ? '' : 's'})`
        : `Checks (${warnings.length} warning${warnings.length === 1 ? '' : 's'}${
            groupedNotes.length > 0
              ? ` · ${groupedNotes.length} note${groupedNotes.length === 1 ? '' : 's'}`
              : ''
          })`;

  return (
    <div className="max-w-[1440px] mx-auto space-y-3">
      {actionFeedback && (
        <div
          className={`rounded-[4px] px-4 py-2 text-[13px] flex items-center justify-between border ${
            actionFeedback.type === 'error'
              ? 'bg-[var(--error-bg)] border-[#F2C6C3] text-[var(--error)]'
              : 'bg-[var(--ok-bg)] border-[#BFE0CD] text-[var(--ok)]'
          }`}
        >
          <span>{actionFeedback.text}</span>
          <button
            type="button"
            onClick={() => setActionFeedback(null)}
            className="text-[12px] underline ml-4"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Document navigation + approval bar */}
      <div className="bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={currentIdx <= 0}
              onClick={() => onSelectDoc(documents[currentIdx - 1].id)}
              aria-label="Previous document (K)"
              className="p-1.5 border border-[var(--rule)] rounded-[4px] hover:bg-[#F3F2ED] disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={currentIdx >= documents.length - 1}
              onClick={() => onSelectDoc(documents[currentIdx + 1].id)}
              aria-label="Next document (J)"
              className="p-1.5 border border-[var(--rule)] rounded-[4px] hover:bg-[#F3F2ED] disabled:opacity-40"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <select
            aria-label="Select purchase order"
            value={doc.id}
            onChange={(e) => onSelectDoc(e.target.value)}
            className="text-[13px] border border-[var(--rule)] rounded-[4px] px-2.5 py-1 bg-[var(--surface)] min-w-[240px] max-w-full"
          >
            {documents.map((d, i) => (
              <option key={d.id} value={d.id}>
                {i + 1}/{documents.length} · {d.fileName} (
                {d.status === 'error'
                  ? 'needs manual entry'
                  : d.approvalStatus.replace('_', ' ')}
                )
              </option>
            ))}
          </select>

          <StatusBadge status={doc.status} />
          <ApprovalBadge approvalStatus={doc.approvalStatus} docStatus={doc.status} />

          {nextNeedsLookDoc && (
            <button
              type="button"
              onClick={() => onSelectDoc(nextNeedsLookDoc.id)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-medium border border-[#E8D5A7] bg-[var(--review-bg)] text-[#6E4911] rounded-[4px] hover:border-[var(--review)] ledger-transition"
            >
              <span>Next that needs a look</span>
              <span className="font-mono-tabular">({needsLookQueueCount})</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}

          {doc.rateLimitedNotice && (
            <span className="text-[12px] text-[var(--review)] bg-[var(--review-bg)] px-2 py-0.5 rounded-[4px] border border-[#E8D5A7]">
              Rate limited, showing cached results
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] text-[var(--ink-muted)] hidden xl:inline mr-1">
            <kbd className="font-mono-tabular px-1 border border-[var(--rule)] rounded">J</kbd>/
            <kbd className="font-mono-tabular px-1 border border-[var(--rule)] rounded">K</kbd> next/prev ·{' '}
            <kbd className="font-mono-tabular px-1 border border-[var(--rule)] rounded">A</kbd> approve ·{' '}
            <kbd className="font-mono-tabular px-1 border border-[var(--rule)] rounded">E</kbd> edit
          </span>

          {pendingPassedCount > 0 && (
            <button
              type="button"
              onClick={handleBulkApprove}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium border border-[var(--ok)] text-[var(--ok)] bg-[var(--ok-bg)] rounded-[4px] hover:bg-[#DCEFE4] ledger-transition"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Approve all rows that passed checks ({pendingPassedCount} PO{pendingPassedCount === 1 ? '' : 's'})</span>
            </button>
          )}

          {doc.status !== 'error' && (
            <>
              <button
                type="button"
                onClick={handleApproveClick}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-medium rounded-[4px] ledger-transition ${
                  doc.approvalStatus === 'approved' || doc.approvalStatus === 'corrected'
                    ? 'bg-[var(--ok-bg)] text-[var(--ok)] border border-[#BFE0CD]'
                    : 'bg-[var(--accent)] text-white hover:bg-[#173B5C]'
                }`}
              >
                <Check className="w-4 h-4" />
                <span>
                  {doc.approvalStatus === 'approved'
                    ? 'Approved'
                    : doc.approvalStatus === 'corrected'
                      ? 'Corrected & approved'
                      : hasEdits
                        ? 'Correct then approve (A)'
                        : 'Approve (A)'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setRejecting((v) => !v)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-[13px] font-medium border border-[var(--rule)] text-[var(--error)] bg-[var(--surface)] rounded-[4px] hover:bg-[var(--error-bg)] ledger-transition"
              >
                <XCircle className="w-4 h-4" />
                <span>Reject</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Inline approver prompt when approving/rejecting before a name is saved */}
      {pendingApproverAction && (
        <div className="bg-[var(--surface)] border border-[var(--accent)] rounded-[4px] px-4 py-2.5 flex flex-wrap items-center gap-2.5">
          <label
            htmlFor="inline-approver-name"
            className="text-[13px] font-medium text-[var(--ink)]"
          >
            Who&apos;s approving?
          </label>
          <input
            id="inline-approver-name"
            autoFocus
            type="text"
            value={approverDraft}
            onChange={(e) => setApproverDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSaveApproverAndComplete();
              if (e.key === 'Escape') setPendingApproverAction(null);
            }}
            placeholder="Your name (e.g. Asha Rao)"
            className="w-56 px-3 py-1 text-[13px] border border-[var(--rule)] rounded-[4px] bg-[var(--surface)]"
          />
          <button
            type="button"
            onClick={handleSaveApproverAndComplete}
            className="px-3 py-1 text-[13px] font-medium bg-[var(--accent)] text-white rounded-[4px] hover:bg-[#173B5C]"
          >
            {pendingApproverAction.type === 'reject'
              ? 'Save and reject'
              : 'Save and approve'}
          </button>
          <button
            type="button"
            onClick={() => setPendingApproverAction(null)}
            className="px-2.5 py-1 text-[13px] text-[var(--ink-muted)] hover:text-[var(--ink)]"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Inline rejection reason box */}
      {rejecting && (
        <div className="bg-[var(--surface)] border border-[var(--error)] rounded-[4px] p-3 flex flex-wrap items-center gap-2">
          <label htmlFor="reject-reason" className="text-[13px] font-medium text-[var(--ink)]">
            Rejection reason:
          </label>
          <input
            id="reject-reason"
            autoFocus
            type="text"
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleRejectSubmit();
              if (e.key === 'Escape') setRejecting(false);
            }}
            placeholder="e.g. Wrong PO attached or superseded by buyer email"
            className="flex-1 min-w-[240px] px-3 py-1 text-[13px] border border-[var(--rule)] rounded-[4px]"
          />
          <button
            type="button"
            onClick={handleRejectSubmit}
            className="px-3 py-1 text-[13px] font-medium bg-[var(--error)] text-white rounded-[4px]"
          >
            Confirm reject
          </button>
          <button
            type="button"
            onClick={() => setRejecting(false)}
            className="px-2.5 py-1 text-[13px] text-[var(--ink-muted)]"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Two-pane workspace: Left PDF, Right Fields & Reasons */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-6 bg-[#EFECE4] border border-[var(--rule)] rounded-[4px] p-4 max-h-[calc(100vh-220px)] overflow-y-auto">
          <PdfViewer
            pdfBytes={doc.pdfBytes}
            groundedHeader={doc.groundedHeader}
            groundedLines={doc.groundedLines}
            flaggedFieldKeys={flaggedFieldKeys}
            selectedFieldKey={selectedFieldKey}
            onSelectField={(key) => setSelectedFieldKey(key)}
          />
        </div>

        <div className="lg:col-span-6 space-y-4 max-h-[calc(100vh-220px)] overflow-y-auto pr-1">
          {/* Approval record card if decided */}
          {doc.approval && (
            <section className="bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] px-4 py-3 text-[12px] flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-semibold text-[var(--ink)] uppercase tracking-wide mr-2">
                  {doc.approval.action}
                </span>
                by <span className="font-medium">{doc.approval.approverName}</span> at{' '}
                <span>{formatLocalDateTime(doc.approval.timestamp)}</span>
                {doc.approval.reason && (
                  <span className="block text-[var(--error)] mt-0.5">
                    Reason: {doc.approval.reason}
                  </span>
                )}
              </div>
              <span className="font-mono-tabular text-[var(--ink-muted)]">
                Review time: {(doc.reviewDurationMs / 1000).toFixed(1)}s
              </span>
            </section>
          )}

          {/* Error banner for broken doc */}
          {doc.status === 'error' && (
            <div className="bg-[var(--error-bg)] border border-[#F2C6C3] rounded-[4px] p-4 text-[13px] text-[var(--error)] space-y-1">
              <div className="font-semibold">Needs manual entry</div>
              <p>{doc.errorMessage}</p>
              <p className="text-[12px]">
                This PO cannot be approved here and is excluded from bulk approval and the Excel
                register download. Enter it manually in Excel.
              </p>
            </div>
          )}

          {/* Reasons list */}
          {doc.status !== 'error' && (
            <section className="bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] p-4">
              <h2 className="text-[14px] font-semibold mb-2">{checksHeading}</h2>

              {warnings.length === 0 && groupedNotes.length === 0 ? (
                <div className="flex items-center gap-2 text-[13px] text-[var(--ok)]">
                  <Check className="w-4 h-4 shrink-0" />
                  <span>
                    Every value was found on the page and all arithmetic &amp; rules passed. Still
                    requires human approval before writing to Excel.
                  </span>
                </div>
              ) : (
                <div className="space-y-2">
                  {warnings.length === 0 && (
                    <div className="flex items-center gap-2 text-[13px] text-[var(--ok)]">
                      <Check className="w-4 h-4 shrink-0" />
                      <span>
                        All checks passed. Review the note{groupedNotes.length === 1 ? '' : 's'}{' '}
                        below and approve when ready.
                      </span>
                    </div>
                  )}

                  <ul className="space-y-1.5">
                    {warnings.map((flag, idx) => {
                      const isSelected = Boolean(
                        flag.fieldKey && flag.fieldKey === selectedFieldKey,
                      );
                      return (
                        <li key={`warn-${flag.id}-${idx}`}>
                          <button
                            type="button"
                            onClick={() => flag.fieldKey && setSelectedFieldKey(flag.fieldKey)}
                            className={`w-full text-left px-3 py-2 rounded-[4px] border text-[13px] flex items-start gap-2 ledger-transition ${
                              isSelected
                                ? 'bg-[var(--review-bg)] border-[var(--accent)]'
                                : 'bg-[var(--review-bg)] border-[#E8D5A7] hover:border-[var(--review)]'
                            }`}
                          >
                            <AlertTriangle className="w-4 h-4 text-[var(--review)] shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <span className="font-semibold mr-1.5 text-[#6E4911]">
                                {flag.title}:
                              </span>
                              <span className="text-[var(--ink)]">{flag.message}</span>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                    {groupedNotes.map((note, idx) => {
                      const isSelected = Boolean(
                        note.fieldKey && note.fieldKey === selectedFieldKey,
                      );
                      return (
                        <li key={`note-${note.id}-${idx}`}>
                          <button
                            type="button"
                            onClick={() => note.fieldKey && setSelectedFieldKey(note.fieldKey)}
                            className={`w-full text-left px-3 py-2 rounded-[4px] border text-[13px] flex items-start gap-2 ledger-transition ${
                              isSelected
                                ? 'bg-[#EAF1F8] border-[var(--accent)]'
                                : 'bg-[#F7F6F2] border-[var(--rule)] hover:border-[#C5C2B8]'
                            }`}
                          >
                            <Info className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <span className="font-semibold mr-1.5 text-[var(--ink)]">
                                {note.title}:
                              </span>
                              <span className="text-[var(--ink)]">{note.message}</span>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </section>
          )}

          {/* Header fields table */}
          <section className="bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[var(--rule)] bg-[#F7F6F2] flex items-center justify-between">
              <h2 className="text-[14px] font-semibold">Header fields</h2>
              {buyerProfile && (
                <span className="text-[12px] text-[var(--ink-muted)]">
                  Locale: {buyerProfile.country} · {buyerProfile.date_order} · {buyerProfile.decimal} decimal
                </span>
              )}
            </div>

            <table className="w-full text-left border-collapse text-[13px]">
              <thead className="border-b border-[var(--rule)] text-[11px] uppercase text-[var(--ink-muted)]">
                <tr>
                  <th className="px-3 py-1.5 font-medium">Field</th>
                  <th className="px-3 py-1.5 font-medium">Printed value</th>
                  <th className="px-3 py-1.5 font-medium">Saved as</th>
                  <th className="px-3 py-1.5 font-medium">Page</th>
                  <th className="px-3 py-1.5 font-medium w-16 text-right">Edit</th>
                </tr>
              </thead>
              <tbody>
                {fieldsConfig.header.map((def) => {
                  const gf: GroundedField | undefined = doc.groundedHeader[def.id];
                  const isSelected = selectedFieldKey === def.id;
                  const isFlagged = flaggedFieldKeys.has(def.id);
                  const isEditingThis = editing?.fieldKey === def.id;
                  const savedAs = formatSavedAsValue(gf?.sourceText, def.type, buyerProfile, {
                    currency: doc.groundedHeader.currency?.sourceText,
                    includeCurrency: def.id === 'total_amount',
                  });

                  return (
                    <tr
                      key={def.id}
                      onClick={() => setSelectedFieldKey(def.id)}
                      className={`border-b border-[var(--rule)] last:border-b-0 cursor-pointer ledger-transition ${
                        isSelected
                          ? 'bg-[#EAF1F8]'
                          : isFlagged
                            ? 'bg-[var(--review-bg)]'
                            : 'hover:bg-[#F7F6F2]'
                      }`}
                    >
                      <td className="px-3 py-1.5 font-medium text-[var(--ink)]">
                        {def.label}
                        {def.required && <span className="text-[var(--ink-muted)] ml-0.5">*</span>}
                      </td>
                      <td className="px-3 py-1.5 font-mono-tabular">
                        {isEditingThis ? (
                          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                            <input
                              autoFocus
                              type="text"
                              value={editing.draft}
                              onChange={(e) => setEditing({ ...editing, draft: e.target.value })}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitEdit();
                                if (e.key === 'Escape') setEditing(null);
                              }}
                              className="w-full px-2 py-0.5 text-[13px] border border-[var(--accent)] rounded-[3px] bg-white"
                            />
                            <button
                              type="button"
                              aria-label="Save edit"
                              onClick={commitEdit}
                              className="p-1 text-[var(--ok)] hover:bg-[var(--ok-bg)] rounded"
                            >
                              <Save className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label="Cancel edit"
                              onClick={() => setEditing(null)}
                              className="p-1 text-[var(--ink-muted)] hover:bg-[#F3F2ED] rounded"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : gf?.sourceText ? (
                          <span className={!gf.grounded && !gf.edited ? 'text-[var(--error)]' : ''}>
                            {gf.sourceText}
                            {gf.strippedPrefix && (
                              <span
                                className="ml-1.5 text-[10px] text-[var(--ink-muted)]"
                                title={`Stripped leading label "${gf.strippedPrefix}"`}
                              >
                                (stripped &quot;{gf.strippedPrefix}&quot;)
                              </span>
                            )}
                            {gf.edited && (
                              <span className="ml-1.5 text-[10px] text-[var(--accent)]">(edited)</span>
                            )}
                          </span>
                        ) : (
                          <span className="text-[var(--ink-muted)] italic">Not on page</span>
                        )}
                      </td>
                      <td
                        className={`px-3 py-1.5 text-[12px] text-[var(--ink-muted)] ${
                          def.type === 'number' ? 'font-mono-tabular' : ''
                        }`}
                      >
                        {savedAs}
                      </td>
                      <td className="px-3 py-1.5 text-[12px] text-[var(--ink-muted)]">
                        {gf?.grounded && gf.page ? `p.${gf.page}` : gf?.sourceText ? 'Unmatched' : '—'}
                      </td>
                      <td className="px-3 py-1.5 text-right" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          aria-label={`Edit ${def.label}`}
                          onClick={() => {
                            setSelectedFieldKey(def.id);
                            startEditForKey(def.id);
                          }}
                          className="p-1 text-[var(--ink-muted)] hover:text-[var(--accent)] rounded"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>

          {/* Line items table */}
          <section className="bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[var(--rule)] bg-[#F7F6F2] flex items-center justify-between">
              <h2 className="text-[14px] font-semibold">
                Line items ({doc.groundedLines.length})
              </h2>
              <span className="text-[12px] text-[var(--ink-muted)]">
                Click any cell to highlight · Double-click or press E to edit
              </span>
            </div>

            {doc.groundedLines.length === 0 ? (
              <div className="p-4 text-[13px] text-[var(--ink-muted)]">
                No line items extracted.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[12px]">
                  <thead className="border-b border-[var(--rule)] text-[11px] uppercase text-[var(--ink-muted)]">
                    <tr>
                      <th className="px-2.5 py-1.5 font-medium">#</th>
                      {fieldsConfig.line.map((f) => (
                        <th key={f.id} className="px-2.5 py-1.5 font-medium">
                          {f.label}
                        </th>
                      ))}
                      <th className="px-2.5 py-1.5 font-medium">Qty (PCS)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {doc.groundedLines.map((line, lineIdx) => {
                      const qtyParsed = parseLocaleNumber(
                        line.qty?.sourceText,
                        buyerProfile?.decimal || 'dot',
                      );
                      const qtyPcs = qtyParsed.ok
                        ? convertToRegisterQty(qtyParsed.value, line.unit?.sourceText, pcsPerDz).qtyPcs
                        : null;

                      return (
                        <tr key={lineIdx} className="border-b border-[var(--rule)] last:border-b-0">
                          <td className="px-2.5 py-1.5 font-mono-tabular text-[var(--ink-muted)]">
                            {lineIdx + 1}
                          </td>
                          {fieldsConfig.line.map((def) => {
                            const key = `line:${lineIdx}:${def.id}`;
                            const gf = line[def.id];
                            const isSelected = selectedFieldKey === key;
                            const isFlagged = flaggedFieldKeys.has(key);
                            const isEditingThis = editing?.fieldKey === key;

                            return (
                              <td
                                key={def.id}
                                onClick={() => setSelectedFieldKey(key)}
                                onDoubleClick={() => startEditForKey(key)}
                                className={`px-2.5 py-1.5 font-mono-tabular cursor-pointer ledger-transition ${
                                  isSelected
                                    ? 'bg-[#EAF1F8] ring-1 ring-inset ring-[var(--accent)]'
                                    : isFlagged
                                      ? 'bg-[var(--review-bg)]'
                                      : 'hover:bg-[#F7F6F2]'
                                }`}
                              >
                                {isEditingThis ? (
                                  <input
                                    autoFocus
                                    type="text"
                                    value={editing.draft}
                                    onChange={(e) =>
                                      setEditing({ ...editing, draft: e.target.value })
                                    }
                                    onBlur={commitEdit}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') commitEdit();
                                      if (e.key === 'Escape') setEditing(null);
                                    }}
                                    className="w-24 px-1.5 py-0.5 text-[12px] border border-[var(--accent)] rounded-[3px] bg-white"
                                  />
                                ) : (
                                  <span
                                    className={
                                      gf && !gf.grounded && !gf.edited ? 'text-[var(--error)]' : ''
                                    }
                                  >
                                    {gf?.sourceText || '—'}
                                  </span>
                                )}
                              </td>
                            );
                          })}
                          <td className="px-2.5 py-1.5 font-mono-tabular font-medium text-[var(--ink)]">
                            {qtyPcs !== null ? qtyPcs : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Edit audit log */}
          {doc.edits.length > 0 && (
            <section className="bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] p-4">
              <h3 className="text-[13px] font-semibold mb-1.5">Manual edits logged ({doc.edits.length})</h3>
              <ul className="space-y-1 text-[12px] font-mono-tabular text-[var(--ink-muted)]">
                {doc.edits.map((ed, i) => (
                  <li key={i}>
                    {ed.lineIndex !== undefined ? `Line ${ed.lineIndex + 1} ` : ''}
                    {ed.fieldKey}: &quot;{ed.from}&quot; → &quot;{ed.to}&quot;
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
