import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  getComponents,
  getInteriorLayouts,
  getWorldBounds,
  islandShape,
  parseMapDocument,
  type IslandShape,
  type ComponentInfo,
  type InteriorLayout,
  type MapDocument,
  type Rect,
} from "@ves/shared";
import { db } from "./db";

/**
 * The published map players see. Stored in PostgreSQL (MapRelease, newest wins);
 * the very first start imports data/map.json as version 1. Admins edit a draft
 * (MapDraft) and publish it, which replaces the map for everyone online.
 */
export interface LoadedMap {
  doc: MapDocument;
  version: number;
  publishedAt: Date | null;
  layouts: Map<string, InteriorLayout>;
  bounds: Rect;
  /** Outdoor walkable area (moves into the sea are pulled back to the shore). */
  island: IslandShape;
  /** Podiums and seats with their world poses. */
  components: Map<string, ComponentInfo>;
}

/** Emits "published" (next: LoadedMap, prev: LoadedMap) after an admin publishes. */
export const mapEvents = new EventEmitter();

const SEED_FILE = process.env.MAP_FILE || fileURLToPath(new URL("../data/map.json", import.meta.url));

function prepare(doc: MapDocument, version: number, publishedAt: Date | null): LoadedMap {
  const layouts = getInteriorLayouts(doc);
  return {
    doc,
    version,
    publishedAt,
    layouts,
    bounds: getWorldBounds(doc, layouts),
    island: islandShape(doc.groundHalfSize),
    components: getComponents(doc, layouts),
  };
}

function parseOrThrow(input: unknown, where: string): MapDocument {
  const { map, errors } = parseMapDocument(input);
  if (!map) throw new Error(`Invalid map (${where}):\n  ${errors.join("\n  ")}`);
  return map;
}

let current: LoadedMap | null = null;

export function getMap(): LoadedMap {
  if (!current) throw new Error("map not loaded yet (call loadMap at startup)");
  return current;
}

/** Loads the newest release; on an empty database, imports the seed file first. */
export async function loadMap(): Promise<LoadedMap> {
  let latest = await db.mapRelease.findFirst({ orderBy: { version: "desc" } });
  if (!latest) {
    const doc = parseOrThrow(JSON.parse(readFileSync(SEED_FILE, "utf8")), SEED_FILE);
    latest = await db.mapRelease.create({ data: { doc: doc as unknown as object } });
    console.log(`[map]  imported ${SEED_FILE} as version ${latest.version}`);
  }
  current = prepare(parseOrThrow(latest.doc, `release ${latest.version}`), latest.version, latest.createdAt);
  return current;
}

/** The editor's draft (falls back to the published map). */
export async function getDraft(): Promise<MapDocument> {
  const row = await db.mapDraft.findUnique({ where: { id: "main" } });
  return (row?.doc as unknown as MapDocument | undefined) ?? getMap().doc;
}

/** Drafts may be work in progress, so only the overall shape is checked here. */
export async function saveDraft(doc: MapDocument) {
  const json = doc as unknown as object;
  await db.mapDraft.upsert({ where: { id: "main" }, create: { id: "main", doc: json }, update: { doc: json } });
}

/** Validates the draft, stores it as a new release and switches every player to it. */
export async function publishDraft(): Promise<{ map: LoadedMap | null; errors: string[] }> {
  const draft = await getDraft();
  const { map, errors } = parseMapDocument(draft);
  if (!map) return { map: null, errors };
  const row = await db.mapRelease.create({ data: { doc: map as unknown as object } });
  const prev = getMap();
  current = prepare(map, row.version, row.createdAt);
  mapEvents.emit("published", current, prev);
  console.log(`[map]  published version ${row.version} (${map.objects.length} objects)`);
  return { map: current, errors: [] };
}

export const isSameMap = (a: MapDocument, b: MapDocument) => JSON.stringify(a) === JSON.stringify(b);
