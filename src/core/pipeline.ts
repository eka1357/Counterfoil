import {
  getAnyCachedBySha,
  getCachedExtraction,
  setCachedExtraction,
} from './cache';
import { hasBlockingWarnings, runAllChecks } from './checks';
import { extractPurchaseOrderFields } from './extract';
import { groundExtraction, groundSingleField } from './ground';
import { computeSha256, extractPdfData } from './pdf';
import { isRateLimitError, type ExtractionProvider } from './providers/types';
import type {
  DocumentResult,
  GroundedField,
  RawExtraction,
  RegisterLookup,
} from './types';

export const MAX_PDF_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_BATCH_FILES = 50;

export interface ProcessDocumentInput {
  id: string;
  fileName: string;
  pdfBytes: Uint8Array;
  provider: ExtractionProvider;
  registerLookup?: RegisterLookup;
  bypassCache?: boolean;
  /** Optional fallback extraction if provider hits 429 and IndexedDB cache is empty */
  seedCacheFallback?: RawExtraction;
}

export function validatePdfCandidate(fileName: string, sizeBytes: number): string | null {
  if (!fileName.toLowerCase().endsWith('.pdf')) {
    return `Skipped "${fileName}": only PDF files are supported.`;
  }
  if (sizeBytes === 0) {
    return `"${fileName}" is empty (0 bytes).`;
  }
  if (sizeBytes > MAX_PDF_BYTES) {
    const mb = (sizeBytes / (1024 * 1024)).toFixed(1);
    return `"${fileName}" is ${mb} MB (max 5 MB per PO PDF).`;
  }
  return null;
}

export async function processSinglePo(input: ProcessDocumentInput): Promise<DocumentResult> {
  const start = performance.now();
  const processedAt = new Date().toISOString();

  const fileError = validatePdfCandidate(input.fileName, input.pdfBytes.byteLength);
  if (fileError) {
    const sha256 = await computeSha256(input.pdfBytes).catch(() => '');
    return {
      id: input.id,
      fileName: input.fileName,
      fileSize: input.pdfBytes.byteLength,
      sha256,
      pdfBytes: input.pdfBytes,
      pages: [],
      groundedHeader: {},
      groundedLines: [],
      flags: [],
      status: 'error',
      approvalStatus: 'pending_approval',
      errorMessage: fileError,
      mode: input.provider.mode,
      model: input.provider.model,
      fromCache: false,
      durationMs: Math.round(performance.now() - start),
      processedAt,
      reviewDurationMs: 0,
      edits: [],
    };
  }

  try {
    const pdfData = await extractPdfData(input.fileName, input.pdfBytes);

    if (pdfData.isScannedOrEmpty) {
      return {
        id: input.id,
        fileName: input.fileName,
        fileSize: input.pdfBytes.byteLength,
        sha256: pdfData.sha256,
        pdfBytes: input.pdfBytes,
        pages: pdfData.pages,
        groundedHeader: {},
        groundedLines: [],
        flags: [],
        status: 'error',
        approvalStatus: 'pending_approval',
        errorMessage:
          'This PDF has no selectable text (likely a scanned image). OCR is out of scope in v1 — enter manually.',
        mode: input.provider.mode,
        model: input.provider.model,
        fromCache: false,
        durationMs: Math.round(performance.now() - start),
        processedAt,
        reviewDurationMs: 0,
        edits: [],
      };
    }

    let extraction: RawExtraction | undefined;
    let fromCache = false;
    let rateLimitedNotice = false;

    if (!input.bypassCache) {
      const cached = await getCachedExtraction(
        pdfData.sha256,
        input.provider.mode,
        input.provider.model,
      );
      if (cached) {
        extraction = cached.extraction;
        fromCache = true;
      }
    }

    if (!extraction) {
      try {
        extraction = await extractPurchaseOrderFields(input.provider, pdfData.fullText);
        await setCachedExtraction({
          sha256: pdfData.sha256,
          mode: input.provider.mode,
          model: input.provider.model,
          cachedAt: processedAt,
          extraction,
        });
      } catch (err) {
        if (isRateLimitError(err)) {
          const fallback = await getAnyCachedBySha(pdfData.sha256);
          if (fallback) {
            extraction = fallback.extraction;
            fromCache = true;
            rateLimitedNotice = true;
          } else if (input.seedCacheFallback) {
            extraction = input.seedCacheFallback;
            fromCache = true;
            rateLimitedNotice = true;
          } else {
            throw err;
          }
        } else {
          throw err;
        }
      }
    }

    const { groundedHeader, groundedLines } = groundExtraction(pdfData.pages, extraction);
    const flags = runAllChecks({
      groundedHeader,
      groundedLines,
      registerLookup: input.registerLookup,
    });

    return {
      id: input.id,
      fileName: input.fileName,
      fileSize: input.pdfBytes.byteLength,
      sha256: pdfData.sha256,
      pdfBytes: input.pdfBytes,
      pages: pdfData.pages,
      extraction,
      groundedHeader,
      groundedLines,
      flags,
      status: hasBlockingWarnings(flags) ? 'needs_review' : 'checks_passed',
      approvalStatus: 'pending_approval',
      mode: input.provider.mode,
      model: input.provider.model,
      fromCache,
      rateLimitedNotice,
      durationMs: Math.round(performance.now() - start),
      processedAt,
      reviewDurationMs: 0,
      edits: [],
    };
  } catch (err) {
    const sha256 = await computeSha256(input.pdfBytes).catch(() => '');
    const message = err instanceof Error ? err.message : String(err);
    return {
      id: input.id,
      fileName: input.fileName,
      fileSize: input.pdfBytes.byteLength,
      sha256,
      pdfBytes: input.pdfBytes,
      pages: [],
      groundedHeader: {},
      groundedLines: [],
      flags: [],
      status: 'error',
      approvalStatus: 'pending_approval',
      errorMessage: message,
      mode: input.provider.mode,
      model: input.provider.model,
      fromCache: false,
      durationMs: Math.round(performance.now() - start),
      processedAt,
      reviewDurationMs: 0,
      edits: [],
    };
  }
}

