import { ASSETS } from "./assets";
import { islandHalfExtent, islandShape, shoreLoop } from "./island";
import { rotateXZ, type InteriorLayout, type MapDocument } from "./map";
import { getTeleportTargets, PLAZA_TARGET, type TeleportTarget } from "./teleport";

/**
 * Data for the HUD minimap, derived from the map document only (no network).
 * World axes: +x = right on the minimap, +z = down (the game camera looks towards -z,
 * so "up" on screen is north in both).
 */

export interface MinimapRect {
  x: number;
  z: number;
  /** Full width (x) and depth (z) before rotation, metres. */
  w: number;
  d: number;
  rotY: number;
}

export interface MinimapPlace {
  id: string;
  label: string;
  kind: TeleportTarget["kind"];
  /** Where the marker goes (world, outdoors). */
  x: number;
  z: number;
}

export interface MinimapData {
  /** Half size of the square the minimap shows (world metres, centred on 0,0). */
  extent: number;
  /** Coastline polygon (world). */
  shore: { x: number; z: number }[];
  /** Half size of the always-land ground square. */
  ground: number;
  roads: MinimapRect[];
  /** Enterable buildings get `id`; other buildings and houses are plain blocks. */
  blocks: (MinimapRect & { id?: string })[];
  trees: { x: number; z: number; r: number }[];
  places: MinimapPlace[];
}

/** Rough footprint of a building model of scale `s` (the kits are about 1.4 x 1 units). */
const BUILDING_W = 1.3;
const BUILDING_D = 1.0;

export function getMinimapData(map: MapDocument, layouts: Map<string, InteriorLayout>): MinimapData {
  const island = islandShape(map.groundHalfSize);
  const data: MinimapData = {
    extent: islandHalfExtent(island) + 2,
    shore: shoreLoop(island, 144, 0),
    ground: map.groundHalfSize,
    roads: [],
    blocks: [],
    trees: [],
    places: [],
  };

  for (const o of map.objects) {
    if (o.parent) continue; // interiors are not on the outdoor map
    const { x, z } = o.position;
    const rotY = o.rotation.y;
    if (o.type === "building") {
      data.blocks.push({ x, z, w: BUILDING_W * o.scale.x, d: BUILDING_D * o.scale.z, rotY, id: o.props.interior ? o.id : undefined });
      continue;
    }
    if (o.type !== "model") continue;
    const asset = o.props.asset;
    if (asset.startsWith("road-")) {
      data.roads.push({ x, z, w: o.scale.x, d: o.scale.z, rotY });
    } else if (asset === "floor-stone") {
      // Stone paths: the tile's origin is its (+x, -z) corner.
      const c = rotateXZ(-o.scale.x / 2, o.scale.z / 2, rotY);
      data.roads.push({ x: x + c.x, z: z + c.z, w: o.scale.x, d: o.scale.z, rotY });
    } else if (/^(building|house|cabin)/.test(asset)) {
      data.blocks.push({ x, z, w: BUILDING_W * o.scale.x, d: BUILDING_D * o.scale.z, rotY });
    } else if (asset.startsWith("tree") && ASSETS[asset]) {
      data.trees.push({ x, z, r: Math.max(0.8, 0.45 * o.scale.x) });
    }
  }

  // Markers: the plaza (spawn) and each enterable building's door.
  for (const t of getTeleportTargets(map, layouts)) {
    if (t.id === PLAZA_TARGET) {
      const spawn = map.objects.find((o) => o.type === "spawn" && !o.parent);
      if (spawn) data.places.push({ ...t, x: spawn.position.x, z: spawn.position.z });
      continue;
    }
    const l = layouts.get(t.id);
    if (l) data.places.push({ ...t, x: l.doorOutside.x, z: l.doorOutside.z });
  }
  return data;
}

/**
 * Where to draw a player: their own position outdoors, or the door of the building
 * they are inside (interiors live far away from the island).
 */
export function minimapPoint(layouts: Map<string, InteriorLayout>, x: number, z: number, buildingId: string): { x: number; z: number } {
  let l = buildingId ? layouts.get(buildingId) : undefined;
  // In a room: draw them at the door of the building the room is in.
  if (l?.parentId) l = layouts.get(l.parentId);
  return l ? { x: l.doorOutside.x, z: l.doorOutside.z } : { x, z };
}

/** World (x, z) → minimap pixels for a square minimap of `size` px showing ±extent. */
export function toMinimap(extent: number, size: number, x: number, z: number): { px: number; py: number } {
  const k = size / (extent * 2);
  return { px: (x + extent) * k, py: (z + extent) * k };
}

/** CSS rotation (radians, clockwise) for an arrow drawn pointing up, given the player's facing rotY. */
export const minimapHeading = (rotY: number) => Math.PI - rotY;
