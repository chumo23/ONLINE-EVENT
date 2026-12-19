/**
 * Audio rule engine: decides how loud / how visible one player is to another.
 *
 * This is the ONLY place audio/video visibility rules live. The client just
 * applies the result to LiveKit tracks (volume, subscription) and the video
 * billboard (opacity). Add new rules here, in SPEC.md priority order, with tests.
 */
import type { ProximityConfig } from "./config";
import type { Vec3 } from "./types";

/** Interactive components that change who can hear whom (SPEC.md "interactive components"). */
export type ComponentKind = "podium" | "seat";

/** The building a player is in; OUTDOORS when on the city streets. */
export const OUTDOORS = "";

export interface AudioParticipant {
  position: Vec3;
  /** Building id, or OUTDOORS (""). */
  buildingId: string;
  /** Component the player is currently using, or null. */
  component: ComponentKind | null;
  /** Seated at a game table: that table's id (its team talks together). */
  table?: string | null;
}

export interface AudioWorld {
  proximity: ProximityConfig;
}

export interface Audibility {
  /** 0..1, applied to RemoteAudioTrack.setVolume(). */
  volume: number;
  /** 0..1, applied to the video billboard's opacity. */
  videoOpacity: number;
  /** false = unsubscribe the speaker's tracks (saves bandwidth). */
  subscribed: boolean;
}

export const FULL: Readonly<Audibility> = Object.freeze({ volume: 1, videoOpacity: 1, subscribed: true });
export const SILENT: Readonly<Audibility> = Object.freeze({ volume: 0, videoOpacity: 0, subscribed: false });

/** Straight-line distance between two points (m). */
export function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/**
 * Linear falloff: 1 within fullVolumeDistance, 0 at silentDistance and beyond.
 * Tolerates a misconfigured range (silent <= full) by switching hard at fullVolumeDistance.
 */
export function proximityGain(dist: number, p: ProximityConfig): number {
  if (!(dist >= 0)) return 0; // NaN / negative
  if (dist <= p.fullVolumeDistance) return 1;
  if (dist >= p.silentDistance) return 0;
  return (p.silentDistance - dist) / (p.silentDistance - p.fullVolumeDistance);
}

/**
 * How well `listener` can hear and see `speaker`.
 *
 * Priority (SPEC.md):
 *   1. Speaker on the podium → everyone in the same building hears/sees them at 100%.
 *   2. Both seated at the same game table → they hear and see each other at 100% (a team).
 *   3. Listener sitting in a seat → hears only the podium, everyone else 0.
 *   4. Speaker sitting in a seat → nobody hears them.
 *   5. Not in the same building (one inside, one outside, or different buildings) → 0.
 *   6. Otherwise → distance falloff (full within fullVolumeDistance, linear to 0 at
 *      silentDistance, unsubscribed beyond unsubscribeDistance).
 */
export function getAudibility(listener: AudioParticipant, speaker: AudioParticipant, world: AudioWorld): Audibility {
  const sameBuilding = listener.buildingId === speaker.buildingId;

  // 1. Podium broadcasts to the whole building, no falloff.
  if (speaker.component === "podium" && sameBuilding) return { ...FULL };
  // 2. A team at a game table talks together (and nobody else hears them, see 3–4).
  if (listener.component === "seat" && speaker.component === "seat" && listener.table && listener.table === speaker.table && sameBuilding) return { ...FULL };
  // 3. A seated listener is in a private bubble: only the podium gets through (handled above).
  if (listener.component === "seat") return { ...SILENT };
  // 4. A seated speaker cannot be heard by anyone.
  if (speaker.component === "seat") return { ...SILENT };
  // 5. Walls: different spaces never hear each other.
  if (!sameBuilding) return { ...SILENT };

  // 6. Distance falloff.
  const p = world.proximity;
  const dist = distance(listener.position, speaker.position);
  if (!(dist <= p.unsubscribeDistance)) return { ...SILENT }; // also catches NaN
  const gain = proximityGain(dist, p);
  return { volume: gain, videoOpacity: gain, subscribed: true };
}

/**
 * `NetPlayer.usingComponent` is "<kind>:<id>" (e.g. "seat:hall-row3-7") or "" for none.
 * These helpers keep that encoding in one place.
 */
export function formatUsingComponent(kind: ComponentKind, id: string): string {
  return `${kind}:${id}`;
}

export function parseUsingComponent(value: string): { kind: ComponentKind; id: string } | null {
  const i = value.indexOf(":");
  if (i <= 0 || i === value.length - 1) return null;
  const kind = value.slice(0, i);
  if (kind !== "podium" && kind !== "seat") return null;
  return { kind, id: value.slice(i + 1) };
}

/** Builds the rule-engine view of a synced player. */
export function toAudioParticipant(p: { x: number; y: number; z: number; buildingId: string; usingComponent: string }): AudioParticipant {
  return {
    position: { x: p.x, y: p.y, z: p.z },
    buildingId: p.buildingId,
    component: parseUsingComponent(p.usingComponent)?.kind ?? null,
  };
}
