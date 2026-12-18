import { describe, expect, it } from "vitest";
import { defaultConfig } from "./config";
import {
  beachAt,
  clampToLand,
  distanceToSquare,
  isOnLand,
  islandHalfExtent,
  islandShape,
  seaDepthAt,
  shoreLoop,
} from "./island";
import { getInteriorLayouts, getWorldBounds, type MapDocument } from "./map";
import mapJson from "../../../apps/server/data/map.json";

const s = islandShape(60);

describe("island shape", () => {
  it("keeps the whole ground square on land, corners included", () => {
    for (const [x, z] of [
      [0, 0],
      [60, 0],
      [-60, 60],
      [60, -60],
      [59.9, 59.9],
      [0, -60],
    ] as const) {
      expect(isOnLand(s, x, z), `${x},${z}`).toBe(true);
    }
  });

  it("has a beach that is never narrower than 1 m and never wider than beach + wobble", () => {
    for (let a = -Math.PI; a < Math.PI; a += 0.01) {
      const b = beachAt(s, a);
      expect(b).toBeGreaterThanOrEqual(1);
      expect(b).toBeLessThanOrEqual(s.beach + s.wobble + 1e-9);
    }
  });

  it("is sea far away and land on the beach", () => {
    expect(isOnLand(s, 200, 0)).toBe(false);
    expect(isOnLand(s, 0, -(60 + s.beach + s.wobble + 1))).toBe(false);
    expect(isOnLand(s, 60.5, 0)).toBe(true);
  });

  it("the coastline wobbles (not a plain rounded square)", () => {
    const widths = Array.from({ length: 36 }, (_, i) => beachAt(s, (i / 36) * Math.PI * 2 - Math.PI));
    expect(Math.max(...widths) - Math.min(...widths)).toBeGreaterThan(2);
  });

  it("caps the wobble below the beach width", () => {
    const narrow = islandShape(60, { ...defaultConfig.island, beach: 3, wobble: 10 });
    for (let a = -Math.PI; a < Math.PI; a += 0.05) expect(beachAt(narrow, a)).toBeGreaterThanOrEqual(1);
  });
});

describe("clampToLand", () => {
  it("leaves points on land alone", () => {
    expect(clampToLand(s, 12, -30)).toEqual({ x: 12, z: -30 });
  });

  it("pulls points in the sea back to just inside the shore wall", () => {
    for (const [x, z] of [
      [150, 3],
      [-90, -90],
      [0, 75],
      [64, 71],
    ] as const) {
      const c = clampToLand(s, x, z);
      expect(isOnLand(s, c.x, c.z), `${x},${z}`).toBe(true);
      // ...and close to the wall, not dragged into the town.
      expect(seaDepthAt(s, c.x, c.z)).toBeGreaterThan(-s.wallInset - 0.5);
      expect(distanceToSquare(s, c.x, c.z)).toBeGreaterThan(0);
    }
  });
});

describe("shoreLoop", () => {
  it("lies on the wall line all the way round", () => {
    const loop = shoreLoop(s, 180);
    expect(loop).toHaveLength(180);
    for (const p of loop) expect(seaDepthAt(s, p.x, p.z)).toBeCloseTo(-s.wallInset, 3);
  });
});

describe("island and the rest of the map", () => {
  it("interior rooms (up to 40 m deep) never overlap the island, for any ground size", () => {
    for (const half of [10, 60, 150, 300, 500]) {
      const map: MapDocument = {
        version: 1,
        name: "t",
        groundHalfSize: half,
        objects: [
          {
            id: "big",
            type: "building",
            position: { x: 0, y: 0, z: 0 },
            rotation: { x: 0, y: 0, z: 0 },
            scale: { x: 1, y: 1, z: 1 },
            props: { name: "Big", asset: "building-a", door: { x: 0, z: 3 }, interior: { width: 40, depth: 40, theme: "hall" } },
          },
        ],
      };
      const l = getInteriorLayouts(map).get("big")!;
      expect(l.rect.minZ, `half ${half}`).toBeGreaterThan(islandHalfExtent(islandShape(half)) + 5);
      expect(getWorldBounds(map).maxZ).toBeGreaterThanOrEqual(l.rect.maxZ);
    }
  });

  it("every outdoor object of the shipped map is on land", () => {
    const map = mapJson as unknown as MapDocument;
    const shape = islandShape(map.groundHalfSize);
    for (const o of map.objects) {
      if (o.parent) continue;
      expect(isOnLand(shape, o.position.x, o.position.z), o.id).toBe(true);
    }
  });
});
