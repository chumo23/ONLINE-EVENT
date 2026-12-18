import { Canvas, useFrame, useThree } from "@react-three/fiber";
import type { Appearance } from "@ves/shared";
import { Suspense, useEffect, useMemo, useRef } from "react";
import { create } from "zustand";
import { Character } from "../character/Character";

/**
 * Picture thumbnails for the character creator's options. One small hidden canvas renders
 * each requested look once (in order) and stores it as a data URL; finished pictures are
 * cached by look, so only new colour combinations are rendered again.
 */

export type Framing = "head" | "body";

export interface ThumbJob {
  key: string;
  appearance: Appearance;
  framing: Framing;
}

export const thumbKey = (a: Appearance, framing: Framing) =>
  `${framing}|${a.body}|${a.hair}|${a.outfitStyle}|${a.skin}|${a.hairColor}|${a.outfit}`;

const useThumbStore = create<{ urls: Record<string, string> }>(() => ({ urls: {} }));
export const useThumb = (key: string) => useThumbStore((s) => s.urls[key]);

const SIZE = 112;
const VIEW: Record<Framing, { pos: [number, number, number]; look: [number, number, number]; fov: number }> = {
  head: { pos: [0.55, 1.12, 1.55], look: [0, 0.98, 0], fov: 28 },
  body: { pos: [0.75, 0.8, 2.75], look: [0, 0.62, 0], fov: 28 },
};

/** Renders one look; after a few frames (so the idle pose is applied) saves the picture. */
function Shot({ job, onDone }: { job: ThumbJob; onDone: (url: string) => void }) {
  const { gl, camera } = useThree();
  const frames = useRef(0);
  const elapsed = useRef(0);
  const done = useRef(false);
  useEffect(() => {
    const v = VIEW[job.framing];
    camera.position.set(...v.pos);
    camera.lookAt(...v.look);
    if ("fov" in camera) {
      (camera as { fov: number }).fov = v.fov;
      (camera as unknown as { updateProjectionMatrix(): void }).updateProjectionMatrix();
    }
  }, [camera, job.framing]);
  useFrame((_, dt) => {
    if (done.current) return;
    // Wait until the idle pose has faded in (0.2 s) and been drawn: toDataURL reads the last
    // drawn frame (preserveDrawingBuffer).
    elapsed.current += Math.min(dt, 0.1);
    if (++frames.current < 4 || elapsed.current < 0.45) return;
    done.current = true;
    onDone(gl.domElement.toDataURL("image/png"));
  });
  return <Character appearance={job.appearance} animation="idle" />;
}

/** Mount while thumbnails are wanted; renders the jobs that aren't cached yet, then idles. */
export function ThumbnailBaker({ jobs }: { jobs: ThumbJob[] }) {
  const urls = useThumbStore((s) => s.urls);
  const todo = useMemo(() => jobs.filter((j) => !urls[j.key]), [jobs, urls]);
  const job = todo[0];
  // One canvas for as long as the creator is open: creating a new WebGL context for every
  // batch of pictures made browsers drop their oldest context (the turntable) -> "graphics
  // card stopped responding". When idle it just stops drawing.
  return (
    <div className="thumb-baker" aria-hidden>
      <Canvas
        frameloop={job ? "always" : "never"}
        gl={{ preserveDrawingBuffer: true, alpha: true, antialias: true }}
        dpr={1}
        style={{ width: SIZE, height: SIZE }}
        camera={{ fov: 28, near: 0.05, far: 20 }}
      >
        <hemisphereLight args={["#eaf4ff", "#9fb3c8", 1.3]} />
        <directionalLight position={[3, 5, 4]} intensity={1.6} />
        <Suspense fallback={null}>
          {job && <Shot key={job.key} job={job} onDone={(url) => useThumbStore.setState((s) => ({ urls: { ...s.urls, [job.key]: url } }))} />}
        </Suspense>
      </Canvas>
    </div>
  );
}
