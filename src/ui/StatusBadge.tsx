import React from 'react';
import { Check, AlertTriangle, XCircle, Loader2, Clock } from 'lucide-react';
import type { ApprovalStatus, CheckStatus } from '../core/types';

interface StatusBadgeProps {
  status: CheckStatus;
  compact?: boolean;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, compact }) => {
  const pad = compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-0.5 text-[12px]';

  if (status === 'checks_passed') {
    return (
      <span
        className={`inline-flex items-center gap-1 font-medium rounded-[4px] bg-[var(--ok-bg)] text-[var(--ok)] border border-[#BFE0CD] ${pad}`}
      >
        <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Checks passed</span>
      </span>
    );
  }

  if (status === 'needs_review') {
    return (
      <span
        className={`inline-flex items-center gap-1 font-medium rounded-[4px] bg-[var(--review-bg)] text-[var(--review)] border border-[#E8D5A7] ${pad}`}
      >
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Needs review</span>
      </span>
    );
  }

  if (status === 'error') {
    return (
      <span
        className={`inline-flex items-center gap-1 font-medium rounded-[4px] bg-[var(--error-bg)] text-[var(--error)] border border-[#F2C6C3] ${pad}`}
      >
        <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Needs manual entry</span>
      </span>
    );
  }

  if (status === 'processing') {
    return (
      <span
        className={`inline-flex items-center gap-1 font-medium rounded-[4px] bg-[#F2F6FA] text-[var(--accent)] border border-[#C9D8E8] ${pad}`}
      >
        <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" aria-hidden="true" />
        <span>Processing</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1 font-medium rounded-[4px] bg-[var(--paper)] text-[var(--ink-muted)] border border-[var(--rule)] ${pad}`}
    >
      <span>Pending</span>
    </span>
  );
};

export const ApprovalBadge: React.FC<{
  approvalStatus: ApprovalStatus;
  docStatus?: CheckStatus;
  compact?: boolean;
}> = ({ approvalStatus, docStatus, compact }) => {
  const pad = compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-0.5 text-[12px]';

  if (docStatus === 'error') {
    return (
      <span
        className={`inline-flex items-center gap-1 font-medium rounded-[4px] bg-[#F3F2ED] text-[var(--ink-muted)] border border-[var(--rule)] ${pad}`}
      >
        <span>Not approvable</span>
      </span>
    );
  }

  if (approvalStatus === 'approved' || approvalStatus === 'corrected') {
    return (
      <span
        className={`inline-flex items-center gap-1 font-medium rounded-[4px] bg-[var(--ok-bg)] text-[var(--ok)] border border-[#BFE0CD] ${pad}`}
      >
        <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{approvalStatus === 'corrected' ? 'Corrected & approved' : 'Approved'}</span>
      </span>
    );
  }

  if (approvalStatus === 'rejected') {
    return (
      <span
        className={`inline-flex items-center gap-1 font-medium rounded-[4px] bg-[var(--error-bg)] text-[var(--error)] border border-[#F2C6C3] ${pad}`}
      >
        <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Rejected</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1 font-medium rounded-[4px] bg-[var(--review-bg)] text-[var(--review)] border border-[#E8D5A7] ${pad}`}
    >
      <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>Pending approval</span>
    </span>
  );
};
