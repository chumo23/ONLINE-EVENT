import { describe, expect, it } from "vitest";
import {
  DOOR_RADIUS,
  INTERIOR_GAP,
  interiorRowZ,
  INTERIOR_SPACING,
  buildingAt,
  findDoorTransition,
  getInteriorLayouts,
  getWorldBounds,
  isDoorJump,
  isRoomFull,
  roomsIn,
  parseMapDocument,
  pickSpawn,
  rotateXZ,
  worldPosition,
  type MapDocument,
  type MapObject,
} from "./map";
import { sanitizeMove } from "./net";
import { removeObjects } from "./admin";
import { islandHalfExtent, islandShape } from "./island";

const v = (x = 0, y = 0, z = 0) => ({ x, y, z });
const one = v(1, 1, 1);

function cafe(overrides: Partial<MapObject> = {}): MapObject {
  return {
    id: "cafe",
    type: "building",
    position: v(10, 0, 0),
    rotation: v(),
    scale: v(6, 6, 6),
    props: { name: "咖啡馆", asset: "building-a", door: { x: 0, z: 3 }, interior: { width: 12, depth: 10, theme: "cafe" } },
    ...overrides,
  } as MapObject;
}

function baseMap(objects: MapObject[] = []): MapDocument {
  return { version: 1, name: "Test Town", groundHalfSize: 60, objects };
}

const shop: MapObject = {
  id: "shop",
  type: "building",
  position: v(-20, 0, 5),
  rotation: v(0, Math.PI / 2, 0), // faces +x
  scale: v(6, 6, 6),
  props: { name: "礼品店", asset: "building-c", door: { x: 0, z: 3.5 }, interior: { width: 14, depth: 12, theme: "shop" } },
};

const decoration: MapObject = {
  id: "tree-1",
  type: "model",
  position: v(1, 0, 2),
  rotation: v(),
  scale: one,
  props: { asset: "tree-snow-a" },
};

describe("parseMapDocument", () => {
  it("accepts a valid document", () => {
    const doc = baseMap([
      cafe(),
      decoration,
      { id: "spawn", type: "spawn", position: v(0, 0, 5), rotation: v(), scale: one, props: { radius: 3 } },
      { id: "board-1", type: "bulletin", position: v(2, 0, 2), rotation: v(), scale: one, props: { title: "活动介绍", file: "/samples/poster.svg", fileType: "image" } },
      { id: "cafe-board", type: "bulletin", parent: "cafe", position: v(0, 0, -3), rotation: v(), scale: one, props: { title: "菜单", file: "/samples/menu.pdf", fileType: "pdf" } },
    ]);
    const r = parseMapDocument(doc);
    expect(r.errors).toEqual([]);
    expect(r.map).toBe(doc);
  });

  it("round-trips through JSON", () => {
    const doc = baseMap([cafe(), decoration]);
    expect(parseMapDocument(JSON.parse(JSON.stringify(doc))).errors).toEqual([]);
  });

  it("rejects non-objects and wrong versions", () => {
    expect(parseMapDocument(null).map).toBeNull();
    expect(parseMapDocument("x").map).toBeNull();
    expect(parseMapDocument({ ...baseMap(), version: 2 }).errors[0]).toMatch(/version/);
    expect(parseMapDocument({ ...baseMap(), objects: {} }).map).toBeNull();
  });

  it("rejects duplicate and malformed ids", () => {
    const errors = parseMapDocument(baseMap([decoration, decoration, { ...decoration, id: "Bad Id" } as MapObject])).errors;
    expect(errors.some((e) => e.includes("duplicate"))).toBe(true);
    expect(errors.some((e) => e.includes("lowercase"))).toBe(true);
  });

  it("rejects bad transforms", () => {
    expect(parseMapDocument(baseMap([{ ...decoration, position: v(Number.NaN) }])).map).toBeNull();
    expect(parseMapDocument(baseMap([{ ...decoration, scale: v(0, 1, 1) }])).map).toBeNull();
    expect(parseMapDocument(baseMap([{ ...decoration, rotation: undefined } as unknown as MapObject])).map).toBeNull();
  });

  it("rejects unknown types and assets", () => {
    expect(parseMapDocument(baseMap([{ ...decoration, type: "ufo" } as unknown as MapObject])).errors[0]).toMatch(/unknown type/);
    expect(parseMapDocument(baseMap([{ ...decoration, props: { asset: "pokeball" } } as unknown as MapObject])).errors[0]).toMatch(/unknown asset/);
  });

  it("rejects bulletin files that are not same-origin paths", () => {
    for (const file of ["https://evil.example/x.png", "javascript:alert(1)", "data:image/png;base64,xx", "/a/../../etc/passwd", "poster.png"]) {
      const doc = baseMap([{ id: "b", type: "bulletin", position: v(), rotation: v(), scale: one, props: { title: "x", file, fileType: "image" } }]);
      expect(parseMapDocument(doc).map, file).toBeNull();
    }
  });

  it("requires parents to be enterable buildings", () => {
    const notEnterable = cafe({ id: "plain", props: { name: "x", asset: "building-b", door: { x: 0, z: 3 } } } as Partial<MapObject>);
    expect(parseMapDocument(baseMap([notEnterable, { ...decoration, parent: "plain" }])).map).toBeNull();
    expect(parseMapDocument(baseMap([{ ...decoration, parent: "nowhere" }])).map).toBeNull();
    // A parent listed after its child is fine.
    expect(parseMapDocument(baseMap([{ ...decoration, parent: "cafe" }, cafe()])).errors).toEqual([]);
  });

  it("validates interior size and theme", () => {
    expect(parseMapDocument(baseMap([cafe({ props: { name: "x", asset: "building-a", door: { x: 0, z: 3 }, interior: { width: 3, depth: 10, theme: "cafe" } } } as Partial<MapObject>)])).map).toBeNull();
    expect(parseMapDocument(baseMap([cafe({ props: { name: "x", asset: "building-a", door: { x: 0, z: 3 }, interior: { width: 10, depth: 10, theme: "disco" } } } as unknown as Partial<MapObject>)])).map).toBeNull();
  });
});

