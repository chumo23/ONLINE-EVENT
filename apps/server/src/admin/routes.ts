import multipart from "@fastify/multipart";
import {
  ROLES,
  sanitizeEventInfo,
  sanitizeProximity,
  type AdminMapState,
  type Role,
  type MapDocument,
  type UploadResult,
} from "@ves/shared";
import type { FastifyInstance, FastifyReply } from "fastify";
import { db } from "../db";
import { getDraft, getMap, isSameMap, publishDraft, saveDraft } from "../map";
import { getSettings, setEvent, setProximity } from "../settings";
import { sniffUpload, storage } from "../storage";
import { authProblem, listUsers, requirePermission, setRole } from "../accounts";

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const MAX_DRAFT_BYTES = 4 * 1024 * 1024;

/**
 * /api/admin/* — needs `Authorization: Bearer <account token>` from /api/auth/login.
 * Map + uploads: admin or co-admin. Event settings, distances, users: admin only.
 * Errors are { error: string, details?: string[] } for the admin UI.
 */
export async function adminRoutes(app: FastifyInstance) {
  await app.register(multipart, { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 0 } });

  const fail = (reply: FastifyReply, code: number, error: string, details?: string[]) =>
    reply.code(code).send(details ? { error, details } : { error });

  app.get("/status", async () => ({ enabled: !authProblem, reason: authProblem }));

  // Admin only: event info, distances, users.
  app.register(async (owner) => {
    owner.addHook("onRequest", requirePermission("manageUsers"));

    owner.get("/users", async () => listUsers());

    owner.put("/users/:id/role", async (req, reply) => {
      const role = (req.body as { role?: unknown } | null)?.role;
      if (typeof role !== "string" || !ROLES.includes(role as Role)) return fail(reply, 400, "Unknown role");
      const error = await setRole((req.params as { id: string }).id, role as Role);
      if (error) return fail(reply, 400, error);
      return listUsers();
    });

    owner.put("/settings/event", async (req, reply) => {
      const { value, errors } = sanitizeEventInfo(req.body);
      if (!value) return fail(reply, 400, "The event info has errors", errors);
      await setEvent(value);
      return getSettings();
    });

    owner.put("/settings/proximity", async (req, reply) => {
      const { value, errors } = sanitizeProximity(req.body);
      if (!value) return fail(reply, 400, "The distance settings have errors", errors);
      await setProximity(value);
      return getSettings();
    });
  });

  // Admin or co-admin: the map editor and its uploads.
  app.register(async (secured) => {
    secured.addHook("onRequest", requirePermission("editMap"));

    const mapState = async (): Promise<AdminMapState> => {
      const published = getMap();
      const draft = await getDraft();
      return {
        draft,
        publishedVersion: published.version,
        publishedAt: published.publishedAt?.toISOString() ?? null,
        dirty: !isSameMap(draft, published.doc),
      };
    };

    secured.get("/map", mapState);

    secured.put("/map/draft", { bodyLimit: MAX_DRAFT_BYTES }, async (req, reply) => {
      const doc = (req.body as { draft?: unknown } | null)?.draft;
      if (typeof doc !== "object" || doc === null || !Array.isArray((doc as MapDocument).objects)) {
        return fail(reply, 400, "The draft is not valid");
      }
      await saveDraft(doc as MapDocument);
      return { ok: true, dirty: !isSameMap(doc as MapDocument, getMap().doc) };
    });

    secured.post("/map/publish", async (_req, reply) => {
      const { map, errors } = await publishDraft();
      if (!map) return fail(reply, 400, "The map has errors and can't be published", errors);
      return mapState();
    });

    /** Discard the draft: back to the published map. */
    secured.post("/map/revert", async () => {
      await saveDraft(getMap().doc);
      return mapState();
    });

    secured.get("/settings", async () => getSettings());

    secured.post("/uploads", async (req, reply) => {
      let file;
      try {
        file = await req.file();
      } catch {
        return fail(reply, 400, "Invalid upload");
      }
      if (!file) return fail(reply, 400, "No file received");
      let bytes: Buffer;
      try {
        bytes = await file.toBuffer();
      } catch {
        return fail(reply, 413, `The file is too large (max ${MAX_UPLOAD_BYTES / 1024 / 1024} MB)`);
      }
      const kind = sniffUpload(bytes);
      if (!kind) return fail(reply, 415, "Only PNG, JPG, GIF, WebP images or PDF files are accepted");
      const { key, url } = await storage.save(bytes, kind.ext);
      const name = (file.filename || key).slice(0, 200);
      await db.upload.create({ data: { id: key, originalName: name, mime: kind.mime, size: bytes.length, url } });
      const res: UploadResult = { url, fileType: kind.fileType, name, size: bytes.length };
      return res;
    });

    secured.get("/uploads", async () =>
      (await db.upload.findMany({ orderBy: { createdAt: "desc" }, take: 200 })).map((u) => ({
        url: u.url,
        name: u.originalName,
        size: u.size,
        fileType: u.mime === "application/pdf" ? "pdf" : "image",
        createdAt: u.createdAt.toISOString(),
      })),
    );
  });
}
