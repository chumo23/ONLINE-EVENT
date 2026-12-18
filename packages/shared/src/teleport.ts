/**
 * Quick travel: the HUD lists the plaza and every enterable building; picking one asks the
 * server to move you there (the client never moves itself, or the server's speed cap would
 * pull it back). Targets come from the map document, so new buildings appear by themselves.
 */
import { pickSpawn, type InteriorLayout, type InteriorTheme, type MapDocument } from "./map";
import type { Vec3 } from "./types";

export const PLAZA_TARGET = "plaza";

export interface TeleportTarget {
  /** "plaza" or the building id. */
  id: string;
  label: string;
  /** Picks the icon: the interior theme, or "plaza". */
  kind: InteriorTheme | "plaza";
}

/** Plaza first, then the enterable buildings in map order. */
export function getTeleportTargets(map: MapDocument, layouts: Map<string, InteriorLayout>): TeleportTarget[] {
  const out: TeleportTarget[] = [];
  if (map.objects.some((o) => o.type === "spawn")) out.push({ id: PLAZA_TARGET, label: "Plaza", kind: "plaza" });
  // The hall (where the ceremony is) comes right after the plaza; the rest keep the map's order.
  // Rooms inside a building are reached through its lobby (their doors check how full they are).
  const buildings = [...layouts.values()].filter((l) => !l.parentId).sort((a, b) => Number(b.theme === "hall") - Number(a.theme === "hall"));
  for (const l of buildings) out.push({ id: l.buildingId, label: l.name, kind: l.theme });
  return out;
}

/** How far (m) arrivals inside a building are spread sideways, so people don't stack. */
const ARRIVAL_SPREAD = 2.4;

/**
 * Where a teleport to `target` lands, or null for an unknown target. Plaza = a spawn point;
 * a building = just inside its door (the same spot as walking in), spread a little.
 */
export function resolveTeleport(
  map: MapDocument,
  layouts: Map<string, InteriorLayout>,
  target: unknown,
  random = Math.random,
): Vec3 | null {
  if (typeof target !== "string" || target.length > 100) return null;
  if (target === PLAZA_TARGET) {
    return map.objects.some((o) => o.type === "spawn") ? pickSpawn(map, random) : null;
  }
  const l = layouts.get(target);
  if (!l || l.parentId) return null; // rooms: walk in through the lobby door
  const spread = Math.min(ARRIVAL_SPREAD, l.width / 2 - 1);
  return { x: l.entrySpawn.x + (random() - 0.5) * 2 * spread, y: 0, z: l.entrySpawn.z };
}
