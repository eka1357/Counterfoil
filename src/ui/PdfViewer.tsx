import React, { useEffect, useRef, useState } from 'react';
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
  const canvasRefs = useRef<Map<number, HTMLCanvasElement>>(new Map());
  const boxRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const highlights = collectHighlights(groundedHeader, groundedLines, flaggedFieldKeys);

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
        const scale = 1.45;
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
    const el = boxRefs.current.get(selectedFieldKey);
    if (!el) return;
    const reduce =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({
      block: 'center',
      inline: 'nearest',
      behavior: reduce ? 'auto' : 'smooth',
    });
  }, [selectedFieldKey]);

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

  return (
    <div className="space-y-4">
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
                    title={h.label}
                    onClick={() => onSelectField(h.fieldKey)}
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
  );
};
