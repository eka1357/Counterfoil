import { pdfjsLib } from '../core/pdf';
import workerSrc from 'pdfjs-dist/legacy/build/pdf.worker.mjs?url';

export function initPdfWorker(): void {
  if (typeof window !== 'undefined' && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;
  }
}