describe("interior layout", () => {
  const map = baseMap([cafe(), decoration, shop]);
  const layouts = getInteriorLayouts(map);

  it("creates one interior per enterable building, in a row behind the city", () => {
    expect([...layouts.keys()]).toEqual(["cafe", "shop"]);
    const a = layouts.get("cafe")!;
    const b = layouts.get("shop")!;
    expect(a.origin.z).toBe(interiorRowZ(60));
    expect(a.origin.z).toBeGreaterThan(60 + INTERIOR_GAP);
    expect(b.origin.x - a.origin.x).toBe(INTERIOR_SPACING);
    expect(a.origin.x + b.origin.x).toBe(0); // centred
  });

  it("interiors never overlap the city or each other", () => {
    for (const l of layouts.values()) expect(l.rect.minZ).toBeGreaterThan(map.groundHalfSize);
    const [a, b] = [...layouts.values()];
    expect(a!.rect.maxX).toBeLessThan(b!.rect.minX);
  });

  it("puts the outdoor door in front of the building, following its rotation", () => {
    const a = layouts.get("cafe")!;
    expect(a.doorOutside).toEqual({ x: 10, y: 0, z: 3 });
    expect(a.exitSpawn.z).toBeGreaterThan(a.doorOutside.z); // steps out, away from the wall
    const b = layouts.get("shop")!; // rotated to face +x
    expect(b.doorOutside.x).toBeCloseTo(-20 + 3.5, 6);
    expect(b.doorOutside.z).toBeCloseTo(5, 6);
    expect(b.exitSpawn.x).toBeGreaterThan(b.doorOutside.x);
  });

  it("rotateXZ matches three.js rotation.y", () => {
    const r = rotateXZ(0, 1, Math.PI / 2);
    expect(r.x).toBeCloseTo(1, 6);
    expect(r.z).toBeCloseTo(0, 6);
  });

  it("spawn points are outside the door trigger, so you don't bounce straight back", () => {
    for (const l of layouts.values()) {
      expect(Math.hypot(l.exitSpawn.x - l.doorOutside.x, l.exitSpawn.z - l.doorOutside.z)).toBeGreaterThan(DOOR_RADIUS);
      expect(Math.hypot(l.entrySpawn.x - l.doorInside.x, l.entrySpawn.z - l.doorInside.z)).toBeGreaterThan(DOOR_RADIUS);
      expect(buildingAt(layouts, l.entrySpawn.x, l.entrySpawn.z)).toBe(l.buildingId);
      expect(buildingAt(layouts, l.exitSpawn.x, l.exitSpawn.z)).toBe("");
    }
  });

  it("resolves interior-relative positions", () => {
    const a = layouts.get("cafe")!;
    expect(worldPosition({ ...decoration, parent: "cafe" }, layouts)).toEqual({ x: a.origin.x + 1, y: 0, z: a.origin.z + 2 });
    expect(worldPosition(decoration, layouts)).toBe(decoration.position);
  });

  it("no enterable buildings → no interiors", () => {
    expect(getInteriorLayouts(baseMap([decoration])).size).toBe(0);
  });
});

