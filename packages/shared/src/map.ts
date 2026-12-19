/**
 * Map document: everything placed in the world, as JSON (SPEC.md: the map layout is stored as JSON).
 * The server loads it (a file now, PostgreSQL from stage 7) and serves it at /api/map;
 * the client renders whatever it contains. The stage-7 editor edits this same document.
 *
 * Buildings: each enterable building has an interior room in the same scene, placed
 * in a row beyond the city (see getInteriorLayouts). Walking into the door teleports
 * the player into the room. Which building a player is in is derived from their
 * position (buildingAt), on both client and server, so it cannot be spoofed.
 */
import { isRoomGameKind, isTableGameKind, type RoomGameKind, type TableGameKind } from "./minigames";
import { npcLookIds } from "./npc";
import { isAssetId, type AssetId, type ColliderKind } from "./assets";
import { islandHalfExtent, islandShape } from "./island";
import type { Vec3 } from "./types";

export const MAP_VERSION = 1;

export interface MapObjectBase {
  id: string;
  position: Vec3;
  /** Euler angles in radians (only y is used by the current object types). */
  rotation: Vec3;
  scale: Vec3;
  /**
   * Id of an enterable building: the object is inside that building's interior and
   * `position` is relative to the interior's origin (centre of the floor).
   */
  parent?: string;
}

export interface ModelObject extends MapObjectBase {
  type: "model";
  props: {
    asset: AssetId;
    collider?: ColliderKind;
    /** A game table: whoever sits in the seats around it plays this team game (`minigames.ts`). */
    game?: TableGameKind;
  };
}

export type InteriorTheme = "cafe" | "shop" | "gallery" | "hall" | "arcade";

/**
 * A room inside a building ("room in a room"): its own space, entered through a door in the
 * building's lobby. Different spaces cannot hear each other, so rooms keep groups apart.
 */
export interface RoomProps {
  /** Space id, unique across the whole map (objects use it as `parent`). */
  id: string;
  name: string;
  width: number;
  depth: number;
  theme: InteriorTheme;
  /** Most players allowed in at once; the door refuses more ("Room full"). */
  capacity?: number;
  /** Door position in the lobby (relative to the lobby floor centre). Default: spread along the back wall. */
  door?: { x: number; z: number };
  /** Party game everyone in this room plays together (`minigames.ts`). */
  game?: RoomGameKind;
}

export interface InteriorProps {
  /** Room size in metres (x, z). */
  width: number;
  depth: number;
  theme: InteriorTheme;
  /** Rooms reached from this interior (the lobby). */
  rooms?: RoomProps[];
}

/** Most rooms one building can have. */
export const MAX_ROOMS = 8;

export interface BuildingObject extends MapObjectBase {
  type: "building";
  props: {
    name: string;
    asset: AssetId;
    /** Door position in the building's local frame (metres, before rotation), just outside the walls. */
    door: { x: number; z: number };
    /** Present when the building can be entered. */
    interior?: InteriorProps;
  };
}

export type BulletinFileType = "image" | "pdf";

export interface BulletinObject extends MapObjectBase {
  type: "bulletin";
  props: { title: string; file: string; fileType: BulletinFileType };
}

export interface SpawnObject extends MapObjectBase {
  type: "spawn";
  props: { radius: number };
}

/**
 * Podium (SPEC "podium"): whoever stands at it is heard and seen by everyone in the same
 * building at 100%, and their camera is shown on that building's screens. One user at a time.
 * Must be inside a building. `position` is the lectern; the speaker stands behind it
 * (opposite its facing) and faces the same way as the lectern.
 */
export interface PodiumObject extends MapObjectBase {
  type: "podium";
  props: Record<string, never>;
}

/** Seat (SPEC "seat"): sitting puts the player in a private bubble (hears only the podium). One user at a time. */
export interface SeatObject extends MapObjectBase {
  type: "seat";
  props: Record<string, never>;
}

/** Big screen showing the camera of whoever is on the podium of the same building. */
export interface ScreenObject extends MapObjectBase {
  type: "screen";
  props: { width: number; height: number };
}

