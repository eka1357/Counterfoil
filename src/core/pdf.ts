import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PdfDocumentData, PdfPageData, PdfTextItem } from './types';

export { pdfjsLib };

export async function computeSha256(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function openPdfDocument(pdfBytes: Uint8Array) {
  const dataCopy = new Uint8Array(pdfBytes.byteLength);
  dataCopy.set(pdfBytes);
  const loadingTask = pdfjsLib.getDocument({
    data: dataCopy,
    verbosity: 0,
    useWorkerFetch: false,
    isEvalSupported: false,
  });
  return loadingTask.promise;
}

interface RawTextItem {
  str: string;
  transform: number[];
  width: number;
  height: number;
}

function isRawTextItem(item: unknown): item is RawTextItem {
  return (
    typeof item === 'object' &&
    item !== null &&
    'str' in item &&
    typeof (item as RawTextItem).str === 'string' &&
    'transform' in item &&
    Array.isArray((item as RawTextItem).transform)
  );
}

/**
 * Group extracted text items into visual reading-order lines (top-to-bottom, left-to-right).
 */
function buildPageReadingText(items: PdfTextItem[]): string {
  if (items.length === 0) return '';
  const sorted = [...items].sort((a, b) => {
    const dy = a.y - b.y;
    if (Math.abs(dy) > Math.max(4, Math.min(a.height, b.height) * 0.55)) {
      return dy;
    }
    return a.x - b.x;
  });

  const lines: PdfTextItem[][] = [];
  for (const item of sorted) {
    const lastLine = lines[lines.length - 1];
    if (!lastLine) {
      lines.push([item]);
      continue;
    }
    const ref = lastLine[0];
    const tol = Math.max(4, Math.min(ref.height, item.height) * 0.55);
    if (Math.abs(item.y - ref.y) <= tol) {
      lastLine.push(item);
    } else {
      lines.push([item]);
    }
  }

  return lines
    .map((line) =>
      line
        .sort((a, b) => a.x - b.x)
        .map((i) => i.text)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter(Boolean)
    .join('\n');
}

export async function extractPdfData(
  fileName: string,
  pdfBytes: Uint8Array,
): Promise<PdfDocumentData> {
  const sha256 = await computeSha256(pdfBytes);
  const doc = await openPdfDocument(pdfBytes);

  try {
    const pages: PdfPageData[] = [];

    for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
      const page = await doc.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();

      const items: PdfTextItem[] = [];
      for (const raw of content.items) {
        if (!isRawTextItem(raw)) continue;
        if (!raw.str || raw.str.trim() === '') continue;

        const tx = pdfjsLib.Util.transform(viewport.transform, raw.transform);
        const fontHeight = Math.hypot(tx[2], tx[3]) || raw.height || 10;
        const x = tx[4];
        const yBottom = tx[5];
        const y = yBottom - fontHeight;
        const width = Math.max(raw.width, 1);
        const height = Math.max(fontHeight, 1);

        items.push({
          text: raw.str,
          page: pageNum,
          x,
          y,
          width,
          height,
          nx: Math.max(0, Math.min(1, x / viewport.width)),
          ny: Math.max(0, Math.min(1, y / viewport.height)),
          nw: Math.max(0, Math.min(1, width / viewport.width)),
          nh: Math.max(0, Math.min(1, height / viewport.height)),
        });
      }

      const text = buildPageReadingText(items);
      pages.push({
        pageNumber: pageNum,
        width: viewport.width,
        height: viewport.height,
        text,
        items,
      });
    }

    const fullText = pages
      .map((p) => `[Page ${p.pageNumber}]\n${p.text}`)
      .join('\n\n')
      .trim();

    const totalNonSpaceChars = pages.reduce(
      (sum, p) => sum + p.text.replace(/\s+/g, '').length,
      0,
    );

    return {
      fileName,
      fileSize: pdfBytes.byteLength,
      sha256,
      pages,
      fullText,
      isScannedOrEmpty: totalNonSpaceChars < 20,
    };
  } finally {
    await doc.destroy();
  }
}
