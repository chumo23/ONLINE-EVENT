import { describe, expect, it } from "vitest";
import {
  History,
  findFreeSpot,
  scatterSpots,
  generateSeatRows,
  relocateAfterMapChange,
  removeObjects,
  sanitizeEventInfo,
  sanitizeProximity,
  snap,
  uniqueId,
} from "./admin";
import { getInteriorLayouts, parseMapDocument, type MapDocument, type MapObject } from "./map";

const v = (x = 0, y = 0, z = 0) => ({ x, y, z });
const obj = (o: Partial<MapObject> & Pick<MapObject, "id" | "type" | "props">): MapObject =>
  ({ position: v(), rotation: v(), scale: v(1, 1, 1), ...o }) as MapObject;
const building = (id: string, x: number, w = 12) =>
  obj({ id, type: "building", position: v(x, 0, -20), scale: v(6, 6, 6), props: { name: id, asset: "building-a", door: { x: 0, z: 3 }, interior: { width: w, depth: 10, theme: "cafe" } } });
const base = (objects: MapObject[]): MapDocument => ({
  version: 1,
  name: "T",
  groundHalfSize: 60,
  objects: [obj({ id: "spawn", type: "spawn", position: v(0, 0, 5), props: { radius: 0 } }), ...objects],
});

describe("sanitizeEventInfo", () => {
  it("trims and normalises a valid input", () => {
    const r = sanitizeEventInfo({ name: "  圣诞派对 ", startsAt: "2026-12-24T19:00:00+08:00", description: "a\r\nb" });
    expect(r.errors).toEqual([]);
    expect(r.value).toEqual({ name: "圣诞派对", startsAt: "2026-12-24T11:00:00.000Z", description: "a\nb" });
  });
  it("allows an empty time", () => {
    expect(sanitizeEventInfo({ name: "x", startsAt: "", description: "" }).value?.startsAt).toBe("");
  });
  it("rejects a missing name, a bad date and over-long text", () => {
    expect(sanitizeEventInfo({ name: " " }).value).toBeNull();
    expect(sanitizeEventInfo({ name: "x", startsAt: "明天" }).errors).toContain("The event time is not a valid date");
    expect(sanitizeEventInfo({ name: "x".repeat(61) }).value).toBeNull();
    expect(sanitizeEventInfo(null).value).toBeNull();
  });
});

describe("sanitizeProximity", () => {
  it("accepts full < silent <= unsubscribe", () => {
    expect(sanitizeProximity({ fullVolumeDistance: 2, silentDistance: 15, unsubscribeDistance: 15 }).value).toEqual({
      fullVolumeDistance: 2,
      silentDistance: 15,
      unsubscribeDistance: 15,
    });
  });
  it("rejects wrong order, non-numbers and out-of-range values", () => {
    expect(sanitizeProximity({ fullVolumeDistance: 5, silentDistance: 5, unsubscribeDistance: 10 }).value).toBeNull();
    expect(sanitizeProximity({ fullVolumeDistance: 2, silentDistance: 15, unsubscribeDistance: 10 }).value).toBeNull();
    expect(sanitizeProximity({ fullVolumeDistance: "2", silentDistance: 15, unsubscribeDistance: 18 }).value).toBeNull();
    expect(sanitizeProximity({ fullVolumeDistance: 0, silentDistance: 15, unsubscribeDistance: 18 }).value).toBeNull();
    expect(sanitizeProximity({ fullVolumeDistance: 2, silentDistance: 15, unsubscribeDistance: 500 }).value).toBeNull();
  });
});

describe("snap / uniqueId", () => {
  it("snaps to the grid without float noise", () => {
    expect(snap(1.26, 0.5)).toBe(1.5);
    expect(snap(0.1 + 0.2, 0.1)).toBe(0.3);
    expect(snap(-2.4, 1)).toBe(-2);
    expect(snap(1.234, 0)).toBe(1.234);
  });
  it("returns the first free id, cleaning the prefix", () => {
    expect(uniqueId("seat", ["seat-1", "seat-2"])).toBe("seat-3");
    expect(uniqueId("Tree Snow", [])).toBe("tree-snow-1");
    expect(uniqueId("圣诞", [])).toBe("obj-1");
  });
});

