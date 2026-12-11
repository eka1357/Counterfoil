import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import { findBuyerProfile } from '../config';
import { approveDocument } from './approval';
import {
  checkDateAmbiguous,
  checkDuplicatePo,
  checkGstinFormat,
  checkLineMath,
  checkNotOnPage,
  checkPoTotal,
  checkPriceJump,
  checkRequiredFields,
  checkShipAfterPo,
  checkUnitDzPcs,
  checkUnknownBuyer,
  groupCheckNotes,
} from './checks';
import { clearExtractionCache } from './cache';
import { runEvalSuite } from './eval';
import {
  convertToRegisterQty,
  formatLocalDateTime,
  formatSavedAsValue,
  parseLocaleDate,
  parseLocaleNumber,
} from './parse';
import { applyFieldEditAndRecheck, processSinglePo } from './pipeline';
import { RateLimitError, type ExtractionProvider } from './providers/types';
import {
  appendToRegisterWorkbook,
  buildAuditLog,
  buildSampleRegisterXlsx,
  parseExistingRegister,
} from './register';
import { generateSampleFixtures, getSampleBaselineLookup } from './samples';
import type { GroundedField } from './types';

function gf(fieldId: string, sourceText: string, grounded = true): GroundedField {
  return {
    fieldId,
    scope: 'header',
    sourceText,
    grounded,
    boxes: grounded ? [{ page: 1, nx: 0.1, ny: 0.1, nw: 0.1, nh: 0.02 }] : [],
    page: grounded ? 1 : undefined,
  };
}

describe('parse.ts locale parsing', () => {
  it('parses dot and comma numbers', () => {
    expect(parseLocaleNumber('10,200.00', 'dot')).toEqual({ ok: true, value: 10200 });
    expect(parseLocaleNumber('1.234,50', 'comma')).toEqual({ ok: true, value: 1234.5 });
    expect(parseLocaleNumber('$48.50', 'dot')).toEqual({ ok: true, value: 48.5 });
    expect(parseLocaleNumber('abc', 'dot').ok).toBe(false);
  });

  it('parses dates by buyer order and refuses to guess ambiguous unknown-buyer dates', () => {
    const us = findBuyerProfile('Harbor Lane Apparel Inc.');
    const gb = findBuyerProfile('Kestrel & Finch Ltd');

    const usAmbig = parseLocaleDate('03/04/2027', us);
    expect(usAmbig.ok).toBe(true);
    expect(usAmbig.ambiguous).toBe(true);
    expect(usAmbig.iso).toBe('2027-03-04');
    expect(usAmbig.display).toBe('4 Mar 2027');

    const gbAmbig = parseLocaleDate('03/04/2027', gb);
    expect(gbAmbig.ok).toBe(true);
    expect(gbAmbig.ambiguous).toBe(true);
    expect(gbAmbig.iso).toBe('2027-04-03');
    expect(gbAmbig.display).toBe('3 Apr 2027');

    const unknownAmbig = parseLocaleDate('03/04/2027', undefined);
    expect(unknownAmbig.ok).toBe(false);
    expect(unknownAmbig.ambiguous).toBe(true);

    const usClear = parseLocaleDate('02/15/2027', us);
    expect(usClear.ok).toBe(true);
    expect(usClear.ambiguous).toBe(false);
    expect(usClear.iso).toBe('2027-02-15');
  });

  it('converts DZ to PCS', () => {
    expect(convertToRegisterQty(50, 'DZ', 12)).toEqual({
      qtyPcs: 600,
      unit: 'DZ',
      convertedFromDz: true,
    });
    expect(convertToRegisterQty(50, 'PCS', 12)).toEqual({
      qtyPcs: 50,
      unit: 'PCS',
      convertedFromDz: false,
    });
  });

  it('formats Saved-as values and local date-times cleanly', () => {
    const us = findBuyerProfile('Harbor Lane Apparel Inc.');
    const de = findBuyerProfile('Nordwerk Textil GmbH');

    expect(formatSavedAsValue('03/04/2027', 'date', us)).toBe('4 Mar 2027');
    expect(formatSavedAsValue('03/04/2027', 'date', undefined)).toBe('Needs confirmation');
    expect(
      formatSavedAsValue('15.700,00', 'number', de, { currency: 'EUR', includeCurrency: true }),
    ).toBe('EUR 15,700.00');
    expect(formatSavedAsValue('', 'text', us)).toBe('—');
    expect(formatLocalDateTime('2026-12-11T10:30:00Z')).not.toBe('2026-12-11T10:30:00Z');
    expect(formatLocalDateTime(null)).toBe('—');
  });
});

