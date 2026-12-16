/**
 * Accounts (email + verification code + password) and roles, shared by client and server.
 *
 * - admin:   listed in ADMIN_EMAILS (server .env). Everything, including making co-admins.
 * - coadmin: given by an admin in /admin → Users. Can edit and publish the map.
 * - user:    plays the event only.
 */

export type Role = "user" | "coadmin" | "admin";
export const ROLES: readonly Role[] = ["user", "coadmin", "admin"];

export type Permission = "play" | "editMap" | "editSettings" | "manageUsers";

const GRANTS: Record<Role, readonly Permission[]> = {
  user: ["play"],
  coadmin: ["play", "editMap"],
  admin: ["play", "editMap", "editSettings", "manageUsers"],
};

export function can(role: Role | null | undefined, permission: Permission): boolean {
  return !!role && GRANTS[role].includes(permission);
}

/** Anyone allowed into /admin at all. */
export const isStaff = (role: Role | null | undefined) => can(role, "editMap");

export interface AuthUser {
  id: string;
  email: string;
  role: Role;
  createdAt: string;
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
}

/** GET /api/auth/config: what the sign-up form should say. */
export interface AuthConfigInfo {
  /** e.g. ["gmail.com"]; empty = any domain. */
  allowedDomains: string[];
  /** false = codes are only printed in the server log (development). */
  mailConfigured: boolean;
}

export type CodePurpose = "signup" | "reset";

export const CODE_LENGTH = 6;
export const CODE_TTL_MS = 10 * 60 * 1000;
export const CODE_RESEND_MS = 60 * 1000;
export const CODE_MAX_ATTEMPTS = 5;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;
export const EMAIL_MAX = 254;

/** Lower-case, trimmed. (Gmail ignores dots and "+tags", but we keep addresses as typed.) */
export function normalizeEmail(email: unknown): string {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

/** null when fine, else a message for the form. `allowedDomains` empty = any domain. */
export function validateEmail(email: string, allowedDomains: readonly string[] = []): string | null {
  if (!email) return "Please enter your email";
  if (email.length > EMAIL_MAX || !/^[^\s@<>()",;:]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(email)) return "That email address doesn't look right";
  const domain = email.slice(email.lastIndexOf("@") + 1);
  if (allowedDomains.length && !allowedDomains.includes(domain)) {
    return `Please use ${allowedDomains.map((d) => "@" + d).join(" or ")} address`;
  }
  return null;
}

/** null when fine, else a message for the form. */
export function validatePassword(password: unknown, confirm?: unknown): string | null {
  if (typeof password !== "string" || password.length < PASSWORD_MIN) return `Password needs at least ${PASSWORD_MIN} characters`;
  if (password.length > PASSWORD_MAX) return `Password can be at most ${PASSWORD_MAX} characters`;
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) return "Use both letters and numbers in the password";
  if (confirm !== undefined && confirm !== password) return "The two passwords don't match";
  return null;
}

export const isValidCode = (code: unknown): code is string => typeof code === "string" && new RegExp(`^\\d{${CODE_LENGTH}}$`).test(code);

/** Roles an admin may hand out in /admin → Users (admins come only from ADMIN_EMAILS). */
export const ASSIGNABLE_ROLES: readonly Role[] = ["user", "coadmin"];