describe("generateSeatRows", () => {
  it("makes rows × perRow seats with unique ids and a centre aisle", () => {
    const seats = generateSeatRows({ origin: { x: 0, z: 0 }, rows: 2, perRow: 4, spacingX: 1, spacingZ: 2, aisle: 1, rotY: Math.PI, taken: ["seat-1"] });
    expect(seats).toHaveLength(8);
    expect(new Set(seats.map((s) => s.id)).size).toBe(8);
    expect(seats.map((s) => s.id)).not.toContain("seat-1");
    // Facing -z (rotY π): rows go back towards +z, front row at z = 0.
    expect(seats.slice(0, 4).every((s) => s.position.z === 0)).toBe(true);
    expect(seats.slice(4).every((s) => s.position.z === 2)).toBe(true);
    // Centred, with a 1 m gap in the middle (seat spacing 1 → inner seats at ±1).
    const xs = seats.slice(0, 4).map((s) => s.position.x).sort((a, b) => a - b);
    expect(xs).toEqual([-2, -1, 1, 2]);
    expect(seats.every((s) => s.rotation.y === Math.round(Math.PI * 1000) / 1000)).toBe(true);
  });
  it("puts the seats in a building when parent is given, and the result validates", () => {
    const seats = generateSeatRows({ origin: { x: 0, z: 0 }, rows: 3, perRow: 5, spacingX: 1.2, spacingZ: 2.4, aisle: 0, rotY: 0, parent: "cafe", taken: [] });
    expect(seats.every((s) => s.parent === "cafe")).toBe(true);
    expect(seats[5]!.position.z).toBe(-2.4); // facing +z → rows go back towards -z
    const doc = base([building("cafe", 0), ...seats]);
    expect(parseMapDocument(doc).errors).toEqual([]);
  });
  it("refuses absurd batches", () => {
    expect(() => generateSeatRows({ origin: { x: 0, z: 0 }, rows: 100, perRow: 100, spacingX: 1, spacingZ: 1, aisle: 0, rotY: 0, taken: [] })).toThrow();
  });
});

describe("removeObjects", () => {
  it("removes a building together with everything inside it", () => {
    const doc = base([building("cafe", 0), obj({ id: "chair", type: "seat", parent: "cafe", props: {} }), obj({ id: "tree", type: "model", props: { asset: "tree-snow-a" } })]);
    expect(removeObjects(doc, ["cafe"]).objects.map((o) => o.id)).toEqual(["spawn", "tree"]);
  });
});

describe("History (undo / redo)", () => {
  it("undoes and redoes in order, and a new change clears redo", () => {
    const h = new History<number>(3);
    let cur = 0;
    for (const next of [1, 2, 3]) {
      h.push(cur);
      cur = next;
    }
    cur = h.undo(cur)!;
    expect(cur).toBe(2);
    cur = h.undo(cur)!;
    expect(cur).toBe(1);
    cur = h.redo(cur)!;
    expect(cur).toBe(2);
    h.push(cur);
    cur = 9;
    expect(h.canRedo).toBe(false);
    expect(h.undo(cur)).toBe(2);
  });
  it("keeps at most `limit` steps", () => {
    const h = new History<number>(2);
    h.push(1);
    h.push(2);
    h.push(3);
    expect(h.undo(4)).toBe(3);
    expect(h.undo(3)).toBe(2);
    expect(h.undo(2)).toBeNull();
  });
});

