import { describe, expect, it } from "vitest";
import { can, isStaff, isValidCode, normalizeEmail, validateEmail, validatePassword } from "./auth";

describe("roles", () => {
  it("users only play, co-admins also edit the map, admins do everything", () => {
    expect(can("user", "play")).toBe(true);
    expect(can("user", "editMap")).toBe(false);
    expect(can("coadmin", "editMap")).toBe(true);
    expect(can("coadmin", "editSettings")).toBe(false);
    expect(can("coadmin", "manageUsers")).toBe(false);
    expect(can("admin", "manageUsers")).toBe(true);
    expect(can(null, "play")).toBe(false);
    expect(isStaff("user")).toBe(false);
    expect(isStaff("coadmin")).toBe(true);
  });
});

describe("email", () => {
  it("normalises and checks the domain", () => {
    expect(normalizeEmail("  Someone@GMAIL.com ")).toBe("someone@gmail.com");
    expect(validateEmail("someone@gmail.com", ["gmail.com"])).toBeNull();
    expect(validateEmail("someone@yahoo.com", ["gmail.com"])).toMatch(/@gmail\.com/);
    expect(validateEmail("someone@yahoo.com", [])).toBeNull();
    expect(validateEmail("", [])).toMatch(/enter/);
    expect(validateEmail("not-an-email", [])).toMatch(/look right/);
    expect(validateEmail("a@b", [])).toMatch(/look right/);
    expect(validateEmail("x<y>@gmail.com", [])).toMatch(/look right/);
  });
});

describe("password", () => {
  it("needs length, letters and digits, and a matching confirmation", () => {
    expect(validatePassword("abc12345")).toBeNull();
    expect(validatePassword("abc12345", "abc12345")).toBeNull();
    expect(validatePassword("abc12345", "abc12346")).toMatch(/match/);
    expect(validatePassword("abc123")).toMatch(/at least/);
    expect(validatePassword("abcdefgh")).toMatch(/letters and numbers/);
    expect(validatePassword("12345678")).toMatch(/letters and numbers/);
    expect(validatePassword(undefined)).toMatch(/at least/);
    expect(validatePassword("a1".repeat(70))).toMatch(/at most/);
  });

  it("codes are exactly six digits", () => {
    expect(isValidCode("012345")).toBe(true);
    expect(isValidCode("12345")).toBe(false);
    expect(isValidCode("12345a")).toBe(false);
    expect(isValidCode(123456)).toBe(false);
  });
});
