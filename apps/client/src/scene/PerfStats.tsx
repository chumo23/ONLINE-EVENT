import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import { useQualityStore } from "../game/quality";

/** Shown with `?stats` in the URL: FPS, draw calls, triangles, quality level. */
export const statsEnabled = new URLSearchParams(location.search).has("stats");

/**
 * Tiny performance overlay. Writes to its DOM node twice a second (no React state per frame).
 * Lives inside the Canvas; the overlay itself is appended to document.body.
 */
export function PerfStats() {
  const gl = useThree((s) => s.gl);
  const el = useRef<HTMLDivElement | null>(null);
  const acc = useRef({ frames: 0, time: 0, calls: 0, tris: 0 });

  useEffect(() => {
    const div = document.createElement("div");
    div.className = "perf-stats";
    document.body.appendChild(div);
    el.current = div;
    gl.info.autoReset = false; // count every pass (shadows + main) for the whole frame
    return () => {
      div.remove();
      gl.info.autoReset = true;
    };
  }, [gl]);

  // Runs before this frame's render, so gl.info still holds the previous frame's totals.
  // (A positive priority would take over rendering from R3F, so keep the default.)
  useFrame((_, dt) => {
    const a = acc.current;
    a.frames++;
    a.time += dt;
    a.calls += gl.info.render.calls;
    a.tris += gl.info.render.triangles;
    gl.info.reset();
    if (a.time < 0.5 || !el.current) return;
    const fps = a.frames / a.time;
    el.current.textContent =
      `${fps.toFixed(0)} FPS · ${Math.round(a.calls / a.frames)} draw calls · ` +
      `${(a.tris / a.frames / 1000).toFixed(0)}k triangles · quality ${useQualityStore.getState().level} · dpr ${gl.getPixelRatio().toFixed(2)}`;
    a.frames = a.time = a.calls = a.tris = 0;
  });
  return null;
}
