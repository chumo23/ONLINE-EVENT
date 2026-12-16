/**
 * pdf.js wrapper, loaded lazily (dynamic import) so the big library is only fetched
 * when someone opens a PDF bulletin.
 */
import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export interface LoadedPdf {
  pageCount: number;
  /** Renders a page (1-based) into the canvas, fitted inside maxW × maxH CSS pixels. */
  render(page: number, canvas: HTMLCanvasElement, maxW: number, maxH: number): Promise<void>;
  destroy(): void;
}

export async function openPdf(url: string): Promise<LoadedPdf> {
  const task = pdfjs.getDocument({ url });
  const doc = await task.promise;
  let current: { cancel(): void } | null = null;
  return {
    pageCount: doc.numPages,
    async render(n, canvas, maxW, maxH) {
      current?.cancel();
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const fit = Math.min(maxW / base.width, maxH / base.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const viewport = page.getViewport({ scale: fit * dpr });
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      canvas.style.width = `${Math.floor(viewport.width / dpr)}px`;
      canvas.style.height = `${Math.floor(viewport.height / dpr)}px`;
      const job = page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport });
      current = job;
      try {
        await job.promise;
      } catch (err) {
        if ((err as { name?: string }).name !== "RenderingCancelledException") throw err;
      }
    },
    destroy() {
      current?.cancel();
      void task.destroy();
    },
  };
}
