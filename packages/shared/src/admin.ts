/**
 * Admin-editable data (stage 7): event info and the distance falloff parameters,
 * plus pure helpers used by the /admin map editor. Validation lives here so the
 * server (which stores the data) and the editor (which shows errors) agree.
 */
import type { ProximityConfig } from "./config";
import {
  buildingAt,
  inRect,
  pickSpawn,
  type InteriorLayout,
  type MapDocument,
  type MapObject,
  type SeatObject,
} from "./map";

/* ------------------------------------------------------------------ */
/* Event info (SPEC "event info")                                            */
/* ------------------------------------------------------------------ */

export interface EventInfo {
  /** Event name, shown in the HUD and on the character creator. */
  name: string;
  /** Start time as an ISO-8601 string ("" = not set). */
  startsAt: string;
  /** Free-text introduction (plain text, newlines allowed). */
  description: string;
}

export const DEFAULT_EVENT: EventInfo = {
  name: "Winter Snow Town Carnival",
  startsAt: "",
  description: "Walk up to people to chat, explore the gallery, grab a hot cocoa, and catch the show at the Christmas Hall tonight!",
};

export const EVENT_LIMITS = { name: 60, description: 2000 } as const;

/** Validates admin input; returns the cleaned value or a list of problems (Chinese, shown in /admin). */
export function sanitizeEventInfo(input: unknown): { value: EventInfo | null; errors: string[] } {
  const errors: string[] = [];
  const o = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const name = typeof o.name === "string" ? o.name.trim() : "";
  const description = typeof o.description === "string" ? o.description.replace(/\r\n/g, "\n").trim() : "";
  const startsAt = typeof o.startsAt === "string" ? o.startsAt.trim() : "";
  if (!name) errors.push("The event name can't be empty");
  if (name.length > EVENT_LIMITS.name) errors.push(`The event name can be at most ${EVENT_LIMITS.name} characters`);
  if (description.length > EVENT_LIMITS.description) errors.push(`The description can be at most ${EVENT_LIMITS.description} characters`);
  if (startsAt && Number.isNaN(Date.parse(startsAt))) errors.push("The event time is not a valid date");
  if (errors.length) return { value: null, errors };
  return { value: { name, startsAt: startsAt ? new Date(startsAt).toISOString() : "", description }, errors };
}

/* ------------------------------------------------------------------ */
/* Distance falloff parameters                                        */
/* ------------------------------------------------------------------ */

export const PROXIMITY_MAX = 100;

/** full < silent ≤ unsubscribe, all within (0, PROXIMITY_MAX]. */
export function sanitizeProximity(input: unknown): { value: ProximityConfig | null; errors: string[] } {
  const o = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v * 100) / 100 : NaN);
  const full = num(o.fullVolumeDistance);
  const silent = num(o.silentDistance);
  const unsub = num(o.unsubscribeDistance);
  const errors: string[] = [];
  for (const [label, v] of [["Full-volume distance", full], ["Silent distance", silent], ["Disconnect distance", unsub]] as const) {
    if (!(v > 0 && v <= PROXIMITY_MAX)) errors.push(`${label} must be between 0 and ${PROXIMITY_MAX} m`);
  }
  if (!errors.length) {
    if (!(full < silent)) errors.push("The full-volume distance must be less than the silent distance");
    if (!(silent <= unsub)) errors.push("The disconnect distance can't be less than the silent distance");
  }
  if (errors.length) return { value: null, errors };
  return { value: { fullVolumeDistance: full, silentDistance: silent, unsubscribeDistance: unsub }, errors };
}

/* ------------------------------------------------------------------ */
/* Editor helpers                                                      */
/* ------------------------------------------------------------------ */

/** Rounds to the nearest multiple of `grid` (grid ≤ 0 = no snapping). */
export function snap(value: number, grid: number): number {
  if (!(grid > 0)) return value;
  const r = Math.round(value / grid) * grid;
  return Math.round(r * 1000) / 1000; // avoid 0.30000000000000004
}

/** First free id "<prefix>-<n>" (n ≥ 1). `prefix` is cleaned to the map id charset. */
export function uniqueId(prefix: string, taken: Iterable<string>): string {
  const set = taken instanceof Set ? (taken as Set<string>) : new Set(taken);
  const base = prefix.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "obj";
  for (let n = 1; ; n++) {
    const id = `${base}-${n}`;
    if (!set.has(id)) return id;
  }
}

export interface SeatRowsOptions {
  /** Centre of the front row (local to the space: interior-relative when `parent` is set). */
  origin: { x: number; z: number };
  rows: number;
  /** Seats per row (both sides of the aisle together). */
  perRow: number;
  /** Distance between seats in a row (m). */
  spacingX: number;
  /** Distance between rows (m). */
  spacingZ: number;
  /** Extra gap in the middle of each row (0 = no aisle). */
  aisle: number;
  /** Direction the seats face (radians, three.js rotation.y; π = facing −z). */
  rotY: number;
  parent?: string;
  /** Ids already in the map. */
  taken: Iterable<string>;
  idPrefix?: string;
}

