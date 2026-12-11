import React, { useEffect, useRef, useState } from 'react';
import { ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import { openPdfDocument } from '../core/pdf';
import type { GroundedField, HighlightBox } from '../core/types';

export interface RenderHighlight {
  fieldKey: string;
  label: string;
  box: HighlightBox;
  flagged: boolean;
}

interface PdfViewerProps {
  pdfBytes?: Uint8Array;
  groundedHeader: Record<string, GroundedField>;
  groundedLines: Array<Record<string, GroundedField>>;
  flaggedFieldKeys: Set<string>;
  selectedFieldKey: string | null;
  onSelectField: (fieldKey: string) => void;
}

interface PageMeta {
  pageNumber: number;
  width: number;
  height: number;
}

export function collectHighlights(
  groundedHeader: Record<string, GroundedField>,
  groundedLines: Array<Record<string, GroundedField>>,
  flaggedFieldKeys: Set<string>,
): RenderHighlight[] {
  const list: RenderHighlight[] = [];

  for (const [fieldId, gf] of Object.entries(groundedHeader)) {
    if (!gf.grounded) continue;
    for (const box of gf.boxes) {
      list.push({
        fieldKey: fieldId,
        label: fieldId,
        box,
        flagged: flaggedFieldKeys.has(fieldId),
      });
    }
  }

  groundedLines.forEach((line, idx) => {
    for (const [fieldId, gf] of Object.entries(line)) {
      if (!gf.grounded) continue;
      const key = `line:${idx}:${fieldId}`;
      for (const box of gf.boxes) {
        list.push({
          fieldKey: key,
          label: `L${idx + 1} ${fieldId}`,
          box,
          flagged: flaggedFieldKeys.has(key),
        });
      }
    }
  });

  return list;
}

const MIN_ZOOM = 0.75;
const MAX_ZOOM = 2.5;
const ZOOM_STEP = 0.25;
const CLICK_ZOOM_TARGET = 1.65;

export const PdfViewer: React.FC<PdfViewerProps> = ({
  pdfBytes,
  groundedHeader,
  groundedLines,
  flaggedFieldKeys,
  selectedFieldKey,
  onSelectField,
}) => {
  const [pages, setPages] = useState<PageMeta[]>([]);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const canvasRefs = useRef<Map<number, HTMLCanvasElement>>(new Map());
  const boxRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const highlights = collectHighlights(groundedHeader, groundedLines, flaggedFieldKeys);

  useEffect(() => {
    setZoom(1);
  }, [pdfBytes]);

  useEffect(() => {
    let cancelled = false;

    async function render() {
      if (!pdfBytes || pdfBytes.byteLength === 0) {
        setPages([]);
        return;
      }
      setRenderError(null);

      try {
        const doc = await openPdfDocument(pdfBytes);
        if (cancelled) {
          await doc.destroy();
          return;
        }

        const metas: PageMeta[] = [];
        const scale = 2;
        for (let p = 1; p <= doc.numPages; p++) {
          const page = await doc.getPage(p);
          const viewport = page.getViewport({ scale });
          metas.push({
            pageNumber: p,
            width: viewport.width,
            height: viewport.height,
          });
        }
        setPages(metas);

        // Wait one animation frame for canvas refs to mount
        await new Promise((r) => requestAnimationFrame(() => r(undefined)));
        if (cancelled) {
          await doc.destroy();
          return;
        }

        for (let p = 1; p <= doc.numPages; p++) {
          const canvas = canvasRefs.current.get(p);
          if (!canvas) continue;
          const page = await doc.getPage(p);
          const viewport = page.getViewport({ scale });
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          canvas.width = Math.floor(viewport.width * dpr);
          canvas.height = Math.floor(viewport.height * dpr);
          canvas.style.width = '100%';
          canvas.style.height = 'auto';

          const ctx = canvas.getContext('2d');
          if (!ctx) continue;
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          await page.render({ canvasContext: ctx, viewport }).promise;
        }

        await doc.destroy();
      } catch (err) {
        if (!cancelled) {
          setRenderError(err instanceof Error ? err.message : 'Failed to render PDF');
        }
      }
    }

    void render();
    return () => {
      cancelled = true;
    };
  }, [pdfBytes]);

  useEffect(() => {
    if (!selectedFieldKey) return;
    const raf = requestAnimationFrame(() => {
      const el = boxRefs.current.get(selectedFieldKey);
      if (!el) return;
      const reduce =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({
        block: 'center',
        inline: 'center',
        behavior: reduce ? 'auto' : 'smooth',
      });
    });
    return () => cancelAnimationFrame(raf);
  }, [selectedFieldKey, zoom]);

  if (!pdfBytes) {
    return (
      <div className="h-full flex items-center justify-center p-8 text-[13px] text-[var(--ink-muted)]">
        No PDF loaded for preview.
      </div>
    );
  }

  if (renderError) {
    return (
      <div className="p-6 text-[13px] text-[var(--error)]">
        Could not render PDF preview: {renderError}
      </div>
    );
  }

  const handleHighlightClick = (fieldKey: string) => {
    onSelectField(fieldKey);
    setZoom((prev) => (prev < 1.5 ? CLICK_ZOOM_TARGET : prev));
  };

  return (
    <div className="space-y-3">
      <div className="sticky top-0 z-30 flex items-center justify-between gap-2 bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] px-3 py-1.5 text-[12px]">
        <span className="text-[var(--ink-muted)]">
          Click any highlight on the page to zoom in
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Zoom out PDF"
            disabled={zoom <= MIN_ZOOM}
            onClick={() => setZoom((z) => Math.max(MIN_ZOOM, Number((z - ZOOM_STEP).toFixed(2))))}
            className="p-1 border border-[var(--rule)] rounded-[4px] hover:bg-[#F3F2ED] disabled:opacity-40"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono-tabular w-12 text-center text-[var(--ink)]">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            aria-label="Zoom in PDF"
            disabled={zoom >= MAX_ZOOM}
            onClick={() => setZoom((z) => Math.min(MAX_ZOOM, Number((z + ZOOM_STEP).toFixed(2))))}
            className="p-1 border border-[var(--rule)] rounded-[4px] hover:bg-[#F3F2ED] disabled:opacity-40"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label="Reset PDF zoom"
            disabled={zoom === 1}
            onClick={() => setZoom(1)}
            className="inline-flex items-center gap-1 px-2 py-1 ml-1 border border-[var(--rule)] rounded-[4px] text-[11px] text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[#F3F2ED] disabled:opacity-40"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Fit</span>
          </button>
        </div>
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="space-y-4 mx-auto" style={{ width: `${zoom * 100}%` }}>
          {pages.map((pageMeta) => {
            const pageHighlights = highlights.filter((h) => h.box.page === pageMeta.pageNumber);
            return (
              <div
                key={pageMeta.pageNumber}
                className="relative bg-white border border-[var(--rule)] rounded-[4px] overflow-hidden"
                style={{ boxShadow: 'var(--page-shadow)' }}
              >
                <canvas
                  ref={(el) => {
                    if (el) canvasRefs.current.set(pageMeta.pageNumber, el);
                    else canvasRefs.current.delete(pageMeta.pageNumber);
                  }}
                  className="block w-full"
                />
                <div className="absolute inset-0 pointer-events-none">
                  {pageHighlights.map((h, idx) => {
                    const isSelected = h.fieldKey === selectedFieldKey;
                    return (
                      <button
                        key={`${h.fieldKey}-${idx}`}
                        ref={(el) => {
                          if (el) boxRefs.current.set(h.fieldKey, el);
                        }}
                        type="button"
                        title={`${h.label} (click to zoom)`}
                        onClick={() => handleHighlightClick(h.fieldKey)}
                        style={{
                          left: `${h.box.nx * 100}%`,
                          top: `${h.box.ny * 100}%`,
                          width: `${Math.max(h.box.nw * 100, 1.2)}%`,
                          height: `${Math.max(h.box.nh * 100, 1.4)}%`,
                        }}
                        className={`absolute pointer-events-auto rounded-[2px] ledger-transition cursor-pointer ${
                          isSelected
                            ? 'ring-2 ring-[var(--accent)] border border-[var(--accent)] bg-[#1F4E79]/15 z-20'
                            : h.flagged
                              ? 'bg-[#FFF4DC]/70 border border-[var(--review)] z-10'
                              : 'bg-[#1F4E79]/8 border border-[#1F4E79]/30 hover:bg-[#1F4E79]/15'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
