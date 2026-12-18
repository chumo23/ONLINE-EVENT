import { useProgress } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { useEffect } from "react";
import { create } from "zustand";

/** True once the town is mounted and its shaders are compiled (the loading screen waits for it). */
export const useWorldReady = create<{ ready: boolean }>(() => ({ ready: false }));

const FRAMES_BEFORE_COMPILE = 3;
/** Never hold the loading screen longer than this for the shader warm-up (ms): it is only an optimisation. */
const WARM_UP_TIMEOUT_MS = 4000;

/**
 * Compiling every material's shader happens on the first frame that draws it, which can
 * freeze the game for seconds on Windows graphics drivers. Once downloads are done, this
 * compiles them all up front (in parallel where the driver allows) behind the loading screen.
 */
export function WarmUp() {
  const { gl, scene, camera } = useThree();
  const { active } = useProgress();

  if (import.meta.env.DEV) (window as unknown as { __warm: unknown }).__warm = { gl, scene, camera };
  useEffect(() => {
    if (import.meta.env.DEV) console.info(`[warm-up] effect: active=${active} ready=${useWorldReady.getState().ready}`);
    if (active || useWorldReady.getState().ready) return;
    let cancelled = false;
    let frames = 0;
    let raf = 0;
    const start = () => {
      if (cancelled) return;
      // Give the models a few frames to finish parsing and mount.
      if (++frames < FRAMES_BEFORE_COMPILE) {
        raf = requestAnimationFrame(start);
        return;
      }
      const t0 = performance.now();
      if (import.meta.env.DEV) console.info("[warm-up] compiling shaders…");
      const timeout = new Promise<"timeout">((r) => setTimeout(() => r("timeout"), WARM_UP_TIMEOUT_MS));
      Promise.race([gl.compileAsync(scene, camera).then(() => "ok" as const), timeout])
        .catch(() => "error" as const)
        .then((how) => {
          if (cancelled) return;
          if (import.meta.env.DEV) console.info(`[warm-up] shaders ${how} after ${Math.round(performance.now() - t0)} ms`);
          useWorldReady.setState({ ready: true });
        });
    };
    raf = requestAnimationFrame(start);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [active, gl, scene, camera]);

  // Leaving the game (back to the creator) unmounts the world: warm up again next time.
  useEffect(() => () => useWorldReady.setState({ ready: false }), []);
  return null;
}