describe('checks.ts plain-English checks', () => {
  it('flags each of the 11 check types cleanly', () => {
    const us = findBuyerProfile('Harbor Lane Apparel Inc.');
    const inBuyer = findBuyerProfile('Saptagiri Retail Pvt Ltd');
    const lookup = getSampleBaselineLookup();

    expect(
      checkNotOnPage({
        groundedHeader: { po_number: gf('po_number', 'PO-999', false) },
        groundedLines: [],
      })[0].message,
    ).toContain('not found on the page');

    expect(
      checkRequiredFields({
        groundedHeader: { po_number: gf('po_number', 'PO-1') },
        groundedLines: [],
      }).length,
    ).toBeGreaterThan(0);

    expect(
      checkUnknownBuyer({
        groundedHeader: { buyer_name: gf('buyer_name', 'Mystery Co') },
        groundedLines: [],
      })[0].id,
    ).toBe('unknown_buyer');

    expect(
      checkLineMath({
        groundedHeader: {},
        groundedLines: [
          {},
          {},
          {
            qty: gf('qty', '120'),
            unit_price: gf('unit_price', '85.00'),
            line_amount: gf('line_amount', '12,000.00'),
          },
        ],
        buyerProfile: us,
      })[0].message,
    ).toBe('Line 3: 120 x 85.00 = 10,200.00 but the PO says 12,000.00');

    expect(
      checkPoTotal({
        groundedHeader: { total_amount: gf('total_amount', '48,800.00') },
        groundedLines: [
          { line_amount: gf('line_amount', '24,000.00') },
          { line_amount: gf('line_amount', '24,300.00') },
        ],
        buyerProfile: us,
      })[0].message,
    ).toBe('Lines add up to 48,300.00 but the PO total says 48,800.00');

    const dzNote = checkUnitDzPcs({
      groundedHeader: {},
      groundedLines: [{ qty: gf('qty', '50'), unit: gf('unit', 'DZ') }],
      buyerProfile: us,
    })[0];
    expect(dzNote.severity).toBe('note');
    expect(dzNote.message).toBe('Converted 50 DZ = 600 PCS');

    const pcsAtDzPrice = checkUnitDzPcs({
      groundedHeader: { buyer_name: gf('buyer_name', 'Harbor Lane Apparel Inc.') },
      groundedLines: [
        {
          style_code: gf('style_code', 'ST-4471'),
          qty: gf('qty', '50'),
          unit: gf('unit', 'PCS'),
          unit_price: gf('unit_price', '78.00'),
        },
      ],
      registerLookup: lookup,
      buyerProfile: us,
    })[0];
    expect(pcsAtDzPrice.id).toBe('unit_dz_pcs');
    expect(pcsAtDzPrice.severity).toBe('warning');

    const dateNote = checkDateAmbiguous({
      groundedHeader: { po_date: gf('po_date', '03/04/2027') },
      groundedLines: [],
      buyerProfile: us,
    })[0];
    expect(dateNote.severity).toBe('note');
    expect(dateNote.message).toBe('Read as 4 Mar 2027 (this buyer writes MM/DD)');

    expect(
      checkShipAfterPo({
        groundedHeader: {
          po_date: gf('po_date', '05/20/2027'),
          ship_date: gf('ship_date', '05/10/2027'),
        },
        groundedLines: [],
        buyerProfile: us,
      })[0].id,
    ).toBe('ship_after_po');

    expect(
      checkDuplicatePo({
        groundedHeader: { po_number: gf('po_number', 'PO-8812') },
        groundedLines: [],
        registerLookup: lookup,
      })[0].message,
    ).toBe('PO PO-8812 is already in your register (row 2)');

    expect(
      checkPriceJump({
        groundedHeader: { buyer_name: gf('buyer_name', 'Kestrel & Finch Ltd') },
        groundedLines: [
          {
            style_code: gf('style_code', 'KF-2041'),
            unit_price: gf('unit_price', '4.10'),
            unit: gf('unit', 'PCS'),
          },
        ],
        registerLookup: lookup,
        buyerProfile: findBuyerProfile('Kestrel & Finch Ltd'),
      })[0].message,
    ).toBe('Unit price 4.10 is 22% above the last order (3.36)');

    expect(
      checkGstinFormat({
        groundedHeader: { buyer_gstin: gf('buyer_gstin', '29AABCS1429B1Z') },
        groundedLines: [],
        buyerProfile: inBuyer,
      })[0].id,
    ).toBe('gstin_format');

    const repeatedDzNotes = checkUnitDzPcs({
      groundedHeader: {},
      groundedLines: [
        { qty: gf('qty', '20'), unit: gf('unit', 'DZ') },
        { qty: gf('qty', '30'), unit: gf('unit', 'DZ') },
      ],
      buyerProfile: us,
    });
    const grouped = groupCheckNotes(repeatedDzNotes);
    expect(grouped).toHaveLength(1);
    expect(grouped[0].title).toBe('2 lines converted from dozens');
    expect(grouped[0].message).toBe('20 DZ = 240 PCS, 30 DZ = 360 PCS');
  });
});