export const SEAT_ROWS_MAX = 400;

/**
 * Generates rows of seats ("batch seats"). Rows go backwards from the front row
 * (away from the direction the seats face); seats are centred on `origin.x` with an
 * optional centre aisle.
 */
export function generateSeatRows(o: SeatRowsOptions): SeatObject[] {
  const rows = Math.max(0, Math.floor(o.rows));
  const perRow = Math.max(0, Math.floor(o.perRow));
  if (rows * perRow > SEAT_ROWS_MAX) throw new Error(`At most ${SEAT_ROWS_MAX} seats at a time`);
  const taken = new Set(o.taken);
  const out: SeatObject[] = [];
  // Local axes of the block: "right" along the row, "back" away from the stage.
  const c = Math.cos(o.rotY);
  const s = Math.sin(o.rotY);
  const right = { x: c, z: -s }; // rotateXZ(1, 0, rotY)
  const back = { x: -s, z: -c }; // rotateXZ(0, -1, rotY)
  const half = (perRow - 1) / 2;
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < perRow; k++) {
      let along = (k - half) * o.spacingX;
      if (o.aisle > 0 && perRow > 1) along += (k < perRow / 2 ? -1 : 1) * (o.aisle / 2);
      const dist = r * o.spacingZ;
      const id = uniqueId(o.idPrefix ?? "seat", taken);
      taken.add(id);
      const seat: SeatObject = {
        id,
        type: "seat",
        position: {
          x: round3(o.origin.x + right.x * along + back.x * dist),
          y: 0,
          z: round3(o.origin.z + right.z * along + back.z * dist),
        },
        rotation: { x: 0, y: round3(o.rotY), z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        props: {},
      };
      if (o.parent) seat.parent = o.parent;
      out.push(seat);
    }
  }
  return out;
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** Removes an object; removing an enterable building also removes everything inside it. */
export function removeObjects(map: MapDocument, ids: Iterable<string>): MapDocument {
  const gone = new Set(ids);
  // A building takes its rooms (and what is in them) along.
  for (const o of map.objects) {
    if (o.type === "building" && gone.has(o.id)) for (const r of o.props.interior?.rooms ?? []) gone.add(r.id);
  }
  return { ...map, objects: map.objects.filter((o) => !gone.has(o.id) && !(o.parent && gone.has(o.parent))) };
}

/** Undo / redo stack of immutable snapshots. */
export class History<T> {
  private past: T[] = [];
  private future: T[] = [];
  constructor(private limit = 100) {}
  /** Record `prev` (the state before a change). */
  push(prev: T) {
    this.past.push(prev);
    if (this.past.length > this.limit) this.past.shift();
    this.future = [];
  }
  undo(current: T): T | null {
    const prev = this.past.pop();
    if (prev === undefined) return null;
    this.future.push(current);
    return prev;
  }
  redo(current: T): T | null {
    const next = this.future.pop();
    if (next === undefined) return null;
    this.past.push(current);
    return next;
  }
  get canUndo() {
    return this.past.length > 0;
  }
  get canRedo() {
    return this.future.length > 0;
  }
  clear() {
    this.past = [];
    this.future = [];
  }
}

/* ------------------------------------------------------------------ */
/* Live map updates                                                    */
/* ------------------------------------------------------------------ */

/**
 * After a new map is published, where should a player at `pos` be? Interior rooms are laid
 * out by building order, so a room can move when buildings are added or removed.
 * - In a building that still exists → same spot relative to its room (clamped inside).
 * - In a building that was removed, or outdoors but outside the new ground → a spawn point.
 * - Otherwise → null (stay where you are).
 * Used by the server (authoritative) and the client (so both agree without a speed-cap fight).
 */
export function relocateAfterMapChange(
  oldLayouts: Map<string, InteriorLayout>,
  next: MapDocument,
  newLayouts: Map<string, InteriorLayout>,
  pos: { x: number; z: number },
  random = Math.random,
): { x: number; z: number } | null {
  const was = buildingAt(oldLayouts, pos.x, pos.z);
  if (was) {
    const oldL = oldLayouts.get(was)!;
    const newL = newLayouts.get(was);
    if (!newL) return spawn(next, random);
    const rel = { x: pos.x - oldL.origin.x, z: pos.z - oldL.origin.z };
    const m = 0.5;
    const x = newL.origin.x + clamp(rel.x, -newL.width / 2 + m, newL.width / 2 - m);
    const z = newL.origin.z + clamp(rel.z, -newL.depth / 2 + m, newL.depth / 2 - m);
    if (x === pos.x && z === pos.z) return null;
    return { x, z };
  }
  const h = next.groundHalfSize;
  if (!inRect({ minX: -h, maxX: h, minZ: -h, maxZ: h }, pos.x, pos.z)) return spawn(next, random);
  return null;
}

