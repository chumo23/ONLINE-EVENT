import { describe, expect, it } from "vitest";
import { EMOJIS, isEmoji, sanitizeMove } from "./net";
import { EMOTES, isEmoteAnimation, pickAnimation } from "./player";

const B = { minX: -60, maxX: 60, minZ: -60, maxZ: 60 };

describe("HUD actions (emotes)", () => {
  it("each action is a valid move animation, so it syncs with the normal move message", () => {
    for (const e of EMOTES) {
      expect(sanitizeMove({ x: 0, y: 0, z: 0, rotY: 0, anim: e.anim }, B)?.anim).toBe(e.anim);
      expect(isEmoteAnimation(e.anim)).toBe(true);
      expect(e.durationMs).toBeGreaterThan(0);
    }
    expect(isEmoteAnimation("walk")).toBe(false);
  });

  it("plays while standing still, until it ends", () => {
    const emote = { anim: "dance" as const, until: 1000 };
    expect(pickAnimation(0, false, 4, emote, 500)).toBe("dance");
    expect(pickAnimation(0, false, 4, emote, 1000)).toBe("idle");
    expect(pickAnimation(0, false, 4, null, 500)).toBe("idle");
  });

  it("moving or sitting wins over an action", () => {
    const emote = { anim: "wave" as const, until: 1000 };
    expect(pickAnimation(4, false, 4, emote, 0)).toBe("walk");
    expect(pickAnimation(8, false, 4, emote, 0)).toBe("run");
    expect(pickAnimation(0, true, 4, emote, 0)).toBe("sit");
  });
});

describe("emoji", () => {
  it("accepts only the fixed list", () => {
    for (const e of EMOJIS) expect(isEmoji(e)).toBe(true);
    for (const bad of ["", "hello", "<script>", "💩", 1, null, undefined, ["👋"], "👋👋"]) expect(isEmoji(bad)).toBe(false);
  });
});
