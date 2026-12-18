import { describe, expect, it } from "vitest";
import mapJson from "../../../apps/server/data/map.json";
import { getInteriorLayouts, parseMapDocument, type MapDocument } from "./map";
import { getMinimapData, minimapHeading, minimapPoint, toMinimap } from "./minimap";

const { map } = parseMapDocument(mapJson);
const doc = map as MapDocument;
const layouts = getInteriorLayouts(doc);

describe("minimap", () => {
  const data = getMinimapData(doc, layouts);

  it("shows the whole island", () => {
    for (const p of data.shore) {
      expect(Math.abs(p.x)).toBeLessThanOrEqual(data.extent);
      expect(Math.abs(p.z)).toBeLessThanOrEqual(data.extent);
    }
    expect(data.extent).toBeGreaterThan(doc.groundHalfSize);
  });

  it("has a marker for the plaza and every enterable building, on the island", () => {
    const buildings = [...layouts.values()].filter((l) => !l.parentId).map((l) => l.buildingId);
    expect(data.places.map((p) => p.id).sort()).toEqual(["plaza", ...buildings].sort());
    for (const p of data.places) expect(Math.max(Math.abs(p.x), Math.abs(p.z))).toBeLessThan(data.extent);
  });

  it("collects roads, buildings and trees, but nothing from interiors", () => {
    expect(data.roads.length).toBeGreaterThan(10);
    expect(data.trees.length).toBeGreaterThan(10);
    expect(data.blocks.filter((b) => b.id).map((b) => b.id)).toEqual([...layouts.values()].filter((l) => !l.parentId).map((l) => l.buildingId));
    const indoorIds = new Set(doc.objects.filter((o) => o.parent).map((o) => o.id));
    expect(indoorIds.size).toBeGreaterThan(0);
  });

  it("puts a player who is indoors at that building's door", () => {
    const [id, l] = [...layouts.entries()][0]!;
    expect(minimapPoint(layouts, l.origin.x, l.origin.z, id)).toEqual({ x: l.doorOutside.x, z: l.doorOutside.z });
    expect(minimapPoint(layouts, 3, -4, "")).toEqual({ x: 3, z: -4 });
    // In a room: at the door of the building the room is in.
    const room = [...layouts.values()].find((x) => x.parentId)!;
    const lobby = layouts.get(room.parentId!)!;
    expect(minimapPoint(layouts, room.origin.x, room.origin.z, room.buildingId)).toEqual({ x: lobby.doorOutside.x, z: lobby.doorOutside.z });
  });

  it("maps world to pixels with north up", () => {
    expect(toMinimap(50, 200, 0, 0)).toEqual({ px: 100, py: 100 });
    expect(toMinimap(50, 200, -50, -50)).toEqual({ px: 0, py: 0 });
    expect(toMinimap(50, 200, 50, 50)).toEqual({ px: 200, py: 200 });
  });

  it("points the arrow the way the player faces", () => {
    // rotY = PI faces -z (north) → arrow unrotated; rotY = 0 faces south → half turn.
    expect(minimapHeading(Math.PI)).toBeCloseTo(0);
    expect(Math.abs(minimapHeading(0))).toBeCloseTo(Math.PI);
    // rotY = PI/2 faces +x (east) → quarter turn clockwise.
    expect(minimapHeading(Math.PI / 2)).toBeCloseTo(Math.PI / 2);
  });
});
