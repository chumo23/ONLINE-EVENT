import {
  CODE_MAX_ATTEMPTS,
  CODE_RESEND_MS,
  CODE_TTL_MS,
  can,
  isValidCode,
  normalizeEmail,
  validateEmail,
  validatePassword,
  type AuthConfigInfo,
  type AuthResponse,
  type AuthUser,
  type CodePurpose,
  type Permission,
  type Role,
} from "@ves/shared";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  AttemptLimiter,
  DUMMY_HASH,
  authConfigProblem,
  codeMatches,
  hashCode,
  hashPassword,
  newCode,
  parseEmailList,
  signToken,
  verifyPassword,
  verifyToken,
} from "./admin/auth";
import { db } from "./db";
import type { User } from "./generated/prisma/client";
import { codeEmail, sendMail, smtpConfigFromEnv } from "./mail";
import { getSettings } from "./settings";

/**
 * Accounts: sign up with an email code + password, log in, reset password, roles.
 * Routes under /api/auth; `requireUser` / `requirePermission` protect other routes.
 */

const secret = process.env.JWT_SECRET ?? "";
export const authProblem = authConfigProblem(secret);
const adminEmails = parseEmailList(process.env.ADMIN_EMAILS);
/** ALLOWED_EMAIL_DOMAINS: default "gmail.com"; "*" (or empty) = any domain. */
const allowedDomains = (() => {
  const raw = process.env.ALLOWED_EMAIL_DOMAINS ?? "gmail.com";
  return raw.trim() === "*" ? [] : parseEmailList(raw);
})();
const smtp = smtpConfigFromEnv();
const production = process.env.NODE_ENV === "production";

if (authProblem) console.warn(`[auth] accounts disabled: ${authProblem}`);
if (!adminEmails.length) console.warn("[auth] ADMIN_EMAILS is empty: nobody can open /admin");
if (!smtp) console.warn(`[auth] SMTP not configured: verification codes are ${production ? "NOT sent (sign-up disabled)" : "printed here instead of emailed"}`);

/** Admins come only from ADMIN_EMAILS; everyone else keeps their stored role (user / coadmin). */
export function roleOf(u: Pick<User, "email" | "role">): Role {
  if (adminEmails.includes(u.email)) return "admin";
  return u.role === "admin" ? "user" : (u.role as Role); // removed from ADMIN_EMAILS → no longer admin
}

export const toAuthUser = (u: User): AuthUser => ({ id: u.id, email: u.email, role: roleOf(u), createdAt: u.createdAt.toISOString() });

const respond = (u: User): AuthResponse => ({ token: signToken(secret, u.id, u.tokenVersion), user: toAuthUser(u) });

/** The user behind a token, or null (bad/expired token, deleted user, or logged out by a version bump). */
export async function userFromToken(token: unknown): Promise<User | null> {
  if (authProblem) return null;
  const claims = verifyToken(secret, token);
  if (!claims || claims.sub.startsWith("bot:")) return null;
  const u = await db.user.findUnique({ where: { id: claims.sub } });
  return u && u.tokenVersion === claims.ver ? u : null;
}

/** Dev bots (pnpm bot) sign their own "bot:<n>" token with JWT_SECRET; never accepted in production. */
export function isDevBotToken(token: unknown): boolean {
  if (production || authProblem) return false;
  return !!verifyToken(secret, token)?.sub.startsWith("bot:");
}

const bearer = (req: FastifyRequest) => {
  const h = req.headers.authorization ?? "";
  return h.startsWith("Bearer ") ? h.slice(7) : "";
};

declare module "fastify" {
  interface FastifyRequest {
    user?: User;
  }
}

const fail = (reply: FastifyReply, code: number, error: string, details?: string[]) =>
  reply.code(code).send(details ? { error, details } : { error });

