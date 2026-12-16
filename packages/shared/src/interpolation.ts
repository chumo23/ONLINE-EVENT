/**
 * Snapshot interpolation for remote players.
 *
 * Network updates arrive ~15–20 times per second and with jitter. Each remote player
 * keeps a short buffer of timestamped snapshots, and is drawn slightly in the past
 * (renderTime = now - interpolationDelay) so its position can be interpolated
 * between two real snapshots instead of jumping from one to the next.
 */

export interface Snapshot {
  /** Local time the snapshot was received (ms). */
  t: number;
  x: number;
  y: number;
  z: number;
  rotY: number;
}

export interface Pose {
  x: number;
  y: number;
  z: number;
  rotY: number;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Interpolates angles the short way round (e.g. 170° → -170° passes through 180°). */
export function lerpAngle(a: number, b: number, t: number): number {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * t;
}

/**
 * Adds a snapshot, keeping the buffer ordered and bounded.
 * A jump larger than `teleportDistance` clears the history so the player snaps.
 */
export function pushSnapshot(buffer: Snapshot[], snap: Snapshot, teleportDistance: number, maxLength = 32): void {
  const last = buffer[buffer.length - 1];
  if (last) {
    if (snap.t < last.t) return; // out of order: ignore
    const dist = Math.hypot(snap.x - last.x, snap.y - last.y, snap.z - last.z);
    if (dist > teleportDistance) buffer.length = 0;
  }
  buffer.push(snap);
  if (buffer.length > maxLength) buffer.splice(0, buffer.length - maxLength);
}

/** Drops snapshots that are no longer needed (keeps the last one at or before renderTime). */
export function pruneSnapshots(buffer: Snapshot[], renderTime: number): void {
  let i = 0;
  while (i + 1 < buffer.length && buffer[i + 1]!.t <= renderTime) i++;
  if (i > 0) buffer.splice(0, i);
}

/**
 * Pose at `renderTime`. Interpolates between the two snapshots around it; past the
 * newest snapshot it extrapolates along the last velocity for up to `maxExtrapolationMs`,
 * then holds. Returns null for an empty buffer.
 */
export function sampleSnapshots(buffer: readonly Snapshot[], renderTime: number, maxExtrapolationMs: number): Pose | null {
  const first = buffer[0];
  if (!first) return null;
  if (buffer.length === 1 || renderTime <= first.t) return { x: first.x, y: first.y, z: first.z, rotY: first.rotY };

  for (let i = 0; i + 1 < buffer.length; i++) {
    const a = buffer[i]!;
    const b = buffer[i + 1]!;
    if (renderTime <= b.t) {
      const span = b.t - a.t;
      const k = span > 0 ? (renderTime - a.t) / span : 1;
      return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k), rotY: lerpAngle(a.rotY, b.rotY, k) };
    }
  }

  // renderTime is past the newest snapshot: extrapolate a little, then hold.
  const a = buffer[buffer.length - 2]!;
  const b = buffer[buffer.length - 1]!;
  const span = b.t - a.t;
  const ahead = Math.min(renderTime - b.t, maxExtrapolationMs);
  if (span <= 0) return { x: b.x, y: b.y, z: b.z, rotY: b.rotY };
  const k = ahead / span;
  return { x: b.x + (b.x - a.x) * k, y: b.y + (b.y - a.y) * k, z: b.z + (b.z - a.z) * k, rotY: b.rotY };
}
