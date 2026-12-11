import { fieldsConfig } from '../config';
import type {
  GroundedField,
  HighlightBox,
  PdfPageData,
  PdfTextItem,
  RawExtraction,
} from './types';

export function normaliseWs(input: string): string {
  return input.replace(/\s+/g, ' ').trim();
}

export const FIELD_LABEL_SYNONYMS: Record<string, string[]> = {
  po_number: [
    'po no',
    'po no.',
    'p.o. number',
    'p.o. no',
    'p.o. no.',
    'purchase order',
    'purchase order no',
    'purchase order no.',
    'purchase order number',
    'order no',
    'order no.',
    'order number',
    'bestellnummer',
  ],
  buyer_name: ['buyer name', 'customer', 'customer name', 'bill to', 'ordered by'],
  po_date: ['order date', 'issue date', 'date'],
  ship_date: ['shipment date', 'delivery date', 'ex-factory date', 'ex factory date', 'liefertermin'],
  currency: ['curr'],
  incoterm: ['incoterms', 'terms of delivery', 'delivery terms'],
  port_of_loading: ['loading port', 'pol', 'port of dispatch'],
  port_of_discharge: ['discharge port', 'pod', 'destination port', 'final destination'],
  payment_terms: ['payment', 'terms of payment', 'terms'],
  buyer_gstin: ['gstin', 'buyer gst', 'gst no', 'gst number'],
  total_amount: ['total', 'grand total', 'order total', 'net total', 'total value'],
  style_code: ['style code', 'sku', 'item code', 'item no', 'article', 'article no'],
  description: ['desc', 'item description', 'product description', 'particulars'],
  qty: ['quantity', 'order qty', 'qnty'],
  unit: ['uom', 'u/m', 'unit of measure'],
  unit_price: ['price', 'rate', 'unit rate'],
  line_amount: ['amount', 'line total', 'total', 'betrag', 'value'],
};

function pageTextContainsLabel(pages: PdfPageData[], labelLower: string): boolean {
  const needle = `${labelLower}:`;
  for (const p of pages) {
    const pageLower = normaliseWs(p.text).toLowerCase();
    if (pageLower.includes(needle) || pageLower.includes(labelLower)) {
      return true;
    }
  }
  return false;
}

/**
 * Deterministically strips a leading "<label>:" prefix ONLY when the prefix matches
 * that field's configured label (or humanized id) or a known synonym present on the page.
 * Never strips anything else.
 */
