import { useFrame } from "@react-three/fiber";
import type { MeshToonMaterial } from "three";

/**
 * Eave lights on the generated cabins: their bulb materials (shared by every cabin) are
 * registered here in two groups that fade in and out opposite each other. One small
 * update per material per frame, whatever the number of cabins.
 */
const groups: [Set<MeshToonMaterial>, Set<MeshToonMaterial>] = [new Set(), new Set()];
const base = new WeakMap<MeshToonMaterial, number>();

export function registerTwinkle(material: MeshToonMaterial, group: 0 | 1) {
  base.set(material, material.emissiveIntensity);
  groups[group].add(material);
}

const SPEED = 1.6; // radians per second

/** Fire materials (fireplaces, candles): a fast, irregular flicker. */
const flames: { m: MeshToonMaterial; base: number; seed: number }[] = [];
export function registerFlicker(material: MeshToonMaterial) {
  flames.push({ m: material, base: material.emissiveIntensity, seed: flames.length * 1.7 });
}

export function Twinkle() {
  useFrame(({ clock }) => {
    const t = clock.elapsedTime * SPEED;
    for (const g of [0, 1] as const) {
      // Mostly on, dipping to ~25% for a moment; group 1 is half a cycle behind.
      const wave = 0.5 + 0.5 * Math.sin(t + g * Math.PI);
      const k = 0.25 + 0.75 * Math.min(1, wave * 1.6);
      for (const m of groups[g]) m.emissiveIntensity = (base.get(m) ?? 1) * k;
    }
    const f = clock.elapsedTime;
    for (const fl of flames) {
      const n = Math.sin(f * 9.1 + fl.seed) * 0.5 + Math.sin(f * 15.3 + fl.seed * 2) * 0.3 + Math.sin(f * 4.2 + fl.seed) * 0.2;
      fl.m.emissiveIntensity = fl.base * (0.85 + 0.25 * n);
    }
  });
  return null;
}
