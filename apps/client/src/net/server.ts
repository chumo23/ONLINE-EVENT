/**
 * Where the game server is.
 * - Local (`pnpm dev` / `pnpm share` / run.bat): empty, so everything is same-origin and Vite
 *   proxies /api, /uploads, /colyseus and /livekit.
 * - Split deploy (site on Vercel, server on Railway): VITE_SERVER_URL is set at build time to the
 *   server's https address, and every request goes there directly (the server allows the site's
 *   origin with CLIENT_ORIGIN).
 */
export const SERVER_URL = String(import.meta.env.VITE_SERVER_URL ?? "")
  .trim()
  .replace(/\/+$/, "");

/** Absolute URL of a server path like "/api/map" (unchanged when the server is same-origin). */
export const serverUrl = (path: string) => SERVER_URL + path;

/**
 * URL of a bulletin/screen file: uploads live on the server, while /samples/... ships with the site.
 */
export const fileUrl = (file: string) => (SERVER_URL && file.startsWith("/uploads/") ? SERVER_URL + file : file);

/** Colyseus endpoint: the server proxies /colyseus to the realtime rooms (Vite does the same locally). */
export const colyseusEndpoint = () => `${SERVER_URL || location.origin}/colyseus`;
