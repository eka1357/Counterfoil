import React from 'react';
import { Download, Clock, AlertTriangle, Check, Trash2 } from 'lucide-react';
import {
  aggregateWeeklySavings,
  formatWeekOfLabel,
  formatWeekRangeShort,
  formatWeeklySavingsCsv,
} from '../core/ownerStats';
import { getShippedBaselineNote, getShippedDefaultBaseline } from '../core/settings';
import type { OwnerReviewEvent } from '../core/types';

interface OwnerScreenProps {
  events: OwnerReviewEvent[];
  baselineMinutesPerPo: number | null;
  onOpenSettings: () => void;
  onClearHistory: () => Promise<void>;
}

export const OwnerScreen: React.FC<OwnerScreenProps> = ({
  events,
  baselineMinutesPerPo,
  onOpenSettings,
  onClearHistory,
}) => {
  const rows = aggregateWeeklySavings(events, baselineMinutesPerPo);

  const handleExportCsv = () => {
    const csv = formatWeeklySavingsCsv(rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'weekly_savings.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const totalPosApproved = rows.reduce((s, r) => s + r.posApproved, 0);
  const totalReviewMinutes = rows.reduce((s, r) => s + r.totalReviewMinutes, 0);
  const totalHoursSaved =
    baselineMinutesPerPo && baselineMinutesPerPo > 0
      ? rows.reduce((s, r) => s + (r.hoursSaved ?? 0), 0)
      : null;
  const shippedBaseline = getShippedDefaultBaseline();
  const shippedNote = getShippedBaselineNote();

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <section className="bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[18px] font-semibold text-[var(--ink)]">
            Owner: Weekly Time Saved
          </h1>
          <p className="text-[13px] text-[var(--ink-muted)] mt-0.5">
            How many hours your team saved each week, based on your measured manual typing time
            minus time spent checking POs here.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {events.length > 0 && (
            <button
              type="button"
              onClick={() => void onClearHistory()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium border border-[var(--rule)] rounded-[4px] bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--error)]"
            >
              <Trash2 className="w-4 h-4" />
              <span>Clear history</span>
            </button>
          )}
          <button
            type="button"
            disabled={rows.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium bg-[var(--accent)] text-white rounded-[4px] hover:bg-[#173B5C] disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>
        </div>
      </section>

      {(!baselineMinutesPerPo || baselineMinutesPerPo <= 0) ? (
        <div className="bg-[var(--review-bg)] border border-[#E8D5A7] rounded-[4px] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[13px] text-[#6E4911]">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              <strong>Needs baseline, not calculated.</strong> Measure how many minutes one PO takes
              to type by hand and enter it once in Settings to see hours saved.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="px-3 py-1 bg-[var(--surface)] border border-[#D4B872] rounded-[4px] font-medium text-[var(--ink)]"
          >
            Set baseline in Settings
          </button>
        </div>
      ) : (
        <div className="bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] px-4 py-2.5 flex flex-wrap items-start justify-between gap-3 text-[13px]">
          <div>
            <span className="text-[var(--ink-muted)]">
              Measured manual typing baseline:{' '}
              <strong className="text-[var(--ink)] font-mono-tabular">
                {baselineMinutesPerPo}
              </strong>{' '}
              min per PO (read-only)
            </span>
            {shippedNote && (
              <p className="text-[12px] text-[var(--ink-muted)] mt-0.5">
                {baselineMinutesPerPo === shippedBaseline
                  ? shippedNote
                  : `Overridden in Settings (default: ${shippedNote})`}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="text-[12px] text-[var(--accent)] hover:underline shrink-0"
          >
            Change in Settings
          </button>
        </div>
      )}

      {/* Totals summary strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] p-4">
          <div className="text-[12px] text-[var(--ink-muted)]">Orders checked &amp; approved</div>
          <div className="text-[24px] font-semibold font-mono-tabular mt-1">{totalPosApproved}</div>
        </div>
        <div className="bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] p-4">
          <div className="text-[12px] text-[var(--ink-muted)]">Time spent reviewing</div>
          <div className="text-[24px] font-semibold mt-1">
            <span className="font-mono-tabular">{totalReviewMinutes.toFixed(2)}</span>{' '}
            <span className="text-[15px] font-normal text-[var(--ink-muted)]">min</span>
          </div>
        </div>
        <div className="bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] p-4">
          <div className="text-[12px] text-[var(--ink-muted)]">Total hours saved</div>
          <div className="text-[24px] font-semibold mt-1">
            {totalHoursSaved !== null ? (
              <span className="text-[var(--ok)] inline-flex items-center gap-1.5">
                <Check className="w-5 h-5" />
                <span>
                  <span className="font-mono-tabular">{totalHoursSaved.toFixed(2)}</span> hrs
                </span>
              </span>
            ) : (
              <span className="text-[14px] text-[var(--review)] font-normal">
                Needs baseline, not calculated
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Weekly ledger table */}
      <section className="bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[var(--rule)] bg-[#F7F6F2] flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[14px] font-semibold">Weekly summary</h2>
          <span className="text-[12px] text-[var(--ink-muted)]">
            Saved hours = (Orders approved × manual typing time − review time) ÷ 60
          </span>
        </div>

        {rows.length === 0 ? (
          <div className="p-8 text-center text-[13px] text-[var(--ink-muted)]">
            <Clock className="w-7 h-7 mx-auto mb-2 text-[var(--ink-muted)]" />
            No approved orders yet. Once your team approves POs in Review, weekly savings appear
            here.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead className="bg-[#F3F2ED] border-b border-[var(--rule)] text-[12px]">
                <tr>
                  <th className="px-3 py-2 font-semibold">Week of</th>
                  <th className="px-3 py-2 font-semibold text-right">Orders approved</th>
                  <th className="px-3 py-2 font-semibold text-right">Approved as-is</th>
                  <th className="px-3 py-2 font-semibold text-right">Corrected</th>
                  <th className="px-3 py-2 font-semibold text-right">Rejected</th>
                  <th className="px-3 py-2 font-semibold text-right">Review time (min)</th>
                  <th className="px-3 py-2 font-semibold text-right">Manual baseline</th>
                  <th className="px-3 py-2 font-semibold text-right">Hours saved</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.weekStart} className="border-b border-[var(--rule)] last:border-b-0">
                    <td className="px-3 py-2">
                      <div className="font-medium text-[var(--ink)]">
                        {formatWeekOfLabel(r.weekStart)}
                      </div>
                      <div className="text-[11px] text-[var(--ink-muted)]">
                        {formatWeekRangeShort(r.weekStart)}
                      </div>
                    </td>
                    <td className="px-3 py-2 font-mono-tabular text-right">{r.posApproved}</td>
                    <td className="px-3 py-2 font-mono-tabular text-right text-[var(--ok)]">
                      {r.rowsApproved}
                    </td>
                    <td className="px-3 py-2 font-mono-tabular text-right text-[var(--accent)]">
                      {r.rowsCorrected}
                    </td>
                    <td className="px-3 py-2 font-mono-tabular text-right text-[var(--error)]">
                      {r.rowsRejected}
                    </td>
                    <td className="px-3 py-2 font-mono-tabular text-right">
                      {r.totalReviewMinutes.toFixed(2)}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {r.baselineMinutesPerPo !== null ? (
                        <>
                          <span className="font-mono-tabular">
                            {r.baselineMinutesPerPo.toFixed(1)}
                          </span>{' '}
                          <span className="text-[11px] text-[var(--ink-muted)]">min/PO</span>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold">
                      {r.hoursSaved !== null ? (
                        <span className="text-[var(--ok)]">
                          <span className="font-mono-tabular">{r.hoursSaved.toFixed(2)}</span> hrs
                        </span>
                      ) : (
                        <span className="text-[var(--review)] font-normal">
                          Needs baseline, not calculated
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
