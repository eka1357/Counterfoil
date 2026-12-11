import { del, get, keys, set } from 'idb-keyval';
import type { DocumentResult, OwnerReviewEvent, WeeklySavingsRow } from './types';
import { getDocumentRowCount } from './approval';

const OWNER_EVENT_PREFIX = 'cf:owner:';
const memoryEvents = new Map<string, OwnerReviewEvent>();

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

export function toOwnerReviewEvent(doc: DocumentResult): OwnerReviewEvent | null {
  if (!doc.approval) return null;
  return {
    id: `${doc.sha256 || doc.id}:${doc.approval.timestamp}`,
    docId: doc.id,
    fileName: doc.fileName,
    sha256: doc.sha256,
    poNumber: doc.groundedHeader.po_number?.sourceText || '—',
    buyerName: doc.groundedHeader.buyer_name?.sourceText || '—',
    rowCount: getDocumentRowCount(doc),
    action: doc.approval.action,
    approverName: doc.approval.approverName,
    approvedAt: doc.approval.timestamp,
    reviewDurationMs: doc.reviewDurationMs,
  };
}

export async function recordOwnerReviewEvent(event: OwnerReviewEvent): Promise<void> {
  const key = `${OWNER_EVENT_PREFIX}${event.id}`;
  memoryEvents.set(key, event);
  if (!hasIndexedDb()) return;
  try {
    await set(key, event);
  } catch {
    // Ignore storage quota errors
  }
}

export async function loadOwnerReviewEvents(): Promise<OwnerReviewEvent[]> {
  if (!hasIndexedDb()) {
    return Array.from(memoryEvents.values());
  }
  try {
    const allKeys = await keys();
    const ourKeys = allKeys.filter(
      (k): k is string => typeof k === 'string' && k.startsWith(OWNER_EVENT_PREFIX),
    );
    const items = await Promise.all(ourKeys.map((k) => get<OwnerReviewEvent>(k)));
    return items.filter((item): item is OwnerReviewEvent => Boolean(item));
  } catch {
    return Array.from(memoryEvents.values());
  }
}

export async function clearOwnerReviewEvents(): Promise<number> {
  const memCount = memoryEvents.size;
  memoryEvents.clear();
  if (!hasIndexedDb()) return memCount;
  try {
    const allKeys = await keys();
    const ourKeys = allKeys.filter(
      (k): k is string => typeof k === 'string' && k.startsWith(OWNER_EVENT_PREFIX),
    );
    await Promise.all(ourKeys.map((k) => del(k)));
    return ourKeys.length;
  } catch {
    return memCount;
  }
}

/**
 * Returns the ISO week Monday start date (YYYY-MM-DD) in UTC for a given ISO timestamp or Date.
 */
export function getIsoWeekStartMonday(dateInput: string | Date): string {
  const raw = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(raw.getTime())) {
    throw new Error(`Invalid date for ISO week calculation: "${String(dateInput)}"`);
  }
  const d = new Date(Date.UTC(raw.getUTCFullYear(), raw.getUTCMonth(), raw.getUTCDate()));
  const day = d.getUTCDay(); // 0=Sun, 1=Mon ... 6=Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diffToMonday);
  return d.toISOString().slice(0, 10);
}

export function formatWeekLabel(mondayYmd: string): string {
  const d = new Date(`${mondayYmd}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return mondayYmd;
  const end = new Date(d.getTime());
  end.setUTCDate(end.getUTCDate() + 6);
  return `${mondayYmd} to ${end.toISOString().slice(0, 10)}`;
}

export function formatWeekOfLabel(mondayYmd: string): string {
  const d = new Date(`${mondayYmd}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return `Week of ${mondayYmd}`;
  const formatted = d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return `Week of ${formatted}`;
}

export function formatWeekRangeShort(mondayYmd: string): string {
  const start = new Date(`${mondayYmd}T00:00:00Z`);
  if (Number.isNaN(start.getTime())) return mondayYmd;
  const end = new Date(start.getTime());
  end.setUTCDate(end.getUTCDate() + 6);
  const fmt = (dt: Date) =>
    dt.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
  return `${fmt(start)} – ${fmt(end)}`;
}

export function aggregateWeeklySavings(
  events: OwnerReviewEvent[],
  baselineMinutesPerPo: number | null,
): WeeklySavingsRow[] {
  const validBaseline =
    typeof baselineMinutesPerPo === 'number' &&
    Number.isFinite(baselineMinutesPerPo) &&
    baselineMinutesPerPo > 0
      ? baselineMinutesPerPo
      : null;

  const byWeek = new Map<
    string,
    {
      posApproved: number;
      rowsApproved: number;
      rowsCorrected: number;
      rowsRejected: number;
      totalReviewMs: number;
    }
  >();

  for (const ev of events) {
    const weekStart = getIsoWeekStartMonday(ev.approvedAt);
    const acc = byWeek.get(weekStart) || {
      posApproved: 0,
      rowsApproved: 0,
      rowsCorrected: 0,
      rowsRejected: 0,
      totalReviewMs: 0,
    };

    if (ev.action === 'approved') {
      acc.posApproved += 1;
      acc.rowsApproved += ev.rowCount;
    } else if (ev.action === 'corrected') {
      acc.posApproved += 1;
      acc.rowsCorrected += ev.rowCount;
    } else if (ev.action === 'rejected') {
      acc.rowsRejected += ev.rowCount;
    }

    acc.totalReviewMs += Math.max(0, ev.reviewDurationMs || 0);
    byWeek.set(weekStart, acc);
  }

  return Array.from(byWeek.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([weekStart, acc]) => {
      const rawReviewMinutes = acc.totalReviewMs / 60000;
      const totalReviewMinutes = Number(rawReviewMinutes.toFixed(2));
      const hoursSaved =
        validBaseline !== null
          ? Number(((acc.posApproved * validBaseline - rawReviewMinutes) / 60).toFixed(2))
          : null;

      return {
        weekStart,
        weekLabel: formatWeekLabel(weekStart),
        posApproved: acc.posApproved,
        rowsApproved: acc.rowsApproved,
        rowsCorrected: acc.rowsCorrected,
        rowsRejected: acc.rowsRejected,
        totalReviewMinutes,
        baselineMinutesPerPo: validBaseline,
        hoursSaved,
        hoursSavedDisplay:
          hoursSaved !== null ? `${hoursSaved.toFixed(2)} hrs` : 'Needs baseline, not calculated',
      };
    });
}

function escapeCsvCell(val: string | number): string {
  const s = String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function formatWeeklySavingsCsv(rows: WeeklySavingsRow[]): string {
  const header = [
    'ISO Week Start (Monday)',
    'Week Range',
    'POs Approved',
    'Rows Approved',
    'Rows Corrected',
    'Rows Rejected',
    'Total Review Time (min)',
    'Manual Baseline (min/PO)',
    'Hours Saved',
  ];

  const lines = [header.map(escapeCsvCell).join(',')];
  for (const r of rows) {
    lines.push(
      [
        r.weekStart,
        r.weekLabel,
        r.posApproved,
        r.rowsApproved,
        r.rowsCorrected,
        r.rowsRejected,
        r.totalReviewMinutes.toFixed(2),
        r.baselineMinutesPerPo !== null ? r.baselineMinutesPerPo.toFixed(2) : 'Unset',
        r.hoursSaved !== null ? r.hoursSaved.toFixed(2) : 'Needs baseline, not calculated',
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  return lines.join('\n') + '\n';
}
