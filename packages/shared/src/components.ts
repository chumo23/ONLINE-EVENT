/**
 * Interactive components (SPEC "interactive components"): podium and seat.
 * Who may use what is decided here (pure functions); the server enforces it and the
 * client uses the same checks to show the right prompt. What using a component does to
 * audio/video is decided by getAudibility() (audio.ts), via NetPlayer.usingComponent.
 */
import { formatUsingComponent, parseUsingComponent, type ComponentKind } from "./audio";
import { rotateXZ, worldPosition, type InteriorLayout, type MapDocument } from "./map";
import type { Vec3 } from "./types";

/** How close (m, ground plane) a player must be to start using a component. */
export const USE_DISTANCE = 2.5;
/**
 * A user further than this from their component's anchor (e.g. walked or teleported away)
 * is released. Measured from the anchor, like USE_DISTANCE, so move updates that were
 * already in flight when the use was granted never release the player by mistake.
 */
export const RELEASE_DISTANCE = USE_DISTANCE + 0.5;
/** The speaker stands this far behind the lectern. */
const PODIUM_STAND_BACK = 0.75;
/** Leaving the podium puts you this far in front of it (off the stage, onto the hall floor). */
const PODIUM_EXIT_FORWARD = 3.6;

export interface ComponentInfo {
  id: string;
  kind: ComponentKind;
  /** Building it is in ("" = outdoors). */
  buildingId: string;
  /** Where the component is (world): the lectern / the seat. Used for reach checks. */
  anchor: Vec3;
  /** Where the user stands or sits while using it (world). */
  usePosition: Vec3;
  /** Direction the user faces while using it (radians, three.js rotation.y; 0 = +z). */
  useRotY: number;
  /** Where the user ends up after leaving (world). */
  exitPosition: Vec3;
}

/** All podiums and seats of the map with their world poses. */
export function getComponents(map: MapDocument, layouts: Map<string, InteriorLayout>): Map<string, ComponentInfo> {
  const out = new Map<string, ComponentInfo>();
  for (const o of map.objects) {
    if (o.type !== "podium" && o.type !== "seat") continue;
    const anchor = worldPosition(o, layouts);
    const rotY = o.rotation.y;
    const buildingId = o.parent ?? "";
    if (o.type === "seat") {
      out.set(o.id, { id: o.id, kind: "seat", buildingId, anchor, usePosition: anchor, useRotY: rotY, exitPosition: anchor });
    } else {
      const back = rotateXZ(0, -PODIUM_STAND_BACK, rotY);
      const fwd = rotateXZ(0, PODIUM_EXIT_FORWARD, rotY);
      out.set(o.id, {
        id: o.id,
        kind: "podium",
        buildingId,
        anchor,
        usePosition: { x: anchor.x + back.x, y: anchor.y, z: anchor.z + back.z },
        useRotY: rotY,
        exitPosition: { x: anchor.x + fwd.x, y: 0, z: anchor.z + fwd.z },
      });
    }
  }
  return out;
}

/** componentId → sessionId of whoever is using it, from the players' synced `usingComponent`. */
export function getOccupants(players: Iterable<[string, { usingComponent: string }]>): Map<string, string> {
  const out = new Map<string, string>();
  for (const [sessionId, p] of players) {
    const use = parseUsingComponent(p.usingComponent);
    if (use) out.set(use.id, sessionId);
  }
  return out;
}

export type UseCheck = "ok" | "unknown" | "occupied" | "too-far" | "wrong-building" | "busy";

export interface UseRequest {
  sessionId: string;
  position: { x: number; z: number };
  buildingId: string;
  /** The player's current `usingComponent` ("" = none). */
  usingComponent: string;
}

/** May this player start using this component right now? */
export function checkUse(
  components: Map<string, ComponentInfo>,
  occupants: Map<string, string>,
  req: UseRequest,
  componentId: string,
): UseCheck {
  const c = components.get(componentId);
  if (!c) return "unknown";
  if (req.usingComponent) return "busy"; // leave the current one first
  const holder = occupants.get(componentId);
  if (holder && holder !== req.sessionId) return "occupied";
  if (req.buildingId !== c.buildingId) return "wrong-building";
  if (Math.hypot(req.position.x - c.anchor.x, req.position.z - c.anchor.z) > USE_DISTANCE) return "too-far";
  return "ok";
}

/** The `usingComponent` value for a component. */
export const usingValue = (c: ComponentInfo) => formatUsingComponent(c.kind, c.id);

/** Should the server release this player from their component (they are no longer at it)? */
export function shouldRelease(components: Map<string, ComponentInfo>, usingComponent: string, position: { x: number; z: number }): boolean {
  const use = parseUsingComponent(usingComponent);
  if (!use) return false;
  const c = components.get(use.id);
  if (!c) return true; // removed from the map
  return Math.hypot(position.x - c.anchor.x, position.z - c.anchor.z) > RELEASE_DISTANCE;
}

/** The nearest component in reach of a player (for the "Press E" prompt), or null. */
export function nearestComponent(
  components: Map<string, ComponentInfo>,
  buildingId: string,
  position: { x: number; z: number },
): ComponentInfo | null {
  let best: ComponentInfo | null = null;
  let bestD = USE_DISTANCE;
  for (const c of components.values()) {
    if (c.buildingId !== buildingId) continue;
    const d = Math.hypot(position.x - c.anchor.x, position.z - c.anchor.z);
    if (d <= bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

/** The player on the podium of `buildingId`, if any (sessionId). */
export function podiumSpeaker(
  components: Map<string, ComponentInfo>,
  occupants: Map<string, string>,
  buildingId: string,
): string | null {
  for (const c of components.values()) {
    if (c.kind === "podium" && c.buildingId === buildingId) {
      const who = occupants.get(c.id);
      if (who) return who;
    }
  }
  return null;
}