/**
 * Raised stage platform (a box `width` × `depth`, `height` tall, front facing the object's
 * +z) with ramps on both sides. `position` is the centre of its footprint on the floor.
 */
export interface StageObject extends MapObjectBase {
  type: "stage";
  props: { width: number; depth: number; height: number };
}

/** Friendly characters players can talk to (press E). Only the local player sees the chat. */
export type NpcCharacter = "noot" | "santa" | "gingerbread" | "snowman" | "cat";
export const NPC_CHARACTERS: readonly NpcCharacter[] = ["noot", "santa", "gingerbread", "snowman", "cat"];

export interface NpcObject extends MapObjectBase {
  type: "npc";
  /** `lines` are said one after another, each time the player presses E. */
  /** `look` picks one of the character's models (see NPC_LOOKS); missing = picked from the id. */
  props: { character: NpcCharacter; name: string; lines: string[]; look?: string };
}

export const NPC_MAX_LINES = 12;
export const NPC_MAX_LINE_LENGTH = 160;

export type MapObject =
  | ModelObject
  | BuildingObject
  | BulletinObject
  | SpawnObject
  | PodiumObject
  | SeatObject
  | ScreenObject
  | StageObject
  | NpcObject;
export type MapObjectType = MapObject["type"];

export interface MapDocument {
  version: number;
  name: string;
  /** Half the side of the square outdoor ground (m). */
  groundHalfSize: number;
  objects: MapObject[];
}

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

