import "./env";
import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import cors from "@fastify/cors";
import { ROOM_NAME, defaultConfig } from "@ves/shared";
import Fastify from "fastify";
import { authRoutes } from "./accounts";
import { adminRoutes } from "./admin/routes";
import { getMap, loadMap } from "./map";
import { EventRoom } from "./rooms/EventRoom";
import { getSettings, loadSettings } from "./settings";
import { backendName } from "./data";
import { MIME_BY_EXT, storage } from "./storage";

/**
 * Two listeners in one process:
 * - Colyseus (realtime rooms) on SERVER_PORT. Colyseus takes over every HTTP request
 *   of the server it is attached to, so it gets its own port instead of sharing Fastify's.
 * - Fastify (REST API) on API_PORT.
 * In development the Vite dev server proxies /colyseus and /api to these, so the
 * browser (and a cloudflared tunnel) only ever talks to one origin.
 */
const gamePort = Number(process.env.SERVER_PORT ?? 2567);
const apiPort = Number(process.env.API_PORT ?? 2568);
const clientOrigin = process.env.CLIENT_ORIGIN ?? "http://localhost:5173";

// ---------- REST API ----------
const api = Fastify({ logger: false });
await api.register(cors, { origin: clientOrigin });
api.get("/health", async () => ({ ok: true, time: new Date().toISOString() }));
api.get("/api/health", async () => ({ ok: true, time: new Date().toISOString() }));
// Map and admin settings come from the data store (fail fast if it is not reachable).
try {
  const map = await loadMap();
  await loadSettings();
  console.log(`[map]  "${map.doc.name}" v${map.version} (${backendName}): ${map.doc.objects.length} objects, ${map.layouts.size} enterable buildings`);
} catch (err) {
  console.error(
    backendName === "firebase"
      ? "[db]   could not load the map from Firebase. Check FIREBASE_SERVICE_ACCOUNT in .env and that Firestore is enabled in the Firebase console."
      : "[db]   could not load the map from PostgreSQL. Is it running? (pnpm db, or docker compose up -d postgres)",
  );
  console.error(err);
  process.exit(1);
}

// The published map document (edited and published in /admin).
api.get("/api/map", async (_req, reply) => {
  reply.header("cache-control", "no-cache");
  reply.header("x-map-version", String(getMap().version));
  return getMap().doc;
});
// Event info + distance falloff, editable in /admin.
api.get("/api/settings", async (_req, reply) => {
  reply.header("cache-control", "no-cache");
  return getSettings();
});
api.get("/api/config", async () => ({ ...defaultConfig, proximity: getSettings().proximity }));
await api.register(authRoutes, { prefix: "/api/auth" });
await api.register(adminRoutes, { prefix: "/api/admin" });

// Uploaded bulletin files (local folder or S3/R2, see storage.ts). Names are random and never reused → cache forever.
api.get("/uploads/:key", async (req, reply) => {
  const key = (req.params as { key: string }).key;
  let file: Awaited<ReturnType<typeof storage.open>>;
  try {
    file = await storage.open(key);
  } catch (err) {
    req.log.error(err, "upload read failed");
    return reply.code(502).send({ error: "storage unavailable" });
  }
  if (!file) return reply.code(404).send({ error: "not found" });
  reply.header("content-type", MIME_BY_EXT[key.split(".").pop()!] ?? "application/octet-stream");
  if (file.size) reply.header("content-length", file.size);
  reply.header("x-content-type-options", "nosniff");
  reply.header("cache-control", "public, max-age=31536000, immutable");
  return reply.send(file.stream);
});

// ---------- Realtime ----------
const game = new Server({ transport: new WebSocketTransport({ maxPayload: 64 * 1024 }), greet: false });
game.define(ROOM_NAME, EventRoom);

try {
  await api.listen({ port: apiPort, host: "0.0.0.0" });
  console.log(`[api]  Fastify listening on :${apiPort}`);
  console.log(`[api]  uploads: ${storage.describe()}`);
  await game.listen(gamePort, "0.0.0.0");
  console.log(`[game] Colyseus listening on :${gamePort}, room "${ROOM_NAME}"`);
} catch (err) {
  console.error(err);
  process.exit(1);
}
