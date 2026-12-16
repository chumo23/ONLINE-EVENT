import { describe, expect, it } from "vitest";
import {
  defaultAppearance,
  getAnimationState,
  normalizeUsername,
  sanitizeAppearance,
  validateUsername,
} from "./player";

describe("username", () => {
  it("normalizes whitespace", () => {
    expect(normalizeUsername("  Ali   Bin  Abu ")).toBe("Ali Bin Abu");
  });

  it("rejects empty and whitespace-only names", () => {
    expect(validateUsername("")).toBe("empty");
    expect(validateUsername("    ")).toBe("empty");
  });

  it("counts CJK and emoji as one character each", () => {
    expect(validateUsername("圣诞老人🎅")).toBeNull();
    expect(validateUsername("一二三四五六七八九十一二三四五六")).toBeNull(); // 16
    expect(validateUsername("一二三四五六七八九十一二三四五六七")).toBe("tooLong"); // 17
  });

  it("rejects angle brackets and control characters", () => {
    expect(validateUsername("<script>")).toBe("invalidChars");
    expect(validateUsername("bad\u0007name")).toBe("invalidChars");
  });
});

describe("sanitizeAppearance", () => {
  it("returns the default for garbage input", () => {
    expect(sanitizeAppearance(null)).toEqual(defaultAppearance);
    expect(sanitizeAppearance("x")).toEqual(defaultAppearance);
  });

  it("keeps valid fields and replaces unknown ones", () => {
    const a = sanitizeAppearance({ ...defaultAppearance, outfit: "blue", skin: "not-a-skin" });
    expect(a.outfit).toBe("blue");
    expect(a.skin).toBe(defaultAppearance.skin);
  });
});

describe("getAnimationState", () => {
  const walk = 4;
  it("is idle when standing still", () => expect(getAnimationState(0, false, walk)).toBe("idle"));
  it("walks at walking speed", () => expect(getAnimationState(4, false, walk)).toBe("walk"));
  it("runs well above walking speed", () => expect(getAnimationState(8, false, walk)).toBe("run"));
  it("sitting overrides movement", () => expect(getAnimationState(8, true, walk)).toBe("sit"));
});