export function applyFieldEditAndRecheck(
  doc: DocumentResult,
  params: {
    scope: 'header' | 'line';
    fieldId: string;
    lineIndex?: number;
    newValue: string;
    registerLookup?: RegisterLookup;
  },
): DocumentResult {
  const nextHeader: Record<string, GroundedField> = { ...doc.groundedHeader };
  const nextLines: Array<Record<string, GroundedField>> = doc.groundedLines.map((l) => ({
    ...l,
  }));

  let previousValue = '';
  if (params.scope === 'header') {
    const prev = nextHeader[params.fieldId];
    previousValue = prev?.sourceText || '';
    const regrounded = groundSingleField(doc.pages, {
      fieldId: params.fieldId,
      scope: 'header',
      sourceText: params.newValue,
    });
    nextHeader[params.fieldId] = {
      ...regrounded,
      edited: true,
      originalSourceText: prev?.originalSourceText ?? previousValue,
    };
  } else if (params.lineIndex !== undefined && nextLines[params.lineIndex]) {
    const prev = nextLines[params.lineIndex][params.fieldId];
    previousValue = prev?.sourceText || '';
    const regrounded = groundSingleField(doc.pages, {
      fieldId: params.fieldId,
      scope: 'line',
      lineIndex: params.lineIndex,
      sourceText: params.newValue,
    });
    nextLines[params.lineIndex][params.fieldId] = {
      ...regrounded,
      edited: true,
      originalSourceText: prev?.originalSourceText ?? previousValue,
    };
  }

  const nextFlags = runAllChecks({
    groundedHeader: nextHeader,
    groundedLines: nextLines,
    registerLookup: params.registerLookup,
  });

  const editEntry = {
    timestamp: new Date().toISOString(),
    fieldKey: params.fieldId,
    lineIndex: params.lineIndex,
    from: previousValue,
    to: params.newValue,
  };

  return {
    ...doc,
    groundedHeader: nextHeader,
    groundedLines: nextLines,
    flags: nextFlags,
    status: hasBlockingWarnings(nextFlags) ? 'needs_review' : 'checks_passed',
    // Editing invalidates any previous approval so a human re-approves the corrected values
    approvalStatus: 'pending_approval',
    approval: undefined,
    approvedBy: undefined,
    approvedAt: undefined,
    edits: [...doc.edits, editEntry],
  };
}