describe('register.ts Excel round-trip + audit log', () => {
  it('builds sample register, reads lookup, appends rows with Status & Why, and creates audit.json', async () => {
    const sampleXlsx = await buildSampleRegisterXlsx();
    const { lookup, existingRowCount } = await parseExistingRegister(sampleXlsx);
    expect(existingRowCount).toBe(4);
    expect(lookup.existingPoNumbers.has('PO-8812')).toBe(true);

    const samples = generateSampleFixtures();
    const s = samples[2]; // clean PCS-only HL-2703
    const gtProvider: ExtractionProvider = {
      mode: 'cloud',
      model: 'mock-gt',
      async extract() {
        return {
          header: Object.fromEntries(
            Object.entries(s.groundTruth.header)
              .filter(([, v]) => Boolean(v))
              .map(([k, v]) => [k, { source_text: v }]),
          ),
          lines: s.groundTruth.lines.map((l) =>
            Object.fromEntries(Object.entries(l).map(([k, v]) => [k, { source_text: v }])),
          ),
          not_found: ['buyer_gstin'],
        };
      },
    };

    const doc = await processSinglePo({
      id: s.groundTruth.id,
      fileName: s.groundTruth.fileName,
      pdfBytes: s.pdfBytes,
      provider: gtProvider,
      registerLookup: lookup,
    });
    expect(doc.status).toBe('checks_passed');
    expect(doc.approvalStatus).toBe('pending_approval');

    const approvedDoc = approveDocument(doc, { approverName: 'Asha Rao' });
    const updatedXlsx = await appendToRegisterWorkbook({
      existingXlsxBytes: sampleXlsx,
      documents: [approvedDoc],
    });

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(updatedXlsx.buffer as ArrayBuffer);
    const sheet = wb.worksheets[0];
    // 1 header + 4 existing + 1 line in HL-2703 = 6 rows
    expect(sheet.rowCount).toBe(6);
    expect(sheet.getRow(6).getCell(1).value).toBe('Checks passed');
    expect(sheet.getRow(6).getCell(2).value).toBe('Approved');
    expect(sheet.getRow(6).getCell(3).value).toBe('Asha Rao');
    expect(wb.getWorksheet('Weekly savings')).toBeDefined();

    const audit = buildAuditLog([approvedDoc], 'OrderRegister.xlsx');
    expect(audit.documents).toHaveLength(1);
    expect(audit.documents[0].sha256).toBe(doc.sha256);
    expect(audit.documents[0].approval?.approverName).toBe('Asha Rao');
  });
});

