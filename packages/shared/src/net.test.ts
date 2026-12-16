import { describe, expect, it } from "vitest";
import { sanitizeMove } from "./net";

const B = { minX: -60, maxX: 60, minZ: -60, maxZ: 60 };

describe("sanitizeMove", () => {
  const ok = { x: 1, y: 0, z: -2, rotY: 0.5, anim: "walk" };

  it("accepts a valid message", () => {
    expect(sanitizeMove(ok, B)).toEqual(ok);
  });

  it("rejects malformed input", () => {
    expect(sanitizeMove(null, B)).toBeNull();
    expect(sanitizeMove({ ...ok, x: "1" }, B)).toBeNull();
    expect(sanitizeMove({ ...ok, z: Number.NaN }, B)).toBeNull();
    expect(sanitizeMove({ ...ok, rotY: Infinity }, B)).toBeNull();
    expect(sanitizeMove({ ...ok, anim: "fly" }, B)).toBeNull();
  });

  it("clamps positions into the world", () => {
    const m = sanitizeMove({ ...ok, x: 999, z: -999, y: 1e6 }, B)!;
    expect(m.x).toBe(60);
    expect(m.z).toBe(-60);
    expect(m.y).toBe(50);
  });

  it("normalises the angle", () => {
    expect(sanitizeMove({ ...ok, rotY: Math.PI * 3 }, B)!.rotY).toBeCloseTo(Math.PI);
  });
});
