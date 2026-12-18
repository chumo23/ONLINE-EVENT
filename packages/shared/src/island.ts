/**
 * The map is an island. The whole ground square (±groundHalfSize) is land, so everything
 * placed on the map stays dry; around it runs a beach whose coastline wobbles in and out,
 * then sea. Players stop just before the waterline.
 *
 * One shape, used everywhere so client and server agree:
 *   - client physics walls along the shore and the ground / water look (Ground.tsx),
 *   - the server's move clamp (clampToLand),
 *   - the world bounds and where the interior rooms are placed (map.ts).
 *
 * Shape: a point is on land when its distance to the ground square is at most the local
 * beach width `beachAt(angle)`, i.e. a rounded square with a wavy edge.
 */
import { defaultConfig, type IslandConfig } from "./config";

export interface IslandShape {
  /** Half side of the ground square (m), always land. */
  half: number;
  beach: number;
  wobble: number;
  wallInset: number;
}

export function islandShape(groundHalfSize: number, cfg: IslandConfig = defaultConfig.island): IslandShape {
  // The coastline never comes closer than 1 m to the ground square.
  const wobble = Math.max(0, Math.min(cfg.wobble, cfg.beach - 1));
  return { half: groundHalfSize, beach: cfg.beach, wobble, wallInset: cfg.wallInset };
}

/** Wave pattern in [-1, 1] around the island; whole frequencies so it joins up at ±π. */
function wave(angle: number): number {
  return 0.5 * Math.sin(7 * angle + 1.3) + 0.3 * Math.sin(13 * angle + 0.4) + 0.2 * Math.sin(23 * angle + 2.1);
}

/** Beach width (m) from the ground square to the waterline, in the direction `angle`. */
export function beachAt(s: IslandShape, angle: number): number {
  return s.beach + s.wobble * wave(angle);
}

/** Distance (m) from (x, z) to the ground square; 0 inside it. */
export function distanceToSquare(s: IslandShape, x: number, z: number): number {
  return Math.hypot(Math.max(Math.abs(x) - s.half, 0), Math.max(Math.abs(z) - s.half, 0));
}

/** Signed distance (m) past the waterline: negative on land, positive in the sea. */
export function seaDepthAt(s: IslandShape, x: number, z: number): number {
  return distanceToSquare(s, x, z) - beachAt(s, Math.atan2(z, x));
}

/** True when a player may stand at (x, z): on land, not past the shore wall. */
export function isOnLand(s: IslandShape, x: number, z: number, slack = 0): boolean {
  return seaDepthAt(s, x, z) <= -s.wallInset + slack;
}

/**
 * Pulls a point in the sea back to the shore (towards the nearest point of the ground
 * square), just inside the wall. Points on land are returned unchanged.
 */
export function clampToLand(s: IslandShape, x: number, z: number): { x: number; z: number } {
  if (isOnLand(s, x, z)) return { x, z };
  const nx = Math.max(-s.half, Math.min(s.half, x));
  const nz = Math.max(-s.half, Math.min(s.half, z));
  // Bisect between the square (land) and the point (sea); `lo` always stays on land.
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (isOnLand(s, nx + (x - nx) * mid, nz + (z - nz) * mid)) lo = mid;
    else hi = mid;
  }
  return { x: nx + (x - nx) * lo, z: nz + (z - nz) * lo };
}

/** Largest |x| or |z| of any land (m): the island fits in a square of this half side. */
export function islandHalfExtent(s: IslandShape): number {
  return s.half + s.beach + s.wobble;
}

/**
 * Points along the shore wall (a closed loop, counter-clockwise, `inset` m before the
 * waterline), found by walking out from the centre in `segments` directions.
 */
export function shoreLoop(s: IslandShape, segments: number, inset = s.wallInset): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2 - Math.PI;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    // seaDepthAt grows monotonically along a ray from the centre: bisect for the wall.
    let lo = 0;
    let hi = islandHalfExtent(s) * Math.SQRT2 + 1;
    for (let k = 0; k < 28; k++) {
      const mid = (lo + hi) / 2;
      if (seaDepthAt(s, dx * mid, dz * mid) <= -inset) lo = mid;
      else hi = mid;
    }
    out.push({ x: dx * lo, z: dz * lo });
  }
  return out;
}
