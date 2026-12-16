import { useEffect, useRef } from "react";
import { create } from "zustand";

/**
 * In-page confirmation dialog. Replaces window.confirm(), which some embedded browsers
 * (e.g. the Claude desktop app's browser pane) answer with "Cancel" without showing it.
 *
 *   if (!(await askConfirm({ title: "Publish?", message: "…", confirmLabel: "Publish" }))) return;
 */

export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

interface Pending extends ConfirmOptions {
  resolve: (ok: boolean) => void;
}

const useConfirmStore = create<{ pending: Pending | null }>(() => ({ pending: null }));

export function askConfirm(options: ConfirmOptions): Promise<boolean> {
  useConfirmStore.getState().pending?.resolve(false); // only one at a time
  return new Promise((resolve) => useConfirmStore.setState({ pending: { ...options, resolve } }));
}

function answer(ok: boolean) {
  const p = useConfirmStore.getState().pending;
  useConfirmStore.setState({ pending: null });
  p?.resolve(ok);
}

/** Render once (AdminApp's Shell). */
export function ConfirmHost() {
  const pending = useConfirmStore((s) => s.pending);
  const okRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!pending) return;
    okRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        answer(false);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [pending]);

  if (!pending) return null;
  return (
    <div className="confirm-backdrop" onMouseDown={(e) => e.target === e.currentTarget && answer(false)}>
      <div className="confirm-box" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title">
        <h3 id="confirm-title">{pending.title}</h3>
        {pending.message && <p>{pending.message}</p>}
        <div className="confirm-actions">
          <button className="btn" onClick={() => answer(false)}>
            {pending.cancelLabel ?? "Cancel"}
          </button>
          <button ref={okRef} className={`btn ${pending.danger ? "danger" : "primary"}`} onClick={() => answer(true)}>
            {pending.confirmLabel ?? "OK"}
          </button>
        </div>
      </div>
    </div>
  );
}
