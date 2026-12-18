import { describe, expect, it } from "vitest";
import { buildingAt, getInteriorLayouts, findDoorTransition, type MapDocument, type MapObject } from "./map";
import { PLAZA_TARGET, getTeleportTargets, resolveTeleport } from "./teleport";

const v = (x = 0, y = 0, z = 0) => ({ x, y, z });

const hall: MapObject = {
  id: "hall",
  type: "building",
  position: v(10, 0, 0),
  rotation: v(),
  scale: v(6, 6, 6),
  props: { name: "Christmas Hall", asset: "building-a", door: { x: 0, z: 3 }, interior: { width: 30, depth: 26, theme: "hall" } },
};
const plain: MapObject = {
  id: "house",
  type: "building",
  position: v(-10, 0, 0),
  rotation: v(),
  scale: v(6, 6, 6),
  props: { name: "Not enterable", asset: "building-b", door: { x: 0, z: 3 } },
};
const spawn: MapObject = { id: "sp", type: "spawn", position: v(0, 0, 7), rotation: v(), scale: v(1, 1, 1), props: { radius: 3 } };

const map = (objects: MapObject[]): MapDocument => ({ version: 1, name: "t", groundHalfSize: 60, objects });

describe("getTeleportTargets", () => {
  it("lists the plaza, then every enterable building (and nothing else)", () => {
    const m = map([plain, hall, spawn]);
    expect(getTeleportTargets(m, getInteriorLayouts(m))).toEqual([
      { id: PLAZA_TARGET, label: "Plaza", kind: "plaza" },
      { id: "hall", label: "Christmas Hall", kind: "hall" },
    ]);
  });

  it("puts the hall right after the plaza, whatever the map order", () => {
    const cafe: MapObject = { ...hall, id: "cafe", position: v(-20, 0, 0), props: { ...(hall.props as object), name: "Cafe", interior: { width: 20, depth: 14, theme: "cafe" } } } as MapObject;
    const m = map([cafe, plain, hall, spawn]);
    expect(getTeleportTargets(m, getInteriorLayouts(m)).map((t) => t.id)).toEqual([PLAZA_TARGET, "hall", "cafe"]);
  });

  it("has no plaza when the map has no spawn point", () => {
    const m = map([hall]);
    expect(getTeleportTargets(m, getInteriorLayouts(m)).map((t) => t.id)).toEqual(["hall"]);
  });
});

describe("resolveTeleport", () => {
  const m = map([hall, spawn]);
  const layouts = getInteriorLayouts(m);

  it("lands inside the building, off the exit mat", () => {
    for (const r of [0, 0.5, 0.999]) {
      const p = resolveTeleport(m, layouts, "hall", () => r)!;
      expect(buildingAt(layouts, p.x, p.z)).toBe("hall");
      // Not on a door: arriving must not bounce you straight back out.
      expect(findDoorTransition(layouts, p.x, p.z)).toBeNull();
    }
  });

  it("spreads arrivals sideways so people don't stack", () => {
    const a = resolveTeleport(m, layouts, "hall", () => 0)!;
    const b = resolveTeleport(m, layouts, "hall", () => 0.999)!;
    expect(Math.abs(a.x - b.x)).toBeGreaterThan(3);
  });

  it("plaza lands within a spawn radius, outdoors", () => {
    const p = resolveTeleport(m, layouts, PLAZA_TARGET, () => 0.7)!;
    expect(Math.hypot(p.x - 0, p.z - 7)).toBeLessThanOrEqual(3);
    expect(buildingAt(layouts, p.x, p.z)).toBe("");
  });

  it("rejects unknown or malformed targets", () => {
    for (const t of ["nope", "house", "", 42, null, undefined, { id: "hall" }, "x".repeat(200)]) {
      expect(resolveTeleport(m, layouts, t)).toBeNull();
    }
    expect(resolveTeleport(map([hall]), layouts, PLAZA_TARGET)).toBeNull();
  });
});
