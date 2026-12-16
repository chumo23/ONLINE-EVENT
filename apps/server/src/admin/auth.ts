import { createHmac, randomBytes, randomInt, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";
import { CODE_LENGTH } from "@ves/shared";

/**
 * Account security primitives (no extra dependency):
 * - passwords: scrypt with a random salt
 * - verification codes: random 6 digits, stored as an HMAC
 * - sessions: minimal HS256 JWT carrying the user id and a token version
 *   (bumped on password reset / role change, which logs out older tokens)
 */

export const TOKEN_TTL_S = 7 * 24 * 60 * 60;

/** null = accounts can work; otherwise why not (shown on the login page and in the server log). */
export function authConfigProblem(secret: string | undefined): string | null {
  if (!secret || secret === "change-me-too" || secret.length < 16) return "Set JWT_SECRET in .env first (at least 16 characters)";
  return null;
}

const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64url");

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/* ---------------- Passwords ---------------- */

const SCRYPT: ScryptOptions = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const scryptAsync = (pw: string, salt: Buffer, len: number, opts: ScryptOptions) =>
  new Promise<Buffer>((resolve, reject) => scrypt(pw, salt, len, opts, (e, k) => (e ? reject(e) : resolve(k))));

/** "scrypt$N$r$p$salt$hash" (base64url parts). */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 32, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${b64url(salt)}$${b64url(key)}`;
}

export async function verifyPassword(password: unknown, stored: string): Promise<boolean> {
  if (typeof password !== "string" || password.length > 200) return false;
  const [kind, N, r, p, salt, hash] = stored.split("$");
  if (kind !== "scrypt" || !salt || !hash) return false;
  const want = Buffer.from(hash, "base64url");
  const got = await scryptAsync(password, Buffer.from(salt, "base64url"), want.length, {
    N: Number(N),
    r: Number(r),
    p: Number(p),
    maxmem: 64 * 1024 * 1024,
  });
  return got.length === want.length && timingSafeEqual(got, want);
}

/** A password hash to compare against when the email is unknown, so timing doesn't reveal accounts. */
export const DUMMY_HASH = `scrypt$16384$8$1$${b64url(Buffer.alloc(16))}$${b64url(Buffer.alloc(32))}`;

/* ---------------- Verification codes ---------------- */

export const newCode = () => String(randomInt(0, 10 ** CODE_LENGTH)).padStart(CODE_LENGTH, "0");

/** Codes are stored as HMAC(secret, purpose:email:code) so a database leak doesn't reveal them. */
export const hashCode = (secret: string, email: string, purpose: string, code: string) =>
  createHmac("sha256", secret).update(`${purpose}:${email}:${code}`).digest("base64url");

export const codeMatches = (secret: string, email: string, purpose: string, code: string, stored: string) =>
  safeEqual(hashCode(secret, email, purpose, code), stored);

/* ---------------- Session tokens ---------------- */

export interface TokenClaims {
  /** User id ("bot:<n>" for the dev bots). */
  sub: string;
  /** User.tokenVersion when signed. */
  ver: number;
  exp: number;
}

export function signToken(secret: string, sub: string, ver: number, now = Date.now(), ttlS = TOKEN_TTL_S): string {
  const iat = Math.floor(now / 1000);
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64url(JSON.stringify({ sub, ver, iat, exp: iat + ttlS }));
  const sig = createHmac("sha256", secret).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${sig}`;
}

/** The claims of a valid, unexpired token; null otherwise. The caller still checks `ver` against the user. */
export function verifyToken(secret: string, token: unknown, now = Date.now()): TokenClaims | null {
  if (typeof token !== "string" || token.length > 2000) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [header, payload, sig] = parts as [string, string, string];
  const expected = createHmac("sha256", secret).update(`${header}.${payload}`).digest("base64url");
  if (!safeEqual(sig, expected)) return null;
  try {
    const h = JSON.parse(Buffer.from(header, "base64url").toString());
    const p = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (h.alg !== "HS256") return null;
    if (typeof p.sub !== "string" || typeof p.ver !== "number" || typeof p.exp !== "number") return null;
    if (p.exp * 1000 <= now) return null;
    return { sub: p.sub, ver: p.ver, exp: p.exp };
  } catch {
    return null;
  }
}

/* ---------------- Rate limiting ---------------- */

/** Simple fixed-window limiter (per IP, per email, …). */
export class AttemptLimiter {
  private hits = new Map<string, { count: number; resetAt: number }>();
  constructor(
    private max = 10,
    private windowMs = 10 * 60 * 1000,
  ) {}
  /** Records an attempt; false when the key is over the limit. */
  hit(key: string, now = Date.now()): boolean {
    const e = this.hits.get(key);
    if (!e || e.resetAt <= now) {
      this.hits.set(key, { count: 1, resetAt: now + this.windowMs });
      if (this.hits.size > 10_000) this.prune(now);
      return true;
    }
    e.count++;
    return e.count <= this.max;
  }
  reset(key: string) {
    this.hits.delete(key);
  }
  private prune(now: number) {
    for (const [k, v] of this.hits) if (v.resetAt <= now) this.hits.delete(k);
  }
}

/** ADMIN_EMAILS="a@gmail.com, b@gmail.com" → normalised list. */
export const parseEmailList = (s: string | undefined) =>
  (s ?? "")
    .split(/[,\s]+/)
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