function spawn(map: MapDocument, random: () => number) {
  const s = pickSpawn(map, random);
  return { x: s.x, z: s.z };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Objects in one "space" of the editor: outdoors ("") or inside a building. */
export function objectsInSpace(map: MapDocument, space: string): MapObject[] {
  return map.objects.filter((o) => (o.parent ?? "") === space);
}

/* ------------------------------------------------------------------ */
/* Admin API (REST, JSON)                                              */
/* ------------------------------------------------------------------ */

export interface AdminMapState {
  /** The editor's working copy. */
  draft: MapDocument;
  /** Version number of what players currently see. */
  publishedVersion: number;
  publishedAt: string | null;
  /** true when the draft differs from the published map. */
  dirty: boolean;
}

export interface UploadResult {
  url: string;
  fileType: "image" | "pdf";
  name: string;
  size: number;
}

/** Public settings players need (GET /api/settings). */
export interface PublicSettings {
  event: EventInfo;
  proximity: ProximityConfig;
}

/** Server → clients in the event room, when an admin publishes something. */
export interface MapUpdatedMessage {
  version: number;
}

/* ------------------------------------------------------------------ */
/* Placing new buildings                                               */
/* ------------------------------------------------------------------ */

/** Rough footprint radius (m) of an outdoor object, used to keep new buildings clear of it. */
export function footprintRadius(o: MapObject): number {
  const s = Math.max(o.scale.x, o.scale.z);
  switch (o.type) {
    case "building":
      return 0.6 * s; // city-kit buildings are ~1 unit wide before scaling
    case "model":
      return o.props.asset.startsWith("road-") || o.props.asset.startsWith("tile-") ? 0.5 * s : Math.max(0.8, 0.35 * s);
    case "stage":
      return Math.hypot(o.props.width, o.props.depth) / 2;
    default:
      return 0.8;
  }
}

/**
 * The free spot nearest to `center` (outdoors) where something of radius `radius` fits:
 * searched on rings of `step` m out to `maxDistance`, kept inside the ground. Falls back to
 * `center` when nothing fits.
 */
export function findFreeSpot(
  map: MapDocument,
  center: { x: number; z: number },
  radius: number,
  { step = 1.5, maxDistance = 60, grid = 0.5 }: { step?: number; maxDistance?: number; grid?: number } = {},
): { x: number; z: number } {
  const obstacles = map.objects.filter((o) => !o.parent).map((o) => ({ x: o.position.x, z: o.position.z, r: footprintRadius(o) }));
  const limit = map.groundHalfSize - radius;
  const clamp = (v: number) => Math.max(-limit, Math.min(limit, v));
  center = { x: clamp(center.x), z: clamp(center.z) };
  const fits = (x: number, z: number) =>
    Math.abs(x) <= limit && Math.abs(z) <= limit && obstacles.every((b) => Math.hypot(b.x - x, b.z - z) >= b.r + radius);
  for (let d = 0; d <= maxDistance; d += step) {
    const n = d === 0 ? 1 : Math.max(8, Math.ceil((2 * Math.PI * d) / step));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const x = snap(center.x + Math.cos(a) * d, grid);
      const z = snap(center.z + Math.sin(a) * d, grid);
      if (fits(x, z)) return { x, z };
    }
  }
  return center;
}

/**
 * Up to `count` random spots within `radius` of `center` (outdoors) that are clear of
 * existing objects (`footprintRadius` + `clearance`) and of each other (`gap`). `rand` is
 * injectable so tests are deterministic.
 */
export function scatterSpots(
  map: MapDocument,
  center: { x: number; z: number },
  { count, radius, clearance = 0.8, gap = 2.2, rand = Math.random }: { count: number; radius: number; clearance?: number; gap?: number; rand?: () => number },
): { x: number; z: number }[] {
  const obstacles = map.objects.filter((o) => !o.parent).map((o) => ({ x: o.position.x, z: o.position.z, r: footprintRadius(o) + clearance }));
  const limit = map.groundHalfSize - 1;
  const out: { x: number; z: number }[] = [];
  for (let tries = 0; tries < count * 40 && out.length < count; tries++) {
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand()) * radius; // uniform over the disc
    const x = Math.round((center.x + Math.cos(a) * d) * 100) / 100;
    const z = Math.round((center.z + Math.sin(a) * d) * 100) / 100;
    if (Math.abs(x) > limit || Math.abs(z) > limit) continue;
    if (obstacles.some((b) => Math.hypot(b.x - x, b.z - z) < b.r)) continue;
    if (out.some((p) => Math.hypot(p.x - x, p.z - z) < gap)) continue;
    out.push({ x, z });
  }
  return out;
}
