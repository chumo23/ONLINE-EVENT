import { CanvasTexture } from "three";

let glowTexture: CanvasTexture | null = null;

/** Soft white radial dot (lamp halos, light pools); tint it with the material colour. */
export function getGlowTexture() {
  if (!glowTexture) {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const ctx = c.getContext("2d")!;
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.25, "rgba(255,255,255,0.55)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    glowTexture = new CanvasTexture(c);
  }
  return glowTexture;
}
