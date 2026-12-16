import { describe, expect, it } from "vitest";
import { defaultConfig } from "./config";

describe("defaultConfig", () => {
  it("has proximity distances in increasing order", () => {
    const p = defaultConfig.proximity;
    expect(p.fullVolumeDistance).toBeLessThan(p.silentDistance);
    expect(p.silentDistance).toBeLessThanOrEqual(p.unsubscribeDistance);
  });

  it("runs faster than it walks", () => {
    expect(defaultConfig.movement.runSpeed).toBeGreaterThan(defaultConfig.movement.walkSpeed);
  });
});
