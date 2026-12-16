import { describe, expect, it } from "vitest";
import {
  AttemptLimiter,
  DUMMY_HASH,
  TOKEN_TTL_S,
  authConfigProblem,
  codeMatches,
  hashCode,
  hashPassword,
  newCode,
  parseEmailList,
  signToken,
  verifyPassword,
  verifyToken,
} from "./auth";

const secret = "s".repeat(32);

describe("passwords", () => {
  it("hash with a salt and verify", async () => {
    const a = await hashPassword("abc12345");
    const b = await hashPassword("abc12345");
    expect(a).not.toBe(b);
    expect(await verifyPassword("abc12345", a)).toBe(true);
    expect(await verifyPassword("abc12346", a)).toBe(false);
    expect(await verifyPassword(undefined, a)).toBe(false);
    expect(await verifyPassword("abc12345", DUMMY_HASH)).toBe(false);
    expect(await verifyPassword("abc12345", "garbage")).toBe(false);
  });
});

describe("codes", () => {
  it("are six digits and only match their email and purpose", () => {
    const code = newCode();
    expect(code).toMatch(/^\d{6}$/);
    const stored = hashCode(secret, "a@gmail.com", "signup", code);
    expect(codeMatches(secret, "a@gmail.com", "signup", code, stored)).toBe(true);
    expect(codeMatches(secret, "b@gmail.com", "signup", code, stored)).toBe(false);
    expect(codeMatches(secret, "a@gmail.com", "reset", code, stored)).toBe(false);
  });
});

describe("tokens", () => {
  it("carry the user id and version until they expire", () => {
    const now = 1_800_000_000_000;
    const t = signToken(secret, "user1", 3, now);
    expect(verifyToken(secret, t, now + 1000)).toMatchObject({ sub: "user1", ver: 3 });
    expect(verifyToken(secret, t, now + (TOKEN_TTL_S + 1) * 1000)).toBeNull();
  });

  it("reject tampering, other secrets and alg=none", () => {
    const t = signToken(secret, "user1", 0);
    const [h, p, s] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ sub: "admin", ver: 0, exp: 9e9 })).toString("base64url");
    expect(verifyToken(secret, `${h}.${forged}.${s}`)).toBeNull();
    expect(verifyToken(secret, `${h}.${p}.`)).toBeNull();
    expect(verifyToken("t".repeat(32), t)).toBeNull();
    const none = Buffer.from(JSON.stringify({ alg: "none" })).toString("base64url");
    expect(verifyToken(secret, `${none}.${p}.${s}`)).toBeNull();
    expect(verifyToken(secret, "garbage")).toBeNull();
  });

  it("needs a real secret", () => {
    expect(authConfigProblem(undefined)).toMatch(/JWT_SECRET/);
    expect(authConfigProblem("change-me-too")).toMatch(/JWT_SECRET/);
    expect(authConfigProblem(secret)).toBeNull();
  });
});

describe("helpers", () => {
  it("limits attempts per window", () => {
    const l = new AttemptLimiter(2, 1000);
    expect(l.hit("ip", 0)).toBe(true);
    expect(l.hit("ip", 1)).toBe(true);
    expect(l.hit("ip", 2)).toBe(false);
    expect(l.hit("ip", 1001)).toBe(true);
  });

  it("parses ADMIN_EMAILS", () => {
    expect(parseEmailList(" A@Gmail.com, b@gmail.com  c@gmail.com")).toEqual(["a@gmail.com", "b@gmail.com", "c@gmail.com"]);
    expect(parseEmailList(undefined)).toEqual([]);
  });
});
