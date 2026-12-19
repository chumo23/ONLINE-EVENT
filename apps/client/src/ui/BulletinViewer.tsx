import { useEffect, useRef, useState } from "react";
import { closeViewer, useInteractStore } from "../game/interact";
import type { LoadedPdf } from "./pdfRenderer";
import { fileUrl } from "../net/server";

function PdfView({ url }: { url: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<LoadedPdf | null>(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    let loaded: LoadedPdf | null = null;
    import("./pdfRenderer")
      .then((m) => m.openPdf(url))
      .then((p) => {
        loaded = p;
        if (alive) setPdf(p);
        else p.destroy();
      })
      .catch((err) => {
        console.error("[viewer] pdf", err);
        if (alive) setError("Can't open this PDF");
      });
    return () => {
      alive = false;
      loaded?.destroy();
    };
  }, [url]);

  useEffect(() => {
    if (!pdf || !canvas.current || !box.current) return;
    const r = box.current.getBoundingClientRect();
    pdf.render(page, canvas.current, r.width, r.height).catch(() => setError("Can't open this PDF"));
  }, [pdf, page]);

  // ← / → (and A / D, PageUp / PageDown) turn pages.
  useEffect(() => {
    if (!pdf) return;
    const onKey = (e: KeyboardEvent) => {
      if (["ArrowRight", "KeyD", "PageDown"].includes(e.code)) setPage((p) => Math.min(pdf.pageCount, p + 1));
      if (["ArrowLeft", "KeyA", "PageUp"].includes(e.code)) setPage((p) => Math.max(1, p - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pdf]);

  return (
    <>
      <div className="viewer-content" ref={box}>
        {error ? <div className="viewer-msg">{error}</div> : <canvas ref={canvas} />}
        {!pdf && !error && <div className="viewer-msg">Loading…</div>}
      </div>
      {pdf && (
        <div className="viewer-pager">
          <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1}>
            ◀ Previous
          </button>
          <span>
            {page} / {pdf.pageCount}
          </span>
          <button onClick={() => setPage((p) => Math.min(pdf.pageCount, p + 1))} disabled={page >= pdf.pageCount}>
            Next ▶
          </button>
        </div>
      )}
    </>
  );
}

/** Full-screen bulletin viewer (image or paged PDF). Esc / E / ✕ closes it. */
export function BulletinViewer() {
  const board = useInteractStore((s) => s.viewing);

  useEffect(() => {
    if (!board) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Escape") closeViewer();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [board]);

  if (!board) return null;
  const { title, fileType } = board.props;
  const file = fileUrl(board.props.file);
  return (
    <div className="viewer" role="dialog" aria-label={title} onClick={(e) => e.target === e.currentTarget && closeViewer()}>
      <div className="viewer-header">
        <h2>📋 {title}</h2>
        <span className="viewer-hint">{fileType === "pdf" ? "← → pages · " : ""}Esc or E to close</span>
        <button className="viewer-close" onClick={closeViewer} aria-label="Close">
          ✕
        </button>
      </div>
      {fileType === "pdf" ? (
        <PdfView url={file} />
      ) : (
        <div className="viewer-content">
          <img src={file} alt={title} />
        </div>
      )}
    </div>
  );
}