describe("buildings and doors", () => {
  const map = baseMap([cafe(), shop]);
  const layouts = getInteriorLayouts(map);
  const cafeL = layouts.get("cafe")!;

  it("buildingAt is outdoors on the street and the building id inside the room", () => {
    expect(buildingAt(layouts, 0, 0)).toBe("");
    expect(buildingAt(layouts, cafeL.origin.x, cafeL.origin.z)).toBe("cafe");
    expect(buildingAt(layouts, cafeL.rect.maxX + 0.1, cafeL.origin.z)).toBe("");
  });

  it("standing on the outdoor door enters the building", () => {
    const t = findDoorTransition(layouts, cafeL.doorOutside.x + 0.5, cafeL.doorOutside.z);
    expect(t).toEqual({ to: "cafe", spawn: cafeL.entrySpawn });
  });

  it("standing on the indoor mat leaves to the street", () => {
    expect(findDoorTransition(layouts, cafeL.doorInside.x, cafeL.doorInside.z)).toEqual({ to: "", spawn: cafeL.exitSpawn });
  });

  it("nothing happens away from doors", () => {
    expect(findDoorTransition(layouts, 0, 0)).toBeNull();
    expect(findDoorTransition(layouts, cafeL.doorOutside.x + DOOR_RADIUS + 0.1, cafeL.doorOutside.z)).toBeNull();
    expect(findDoorTransition(layouts, cafeL.entrySpawn.x, cafeL.entrySpawn.z)).toBeNull();
  });

  it("isDoorJump accepts real door trips and rejects teleports", () => {
    expect(isDoorJump(layouts, cafeL.doorOutside, cafeL.entrySpawn)).toBe(true);
    expect(isDoorJump(layouts, cafeL.doorInside, cafeL.exitSpawn)).toBe(true);
    // From anywhere else into a room: no.
    expect(isDoorJump(layouts, { x: 0, z: 0 }, cafeL.entrySpawn)).toBe(false);
    // Through the cafe door into the shop: no.
    expect(isDoorJump(layouts, cafeL.doorOutside, layouts.get("shop")!.entrySpawn)).toBe(false);
  });
});

describe("world bounds and spawn", () => {
  it("bounds cover the ground and every interior, and sanitizeMove keeps rooms reachable", () => {
    const map = baseMap([cafe(), shop]);
    const layouts = getInteriorLayouts(map);
    const b = getWorldBounds(map, layouts);
    const e = islandHalfExtent(islandShape(60));
    expect(b.minX).toBe(-e);
    expect(b.minZ).toBe(-e);
    for (const l of layouts.values()) {
      expect(b.maxZ).toBeGreaterThanOrEqual(l.rect.maxZ);
      const m = sanitizeMove({ x: l.entrySpawn.x, y: 0, z: l.entrySpawn.z, rotY: 0, anim: "idle" }, b)!;
      expect(m.z).toBe(l.entrySpawn.z);
    }
  });

  it("without interiors the bounds are just the island (ground + beach)", () => {
    const e = islandHalfExtent(islandShape(60));
    expect(e).toBeGreaterThan(60);
    expect(getWorldBounds(baseMap())).toEqual({ minX: -e, maxX: e, minZ: -e, maxZ: e });
  });

  it("pickSpawn stays within the spawn radius", () => {
    const map = baseMap([{ id: "s", type: "spawn", position: v(5, 0, 7), rotation: v(), scale: one, props: { radius: 3 } }]);
    for (let i = 0; i < 50; i++) {
      const p = pickSpawn(map);
      expect(Math.hypot(p.x - 5, p.z - 7)).toBeLessThanOrEqual(3);
    }
    expect(pickSpawn(baseMap())).toEqual({ x: 0, y: 0, z: 0 });
  });
});