describe('eval.ts + cache + robustness', () => {
  it('scores 100% accuracy, 9/9 planted mistakes caught, and 0 false passes over 30 fixtures', async () => {
    await clearExtractionCache();
    const samples = generateSampleFixtures();
    const byHeaderSnippet = new Map(
      samples.map((s) => [s.groundTruth.header.po_number, s.groundTruth]),
    );

    const oracleProvider: ExtractionProvider = {
      mode: 'cloud',
      model: 'oracle-test',
      async extract({ documentText }) {
        for (const [poNum, gt] of byHeaderSnippet.entries()) {
          if (documentText.includes(poNum) && documentText.includes(gt.header.buyer_name)) {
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
          }
        }
        throw new Error('Oracle could not match sample');
      },
    };

    const report = await runEvalSuite({ provider: oracleProvider, bypassCache: true });
    expect(report.totalDocs).toBe(30);
    expect(report.fieldAccuracyPct).toBe(100);
    expect(report.lineAccuracyPct).toBe(100);
    expect(report.plantedMistakesTotal).toBe(9);
    expect(report.plantedMistakesCaught).toBe(9);
    expect(report.plantedMistakesMissed).toBe(0);
    expect(report.falsePasses).toBe(0);

    // Harbor Lane HL-2701 gets informational notes (date_ambiguous + unit_dz_pcs) and passes checks
    const hl2701 = report.outcomes.find((o) => o.fileName === 'HL-2701_HarborLane.pdf');
    expect(hl2701?.flags).toContain('date_ambiguous');
    expect(hl2701?.flags).toContain('unit_dz_pcs');
    expect(hl2701?.status).toBe('checks_passed');

    // HL-2795 prints PCS at the 12x per-dozen price and triggers blocking unit_dz_pcs warning
    const hl2795 = report.outcomes.find((o) => o.fileName === 'HL-2795_DozensUnit.pdf');
    expect(hl2795?.flags).toContain('unit_dz_pcs');
    expect(hl2795?.status).toBe('needs_review');
  });

  it('uses SHA-256 cache on 429 rate limit, flags bad/scanned PDFs without crashing, and logs edits', async () => {
    await clearExtractionCache();
    const samples = generateSampleFixtures();
    const sample = samples[2]; // clean PCS-only HL-2703

    const okProvider: ExtractionProvider = {
      mode: 'cloud',
      model: 'm1',
      async extract() {
        return {
          header: Object.fromEntries(
            Object.entries(sample.groundTruth.header)
              .filter(([, v]) => Boolean(v))
              .map(([k, v]) => [k, { source_text: v }]),
          ),
          lines: sample.groundTruth.lines.map((l) =>
            Object.fromEntries(Object.entries(l).map(([k, v]) => [k, { source_text: v }])),
          ),
          not_found: ['buyer_gstin'],
        };
      },
    };

    const first = await processSinglePo({
      id: '1',
      fileName: sample.groundTruth.fileName,
      pdfBytes: sample.pdfBytes,
      provider: okProvider,
    });
    expect(first.fromCache).toBe(false);

    // Repeat with 429 provider and different model name -> hits fallback SHA cache with rateLimitedNotice
    const limitedProvider: ExtractionProvider = {
      mode: 'cloud',
      model: 'm2-different',
      async extract() {
        throw new RateLimitError('429');
      },
    };
    const fallback = await processSinglePo({
      id: '2',
      fileName: sample.groundTruth.fileName,
      pdfBytes: sample.pdfBytes,
      provider: limitedProvider,
    });
    expect(fallback.fromCache).toBe(true);
    expect(fallback.rateLimitedNotice).toBe(true);
    expect(fallback.status).toBe('checks_passed');

    // Inline edit updates flags and records edit log
    const edited = applyFieldEditAndRecheck(fallback, {
      scope: 'header',
      fieldId: 'ship_date',
      newValue: '',
    });
    expect(edited.status).toBe('needs_review');
    expect(edited.edits).toHaveLength(1);
    expect(edited.edits[0].to).toBe('');

    // Empty/scanned PDF returns error status without throwing
    const blankDoc = new jsPDF();
    const blankBytes = new Uint8Array(blankDoc.output('arraybuffer'));
    const blankResult = await processSinglePo({
      id: '3',
      fileName: 'scan.pdf',
      pdfBytes: blankBytes,
      provider: okProvider,
    });
    expect(blankResult.status).toBe('error');
    expect(blankResult.errorMessage).toContain('no selectable text');

    // Oversize file rejected cleanly
    const bigBytes = new Uint8Array(6 * 1024 * 1024);
    const bigResult = await processSinglePo({
      id: '4',
      fileName: 'huge.pdf',
      pdfBytes: bigBytes,
      provider: okProvider,
    });
    expect(bigResult.status).toBe('error');
    expect(bigResult.errorMessage).toContain('max 5 MB');
  });
});
