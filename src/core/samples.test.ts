import { describe, expect, it } from 'vitest';
import {
  INDIAN_PORTS,
  SUPPLIER_ADDRESS,
  SUPPLIER_GSTIN,
  SUPPLIER_NAME,
  generateSampleFixtures,
  getSampleBaselineLookup,
} from './samples';
import { extractPdfData } from './pdf';

describe('samples generator', () => {
  it('generates 30 PO PDFs across buyers with 1 to 6 lines and planted mistakes', () => {
    const samples = generateSampleFixtures();
    expect(samples).toHaveLength(30);

    const buyers = new Set(samples.map((s) => s.groundTruth.buyerKey));
    expect(buyers.has('US')).toBe(true);
    expect(buyers.has('DE')).toBe(true);
    expect(buyers.has('GB')).toBe(true);
    expect(buyers.has('IN')).toBe(true);
    expect(buyers.has('UNKNOWN')).toBe(true);

    const mistakes = samples.filter((s) => s.groundTruth.plantedMistake !== null);
    expect(mistakes.length).toBe(9);

    const checkIds = new Set(mistakes.map((m) => m.groundTruth.plantedMistake?.checkId));
    expect(checkIds).toEqual(
      new Set([
        'line_math',
        'po_total',
        'duplicate_po',
        'date_ambiguous',
        'unit_dz_pcs',
        'price_jump',
        'required_fields',
        'gstin_format',
        'ship_after_po',
      ]),
    );

    const validIndianPorts = new Set<string>(INDIAN_PORTS);
    const validDischargePorts = new Set([
      'Los Angeles CA',
      'Newark NJ',
      'Hamburg',
      'Felixstowe',
    ]);

    for (const sample of samples) {
      const gt = sample.groundTruth;
      expect(gt.lines.length).toBeGreaterThanOrEqual(1);
      expect(gt.lines.length).toBeLessThanOrEqual(6);
      expect(sample.pdfBytes.byteLength).toBeGreaterThan(800);
      const header = new TextDecoder().decode(sample.pdfBytes.slice(0, 5));
      expect(header).toBe('%PDF-');

      // Supplier block & Indian Port of Loading
      expect(gt.supplier.name).toBe(SUPPLIER_NAME);
      expect(gt.supplier.address).toBe(SUPPLIER_ADDRESS);
      expect(validIndianPorts.has(gt.header.port_of_loading)).toBe(true);

      if (gt.buyerKey === 'IN') {
        expect(gt.supplier.gstin).toBe(SUPPLIER_GSTIN);
        expect(gt.header.port_of_discharge).toBeUndefined();
      } else {
        expect(gt.supplier.gstin).toBeUndefined();
        expect(validDischargePorts.has(gt.header.port_of_discharge || '')).toBe(true);
      }
    }

    // Harbor Lane (US) uses DZ on most lines and PCS on a few, plus at least one <=12/<=12 date
    const harborSamples = samples.filter(
      (s) => s.groundTruth.header.buyer_name === 'Harbor Lane Apparel Inc.',
    );
    const harborUnits = harborSamples.flatMap((s) => s.groundTruth.lines.map((l) => l.unit));
    const dzCount = harborUnits.filter((u) => u === 'DZ').length;
    const pcsCount = harborUnits.filter((u) => u === 'PCS').length;
    expect(dzCount).toBeGreaterThan(pcsCount);
    expect(pcsCount).toBeGreaterThan(0);

    const hasAmbiguousHarborDate = harborSamples.some(
      (s) => s.groundTruth.header.po_date === '03/04/2027',
    );
    expect(hasAmbiguousHarborDate).toBe(true);
  });

  it('prints Supplier block on every PDF and Supplier GSTIN on domestic POs only', async () => {
    const samples = generateSampleFixtures();
    for (const sample of samples) {
      const pdf = await extractPdfData(sample.groundTruth.fileName, sample.pdfBytes);
      expect(pdf.fullText).toContain(SUPPLIER_NAME);
      expect(pdf.fullText).toContain(SUPPLIER_ADDRESS);
      if (sample.groundTruth.buyerKey === 'IN') {
        expect(pdf.fullText).toContain(SUPPLIER_GSTIN);
      } else {
        expect(pdf.fullText).not.toContain(SUPPLIER_GSTIN);
      }
    }
  });

  it('provides baseline register lookup with PO-8812 and KF-2041 price', () => {
    const lookup = getSampleBaselineLookup();
    expect(lookup.existingPoNumbers.has('PO-8812')).toBe(true);
    const kfPrice = lookup.lastPrices.get('kestrel & finch ltd::kf-2041');
    expect(kfPrice?.unitPricePcs).toBe(3.36);
  });
});
