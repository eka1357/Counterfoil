import type { ApprovalRecord, DocumentResult } from './types';

export class MissingApproverError extends Error {
  constructor(message = 'Approver name is required in Settings before approving or rejecting rows.') {
    super(message);
    this.name = 'MissingApproverError';
  }
}

export class MissingRejectionReasonError extends Error {
  constructor(message = 'A plain-English reason is required when rejecting a purchase order.') {
    super(message);
    this.name = 'MissingRejectionReasonError';
  }
}

export class UnapprovedRowError extends Error {
  readonly fileNames: string[];

  constructor(message: string, fileNames: string[] = []) {
    super(message);
    this.name = 'UnapprovedRowError';
    this.fileNames = fileNames;
  }
}

export function assertValidApprover(approverName: string | undefined | null): string {
  const trimmed = (approverName || '').trim();
  if (!trimmed) {
    throw new MissingApproverError();
  }
  return trimmed;
}

export function getDocumentRowCount(doc: DocumentResult): number {
  return Math.max(1, doc.groundedLines.length);
}

export function markFirstOpenedInReview(
  doc: DocumentResult,
  openedAtIso: string = new Date().toISOString(),
): DocumentResult {
  if (doc.firstOpenedInReviewAt) return doc;
  return {
    ...doc,
    firstOpenedInReviewAt: openedAtIso,
  };
}

export function accumulateActiveReviewMs(
  doc: DocumentResult,
  deltaMs: number,
): DocumentResult {
  if (doc.approvalStatus !== 'pending_approval') return doc;
  if (!Number.isFinite(deltaMs) || deltaMs <= 0) return doc;
  return {
    ...doc,
    activeReviewMs: (doc.activeReviewMs || 0) + Math.round(deltaMs),
  };
}

export function computeReviewDurationMs(doc: DocumentResult, decidedAtIso: string): number {
  if (typeof doc.activeReviewMs === 'number' && doc.activeReviewMs > 0) {
    return Math.round(doc.activeReviewMs);
  }
  if (!doc.firstOpenedInReviewAt) {
    return doc.reviewDurationMs || 0;
  }
  const start = Date.parse(doc.firstOpenedInReviewAt);
  const end = Date.parse(decidedAtIso);
  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    return doc.reviewDurationMs || 0;
  }
  return Math.max(0, end - start);
}

export function approveDocument(
  doc: DocumentResult,
  params: { approverName: string; timestamp?: string },
): DocumentResult {
  const approver = assertValidApprover(params.approverName);
  if (doc.status === 'error' || doc.status === 'pending' || doc.status === 'processing') {
    throw new UnapprovedRowError(
      `Cannot approve "${doc.fileName}" while check status is "${doc.status}".`,
      [doc.fileName],
    );
  }

  const timestamp = params.timestamp || new Date().toISOString();
  const action = doc.edits.length > 0 ? 'corrected' : 'approved';
  const reviewDurationMs = computeReviewDurationMs(doc, timestamp);

  const approval: ApprovalRecord = {
    approverName: approver,
    timestamp,
    action,
    edits: [...doc.edits],
  };

  return {
    ...doc,
    approvalStatus: action,
    approval,
    approvedBy: approver,
    approvedAt: timestamp,
    reviewDurationMs,
  };
}

export function rejectDocument(
  doc: DocumentResult,
  params: { approverName: string; reason: string; timestamp?: string },
): DocumentResult {
  const approver = assertValidApprover(params.approverName);
  const reason = (params.reason || '').trim();
  if (!reason) {
    throw new MissingRejectionReasonError();
  }

  const timestamp = params.timestamp || new Date().toISOString();
  const reviewDurationMs = computeReviewDurationMs(doc, timestamp);

  const approval: ApprovalRecord = {
    approverName: approver,
    timestamp,
    action: 'rejected',
    reason,
    edits: [...doc.edits],
  };

  return {
    ...doc,
    approvalStatus: 'rejected',
    approval,
    approvedBy: approver,
    approvedAt: timestamp,
    reviewDurationMs,
  };
}

export function approveAllPassedChecks(
  documents: DocumentResult[],
  params: { approverName: string; timestamp?: string },
): {
  documents: DocumentResult[];
  approvedDocsCount: number;
  approvedRowsCount: number;
  newlyApprovedDocs: DocumentResult[];
} {
  const approver = assertValidApprover(params.approverName);
  const timestamp = params.timestamp || new Date().toISOString();

  let approvedDocsCount = 0;
  let approvedRowsCount = 0;
  const newlyApprovedDocs: DocumentResult[] = [];

  const nextDocs = documents.map((doc) => {
    if (doc.status === 'checks_passed' && doc.approvalStatus === 'pending_approval') {
      const updated = approveDocument(doc, { approverName: approver, timestamp });
      approvedDocsCount += 1;
      approvedRowsCount += getDocumentRowCount(updated);
      newlyApprovedDocs.push(updated);
      return updated;
    }
    return doc;
  });

  return {
    documents: nextDocs,
    approvedDocsCount,
    approvedRowsCount,
    newlyApprovedDocs,
  };
}

export function isApprovedForRegister(doc: DocumentResult): boolean {
  if (doc.approvalStatus !== 'approved' && doc.approvalStatus !== 'corrected') {
    return false;
  }
  const rec = doc.approval;
  if (!rec) return false;
  if (rec.action !== 'approved' && rec.action !== 'corrected') return false;
  if (!rec.approverName.trim() || !rec.timestamp.trim()) return false;
  return true;
}

export function assertAllApprovedForRegister(documents: DocumentResult[]): void {
  const unapproved = documents.filter((d) => !isApprovedForRegister(d));
  if (unapproved.length > 0) {
    const names = unapproved.map((d) => `${d.fileName} (${d.approvalStatus})`);
    throw new UnapprovedRowError(
      `Refusing to write unapproved rows to register: ${names.join(', ')}. Every row must be approved or corrected by a person first.`,
      unapproved.map((d) => d.fileName),
    );
  }
}

export function partitionRegisterDocuments(documents: DocumentResult[]): {
  approved: DocumentResult[];
  pendingCount: number;
  pendingRowsCount: number;
  rejectedCount: number;
  rejectedRowsCount: number;
  errorCount: number;
  errorRowsCount: number;
} {
  const approved: DocumentResult[] = [];
  let pendingCount = 0;
  let pendingRowsCount = 0;
  let rejectedCount = 0;
  let rejectedRowsCount = 0;
  let errorCount = 0;
  let errorRowsCount = 0;

  for (const doc of documents) {
    if (doc.status === 'error') {
      errorCount += 1;
      errorRowsCount += getDocumentRowCount(doc);
    } else if (isApprovedForRegister(doc)) {
      approved.push(doc);
    } else if (doc.approvalStatus === 'rejected') {
      rejectedCount += 1;
      rejectedRowsCount += getDocumentRowCount(doc);
    } else {
      pendingCount += 1;
      pendingRowsCount += getDocumentRowCount(doc);
    }
  }

  return {
    approved,
    pendingCount,
    pendingRowsCount,
    rejectedCount,
    rejectedRowsCount,
    errorCount,
    errorRowsCount,
  };
}
