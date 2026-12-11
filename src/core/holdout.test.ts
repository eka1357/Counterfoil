import { describe, expect, it } from 'vitest';
import { runEvalSuite } from './eval';
import { groundExtraction } from './ground';
import { generateHoldoutFixtures } from './holdout';
import { extractPdfData } from './pdf';
import type { ExtractionProvider } from './providers/types';
import { generateSampleFixtures } from './samples';
import type { RawExtraction } from './types';

describe('held-out 10-PO set', () => {
  it('generates 10 unseen POs with no PO number or style overlap with main 30-PO set', async () => {
    const main = generateSampleFixtures();
    const holdout = generateHoldoutFixtures();
    expect(holdout).toHaveLength(10);

    const mainPos = new Set(main.map((s) => s.groundTruth.header.po_number));
    const mainStyles = new Set(
      main.flatMap((s) => s.groundTruth.lines.map((l) => l.style_code)),
    );

    const buyers = new Set<string>();
    let mistakes = 0;

    for (const item of holdout) {
      const gt = item.groundTruth;
      buyers.add(gt.buyerKey);
      if (gt.plantedMistake) mistakes++;

      expect(mainPos.has(gt.header.po_number)).toBe(false);
      for (const line of gt.lines) {
        expect(mainStyles.has(line.style_code)).toBe(false);
      }

      const pdf = await extractPdfData(gt.fileName, item.pdfBytes);
      expect(pdf.isScannedOrEmpty).toBe(false);

      const extraction: RawExtraction = {
        header: Object.fromEntries(
          Object.entries(gt.header)
            .filter(([, v]) => Boolean(v))
            .map(([k, v]) => [k, { source_text: v }]),
        ),
        lines: gt.lines.map((l) =>
          Object.fromEntries(Object.entries(l).map(([k, v]) => [k, { source_text: v }])),
        ),
        not_found: gt.header.port_of_discharge ? [] : ['port_of_discharge'],
      };

      const { groundedHeader, groundedLines } = groundExtraction(pdf.pages, extraction);
      for (const [k, v] of Object.entries(gt.header)) {
        if (!v) continue;
        expect(groundedHeader[k].grounded, `${gt.fileName} header.${k}`).toBe(true);
      }
      for (let i = 0; i < gt.lines.length; i++) {
        for (const k of Object.keys(gt.lines[i])) {
          expect(groundedLines[i][k].grounded, `${gt.fileName} line[${i}].${k}`).toBe(true);
        }
      }
    }

    expect(buyers).toEqual(new Set(['US', 'DE', 'GB', 'IN', 'UNKNOWN']));
    expect(mistakes).toBe(3);
  });

  it('runs eval suite over holdout set with 0 false passes and 3/3 mistakes caught under oracle', async () => {
    const holdout = generateHoldoutFixtures();
    const byPo = new Map(holdout.map((s) => [s.groundTruth.header.po_number, s.groundTruth]));

    const oracle: ExtractionProvider = {
      mode: 'cloud',
      model: 'oracle-holdout',
      async extract({ documentText }) {
        for (const [po, gt] of byPo.entries()) {
          if (documentText.includes(po)) {
            const notFound: string[] = [];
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
        throw new Error('Oracle miss');
      },
    };

    const report = await runEvalSuite({ provider: oracle, set: 'holdout', bypassCache: true });
    expect(report.set).toBe('holdout');
    expect(report.totalDocs).toBe(10);
    expect(report.fieldAccuracyPct).toBe(100);
    expect(report.lineAccuracyPct).toBe(100);
    expect(report.plantedMistakesTotal).toBe(3);
    expect(report.plantedMistakesCaught).toBe(3);
    expect(report.falsePasses).toBe(0);
  });
});