export interface MapParseResult {
  map: MapDocument | null;
  errors: string[];
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isVec3 = (v: unknown): v is Vec3 => isObj(v) && isNum(v.x) && isNum(v.y) && isNum(v.z);
const isText = (v: unknown, max: number): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= max;
const ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const THEMES: readonly InteriorTheme[] = ["cafe", "shop", "gallery", "hall", "arcade"];
const COLLIDERS: readonly ColliderKind[] = ["box", "trunk", "none"];
/** Bulletin files: same-origin paths only (no javascript:/data: or other sites). */
const FILE_RE = /^\/[A-Za-z0-9/_.\-%]+$/;

/** Validates an untrusted map document. Returns the map only when there are no errors. */
export function parseMapDocument(input: unknown): MapParseResult {
  const errors: string[] = [];
  if (!isObj(input)) return { map: null, errors: ["map is not an object"] };
  if (input.version !== MAP_VERSION) errors.push(`unsupported version ${String(input.version)}`);
  if (!isText(input.name, 80)) errors.push("name is missing");
  if (!isNum(input.groundHalfSize) || input.groundHalfSize < 10 || input.groundHalfSize > 500) {
    errors.push("groundHalfSize must be between 10 and 500");
  }
  if (!Array.isArray(input.objects)) return { map: null, errors: [...errors, "objects is not an array"] };

  const ids = new Set<string>();
  const enterable = new Set<string>();
  const objectIds = new Set(input.objects.map((o) => (isObj(o) && typeof o.id === "string" ? o.id : "")));
  // First pass: ids and enterable buildings (parents may appear later in the list).
  for (const o of input.objects) {
    if (isObj(o) && o.type === "building" && isObj(o.props) && isObj(o.props.interior) && typeof o.id === "string") {
      enterable.add(o.id);
      const rooms = o.props.interior.rooms;
      if (Array.isArray(rooms)) for (const r of rooms) if (isObj(r) && typeof r.id === "string") enterable.add(r.id);
    }
  }

  const podiums = new Set<string>(); // buildings that already have a podium
  input.objects.forEach((o, i) => {
    const at = isObj(o) && typeof o.id === "string" ? `object "${o.id}"` : `object #${i}`;
    if (!isObj(o)) return void errors.push(`${at}: not an object`);
    if (typeof o.id !== "string" || !ID_RE.test(o.id)) errors.push(`${at}: id must be lowercase letters, digits, - or _`);
    else if (ids.has(o.id)) errors.push(`${at}: duplicate id`);
    else ids.add(o.id);
    if (!isVec3(o.position)) errors.push(`${at}: bad position`);
    if (!isVec3(o.rotation)) errors.push(`${at}: bad rotation`);
    if (!isVec3(o.scale) || o.scale.x <= 0 || o.scale.y <= 0 || o.scale.z <= 0) errors.push(`${at}: bad scale`);
    if (o.parent !== undefined && (typeof o.parent !== "string" || !enterable.has(o.parent))) {
      errors.push(`${at}: parent must be an enterable building`);
    }
    const p = o.props;
    if (!isObj(p)) return void errors.push(`${at}: props missing`);

    switch (o.type) {
      case "model":
        if (!isAssetId(p.asset)) errors.push(`${at}: unknown asset ${String(p.asset)}`);
        if (p.collider !== undefined && !COLLIDERS.includes(p.collider as ColliderKind)) errors.push(`${at}: bad collider`);
        if (p.game !== undefined && !isTableGameKind(p.game)) errors.push(`${at}: unknown table game`);
        break;
      case "building": {
        if (!isText(p.name, 40)) errors.push(`${at}: name missing`);
        if (!isAssetId(p.asset)) errors.push(`${at}: unknown asset ${String(p.asset)}`);
        if (!isObj(p.door) || !isNum(p.door.x) || !isNum(p.door.z)) errors.push(`${at}: bad door`);
        if (o.parent !== undefined) errors.push(`${at}: buildings cannot be inside buildings`);
        if (p.interior !== undefined) {
          const r = p.interior;
          if (!isObj(r) || !isNum(r.width) || !isNum(r.depth) || r.width < 6 || r.depth < 6 || r.width > 40 || r.depth > 40) {
            errors.push(`${at}: interior width/depth must be 6-40 m`);
          } else if (!THEMES.includes(r.theme as InteriorTheme)) errors.push(`${at}: unknown interior theme`);
          else if (r.rooms !== undefined) {
            if (!Array.isArray(r.rooms) || r.rooms.length > MAX_ROOMS) errors.push(`${at}: rooms must be a list of at most ${MAX_ROOMS}`);
            else
              r.rooms.forEach((room, j) => {
                const rat = `${at} room #${j + 1}`;
                if (!isObj(room)) return void errors.push(`${rat}: not an object`);
                if (typeof room.id !== "string" || !ID_RE.test(room.id)) errors.push(`${rat}: id must be lowercase letters, digits, - or _`);
                else if (ids.has(room.id) || objectIds.has(room.id)) errors.push(`${rat}: id "${room.id}" is already used`);
                else ids.add(room.id);
                if (!isText(room.name, 40)) errors.push(`${rat}: name missing`);
                if (!isNum(room.width) || !isNum(room.depth) || room.width < 6 || room.depth < 6 || room.width > 40 || room.depth > 40) {
                  errors.push(`${rat}: width/depth must be 6-40 m`);
                }
                if (!THEMES.includes(room.theme as InteriorTheme)) errors.push(`${rat}: unknown theme`);
                if (room.capacity !== undefined && (!Number.isInteger(room.capacity) || (room.capacity as number) < 1 || (room.capacity as number) > 200)) {
                  errors.push(`${rat}: capacity must be a whole number 1-200`);
                }
                if (room.game !== undefined && !isRoomGameKind(room.game)) errors.push(`${rat}: unknown game`);
                if (room.door !== undefined && (!isObj(room.door) || !isNum(room.door.x) || !isNum(room.door.z))) errors.push(`${rat}: bad door`);
              });
          }
        }
        break;
      }
      case "bulletin":
        if (!isText(p.title, 60)) errors.push(`${at}: title missing`);
        if (typeof p.file !== "string" || !FILE_RE.test(p.file) || p.file.includes("..")) {
          errors.push(`${at}: file must be a same-origin path like /samples/poster.svg`);
        }
        if (p.fileType !== "image" && p.fileType !== "pdf") errors.push(`${at}: fileType must be image or pdf`);
        break;
      case "podium":
        if (o.parent === undefined) errors.push(`${at}: a podium must be inside a building`);
        else if (podiums.has(o.parent as string)) errors.push(`${at}: only one podium per building`);
        else podiums.add(o.parent as string);
        break;
      case "seat":
        break;
      case "stage":
        if (!isNum(p.width) || !isNum(p.depth) || !isNum(p.height) || p.width < 2 || p.width > 40 || p.depth < 1 || p.depth > 30 || p.height <= 0 || p.height > 2) {
          errors.push(`${at}: stage must be 2-40 m wide, 1-30 m deep, 0-2 m tall`);
        }
        break;
      case "screen":
        if (o.parent === undefined) errors.push(`${at}: a screen must be inside a building`);
        if (!isNum(p.width) || !isNum(p.height) || p.width <= 0 || p.height <= 0 || p.width > 30 || p.height > 20) {
          errors.push(`${at}: screen width/height must be 0-30 / 0-20 m`);
        }
        break;
      case "npc": {
        if (!NPC_CHARACTERS.includes(p.character as NpcCharacter)) errors.push(`${at}: unknown character ${String(p.character)}`);
        if (!isText(p.name, 30)) errors.push(`${at}: name missing (max 30 characters)`);
        if (p.look !== undefined && !(NPC_CHARACTERS.includes(p.character as NpcCharacter) && npcLookIds(p.character as NpcCharacter).includes(p.look as string))) {
          errors.push(`${at}: unknown look ${String(p.look)}`);
        }
        const lines = p.lines;
        if (!Array.isArray(lines) || lines.length < 1 || lines.length > NPC_MAX_LINES || !lines.every((l) => isText(l, NPC_MAX_LINE_LENGTH))) {
          errors.push(`${at}: lines must be 1-${NPC_MAX_LINES} texts of at most ${NPC_MAX_LINE_LENGTH} characters`);
        }
        break;
      }
      case "spawn":
        if (!isNum(p.radius) || p.radius < 0 || p.radius > 20) errors.push(`${at}: radius must be 0-20`);
        if (o.parent !== undefined) errors.push(`${at}: spawn must be outdoors`);
        break;
      default:
        errors.push(`${at}: unknown type ${String(o.type)}`);
    }
  });

  return errors.length ? { map: null, errors } : { map: input as unknown as MapDocument, errors };
}

/* ------------------------------------------------------------------ */
/* Geometry helpers                                                    */
/* ------------------------------------------------------------------ */

/** Rotates a local (x, z) offset around Y by `rotY` (same convention as three.js Object3D.rotation.y). */
export function rotateXZ(x: number, z: number, rotY: number): { x: number; z: number } {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return { x: x * c + z * s, z: -x * s + z * c };
}

export interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export const inRect = (r: Rect, x: number, z: number) => x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;

/**
 * Distance (m) from the island's furthest shore to the row of interior rooms, which sit out
 * in the sea (hidden unless you are inside). Rooms are at most 40 m deep, so 35 keeps them
 * clear of the beach.
 */
export const INTERIOR_GAP = 35;

/** Z of the row of interior room centres. */
export const interiorRowZ = (groundHalfSize: number) => islandHalfExtent(islandShape(groundHalfSize)) + INTERIOR_GAP;
/** Spacing between interior room centres (m); rooms are at most 40 m wide. */
export const INTERIOR_SPACING = 60;
/** How close (m, on the ground plane) a player must get to a door to go through it. */
export const DOOR_RADIUS = 0.9;
/** Where players appear relative to doors, so they don't immediately walk back through. */
const OUTSIDE_SPAWN_DISTANCE = 1.8;
const INSIDE_SPAWN_INSET = 2.2;
const EXIT_MAT_INSET = 0.6;

export interface InteriorLayout {
  buildingId: string;
  name: string;
  theme: InteriorTheme;
  /** Centre of the interior floor (world). */
  origin: Vec3;
  width: number;
  depth: number;
  /** Floor area (world) — standing in it means being in this building. */
  rect: Rect;
  /** Outdoor door trigger (world). */
  doorOutside: Vec3;
  /** Where a player appears when leaving (world, outdoors). */
  exitSpawn: Vec3;
  /** Indoor door mat trigger, at the front (+z) wall (world). */
  doorInside: Vec3;
  /** Where a player appears when entering (world, indoors). */
  entrySpawn: Vec3;
  /** For a room: the lobby space its door is in (leaving goes back there). Unset for buildings. */
  parentId?: string;
  /** For a room: most players allowed in at once. */
  capacity?: number;
  /** For a room: the party game played in it. */
  game?: RoomGameKind;
}

/**
 * Lays out the interiors of all enterable buildings in a row behind the city
 * (+z side), in the order they appear in the map. Front wall (with the door) faces +z.
 */
export function getInteriorLayouts(map: MapDocument): Map<string, InteriorLayout> {
  const buildings = map.objects.filter((o): o is BuildingObject => o.type === "building" && !!o.props.interior);
  const out = new Map<string, InteriorLayout>();
  const rowZ = interiorRowZ(map.groundHalfSize);
  const startX = (-(buildings.length - 1) * INTERIOR_SPACING) / 2;
  // Rooms go in a second row behind the buildings' interiors (so adding rooms never moves those).
  const rooms = buildings.flatMap((b) => (b.props.interior!.rooms ?? []).map((room, i, all) => ({ b, room, i, n: all.length })));
  const roomStartX = (-(rooms.length - 1) * INTERIOR_SPACING) / 2;

  buildings.forEach((b, i) => {
    const { width, depth, theme } = b.props.interior!;
    const origin = { x: startX + i * INTERIOR_SPACING, y: 0, z: rowZ };
    const rotY = b.rotation.y;
    const door = rotateXZ(b.props.door.x, b.props.door.z, rotY);
    const facing = rotateXZ(0, 1, rotY); // building front direction
    const doorOutside = { x: b.position.x + door.x, y: 0, z: b.position.z + door.z };
    out.set(b.id, {
      buildingId: b.id,
      name: b.props.name,
      theme,
      origin,
      width,
      depth,
      rect: { minX: origin.x - width / 2, maxX: origin.x + width / 2, minZ: origin.z - depth / 2, maxZ: origin.z + depth / 2 },
      doorOutside,
      exitSpawn: {
        x: doorOutside.x + facing.x * OUTSIDE_SPAWN_DISTANCE,
        y: 0,
        z: doorOutside.z + facing.z * OUTSIDE_SPAWN_DISTANCE,
      },
      doorInside: { x: origin.x, y: 0, z: origin.z + depth / 2 - EXIT_MAT_INSET },
      entrySpawn: { x: origin.x, y: 0, z: origin.z + depth / 2 - INSIDE_SPAWN_INSET },
    });
  });
  rooms.forEach(({ b, room, i, n }, k) => {
    const lobby = out.get(b.id)!;
    const { width, depth, theme } = room;
    const origin = { x: roomStartX + k * INTERIOR_SPACING, y: 0, z: rowZ + INTERIOR_SPACING };
    // Door in the lobby: given, or spread along the back wall. It faces +z (into the lobby).
    const door = room.door ?? { x: -lobby.width / 2 + (lobby.width * (i + 0.5)) / n, z: -lobby.depth / 2 + 0.9 };
    const doorOutside = { x: lobby.origin.x + door.x, y: 0, z: lobby.origin.z + door.z };
    out.set(room.id, {
      buildingId: room.id,
      name: room.name,
      theme,
      origin,
      width,
      depth,
      rect: { minX: origin.x - width / 2, maxX: origin.x + width / 2, minZ: origin.z - depth / 2, maxZ: origin.z + depth / 2 },
      doorOutside,
      exitSpawn: { x: doorOutside.x, y: 0, z: doorOutside.z + OUTSIDE_SPAWN_DISTANCE },
      doorInside: { x: origin.x, y: 0, z: origin.z + depth / 2 - EXIT_MAT_INSET },
      entrySpawn: { x: origin.x, y: 0, z: origin.z + depth / 2 - INSIDE_SPAWN_INSET },
      parentId: b.id,
      capacity: room.capacity,
      game: room.game,
    });
  });
  return out;
}

/**
 * A player has just walked into `roomId`: is it already full? `others` = how many other
 * players are in it now. Spaces without a capacity are never full.
 */
export function isRoomFull(layouts: Map<string, InteriorLayout>, roomId: string, others: number): boolean {
  const cap = layouts.get(roomId)?.capacity;
  return cap !== undefined && others >= cap;
}

/** Rooms whose doors are in space `id` (a lobby). */
export const roomsIn = (layouts: Map<string, InteriorLayout>, id: string) => [...layouts.values()].filter((l) => l.parentId === id);

/** World position of an object (resolves interior-relative positions). */
export function worldPosition(o: MapObjectBase, layouts: Map<string, InteriorLayout>): Vec3 {
  if (!o.parent) return o.position;
  const l = layouts.get(o.parent);
  if (!l) return o.position;
  return { x: l.origin.x + o.position.x, y: l.origin.y + o.position.y, z: l.origin.z + o.position.z };
}

/** Building id the position is inside of, or "" (outdoors). */
export function buildingAt(layouts: Map<string, InteriorLayout>, x: number, z: number): string {
  for (const l of layouts.values()) if (inRect(l.rect, x, z)) return l.buildingId;
  return "";
}

/** Area players may be in: the island (ground + beach) plus every interior. Used to clamp moves. */
export function getWorldBounds(map: MapDocument, layouts = getInteriorLayouts(map)): Rect {
  const h = islandHalfExtent(islandShape(map.groundHalfSize));
  const r: Rect = { minX: -h, maxX: h, minZ: -h, maxZ: h };
  for (const l of layouts.values()) {
    r.minX = Math.min(r.minX, l.rect.minX);
    r.maxX = Math.max(r.maxX, l.rect.maxX);
    r.minZ = Math.min(r.minZ, l.rect.minZ);
    r.maxZ = Math.max(r.maxZ, l.rect.maxZ);
  }
  return r;
}

const flatDist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

export interface DoorTransition {
  /** Space entered (building or room), or "" when leaving to the street. */
  to: string;
  spawn: Vec3;
}

/** If the player at (x, z) is standing in a door, where should they go? */
export function findDoorTransition(layouts: Map<string, InteriorLayout>, x: number, z: number): DoorTransition | null {
  const here = buildingAt(layouts, x, z);
  // Doors of the space we are in: its own exit, and (in a lobby) the doors into its rooms.
  if (here) {
    const l = layouts.get(here)!;
    if (flatDist({ x, z }, l.doorInside) <= DOOR_RADIUS) return { to: l.parentId ?? "", spawn: l.exitSpawn };
  }
  for (const l of layouts.values()) {
    if ((l.parentId ?? "") !== here) continue;
    if (flatDist({ x, z }, l.doorOutside) <= DOOR_RADIUS) return { to: l.buildingId, spawn: l.entrySpawn };
  }
  return null;
}

/**
 * Server-side check for a jump that would otherwise fail the speed limit: was it a
 * legitimate trip through a door? (from near a door → to that door's spawn point)
 */
export function isDoorJump(layouts: Map<string, InteriorLayout>, from: { x: number; z: number }, to: { x: number; z: number }): boolean {
  const slack = DOOR_RADIUS + 1.5; // network delay: the player may have moved a bit either side
  for (const l of layouts.values()) {
    if (flatDist(from, l.doorOutside) <= slack && flatDist(to, l.entrySpawn) <= slack) return true;
    if (flatDist(from, l.doorInside) <= slack && flatDist(to, l.exitSpawn) <= slack) return true;
  }
  return false;
}

/** A random spawn point from the map's spawn objects (or the origin). */
export function pickSpawn(map: MapDocument, random = Math.random): Vec3 {
  const spawns = map.objects.filter((o): o is SpawnObject => o.type === "spawn");
  const s = spawns[Math.floor(random() * spawns.length)];
  if (!s) return { x: 0, y: 0, z: 0 };
  const a = random() * Math.PI * 2;
  const r = random() * s.props.radius;
  return { x: s.position.x + Math.cos(a) * r, y: 0, z: s.position.z + Math.sin(a) * r };
}
