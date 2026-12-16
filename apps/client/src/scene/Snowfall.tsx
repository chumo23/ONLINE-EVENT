import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { qualitySettings, useQualityStore } from "../game/quality";
import { BufferAttribute, BufferGeometry, CanvasTexture, Points } from "three";
import { localPlayer } from "../game/playerRef";

const COUNT = 3000;
/** Snow lives in a box around the player so it is always visible but cheap. */
const RANGE_XZ = 40;
const HEIGHT = 20;

function makeFlakeTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.5, "rgba(255,255,255,0.8)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  return new CanvasTexture(c);
}

export function Snowfall() {
  const points = useRef<Points>(null);
  // Fewer flakes on lower quality levels (only the first `count` are drawn and updated).
  const count = Math.round(COUNT * qualitySettings(useQualityStore((s) => s.level)).snow);

  const { geometry, speeds, phases } = useMemo(() => {
    const positions = new Float32Array(COUNT * 3);
    const speeds = new Float32Array(COUNT);
    const phases = new Float32Array(COUNT);
    for (let i = 0; i < COUNT; i++) {
      positions[i * 3] = (Math.random() - 0.5) * RANGE_XZ;
      positions[i * 3 + 1] = Math.random() * HEIGHT;
      positions[i * 3 + 2] = (Math.random() - 0.5) * RANGE_XZ;
      speeds[i] = 0.8 + Math.random() * 1.2;
      phases[i] = Math.random() * Math.PI * 2;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(positions, 3));
    return { geometry, speeds, phases };
  }, []);
  const texture = useMemo(makeFlakeTexture, []);
  useEffect(() => geometry.setDrawRange(0, count), [geometry, count]);

  useFrame((state, delta) => {
    const outdoors = localPlayer.buildingId === "";
    if (points.current) points.current.visible = outdoors;
    if (!outdoors) return; // nothing to animate indoors
    const dt = Math.min(delta, 0.1);
    const t = state.clock.elapsedTime;
    const attr = geometry.attributes.position as BufferAttribute;
    const arr = attr.array as Float32Array;
    const half = RANGE_XZ / 2;
    for (let i = 0; i < count; i++) {
      const ix = i * 3;
      arr[ix + 1]! -= speeds[i]! * dt;
      // Gentle sideways drift
      arr[ix]! += Math.sin(t * 0.6 + phases[i]!) * 0.25 * dt;
      if (arr[ix + 1]! < 0) arr[ix + 1] = HEIGHT;
      // Wrap around the box (box is centred on the player via the parent position)
      if (arr[ix]! > half) arr[ix]! -= RANGE_XZ;
      else if (arr[ix]! < -half) arr[ix]! += RANGE_XZ;
    }
    attr.clearUpdateRanges();
    attr.addUpdateRange(0, count * 3);
    attr.needsUpdate = true;

    // Keep the snow box centred on the player. Moving the box and shifting every flake
    // back by the same amount keeps flakes in place; only those that leave the box wrap.
    if (points.current) {
      const p = localPlayer.position;
      const pos = points.current.position;
      const dx = p.x - pos.x;
      const dz = p.z - pos.z;
      if (Math.abs(dx) > 1 || Math.abs(dz) > 1) {
        // Shift the box and compensate flakes so nothing visibly jumps.
        pos.x += dx;
        pos.z += dz;
        for (let i = 0; i < count; i++) {
          const ix = i * 3;
          arr[ix]! -= dx;
          arr[ix + 2]! -= dz;
          if (arr[ix]! > half) arr[ix]! -= RANGE_XZ;
          else if (arr[ix]! < -half) arr[ix]! += RANGE_XZ;
          if (arr[ix + 2]! > half) arr[ix + 2]! -= RANGE_XZ;
          else if (arr[ix + 2]! < -half) arr[ix + 2]! += RANGE_XZ;
        }
      }
    }
  });

  return (
    <points ref={points} geometry={geometry} frustumCulled={false}>
      <pointsMaterial
        map={texture}
        size={0.18}
        sizeAttenuation
        transparent
        depthWrite={false}
        opacity={0.95}
      />
    </points>
  );
}