describe("relocateAfterMapChange", () => {
  const oldDoc = base([building("a", -20), building("b", 20)]);
  const oldL = getInteriorLayouts(oldDoc);
  const rnd = () => 0;

  it("keeps outdoor players where they are", () => {
    expect(relocateAfterMapChange(oldL, oldDoc, oldL, { x: 3, z: 4 }, rnd)).toBeNull();
  });
  it("moves players along when their room moves (a building was added before theirs)", () => {
    const next = base([building("new", 0), building("a", -20), building("b", 20)]);
    const newL = getInteriorLayouts(next);
    const inB = { x: oldL.get("b")!.origin.x + 1, z: oldL.get("b")!.origin.z - 2 };
    expect(relocateAfterMapChange(oldL, next, newL, inB, rnd)).toEqual({ x: newL.get("b")!.origin.x + 1, z: newL.get("b")!.origin.z - 2 });
  });
  it("keeps players inside a room that shrank", () => {
    const next = base([building("a", -20, 6), building("b", 20)]);
    const newL = getInteriorLayouts(next);
    const nearWall = { x: oldL.get("a")!.origin.x + 5.5, z: oldL.get("a")!.origin.z };
    const r = relocateAfterMapChange(oldL, next, newL, nearWall, rnd)!;
    expect(r.x).toBeLessThanOrEqual(newL.get("a")!.origin.x + 2.5);
  });
  it("sends players in a removed building, or off the shrunken ground, to a spawn point", () => {
    const next = { ...base([building("b", 20)]), groundHalfSize: 30 };
    const newL = getInteriorLayouts(next);
    const inA = { x: oldL.get("a")!.origin.x, z: oldL.get("a")!.origin.z };
    expect(relocateAfterMapChange(oldL, next, newL, inA, rnd)).toEqual({ x: 0, z: 5 });
    expect(relocateAfterMapChange(oldL, next, newL, { x: 50, z: 0 }, rnd)).toEqual({ x: 0, z: 5 });
  });
});

describe("findFreeSpot", () => {
  const v = (x = 0, y = 0, z = 0) => ({ x, y, z });
  const tree = (id: string, x: number, z: number, s = 1): MapObject =>
    ({ id, type: "model", position: v(x, 0, z), rotation: v(), scale: v(s, s, s), props: { asset: "tree-snow-a" } }) as MapObject;
  const map = (objects: MapObject[]): MapDocument => ({ version: 1, name: "t", groundHalfSize: 30, objects }) as MapDocument;

  it("returns the centre when it is free", () => {
    expect(findFreeSpot(map([tree("t", 20, 20)]), { x: 0, z: 0 }, 3.6)).toEqual({ x: 0, z: 0 });
  });

  it("moves away from an object in the way, as little as possible", () => {
    const p = findFreeSpot(map([tree("big", 0, 0, 10)]), { x: 0, z: 0 }, 3.6); // radius 3.5 + 3.6
    const d = Math.hypot(p.x, p.z);
    expect(d).toBeGreaterThanOrEqual(7.1);
    expect(d).toBeLessThan(9);
  });

  it("ignores objects inside buildings and stays on the ground", () => {
    const inside = { ...tree("in", 0, 0, 10), parent: "b" } as MapObject;
    expect(findFreeSpot(map([inside]), { x: 0, z: 0 }, 3.6)).toEqual({ x: 0, z: 0 });
    const p = findFreeSpot(map([]), { x: 100, z: 0 }, 3.6);
    expect(Math.abs(p.x)).toBeLessThanOrEqual(30 - 3.6);
  });
});

describe("scatterSpots", () => {
  const v = (x = 0, y = 0, z = 0) => ({ x, y, z });
  const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const rock = { id: "r", type: "model", position: v(0, 0, 0), rotation: v(), scale: v(10, 10, 10), props: { asset: "rocks-large" } } as MapObject;
  const map = { version: 1, name: "t", groundHalfSize: 30, objects: [rock] } as MapDocument;

  it("keeps clear of objects, of each other and of the ground edge", () => {
    const spots = scatterSpots(map, { x: 0, z: 0 }, { count: 15, radius: 20, rand: seeded(7) });
    expect(spots.length).toBe(15);
    for (const p of spots) {
      expect(Math.hypot(p.x, p.z)).toBeGreaterThanOrEqual(3.5 + 0.8);
      expect(Math.abs(p.x)).toBeLessThanOrEqual(29);
      expect(Math.hypot(p.x, p.z)).toBeLessThanOrEqual(20);
      for (const q of spots) if (q !== p) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThanOrEqual(2.2);
    }
  });

  it("returns fewer spots when the area is full", () => {
    expect(scatterSpots(map, { x: 0, z: 0 }, { count: 10, radius: 3, rand: seeded(3) })).toEqual([]);
  });
});