/** onRequest hook: 401 unless logged in; 403 unless the user's role has `permission`. */
export const requirePermission = (permission: Permission) => async (req: FastifyRequest, reply: FastifyReply) => {
  if (authProblem) return fail(reply, 503, authProblem);
  const u = await userFromToken(bearer(req));
  if (!u) return fail(reply, 401, "Please log in again");
  if (!can(roleOf(u), permission)) return fail(reply, 403, "You don't have permission for this");
  req.user = u;
};

/* ---------------- Codes ---------------- */

async function sendCode(email: string, purpose: CodePurpose) {
  const code = newCode();
  await db.emailCode.upsert({
    where: { email_purpose: { email, purpose } },
    create: { email, purpose, codeHash: hashCode(secret, email, purpose, code), expiresAt: new Date(Date.now() + CODE_TTL_MS) },
    update: { codeHash: hashCode(secret, email, purpose, code), expiresAt: new Date(Date.now() + CODE_TTL_MS), attempts: 0, sentAt: new Date() },
  });
  if (!smtp) {
    console.log(`[auth] ${purpose} code for ${email}: ${code}   (SMTP not configured)`);
    return;
  }
  await sendMail(smtp, { to: email, ...codeEmail(code, purpose, getSettings().event.name) });
}

/** Checks (and on success consumes) the code; returns an error message or null. */
async function useCode(email: string, purpose: CodePurpose, code: unknown): Promise<string | null> {
  if (!isValidCode(code)) return "Enter the 6-digit code from the email";
  const row = await db.emailCode.findUnique({ where: { email_purpose: { email, purpose } } });
  if (!row || row.expiresAt.getTime() < Date.now()) return "This code has expired. Send a new one";
  if (row.attempts >= CODE_MAX_ATTEMPTS) return "Too many wrong codes. Send a new one";
  if (!codeMatches(secret, email, purpose, code, row.codeHash)) {
    await db.emailCode.update({ where: { email_purpose: { email, purpose } }, data: { attempts: { increment: 1 } } });
    return "That code is not right";
  }
  await db.emailCode.delete({ where: { email_purpose: { email, purpose } } });
  return null;
}

/* ---------------- Routes ---------------- */

