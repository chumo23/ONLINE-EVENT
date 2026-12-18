import { describe, expect, it } from "vitest";
import { ambienceMix } from "./ambience";
import { defaultConfig } from "./config";

const cfg = defaultConfig.ambience;

describe("ambienceMix", () => {
  it("plays music outdoors without the fire", () => {
    expect(ambienceMix(null, false)).toEqual({ music: cfg.outdoorsMusic, fire: cfg.outdoorsFire });
    expect(ambienceMix(null, false).music).toBeGreaterThan(0);
  });
  it("keeps the hall quiet: no music, only a very soft fire", () => {
    const hall = ambienceMix("hall", false);
    expect(hall.music).toBe(0);
    expect(hall.fire).toBeGreaterThan(0);
    expect(hall.fire).toBeLessThan(ambienceMix("cafe", false).fire);
  });
  it("small rooms are cosy: quieter music plus the fire", () => {
    for (const t of ["cafe", "shop", "gallery"] as const) {
      const m = ambienceMix(t, false);
      expect(m.music).toBeLessThan(cfg.outdoorsMusic);
      expect(m.fire).toBeGreaterThan(0);
    }
  });
  it("mute silences everything", () => {
    for (const t of [null, "hall", "cafe"] as const) expect(ambienceMix(t, true)).toEqual({ music: 0, fire: 0 });
  });
});
