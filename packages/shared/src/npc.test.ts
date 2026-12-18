import { describe, expect, it } from "vitest";
import { ASSETS } from "./assets";
import { NPC_CHARACTERS, parseMapDocument, type MapDocument, type NpcObject } from "./map";
import { NPC_LOOKS, mapModelAssets, nextNpcLine, npcAsset, npcWander } from "./npc";

const npc = (props: Partial<NpcObject["props"]> = {}, id = "npc-1"): NpcObject => ({
  id,
  type: "npc",
  position: { x: 0, y: 0, z: 0 },
  rotation: { x: 0, y: 0, z: 0 },
  scale: { x: 1, y: 1, z: 1 },
  props: { character: "santa", name: "Santa", lines: ["Ho ho ho!"], ...props },
});
const doc = (o: unknown): MapDocument => ({ version: 1, name: "t", groundHalfSize: 30, objects: [o] }) as MapDocument;

describe("npc map objects", () => {
  it("accepts a valid NPC of every character", () => {
    for (const character of NPC_CHARACTERS) expect(parseMapDocument(doc(npc({ character }))).errors).toEqual([]);
  });
  it("rejects bad characters, names and lines", () => {
    expect(parseMapDocument(doc(npc({ character: "dragon" as never }))).errors.length).toBe(1);
    expect(parseMapDocument(doc(npc({ name: "" }))).errors.length).toBe(1);
    expect(parseMapDocument(doc(npc({ lines: [] }))).errors.length).toBe(1);
    expect(parseMapDocument(doc(npc({ lines: ["x".repeat(161)] }))).errors.length).toBe(1);
    expect(parseMapDocument(doc(npc({ lines: Array(13).fill("hi") }))).errors.length).toBe(1);
  });
  it("every look uses catalog models and has default lines", () => {
    for (const c of NPC_CHARACTERS) {
      const l = NPC_LOOKS[c];
      for (const v of l.variants) expect(ASSETS[v.asset]).toBeDefined();
      expect(l.defaultLines.length).toBeGreaterThan(0);
      expect(parseMapDocument(doc(npc({ character: c, name: l.defaultName, lines: l.defaultLines }))).errors).toEqual([]);
    }
  });
  it("alternates looks by id but is stable", () => {
    const ids = ["cat-1", "cat-2", "cat-3", "cat-4", "cat-5"];
    const looks = ids.map((id) => npcAsset(npc({ character: "cat" }, id)));
    expect(new Set(looks).size).toBeGreaterThan(1);
    expect(npcAsset(npc({ character: "cat" }, "cat-1"))).toBe(looks[0]);
    expect(npcAsset(npc({ character: "santa" }, "x"))).toBe("npc-santa");
  });
});

describe("npc looks", () => {
  it("uses the chosen look, and rejects a look of another character", () => {
    expect(npcAsset(npc({ character: "cat", look: "npc-cat-calico" }))).toBe("npc-cat-calico");
    expect(parseMapDocument(doc(npc({ character: "cat", look: "npc-cat-calico" }))).errors).toEqual([]);
    expect(parseMapDocument(doc(npc({ character: "santa", look: "npc-cat-calico" }))).errors.length).toBe(1);
  });
});

describe("mapModelAssets", () => {
  it("includes NPC models, so they download with the rest of the town", () => {
    const m = { version: 1, name: "t", groundHalfSize: 30, objects: [npc({ character: "cat", look: "npc-cat-black" }), { ...npc(), id: "m", type: "model", props: { asset: "bench" } }] } as unknown as MapDocument;
    expect(mapModelAssets(m).sort()).toEqual(["bench", "npc-cat-black"]);
  });
});

describe("npc behaviour", () => {
  it("cycles through lines", () => {
    expect(nextNpcLine(-1, 3)).toBe(0);
    expect(nextNpcLine(0, 3)).toBe(1);
    expect(nextNpcLine(2, 3)).toBe(0);
    expect(nextNpcLine(-1, 0)).toBe(-1);
  });
  it("wanders close to its spot, and sometimes rests", () => {
    let rests = 0;
    for (let t = 0; t < 60; t += 0.5) {
      const w = npcWander(t, 1.3, 1.6);
      expect(Math.hypot(w.x, w.z)).toBeLessThanOrEqual(1.6 + 1e-9);
      if (!w.moving) rests++;
    }
    expect(rests).toBeGreaterThan(0);
  });
});