describe("rooms inside a building", () => {
  const base = {
    version: 1,
    name: "t",
    groundHalfSize: 40,
    objects: [
      { id: "spawn", type: "spawn", position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 }, props: { radius: 3 } },
      {
        id: "games",
        type: "building",
        position: { x: 10, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 6, y: 6, z: 6 },
        props: {
          name: "Games",
          asset: "cabin-game",
          door: { x: 0, z: 3.4 },
          interior: {
            width: 24,
            depth: 14,
            theme: "shop",
            rooms: [
              { id: "room-a", name: "A", width: 14, depth: 12, theme: "cafe", capacity: 2 },
              { id: "room-b", name: "B", width: 14, depth: 12, theme: "gallery" },
            ],
          },
        },
      },
      { id: "seat-a", type: "seat", parent: "room-a", position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 }, props: {} },
    ],
  };
  const parsed = () => parseMapDocument(JSON.parse(JSON.stringify(base)));

  it("accepts rooms and objects placed in them", () => {
    expect(parsed().errors).toEqual([]);
  });

  it("rejects a room id that is already used", () => {
    const doc = JSON.parse(JSON.stringify(base));
    doc.objects[1].props.interior.rooms[1].id = "seat-a";
    expect(parseMapDocument(doc).errors.join()).toMatch(/already used/);
  });

  it("lays rooms out as their own spaces with doors in the lobby", () => {
    const layouts = getInteriorLayouts(parsed().map!);
    const lobby = layouts.get("games")!;
    const a = layouts.get("room-a")!;
    expect(a.parentId).toBe("games");
    expect(a.capacity).toBe(2);
    expect(buildingAt(layouts, a.origin.x, a.origin.z)).toBe("room-a");
    expect(buildingAt(layouts, a.doorOutside.x, a.doorOutside.z)).toBe("games");
    expect(roomsIn(layouts, "games").map((l) => l.buildingId)).toEqual(["room-a", "room-b"]);
    // Rooms never overlap the lobby or each other.
    const b = layouts.get("room-b")!;
    expect(Math.abs(a.origin.x - b.origin.x)).toBeGreaterThanOrEqual(40);
    expect(Math.abs(a.origin.z - lobby.origin.z)).toBeGreaterThanOrEqual(40);
  });

  it("doors: lobby → room, room → lobby, and room doors only work from the lobby", () => {
    const layouts = getInteriorLayouts(parsed().map!);
    const a = layouts.get("room-a")!;
    expect(findDoorTransition(layouts, a.doorOutside.x, a.doorOutside.z)).toEqual({ to: "room-a", spawn: a.entrySpawn });
    expect(findDoorTransition(layouts, a.doorInside.x, a.doorInside.z)).toEqual({ to: "games", spawn: a.exitSpawn });
    expect(buildingAt(layouts, a.exitSpawn.x, a.exitSpawn.z)).toBe("games");
    expect(isDoorJump(layouts, a.doorOutside, a.entrySpawn)).toBe(true);
    expect(isDoorJump(layouts, a.doorInside, a.exitSpawn)).toBe(true);
  });

  it("capacity: full when the others already fill it; no capacity = never full", () => {
    const layouts = getInteriorLayouts(parsed().map!);
    expect(isRoomFull(layouts, "room-a", 1)).toBe(false);
    expect(isRoomFull(layouts, "room-a", 2)).toBe(true);
    expect(isRoomFull(layouts, "room-b", 500)).toBe(false);
  });

  it("deleting the building removes its rooms' objects too", () => {
    expect(removeObjects(parsed().map!, ["games"]).objects.map((o) => o.id)).toEqual(["spawn"]);
  });
});
