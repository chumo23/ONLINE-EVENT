import { useProgress } from "@react-three/drei";
import { useEffect, useRef, useState } from "react";
import { loadMap, useMapStore } from "../map/mapStore";
import { useWorldReady } from "../scene/WarmUp";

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
  const { active, loaded, total, errors } = useProgress();
  const worldReady = useWorldReady((s) => s.ready);
  const [ready, setReady] = useState(false);
  const [gone, setGone] = useState(false);
  const [tip] = useState(() => TIPS[Math.floor(Math.random() * TIPS.length)]!);
  const shownAt = useRef(performance.now());
  // Hooks must all run before the early return below (the overlay unmounts its content when done).
  const barRef = useRef<HTMLDivElement>(null);
  const pctRef = useRef<HTMLSpanElement>(null);
  useLoadingBar(barRef, pctRef);

  useEffect(() => {
    if (ready || mapStatus !== "ready" || active || !worldReady) return;
    // Wait until downloads have been idle for a moment (more may start as components mount).
    const wait = Math.max(SETTLE_MS, 600 - (performance.now() - shownAt.current));
    const t = setTimeout(() => setReady(true), wait);
    return () => clearTimeout(t);
  }, [ready, mapStatus, active, worldReady]);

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

  return (
    <div className={ready ? "loading-screen fade-out" : "loading-screen"} role="status" aria-live="polite">
      {/* Noot Noot jogs on the spot (side view, facing left) while the town loads */}
      <div className="loading-run">
        {/* Two frames shown in turn: left foot forward, then right foot forward */}
        <div className={`loading-mascot${ready ? " done" : ""}`} role="img" aria-label="Noot Noot, the event mascot">
          {[1, 2].map((n) => (
            <img key={n} className={`run-frame f${n}`} src={`/assets/ui/noot-run-${n}.png`} alt="" width={104} height={104} />
          ))}
        </div>
      </div>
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
          <div className="loading-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100}>
            <div ref={barRef} style={{ width: "0%" }} />
          </div>
          <div className="loading-detail">
            <span ref={pctRef}>0%</span> · {mapStatus !== "ready" ? "Fetching the map" : active && total > 0 ? `Downloading ${loaded} / ${total}` : worldReady ? "Ready" : "Preparing graphics…"}
          </div>
          <div className="loading-tip">{tip}</div>
        </>
      )}
    </div>
  );
}

/**
 * A bar that really moves: map 0–10 %, scene setup 10–30 %, downloads 30–80 % (files done /
 * total), then the graphics warm-up 80–97 % (no measurable progress there, so it eases forward
 * with time), and 100 % only when the town is actually ready. Never goes backwards.
 * Driven by a timer that reads the stores and writes the DOM directly: while the 3D scene is
 * being built React may hold back re-renders for seconds, and the bar must keep moving then.
 */
function useLoadingBar(bar: React.RefObject<HTMLDivElement | null>, label: React.RefObject<HTMLSpanElement | null>) {
  useEffect(() => {
    let shown = 0;
    let best = 0;
    let last = performance.now();
    let mapAt: number | null = null;
    let prepAt: number | null = null;
    const tick = () => {
      const now = performance.now();
      const dt = Math.min(0.25, Math.max(0, (now - last) / 1000));
      last = now;
      const mapReady = useMapStore.getState().status === "ready";
      const { active, progress, total } = useProgress.getState();
      const worldReady = useWorldReady.getState().ready;
      let target: number;
      if (mapReady && worldReady && !active) target = 100;
      else if (!mapReady) target = 3 + 7 * (1 - Math.exp(-now / 1500));
      else if (active && total > 0) {
        prepAt = null;
        target = 30 + 0.5 * Math.min(100, progress);
      } else if (total === 0) {
        mapAt ??= now;
        target = 10 + 20 * (1 - Math.exp(-(now - mapAt) / 2500));
      } else {
        prepAt ??= now;
        target = 80 + 17 * (1 - Math.exp(-(now - prepAt) / 2500));
      }
      best = Math.min(100, Math.max(best, target));
      shown = Math.max(0, shown + (best - shown) * (1 - Math.exp(-dt * 6)));
      if (best - shown < 0.3) shown = best;
      const pct = Math.round(shown);
      if (bar.current) {
        bar.current.style.width = `${pct}%`;
        bar.current.parentElement?.setAttribute("aria-valuenow", String(pct));
      }
      if (label.current) label.current.textContent = `${pct}%`;
    };
    tick();
    const id = setInterval(tick, 80);
    return () => clearInterval(id);
  }, [bar, label]);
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
