import { DataTexture, NearestFilter, RedFormat } from "three";

let gradient: DataTexture | null = null;

/** 3-step gradient map that gives MeshToonMaterial its cel-shaded bands. */
export function getToonGradient(): DataTexture {
  if (!gradient) {
    const steps = new Uint8Array([90, 170, 255]);
    gradient = new DataTexture(steps, steps.length, 1, RedFormat);
    gradient.minFilter = NearestFilter;
    gradient.magFilter = NearestFilter;
    gradient.generateMipmaps = false;
    gradient.needsUpdate = true;
  }
  return gradient;
}
