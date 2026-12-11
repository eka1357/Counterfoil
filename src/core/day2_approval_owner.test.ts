import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import {
  MissingApproverError,
  MissingRejectionReasonError,
  UnapprovedRowError,
  accumulateActiveReviewMs,
  approveAllPassedChecks,
  approveDocument,
  markFirstOpenedInReview,
  partitionRegisterDocuments,
  rejectDocument,
} from './approval';
import {
  aggregateWeeklySavings,
  clearOwnerReviewEvents,
  formatWeekOfLabel,
  formatWeekRangeShort,
  formatWeeklySavingsCsv,
  getIsoWeekStartMonday,
  loadOwnerReviewEvents,
  recordOwnerReviewEvent,
  toOwnerReviewEvent,
} from './ownerStats';
import { applyFieldEditAndRecheck, processSinglePo } from './pipeline';
import type { ExtractionProvider } from './providers/types';
import { appendToRegisterWorkbook, buildAuditLog, buildRegisterPreviewRows } from './register';
import { generateSampleFixtures, getSampleBaselineLookup } from './samples';
import { SAVED_EVAL_SNAPSHOTS } from './savedEval';
import type { OwnerReviewEvent } from './types';

function makeOracleForSample(sampleIdx: number): ExtractionProvider {
  const samples = generateSampleFixtures();
  const gt = samples[sampleIdx].groundTruth;
  return {
    mode: 'cloud',
    model: 'mock-day2',
    async extract() {
      const notFound: string[] = [];
      if (!gt.header.ship_date) notFound.push('ship_date');
      if (!gt.header.buyer_gstin) notFound.push('buyer_gstin');
      if (!gt.header.port_of_discharge) notFound.push('port_of_discharge');
      return {
        header: Object.fromEntries(
          Object.entries(gt.header)
            .filter(([, v]) => Boolean(v))
            .map(([k, v]) => [k, { source_text: v }]),
        ),
        lines: gt.lines.map((l) =>
          Object.fromEntries(Object.entries(l).map(([k, v]) => [k, { source_text: v }])),
        ),
        not_found: notFound,
      };
    },
  };
}