export function stripLeadingFieldLabel(
  rawText: string,
  fieldId: string,
  pages?: PdfPageData[],
): { cleaned: string; strippedPrefix?: string } {
  const trimmed = rawText.trim();
  if (!trimmed) return { cleaned: '' };

  const match = trimmed.match(/^([A-Za-z0-9 .#/&()-]+?:)\s*(.+)$/);
  if (!match) return { cleaned: trimmed };

  const prefixWithColon = normaliseWs(match[1]);
  const remainder = match[2].trim();
  if (!remainder) return { cleaned: trimmed };

  const prefixLabel = prefixWithColon.slice(0, -1).trim().toLowerCase();
  const allFieldDefs = [...fieldsConfig.header, ...fieldsConfig.line];
  const def = allFieldDefs.find((f) => f.id === fieldId);

  const officialLabels = new Set<string>();
  if (def) {
    officialLabels.add(normaliseWs(def.label).toLowerCase());
  }
  officialLabels.add(fieldId.replace(/_/g, ' ').toLowerCase());

  if (officialLabels.has(prefixLabel)) {
    return { cleaned: remainder, strippedPrefix: prefixWithColon };
  }

  const synonyms = new Set(
    (FIELD_LABEL_SYNONYMS[fieldId] || []).map((s) => normaliseWs(s).toLowerCase()),
  );
  if (synonyms.has(prefixLabel)) {
    if (!pages || pageTextContainsLabel(pages, prefixLabel)) {
      return { cleaned: remainder, strippedPrefix: prefixWithColon };
    }
  }

  return { cleaned: trimmed };
}

interface VisualLineItem {
  item: PdfTextItem;
  normText: string;
  start: number;
  end: number;
}

interface VisualLine {
  page: number;
  ny: number;
  nx: number;
  text: string;
  entries: VisualLineItem[];
}

function buildVisualLines(pages: PdfPageData[]): VisualLine[] {
  const result: VisualLine[] = [];

  for (const page of pages) {
    if (page.items.length === 0) continue;
    const sorted = [...page.items].sort((a, b) => {
      const dy = a.y - b.y;
      if (Math.abs(dy) > Math.max(4, Math.min(a.height, b.height) * 0.55)) {
        return dy;
      }
      return a.x - b.x;
    });

    const groups: PdfTextItem[][] = [];
    for (const item of sorted) {
      const last = groups[groups.length - 1];
      if (!last) {
        groups.push([item]);
        continue;
      }
      const ref = last[0];
      const tol = Math.max(4, Math.min(ref.height, item.height) * 0.55);
      if (Math.abs(item.y - ref.y) <= tol) {
        last.push(item);
      } else {
        groups.push([item]);
      }
    }

    for (const group of groups) {
      group.sort((a, b) => a.x - b.x);
      const entries: VisualLineItem[] = [];
      const parts: string[] = [];
      let cursor = 0;

      for (const item of group) {
        const normText = normaliseWs(item.text);
        if (!normText) continue;
        if (parts.length > 0) {
          cursor += 1; // space separator
        }
        const start = cursor;
        const end = start + normText.length;
        entries.push({ item, normText, start, end });
        parts.push(normText);
        cursor = end;
      }

      if (entries.length > 0) {
        result.push({
          page: page.pageNumber,
          ny: entries[0].item.ny,
          nx: entries[0].item.nx,
          text: parts.join(' '),
          entries,
        });
      }
    }
  }

  return result;
}

interface CandidateMatch {
  box: HighlightBox;
  centerX: number;
  centerY: number;
  page: number;
  boundary: boolean;
}

function isTokenChar(ch: string | undefined): boolean {
  if (!ch) return false;
  return /[A-Za-z0-9.,-]/.test(ch);
}

function findMatchesInLines(
  visualLines: VisualLine[],
  query: string,
): CandidateMatch[] {
  const target = normaliseWs(query);
  if (!target) return [];

  const targetLower = target.toLowerCase();
  const boundaryMatches: CandidateMatch[] = [];
  const fallbackMatches: CandidateMatch[] = [];

  for (const line of visualLines) {
    const lineLower = line.text.toLowerCase();
    let searchFrom = 0;

    while (searchFrom <= lineLower.length - targetLower.length) {
      const idx = lineLower.indexOf(targetLower, searchFrom);
      if (idx === -1) break;
      const endIdx = idx + targetLower.length;

      // Exact case-sensitive match preferred, but allow exact text match ignoring trivial case?
      // Rule: exact match after whitespace normalisation. We check exact char equality OR fallback if same text.
      const slice = line.text.slice(idx, endIdx);
      const exactCase = slice === target;

      if (exactCase) {
        const overlapping = line.entries.filter(
          (e) => e.end > idx && e.start < endIdx,
        );
        if (overlapping.length > 0) {
          let minX = Infinity;
          let minY = Infinity;
          let maxX = -Infinity;
          let maxY = -Infinity;

          for (const entry of overlapping) {
            const item = entry.item;
            const len = Math.max(1, entry.normText.length);
            const overlapStart = Math.max(0, idx - entry.start);
            const overlapEnd = Math.min(len, endIdx - entry.start);
            const startFrac = overlapStart / len;
            const endFrac = overlapEnd / len;

            const ix1 = item.nx + item.nw * startFrac;
            const ix2 = item.nx + item.nw * endFrac;
            const iy1 = item.ny;
            const iy2 = item.ny + item.nh;

            minX = Math.min(minX, ix1);
            minY = Math.min(minY, iy1);
            maxX = Math.max(maxX, ix2);
            maxY = Math.max(maxY, iy2);
          }

          const box: HighlightBox = {
            page: line.page,
            nx: Math.max(0, minX - 0.002),
            ny: Math.max(0, minY - 0.002),
            nw: Math.min(1, maxX - minX + 0.004),
            nh: Math.min(1, maxY - minY + 0.004),
          };

          const prevCh = idx > 0 ? line.text[idx - 1] : undefined;
          const nextCh = endIdx < line.text.length ? line.text[endIdx] : undefined;
          const boundary = !isTokenChar(prevCh) && !isTokenChar(nextCh);

          const candidate: CandidateMatch = {
            box,
            centerX: box.nx + box.nw / 2,
            centerY: box.ny + box.nh / 2,
            page: line.page,
            boundary,
          };

          if (boundary) {
            boundaryMatches.push(candidate);
          } else {
            fallbackMatches.push(candidate);
          }
        }
      }

      searchFrom = idx + 1;
    }
  }

  return boundaryMatches.length > 0 ? boundaryMatches : fallbackMatches;
}

function findLabelAnchors(
  visualLines: VisualLine[],
  labelNames: string[],
): Array<{ page: number; x: number; y: number }> {
  const anchors: Array<{ page: number; x: number; y: number }> = [];
  const lowerLabels = labelNames.map((l) => normaliseWs(l).toLowerCase()).filter(Boolean);

  for (const line of visualLines) {
    for (const entry of line.entries) {
      const txt = entry.normText.toLowerCase().replace(/[:#]+$/, '').trim();
      if (lowerLabels.some((lbl) => txt === lbl || txt.includes(lbl))) {
        anchors.push({
          page: line.page,
          x: entry.item.nx + entry.item.nw / 2,
          y: entry.item.ny + entry.item.nh / 2,
        });
      }
    }
    const lineLower = line.text.toLowerCase();
    for (const lbl of lowerLabels) {
      const idx = lineLower.indexOf(lbl);
      if (idx !== -1) {
        const entry = line.entries.find((e) => e.start <= idx && e.end >= idx) || line.entries[0];
        if (entry) {
          anchors.push({
            page: line.page,
            x: entry.item.nx + entry.item.nw / 2,
            y: entry.item.ny + entry.item.nh / 2,
          });
        }
      }
    }
  }
  return anchors;
}

function pickNearestToAnchors(
  candidates: CandidateMatch[],
  anchors: Array<{ page: number; x: number; y: number }>,
): CandidateMatch {
  if (candidates.length === 1 || anchors.length === 0) {
    return candidates[0];
  }

  let best = candidates[0];
  let bestScore = Infinity;

  for (const cand of candidates) {
    for (const anchor of anchors) {
      if (cand.page !== anchor.page) continue;
      const dx = cand.centerX - anchor.x;
      const dy = cand.centerY - anchor.y;
      // Prefer values to the right on the same line, or directly below the label
      let dist = Math.hypot(dx, dy * 1.5);
      if (Math.abs(dy) < 0.015 && dx >= 0) {
        dist *= 0.4;
      } else if (dy > 0 && dy < 0.03 && Math.abs(dx) < 0.08) {
        dist *= 0.6;
      }
      if (dist < bestScore) {
        bestScore = dist;
        best = cand;
      }
    }
  }

  return best;
}

function pickLineFieldCandidate(
  candidates: CandidateMatch[],
  rowAnchor: { page: number; ny: number } | undefined,
  colAnchors: Array<{ page: number; x: number; y: number }>,
  lineIndex: number,
): CandidateMatch {
  if (candidates.length === 1) return candidates[0];

  let pool = candidates;
  if (rowAnchor) {
    const sameRow = candidates.filter(
      (c) => c.page === rowAnchor.page && Math.abs(c.centerY - rowAnchor.ny) < 0.025,
    );
    if (sameRow.length > 0) {
      pool = sameRow;
    }
  }

  if (pool.length === 1) return pool[0];

  if (colAnchors.length > 0) {
    let best = pool[0];
    let bestDx = Infinity;
    for (const cand of pool) {
      for (const col of colAnchors) {
        if (cand.page !== col.page) continue;
        // Prefer values located below the column header
        if (cand.centerY < col.y) continue;
        const dx = Math.abs(cand.centerX - col.x);
        if (dx < bestDx) {
          bestDx = dx;
          best = cand;
        }
      }
    }
    return best;
  }

  return pool[Math.min(lineIndex, pool.length - 1)];
}

export function groundSingleField(
  pages: PdfPageData[],
  params: {
    fieldId: string;
    scope: 'header' | 'line';
    lineIndex?: number;
    sourceText: string;
    rowAnchor?: { page: number; ny: number };
  },
): GroundedField {
  const rawInput = params.sourceText.trim();
  if (!rawInput) {
    return {
      fieldId: params.fieldId,
      scope: params.scope,
      lineIndex: params.lineIndex,
      sourceText: '',
      grounded: false,
      boxes: [],
    };
  }

  const { cleaned: sourceText, strippedPrefix } = stripLeadingFieldLabel(
    rawInput,
    params.fieldId,
    pages,
  );
  const visualLines = buildVisualLines(pages);
  const matches = findMatchesInLines(visualLines, sourceText);

  if (matches.length === 0) {
    return {
      fieldId: params.fieldId,
      scope: params.scope,
      lineIndex: params.lineIndex,
      sourceText,
      grounded: false,
      boxes: [],
      ...(strippedPrefix ? { strippedPrefix, originalSourceText: rawInput } : {}),
    };
  }

  const allFieldDefs = [...fieldsConfig.header, ...fieldsConfig.line];
  const def = allFieldDefs.find((f) => f.id === params.fieldId);
  const labelNames = def
    ? [def.label, def.id.replace(/_/g, ' ')]
    : [params.fieldId.replace(/_/g, ' ')];
  const anchors = findLabelAnchors(visualLines, labelNames);

  const chosen =
    params.scope === 'header'
      ? pickNearestToAnchors(matches, anchors)
      : pickLineFieldCandidate(matches, params.rowAnchor, anchors, params.lineIndex ?? 0);

  return {
    fieldId: params.fieldId,
    scope: params.scope,
    lineIndex: params.lineIndex,
    sourceText,
    grounded: true,
    boxes: [chosen.box],
    page: chosen.page,
    ...(strippedPrefix ? { strippedPrefix, originalSourceText: rawInput } : {}),
  };
}

export function groundExtraction(
  pages: PdfPageData[],
  extraction: RawExtraction,
): {
  groundedHeader: Record<string, GroundedField>;
  groundedLines: Array<Record<string, GroundedField>>;
} {
  const visualLines = buildVisualLines(pages);
  const notFoundSet = new Set(extraction.not_found);

  // Header fields
  const groundedHeader: Record<string, GroundedField> = {};
  for (const field of fieldsConfig.header) {
    const raw = extraction.header[field.id]?.source_text?.trim() || '';
    if (!raw) {
      groundedHeader[field.id] = {
        fieldId: field.id,
        scope: 'header',
        sourceText: '',
        grounded: false,
        boxes: [],
        notFoundReported: notFoundSet.has(field.id) || true,
      };
      continue;
    }

    const { cleaned, strippedPrefix } = stripLeadingFieldLabel(raw, field.id, pages);
    const matches = findMatchesInLines(visualLines, cleaned);
    if (matches.length === 0) {
      groundedHeader[field.id] = {
        fieldId: field.id,
        scope: 'header',
        sourceText: cleaned,
        grounded: false,
        boxes: [],
        ...(strippedPrefix ? { strippedPrefix, originalSourceText: raw } : {}),
      };
    } else {
      const anchors = findLabelAnchors(visualLines, [field.label, field.id.replace(/_/g, ' ')]);
      const chosen = pickNearestToAnchors(matches, anchors);
      groundedHeader[field.id] = {
        fieldId: field.id,
        scope: 'header',
        sourceText: cleaned,
        grounded: true,
        boxes: [chosen.box],
        page: chosen.page,
        ...(strippedPrefix ? { strippedPrefix, originalSourceText: raw } : {}),
      };
    }
  }

  // Line fields: anchor each line row using style_code (or description)
  const groundedLines: Array<Record<string, GroundedField>> = [];
  let prevAnchorY = 0;
  let prevAnchorPage = 1;

  for (let i = 0; i < extraction.lines.length; i++) {
    const lineObj = extraction.lines[i];
    let rowAnchor: { page: number; ny: number } | undefined;

    const rawStyle = lineObj.style_code?.source_text?.trim();
    const rawDesc = lineObj.description?.source_text?.trim();
    const anchorCandidateText = rawStyle
      ? stripLeadingFieldLabel(rawStyle, 'style_code', pages).cleaned
      : rawDesc
        ? stripLeadingFieldLabel(rawDesc, 'description', pages).cleaned
        : '';

    if (anchorCandidateText) {
      const anchorMatches = findMatchesInLines(visualLines, anchorCandidateText);
      if (anchorMatches.length > 0) {
        // Pick first match that comes at or after previous line's Y on same/later page
        const ordered = anchorMatches.filter(
          (m) =>
            m.page > prevAnchorPage ||
            (m.page === prevAnchorPage && m.centerY > prevAnchorY + 0.005),
        );
        const picked = ordered[0] || anchorMatches[Math.min(i, anchorMatches.length - 1)];
        rowAnchor = { page: picked.page, ny: picked.centerY };
        prevAnchorPage = picked.page;
        prevAnchorY = picked.centerY;
      }
    }

    const lineResult: Record<string, GroundedField> = {};
    for (const field of fieldsConfig.line) {
      const raw = lineObj[field.id]?.source_text?.trim() || '';
      if (!raw) {
        lineResult[field.id] = {
          fieldId: field.id,
          scope: 'line',
          lineIndex: i,
          sourceText: '',
          grounded: false,
          boxes: [],
          notFoundReported: true,
        };
        continue;
      }

      const { cleaned, strippedPrefix } = stripLeadingFieldLabel(raw, field.id, pages);
      const matches = findMatchesInLines(visualLines, cleaned);
      if (matches.length === 0) {
        lineResult[field.id] = {
          fieldId: field.id,
          scope: 'line',
          lineIndex: i,
          sourceText: cleaned,
          grounded: false,
          boxes: [],
          ...(strippedPrefix ? { strippedPrefix, originalSourceText: raw } : {}),
        };
      } else {
        const colAnchors = findLabelAnchors(visualLines, [
          field.label,
          field.id.replace(/_/g, ' '),
        ]);
        const chosen =
          field.id === 'style_code' && rowAnchor
            ? matches.find(
                (m) => m.page === rowAnchor!.page && Math.abs(m.centerY - rowAnchor!.ny) < 0.01,
              ) || pickLineFieldCandidate(matches, rowAnchor, colAnchors, i)
            : pickLineFieldCandidate(matches, rowAnchor, colAnchors, i);

        if (!rowAnchor) {
          rowAnchor = { page: chosen.page, ny: chosen.centerY };
        }

        lineResult[field.id] = {
          fieldId: field.id,
          scope: 'line',
          lineIndex: i,
          sourceText: cleaned,
          grounded: true,
          boxes: [chosen.box],
          page: chosen.page,
          ...(strippedPrefix ? { strippedPrefix, originalSourceText: raw } : {}),
        };
      }
    }
    groundedLines.push(lineResult);
  }

  return { groundedHeader, groundedLines };
}
