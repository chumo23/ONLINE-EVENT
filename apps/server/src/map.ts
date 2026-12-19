import { EventEmitter } from "node:events";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  getComponents,
  getGameTables,
  getInteriorLayouts,
  getWorldBounds,
  islandShape,
  parseMapDocument,
  type IslandShape,
  type ComponentInfo,
  type GameTable,
  type InteriorLayout,
  type MapDocument,
  type Rect,
} from "@ves/shared";
import { data } from "./data";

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
  /** Game tables (team games for whoever sits around them). */
  tables: Map<string, GameTable>;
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
    tables: getGameTables(doc, layouts),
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

const SEED_HASH_KEY = "mapSeedHash";

/**
 * Loads the newest release. The seed file (data/map.json, shared through git) is imported as a
 * new release when the database is empty or when the file changed since it was last imported
 * (e.g. after a `git pull` brought a teammate's map). Maps published in the editor are kept
 * as long as the file stays the same.
 */
export async function loadMap(): Promise<LoadedMap> {
  let latest = await data.maps.latest();
  const raw = readFileSync(SEED_FILE, "utf8");
  const hash = createHash("sha256").update(raw).digest("hex");
  const seen = (await data.settings.get([SEED_HASH_KEY])).get(SEED_HASH_KEY);
  if (!latest || seen !== hash) {
    const doc = parseOrThrow(JSON.parse(raw), SEED_FILE);
    if (!latest || !isSameMap(doc, latest.doc as unknown as MapDocument)) {
      latest = await data.maps.release(doc);
      // The editor starts from the imported map (an unpublished draft is replaced).
      await saveDraft(doc);
      console.log(`[map]  imported ${SEED_FILE} as version ${latest.version} (the file changed)`);
    }
    await data.settings.set(SEED_HASH_KEY, hash);
  }
  current = prepare(parseOrThrow(latest.doc, `release ${latest.version}`), latest.version, latest.createdAt);
  return current;
}

/** The editor's draft (falls back to the published map). */
export async function getDraft(): Promise<MapDocument> {
  return ((await data.maps.draft()) as MapDocument | null) ?? getMap().doc;
}

/** Drafts may be work in progress, so only the overall shape is checked here. */
export async function saveDraft(doc: MapDocument) {
  await data.maps.saveDraft(doc);
}

/** Validates the draft, stores it as a new release and switches every player to it. */
export async function publishDraft(): Promise<{ map: LoadedMap | null; errors: string[] }> {
  const draft = await getDraft();
  const { map, errors } = parseMapDocument(draft);
  if (!map) return { map: null, errors };
  const row = await data.maps.release(map);
  const prev = getMap();
  current = prepare(map, row.version, row.createdAt);
  mapEvents.emit("published", current, prev);
  console.log(`[map]  published version ${row.version} (${map.objects.length} objects)`);
  return { map: current, errors: [] };
}

export const isSameMap = (a: MapDocument, b: MapDocument) => JSON.stringify(a) === JSON.stringify(b);
