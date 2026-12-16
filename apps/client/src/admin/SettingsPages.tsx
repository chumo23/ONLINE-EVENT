import { defaultConfig, type EventInfo, type ProximityConfig, type PublicSettings } from "@ves/shared";
import { useEffect, useState } from "react";
import { ApiError, api } from "./api";
import { NumberField } from "./fields";

function useSettings() {
  const [s, setS] = useState<PublicSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<PublicSettings>("/settings").then(setS, (e) => setError(e instanceof ApiError ? e.message : "Couldn't load"));
  }, []);
  return { s, setS, error };
}

function SaveBar({ busy, message, error, onSave }: { busy: boolean; message: string | null; error: string[] | null; onSave: () => void }) {
  return (
    <div className="save-bar">
      <button className="btn primary" onClick={onSave} disabled={busy}>
        {busy ? "Saving…" : "Save & apply"}
      </button>
      {message && <span className="ok-text">{message}</span>}
      {error && (
        <ul className="error-text">
          {error.map((e, i) => (
            <li key={i}>{e}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** ISO → value for <input type="datetime-local"> in the admin's local time. */
function toLocalInput(iso: string) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function EventSettings() {
  const { s, error: loadError } = useSettings();
  const [form, setForm] = useState<EventInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[] | null>(null);
  useEffect(() => {
    if (s) setForm({ ...s.event, startsAt: toLocalInput(s.event.startsAt) });
  }, [s]);
  if (loadError) return <div className="page error-text">{loadError}</div>;
  if (!form) return <div className="page">Loading…</div>;

  const save = async () => {
    setBusy(true);
    setMsg(null);
    setErrors(null);
    try {
      // datetime-local has no zone: interpret it in the admin's time zone.
      const startsAt = form.startsAt ? new Date(form.startsAt).toISOString() : "";
      await api("/settings/event", { method: "PUT", json: { ...form, startsAt } });
      setMsg("✓ Saved — players online see it right away");
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.details?.length ? err.details : [err.message]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <h2>🎉 Event info</h2>
      <p className="hint">Shown on the character screen and at the top left of the game.</p>
      <label className="field-col">
        <span>Event name</span>
        <input value={form.name} maxLength={60} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      </label>
      <label className="field-col">
        <span>Starts at</span>
        <input type="datetime-local" value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} />
      </label>
      <label className="field-col">
        <span>Description</span>
        <textarea rows={6} maxLength={2000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
      </label>
      <SaveBar busy={busy} message={msg} error={errors} onSave={save} />
    </div>
  );
}

/** Volume vs distance, as the audio rule engine computes it. */
function FalloffChart({ p }: { p: ProximityConfig }) {
  const W = 420;
  const H = 140;
  const max = Math.max(p.unsubscribeDistance * 1.15, 5);
  const x = (d: number) => 30 + (d / max) * (W - 40);
  const y = (v: number) => 10 + (1 - v) * (H - 40);
  const valid = p.fullVolumeDistance < p.silentDistance && p.silentDistance <= p.unsubscribeDistance;
  return (
    <svg className="falloff" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Volume by distance">
      <line x1={30} y1={y(0)} x2={W - 10} y2={y(0)} stroke="#9aa7b8" />
      <line x1={30} y1={y(1)} x2={30} y2={y(0)} stroke="#9aa7b8" />
      {valid && (
        <>
          <polyline
            fill="none"
            stroke="#c4323a"
            strokeWidth={3}
            points={`${x(0)},${y(1)} ${x(p.fullVolumeDistance)},${y(1)} ${x(p.silentDistance)},${y(0)} ${x(max)},${y(0)}`}
          />
          <line x1={x(p.unsubscribeDistance)} y1={y(1)} x2={x(p.unsubscribeDistance)} y2={y(0)} stroke="#4a5b78" strokeDasharray="4 4" />
          <text x={x(p.fullVolumeDistance)} y={H - 12} textAnchor="middle">{p.fullVolumeDistance}m</text>
          <text x={x(p.silentDistance)} y={H - 12} textAnchor="middle">{p.silentDistance}m</text>
          <text x={x(p.unsubscribeDistance)} y={H - 1} textAnchor="middle" fill="#4a5b78">disconnect {p.unsubscribeDistance}m</text>
        </>
      )}
      <text x={4} y={y(1) + 4}>100%</text>
      <text x={12} y={y(0) + 4}>0</text>
    </svg>
  );
}

export function ProximitySettings() {
  const { s, error: loadError } = useSettings();
  const [p, setP] = useState<ProximityConfig | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[] | null>(null);
  useEffect(() => {
    if (s) setP(s.proximity);
  }, [s]);
  if (loadError) return <div className="page error-text">{loadError}</div>;
  if (!p) return <div className="page">Loading…</div>;

  const save = async () => {
    setBusy(true);
    setMsg(null);
    setErrors(null);
    try {
      await api("/settings/proximity", { method: "PUT", json: p });
      setMsg("✓ Saved — players online use the new distances right away");
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.details?.length ? err.details : [err.message]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <h2>🔊 Distance falloff</h2>
      <p className="hint">While walking around, voice and video fade with distance. Podium, seat and indoor/outdoor rules are not affected by these.</p>
      <NumberField label="Full volume" value={p.fullVolumeDistance} min={0.5} max={100} step={0.5} suffix="m" onCommit={(v) => setP({ ...p, fullVolumeDistance: v })} />
      <NumberField label="Silent at" value={p.silentDistance} min={1} max={100} step={0.5} suffix="m" onCommit={(v) => setP({ ...p, silentDistance: v })} />
      <NumberField label="Disconnect at" value={p.unsubscribeDistance} min={1} max={100} step={0.5} suffix="m" onCommit={(v) => setP({ ...p, unsubscribeDistance: v })} />
      <p className="hint">100% within the full-volume distance, fading linearly to 0 at the silent distance. Beyond the disconnect distance, that person's audio/video isn't received at all (saves bandwidth).</p>
      <FalloffChart p={p} />
      <div className="btn-row">
        <button className="btn" onClick={() => setP(defaultConfig.proximity)}>Reset to defaults</button>
      </div>
      <SaveBar busy={busy} message={msg} error={errors} onSave={save} />
    </div>
  );
}
