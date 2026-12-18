import { useEffect, useState, type ReactNode } from "react";

/** Number input that commits on Enter / blur (one undo step per edit, not per keystroke). */
export function NumberField({
  label,
  value,
  onCommit,
  step = 0.1,
  min,
  max,
  suffix,
}: {
  label: string;
  value: number;
  onCommit: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
  suffix?: string;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const v = Number(text);
    if (text.trim() === "" || !Number.isFinite(v)) return setText(String(value));
    const clamped = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v));
    if (clamped !== value) onCommit(clamped);
    else setText(String(value));
  };
  return (
    <label className="field-row">
      <span>{label}</span>
      <input
        type="number"
        step={step}
        min={min}
        max={max}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") setText(String(value));
        }}
      />
      {suffix && <em>{suffix}</em>}
    </label>
  );
}

/** Text input that commits on Enter / blur. */
export function TextField({ label, value, onCommit, maxLength }: { label: string; value: string; onCommit: (v: string) => void; maxLength?: number }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <label className="field-row">
      <span>{label}</span>
      <input
        value={text}
        maxLength={maxLength}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => text !== value && onCommit(text)}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      />
    </label>
  );
}

/** Multi-line text, one entry per line (empty lines dropped); commits on blur. */
export function LinesField({ label, value, onCommit, maxLines, maxLength }: { label: string; value: string[]; onCommit: (v: string[]) => void; maxLines: number; maxLength: number }) {
  const joined = value.join("\n");
  const [text, setText] = useState(joined);
  useEffect(() => setText(joined), [joined]);
  const commitText = () => {
    const lines = text
      .split("\n")
      .map((l) => l.trim().slice(0, maxLength))
      .filter(Boolean)
      .slice(0, maxLines);
    if (lines.length && lines.join("\n") !== joined) onCommit(lines);
    else setText(joined);
  };
  return (
    <label className="field-row lines">
      <span>{label}</span>
      <textarea value={text} rows={Math.min(8, Math.max(3, value.length + 1))} onChange={(e) => setText(e.target.value)} onBlur={commitText} />
    </label>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="panel-section">
      <h3>{title}</h3>
      {children}
    </section>
  );
}