describe('Day-2 approval gate & register enforcement', () => {
  it('starts every extracted row as pending_approval and rejects writing unapproved or rejected rows', async () => {
    const samples = generateSampleFixtures();
    const cleanSample = samples[2]; // HL-2703 (checks_passed)
    const doc = await processSinglePo({
      id: 'd-clean',
      fileName: cleanSample.groundTruth.fileName,
      pdfBytes: cleanSample.pdfBytes,
      provider: makeOracleForSample(2),
      registerLookup: getSampleBaselineLookup(),
      bypassCache: true,
    });

    expect(doc.status).toBe('checks_passed');
    expect(doc.approvalStatus).toBe('pending_approval');
    expect(doc.approval).toBeUndefined();

    // Register must refuse unapproved rows with typed UnapprovedRowError
    await expect(
      appendToRegisterWorkbook({ documents: [doc] }),
    ).rejects.toBeInstanceOf(UnapprovedRowError);

    // Rejected rows are also refused by register.ts
    const rejected = rejectDocument(doc, {
      approverName: 'Asha Rao',
      reason: 'Superseded PO',
    });
    expect(rejected.approvalStatus).toBe('rejected');
    await expect(
      appendToRegisterWorkbook({ documents: [rejected] }),
    ).rejects.toBeInstanceOf(UnapprovedRowError);
  });

  it('requires approver name and rejection reason', async () => {
    const samples = generateSampleFixtures();
    const doc = await processSinglePo({
      id: 'd-1',
      fileName: samples[2].groundTruth.fileName,
      pdfBytes: samples[2].pdfBytes,
      provider: makeOracleForSample(2),
      bypassCache: true,
    });

    expect(() => approveDocument(doc, { approverName: '   ' })).toThrow(MissingApproverError);
    expect(() =>
      rejectDocument(doc, { approverName: '', reason: 'Wrong buyer' }),
    ).toThrow(MissingApproverError);
    expect(() =>
      rejectDocument(doc, { approverName: 'Asha Rao', reason: '   ' }),
    ).toThrow(MissingRejectionReasonError);
    expect(() =>
      approveAllPassedChecks([doc], { approverName: '' }),
    ).toThrow(MissingApproverError);
  });

  it('bulk-approves only checks_passed POs, records approver, and reports pending counts', async () => {
    const samples = generateSampleFixtures();
    const lookup = getSampleBaselineLookup();

    // sample[2] (1 line, checks_passed), sample[6] (3 lines, checks_passed), sample[21] (3 lines, needs_review)
    const d1 = await processSinglePo({
      id: 'b-1',
      fileName: samples[2].groundTruth.fileName,
      pdfBytes: samples[2].pdfBytes,
      provider: makeOracleForSample(2),
      registerLookup: lookup,
      bypassCache: true,
    });
    const d2 = await processSinglePo({
      id: 'b-2',
      fileName: samples[6].groundTruth.fileName,
      pdfBytes: samples[6].pdfBytes,
      provider: makeOracleForSample(6),
      registerLookup: lookup,
      bypassCache: true,
    });
    const d3 = await processSinglePo({
      id: 'b-3',
      fileName: samples[21].groundTruth.fileName,
      pdfBytes: samples[21].pdfBytes,
      provider: makeOracleForSample(21),
      registerLookup: lookup,
      bypassCache: true,
    });

    expect(d1.status).toBe('checks_passed');
    expect(d2.status).toBe('checks_passed');
    expect(d3.status).toBe('needs_review');

    const bulk = approveAllPassedChecks([d1, d2, d3], {
      approverName: 'Vikram Menon',
      timestamp: '2026-12-11T05:00:00Z',
    });

    expect(bulk.approvedDocsCount).toBe(2);
    expect(bulk.approvedRowsCount).toBe(4); // 1 + 3 lines
    expect(bulk.documents[0].approval?.approverName).toBe('Vikram Menon');
    expect(bulk.documents[1].approval?.action).toBe('approved');
    expect(bulk.documents[2].approvalStatus).toBe('pending_approval');

    const part = partitionRegisterDocuments(bulk.documents);
    expect(part.approved).toHaveLength(2);
    expect(part.pendingCount).toBe(1);
    expect(part.pendingRowsCount).toBe(3);

    const xlsxBytes = await appendToRegisterWorkbook({
      documents: part.approved,
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsxBytes.buffer as ArrayBuffer);
    expect(wb.worksheets[0].rowCount).toBe(5); // 1 header + 4 approved rows
    expect(wb.getWorksheet('Weekly savings')).toBeDefined();
  });

  it('logs field edits (old -> new), invalidates prior approval on edit, and records action corrected', async () => {
    const samples = generateSampleFixtures();
    const doc = await processSinglePo({
      id: 'e-1',
      fileName: samples[2].groundTruth.fileName,
      pdfBytes: samples[2].pdfBytes,
      provider: makeOracleForSample(2),
      bypassCache: true,
    });

    const opened = markFirstOpenedInReview(doc, '2026-12-11T05:00:00Z');
    const edited = applyFieldEditAndRecheck(opened, {
      scope: 'header',
      fieldId: 'payment_terms',
      newValue: 'Net 60 Days',
    });

    expect(edited.edits).toHaveLength(1);
    expect(edited.edits[0].from).toBe('Net 45 Days');
    expect(edited.edits[0].to).toBe('Net 60 Days');
    expect(edited.approvalStatus).toBe('pending_approval');

    const corrected = approveDocument(edited, {
      approverName: 'Asha Rao',
      timestamp: '2026-12-11T05:01:30Z',
    });

    expect(corrected.approvalStatus).toBe('corrected');
    expect(corrected.approval?.action).toBe('corrected');
    expect(corrected.approval?.edits).toEqual(edited.edits);
    expect(corrected.reviewDurationMs).toBe(90000);

    const audit = buildAuditLog([corrected], 'Order_Register.xlsx');
    expect(audit.documents[0].reviewDurationMs).toBe(90000);
    expect(audit.documents[0].approval?.edits[0].to).toBe('Net 60 Days');

    // Active review timer overrides wall-clock span when tracked, and stops accumulating after approval
    const tracked = accumulateActiveReviewMs(
      accumulateActiveReviewMs(opened, 12000),
      8000,
    );
    const approvedTracked = approveDocument(tracked, {
      approverName: 'Asha Rao',
      timestamp: '2026-12-11T09:00:00Z',
    });
    expect(approvedTracked.reviewDurationMs).toBe(20000);
    const afterApproval = accumulateActiveReviewMs(approvedTracked, 5000);
    expect(afterApproval.activeReviewMs).toBe(20000);
  });

  it('marks error rows as Needs manual entry, blocks approval, and excludes them from bulk approval and pending counts', async () => {
    const blankDoc = new jsPDF();
    const blankBytes = new Uint8Array(blankDoc.output('arraybuffer'));
    const errorDoc = await processSinglePo({
      id: 'err-1',
      fileName: 'scanned.pdf',
      pdfBytes: blankBytes,
      provider: makeOracleForSample(2),
      bypassCache: true,
    });

    expect(errorDoc.status).toBe('error');
    expect(() => approveDocument(errorDoc, { approverName: 'Asha Rao' })).toThrow(
      UnapprovedRowError,
    );

    const bulk = approveAllPassedChecks([errorDoc], { approverName: 'Asha Rao' });
    expect(bulk.approvedDocsCount).toBe(0);
    expect(bulk.documents[0].approvalStatus).toBe('pending_approval');

    const part = partitionRegisterDocuments([errorDoc]);
    expect(part.approved).toHaveLength(0);
    expect(part.pendingCount).toBe(0);
    expect(part.errorCount).toBe(1);
    expect(part.errorRowsCount).toBe(1);

    const preview = buildRegisterPreviewRows([errorDoc]);
    expect(preview[0].checkLabel).toBe('Needs manual entry');
    expect(preview[0].approvalLabel).toBe('Not approvable');
  });
});

describe('Day-2 weekly owner hours saved maths & persistence', () => {
  it('handles ISO week Monday boundaries, empty baseline, and positive baseline maths', async () => {
    // ISO week boundary checks (Monday start)
    expect(getIsoWeekStartMonday('2026-12-06T23:59:59Z')).toBe('2026-11-30'); // Sunday -> previous Mon
    expect(getIsoWeekStartMonday('2026-12-07T00:00:01Z')).toBe('2026-12-07'); // Monday -> same Mon
    expect(getIsoWeekStartMonday('2026-01-01T10:00:00Z')).toBe('2025-12-29'); // Year boundary

    const events: OwnerReviewEvent[] = [
      {
        id: '1',
        docId: 'd1',
        fileName: 'a.pdf',
        sha256: 'aaa',
        poNumber: 'PO-1',
        buyerName: 'Buyer A',
        rowCount: 3,
        action: 'approved',
        approverName: 'Asha',
        approvedAt: '2026-12-06T23:50:00Z', // Week 2026-11-30
        reviewDurationMs: 60_000, // 1 min
      },
      {
        id: '2',
        docId: 'd2',
        fileName: 'b.pdf',
        sha256: 'bbb',
        poNumber: 'PO-2',
        buyerName: 'Buyer B',
        rowCount: 2,
        action: 'approved',
        approverName: 'Asha',
        approvedAt: '2026-12-07T08:00:00Z', // Week 2026-12-07
        reviewDurationMs: 120_000, // 2 min
      },
      {
        id: '3',
        docId: 'd3',
        fileName: 'c.pdf',
        sha256: 'ccc',
        poNumber: 'PO-3',
        buyerName: 'Buyer B',
        rowCount: 4,
        action: 'corrected',
        approverName: 'Asha',
        approvedAt: '2026-12-08T09:00:00Z', // Week 2026-12-07
        reviewDurationMs: 180_000, // 3 min
      },
      {
        id: '4',
        docId: 'd4',
        fileName: 'd.pdf',
        sha256: 'ddd',
        poNumber: 'PO-4',
        buyerName: 'Buyer C',
        rowCount: 1,
        action: 'rejected',
        approverName: 'Asha',
        approvedAt: '2026-12-09T10:00:00Z', // Week 2026-12-07
        reviewDurationMs: 60_000, // 1 min
      },
    ];

    // Empty baseline -> never invent a number
    const noBaseline = aggregateWeeklySavings(events, null);
    expect(noBaseline).toHaveLength(2);
    expect(noBaseline[0].weekStart).toBe('2026-12-07');
    expect(noBaseline[0].hoursSaved).toBeNull();
    expect(noBaseline[0].hoursSavedDisplay).toBe('Needs baseline, not calculated');

    // Baseline = 6 min/PO
    // Week 2026-12-07: posApproved = 2 (approved + corrected), rowsApproved = 2, rowsCorrected = 4, rowsRejected = 1
    // totalReviewMinutes = (2 + 3 + 1) = 6 min; hoursSaved = (2 * 6 - 6) / 60 = 0.10 hrs
    const withBaseline = aggregateWeeklySavings(events, 6);
    expect(withBaseline[0].posApproved).toBe(2);
    expect(withBaseline[0].rowsApproved).toBe(2);
    expect(withBaseline[0].rowsCorrected).toBe(4);
    expect(withBaseline[0].rowsRejected).toBe(1);
    expect(withBaseline[0].totalReviewMinutes).toBe(6);
    expect(withBaseline[0].hoursSaved).toBe(0.1);
    expect(withBaseline[0].hoursSavedDisplay).toBe('0.10 hrs');

    const csv = formatWeeklySavingsCsv(noBaseline);
    expect(csv).toContain('Needs baseline, not calculated');
    expect(csv).toContain('2026-12-07');

    // Persistence round-trip + Weekly savings sheet in Excel
    await clearOwnerReviewEvents();
    await recordOwnerReviewEvent(events[1]);
    const loaded = await loadOwnerReviewEvents();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].poNumber).toBe('PO-2');

    // Also test toOwnerReviewEvent from an approved DocumentResult
    const samples = generateSampleFixtures();
    const doc = await processSinglePo({
      id: 'owner-1',
      fileName: samples[2].groundTruth.fileName,
      pdfBytes: samples[2].pdfBytes,
      provider: makeOracleForSample(2),
      bypassCache: true,
    });
    const approved = approveDocument(
      markFirstOpenedInReview(doc, '2026-12-11T05:00:00Z'),
      { approverName: 'Asha', timestamp: '2026-12-11T05:00:30Z' },
    );
    const ev = toOwnerReviewEvent(approved);
    expect(ev?.reviewDurationMs).toBe(30000);

    const wbBytes = await appendToRegisterWorkbook({
      documents: [approved],
      weeklySavings: withBaseline,
      baselineMinutesPerPo: 6,
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(wbBytes.buffer as ArrayBuffer);
    const ws = wb.getWorksheet('Weekly savings');
    expect(ws).toBeDefined();
    expect(ws?.rowCount).toBe(3); // 1 header + 2 weeks
    expect(ws?.getRow(2).getCell(9).value).toBe('0.10 hrs');

    expect(formatWeekOfLabel('2026-12-07')).toBe('Week of 7 Dec 2026');
    expect(formatWeekRangeShort('2026-12-07')).toContain('7 Dec');

    const cloudMain = SAVED_EVAL_SNAPSHOTS.find((s) => s.id === 'cloud-main');
    const cloudHoldout = SAVED_EVAL_SNAPSHOTS.find((s) => s.id === 'cloud-holdout');
    const localMain = SAVED_EVAL_SNAPSHOTS.find((s) => s.id === 'local-main');
    expect(cloudMain?.report.totalDocs).toBe(30);
    expect(cloudMain?.report.falsePasses).toBe(0);
    expect(cloudHoldout?.report.totalDocs).toBe(10);
    expect(cloudHoldout?.report.plantedMistakesCaught).toBe(3);
    expect(localMain?.report.totalDocs).toBe(30);
    expect(localMain?.report.falsePasses).toBe(0);
  });
});
