import { describe, expect, it } from "vitest";
import { lerpAngle, pruneSnapshots, pushSnapshot, sampleSnapshots, type Snapshot } from "./interpolation";

const snap = (t: number, x: number, rotY = 0): Snapshot => ({ t, x, y: 0, z: 0, rotY });

describe("sampleSnapshots", () => {
  const buf = [snap(0, 0), snap(100, 1), snap(200, 3)];

  it("returns null for an empty buffer", () => {
    expect(sampleSnapshots([], 50, 250)).toBeNull();
  });

  it("interpolates between the surrounding snapshots", () => {
    expect(sampleSnapshots(buf, 50, 250)!.x).toBeCloseTo(0.5);
    expect(sampleSnapshots(buf, 150, 250)!.x).toBeCloseTo(2);
  });

  it("clamps to the oldest snapshot before the buffer starts", () => {
    expect(sampleSnapshots(buf, -50, 250)!.x).toBe(0);
  });

  it("extrapolates past the newest snapshot, but only up to the limit", () => {
    // last velocity: 2 units per 100 ms
    expect(sampleSnapshots(buf, 250, 250)!.x).toBeCloseTo(4);
    expect(sampleSnapshots(buf, 2000, 250)!.x).toBeCloseTo(8); // capped at +250 ms
  });
});

describe("lerpAngle", () => {
  it("goes the short way across ±π", () => {
    const mid = lerpAngle(Math.PI - 0.1, -Math.PI + 0.1, 0.5);
    expect(Math.abs(Math.cos(mid) - -1)).toBeLessThan(1e-9);
  });
});

describe("pushSnapshot / pruneSnapshots", () => {
  it("ignores out-of-order snapshots", () => {
    const b: Snapshot[] = [snap(100, 1)];
    pushSnapshot(b, snap(50, 0), 6);
    expect(b).toHaveLength(1);
  });

  it("clears history on a teleport so the player snaps", () => {
    const b: Snapshot[] = [snap(0, 0), snap(100, 1)];
    pushSnapshot(b, snap(200, 50), 6);
    expect(b).toEqual([snap(200, 50)]);
  });

  it("keeps the buffer bounded", () => {
    const b: Snapshot[] = [];
    for (let i = 0; i < 50; i++) pushSnapshot(b, snap(i * 10, i * 0.01), 6, 32);
    expect(b).toHaveLength(32);
  });

  it("prunes old snapshots but keeps one before renderTime", () => {
    const b = [snap(0, 0), snap(100, 1), snap(200, 2), snap(300, 3)];
    pruneSnapshots(b, 250);
    expect(b.map((s) => s.t)).toEqual([200, 300]);
  });
});