export async function authRoutes(app: FastifyInstance) {
  const ipLimiter = new AttemptLimiter(30, 10 * 60 * 1000); // codes + logins per IP
  const loginLimiter = new AttemptLimiter(8, 10 * 60 * 1000); // per email

  app.addHook("onRequest", async (_req, reply) => {
    if (authProblem) return fail(reply, 503, authProblem);
  });

  app.get("/config", async (): Promise<AuthConfigInfo> => ({ allowedDomains, mailConfigured: !!smtp }));

  /** Step 1 of sign-up / reset: email a code. */
  app.post("/code", async (req, reply) => {
    const body = (req.body ?? {}) as { email?: unknown; purpose?: unknown };
    const email = normalizeEmail(body.email);
    const purpose: CodePurpose = body.purpose === "reset" ? "reset" : "signup";
    const bad = validateEmail(email, purpose === "signup" ? allowedDomains : []);
    if (bad) return fail(reply, 400, bad);
    if (!smtp && production) return fail(reply, 503, "Email sending isn't set up yet. Please contact the organizer");
    if (!ipLimiter.hit(req.ip)) return fail(reply, 429, "Too many requests. Please wait 10 minutes");

    const existing = await db.user.findUnique({ where: { email } });
    if (purpose === "signup" && existing) return fail(reply, 409, "This email already has an account. Log in instead");
    // Reset for an unknown email: answer the same as success, so the form can't be used to probe accounts.
    if (purpose === "reset" && !existing) return { ok: true, resendInMs: CODE_RESEND_MS };

    const last = await db.emailCode.findUnique({ where: { email_purpose: { email, purpose } } });
    const wait = last ? last.sentAt.getTime() + CODE_RESEND_MS - Date.now() : 0;
    if (wait > 0) return fail(reply, 429, `Please wait ${Math.ceil(wait / 1000)} s before sending another code`);
    try {
      await sendCode(email, purpose);
    } catch (err) {
      req.log.error(err, "sending the code failed");
      console.error("[auth] sending the code failed:", (err as Error).message);
      return fail(reply, 502, "We couldn't send the email. Please try again later");
    }
    return { ok: true, resendInMs: CODE_RESEND_MS };
  });

  /** Step 2 of sign-up: code + password + confirmation → account (logged in). */
  app.post("/signup", async (req, reply) => {
    const body = (req.body ?? {}) as { email?: unknown; code?: unknown; password?: unknown; confirm?: unknown };
    const email = normalizeEmail(body.email);
    const bad = validateEmail(email, allowedDomains) ?? validatePassword(body.password, body.confirm);
    if (bad) return fail(reply, 400, bad);
    if (!ipLimiter.hit(req.ip)) return fail(reply, 429, "Too many requests. Please wait 10 minutes");
    if (await db.user.findUnique({ where: { email } })) return fail(reply, 409, "This email already has an account. Log in instead");
    const codeError = await useCode(email, "signup", body.code);
    if (codeError) return fail(reply, 400, codeError);
    const user = await db.user.create({
      data: { email, passwordHash: await hashPassword(body.password as string), role: "user", lastLoginAt: new Date() },
    });
    console.log(`[auth] new account ${email}${adminEmails.includes(email) ? " (admin)" : ""}`);
    return respond(user);
  });

  app.post("/login", async (req, reply) => {
    const body = (req.body ?? {}) as { email?: unknown; password?: unknown };
    const email = normalizeEmail(body.email);
    if (!ipLimiter.hit(req.ip) || !loginLimiter.hit(email)) return fail(reply, 429, "Too many attempts. Please wait 10 minutes");
    const user = email ? await db.user.findUnique({ where: { email } }) : null;
    const ok = await verifyPassword(body.password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) return fail(reply, 401, "Wrong email or password");
    loginLimiter.reset(email);
    const updated = await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    return respond(updated);
  });

  /** Forgot password, step 2: code + new password → logged in; every other session is logged out. */
  app.post("/reset", async (req, reply) => {
    const body = (req.body ?? {}) as { email?: unknown; code?: unknown; password?: unknown; confirm?: unknown };
    const email = normalizeEmail(body.email);
    const bad = validateEmail(email) ?? validatePassword(body.password, body.confirm);
    if (bad) return fail(reply, 400, bad);
    if (!ipLimiter.hit(req.ip)) return fail(reply, 429, "Too many requests. Please wait 10 minutes");
    const user = await db.user.findUnique({ where: { email } });
    const codeError = user ? await useCode(email, "reset", body.code) : "That code is not right";
    if (codeError || !user) return fail(reply, 400, codeError ?? "That code is not right");
    const updated = await db.user.update({
      where: { id: user.id },
      data: { passwordHash: await hashPassword(body.password as string), tokenVersion: { increment: 1 }, lastLoginAt: new Date() },
    });
    return respond(updated);
  });

  app.get("/me", { onRequest: requirePermission("play") }, async (req) => toAuthUser(req.user!));
}

/* ---------------- Users (admin) ---------------- */

export async function listUsers(): Promise<(AuthUser & { lastLoginAt: string | null })[]> {
  const rows = await db.user.findMany({ orderBy: { createdAt: "asc" }, take: 2000 });
  return rows.map((u) => ({ ...toAuthUser(u), lastLoginAt: u.lastLoginAt?.toISOString() ?? null }));
}

/** user ↔ coadmin. Admins (ADMIN_EMAILS) can't be changed here. Roles are read on every request, so it applies at once. */
export async function setRole(id: string, role: Role): Promise<string | null> {
  if (role !== "user" && role !== "coadmin") return "Only User or Co-admin can be given here";
  const u = await db.user.findUnique({ where: { id } });
  if (!u) return "No such user";
  if (roleOf(u) === "admin") return "Admins are set with ADMIN_EMAILS in .env";
  await db.user.update({ where: { id }, data: { role } });
  return null;
}
