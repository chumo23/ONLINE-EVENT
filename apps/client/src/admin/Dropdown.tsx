import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

export interface DropdownOption<T extends string | number> {
  value: T;
  label: string;
  /** Heading the option is listed under (options of one group should be adjacent). */
  group?: string;
  /** Extra words the search box matches (e.g. an asset's tags). */
  keywords?: string;
}

/**
 * Replacement for <select> in the editor:
 * - stays open after picking, so you can keep trying options (closes on outside click / Esc / the button);
 * - `onPreview(value)` while the mouse (or arrow keys) is on an option, `onPreview(null)` when it leaves,
 *   so the map can show the option before it is chosen;
 * - a search box when the list is long.
 */
export function Dropdown<T extends string | number>({
  value,
  options,
  onChange,
  onPreview,
  disabled,
  title,
  placeholder,
  renderLabel,
}: {
  value: T;
  options: DropdownOption<T>[];
  onChange: (v: T) => void;
  onPreview?: (v: T | null) => void;
  disabled?: boolean;
  title?: string;
  placeholder?: string;
  renderLabel?: (o: DropdownOption<T>) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<T | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: 0, top: 0, minWidth: 0, maxHeight: 300 });

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter((o) => o.label.toLowerCase().includes(q) || (o.group ?? "").toLowerCase().includes(q) || (o.keywords ?? "").toLowerCase().includes(q)) : options;
  }, [options, query]);

  const close = () => {
    setOpen(false);
    setQuery("");
    setActive(null);
    onPreview?.(null);
  };

  // Place the panel under (or above) the button; it is portalled so toolbars don't clip it.
  useLayoutEffect(() => {
    if (!open || !button.current) return;
    const r = button.current.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - 12;
    const above = r.top - 12;
    const up = below < 220 && above > below;
    const maxHeight = Math.min(420, up ? above : below);
    setPos({ left: Math.min(r.left, window.innerWidth - 260), top: up ? r.top - maxHeight - 4 : r.bottom + 4, minWidth: r.width, maxHeight });
  }, [open]);

  // Bring the current value into view when opening.
  useEffect(() => {
    if (open) panel.current?.querySelector<HTMLElement>(".dd-option.current")?.scrollIntoView({ block: "nearest" });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !button.current?.contains(t)) close();
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Stop previewing if the component goes away mid-hover.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => onPreview?.(null), []);

  const hover = (v: T | null) => {
    setActive(v);
    onPreview?.(v);
  };

  const onKey = (e: React.KeyboardEvent) => {
    e.stopPropagation(); // the editor's shortcuts (Delete, Q/E, arrows) must not fire
    if (e.key === "Escape") return close();
    const i = shown.findIndex((o) => o.value === (active ?? value));
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = shown[Math.max(0, Math.min(shown.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))];
      if (next) {
        hover(next.value);
        panel.current?.querySelector<HTMLElement>(`[data-i="${shown.indexOf(next)}"]`)?.scrollIntoView({ block: "nearest" });
      }
    }
    if (e.key === "Enter" && active !== null) {
      e.preventDefault();
      onChange(active);
    }
  };

  const current = options.find((o) => o.value === value);
  let lastGroup: string | undefined;
  return (
    <>
      <button
        ref={button}
        type="button"
        className={`dd-button${open ? " open" : ""}`}
        disabled={disabled}
        title={title}
        onClick={() => (open ? close() : setOpen(true))}
        onKeyDown={(e) => {
          if (!open && (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            setOpen(true);
          } else if (open) onKey(e);
        }}
      >
        <span className="dd-label">{current ? (renderLabel ? renderLabel(current) : current.label) : (placeholder ?? "—")}</span>
        <span className="dd-caret">▾</span>
      </button>
      {open &&
        createPortal(
          <div
            ref={panel}
            className="dd-panel"
            style={{ left: pos.left, top: pos.top, minWidth: pos.minWidth, maxHeight: pos.maxHeight }}
            onKeyDown={onKey}
            onMouseLeave={() => hover(null)}
          >
            {options.length > 12 && (
              <input className="dd-search" autoFocus placeholder="Search…" value={query} onChange={(e) => setQuery(e.target.value)} />
            )}
            <div className="dd-list" role="listbox">
              {shown.map((o, i) => {
                const head = o.group !== lastGroup ? o.group : undefined;
                lastGroup = o.group;
                return (
                  <div key={String(o.value)}>
                    {head && <div className="dd-group">{head}</div>}
                    <div
                      data-i={i}
                      role="option"
                      aria-selected={o.value === value}
                      className={`dd-option${o.value === value ? " current" : ""}${o.value === active ? " active" : ""}`}
                      onMouseEnter={() => hover(o.value)}
                      onMouseDown={(e) => e.preventDefault()} // keep focus in the search box
                      onClick={() => onChange(o.value)}
                    >
                      <span className="dd-check">{o.value === value ? "✓" : ""}</span>
                      {renderLabel ? renderLabel(o) : o.label}
                    </div>
                  </div>
                );
              })}
              {!shown.length && <div className="dd-empty">No match</div>}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
