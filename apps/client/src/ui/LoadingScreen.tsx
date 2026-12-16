import { useProgress } from "@react-three/drei";
import { useEffect, useRef, useState } from "react";
import { loadMap, useMapStore } from "../map/mapStore";

const TIPS = [
  "Walk up to people to chat — the farther away, the quieter",
  "Press E to open boards, step onto the podium or take a seat",
  "In a hall seat you only hear whoever is on the podium",
  "Shift to run, C to sit",
  "Change your look any time from the top right",
  "Camera and mic buttons are at the bottom right",
];

/** How long the downloads must stay idle before the scene is considered ready (ms). */
const SETTLE_MS = 350;

/**
 * Full-screen loading overlay over the game: map fetch, then the 3D models (drei
 * useProgress = three's loading manager), then a short settle so the first frames
 * (shader compilation) happen behind it. Fades out; can't block the game forever.
 */
export function LoadingScreen() {
  const mapStatus = useMapStore((s) => s.status);
  const mapError = useMapStore((s) => s.error);
  const { active, progress, loaded, total, errors } = useProgress();
  const [ready, setReady] = useState(false);
  const [gone, setGone] = useState(false);
  const [tip] = useState(() => TIPS[Math.floor(Math.random() * TIPS.length)]!);
  const shownAt = useRef(performance.now());

  useEffect(() => {
    if (ready || mapStatus !== "ready" || active) return;
    // Wait until downloads have been idle for a moment (more may start as components mount).
    const wait = Math.max(SETTLE_MS, 600 - (performance.now() - shownAt.current));
    const t = setTimeout(() => setReady(true), wait);
    return () => clearTimeout(t);
  }, [ready, mapStatus, active]);

  // Safety net: never keep a slow or broken asset server from letting people in.
  useEffect(() => {
    if (mapStatus !== "ready") return;
    const t = setTimeout(() => setReady(true), 25000);
    return () => clearTimeout(t);
  }, [mapStatus]);

  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => setGone(true), 600); // after the CSS fade
    return () => clearTimeout(t);
  }, [ready]);

  if (gone) return errors.length ? <AssetErrorToast count={errors.length} /> : null;

  const pct = mapStatus !== "ready" ? 5 : total ? Math.max(8, Math.round(progress)) : 100;
  return (
    <div className={ready ? "loading-screen fade-out" : "loading-screen"} role="status" aria-live="polite">
      <div className="loading-flake">❄️</div>
      {mapStatus === "error" ? (
        <>
          <div>Couldn't load the map</div>
          <div className="loading-detail">{mapError}</div>
          <button className="link-button" onClick={() => void loadMap()}>
            Retry
          </button>
        </>
      ) : (
        <>
          <div>{mapStatus === "ready" ? "Setting up Snow Town…" : "Loading the Snow Town map…"}</div>
          <div className="loading-bar" aria-label={`${pct}%`}>
            <div style={{ width: `${pct}%` }} />
          </div>
          <div className="loading-detail">{total > 0 ? `Assets ${loaded} / ${total}` : " "}</div>
          <div className="loading-tip">💡 {tip}</div>
        </>
      )}
    </div>
  );
}

function AssetErrorToast({ count }: { count: number }) {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <div className="asset-error-toast" role="alert">
      {count} asset(s) failed to load; some objects may be missing.
      <button onClick={() => location.reload()}>Reload</button>
      <button onClick={() => setOpen(false)} aria-label="Close">✕</button>
    </div>
  );
}
