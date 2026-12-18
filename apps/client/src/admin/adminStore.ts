import {
  ASSETS,
  History,
  NPC_LOOKS,
  objectsInSpace,
  parseMapDocument,
  removeObjects,
  snap,
  uniqueId,
  type AdminMapState,
  type AssetId,
  type AssetInfo,
  type MapDocument,
  type MapObject,
  type NpcCharacter,
} from "@ves/shared";
import { create } from "zustand";
import { logOut } from "../auth/authStore";
import { ApiError, api, setUnauthorizedHandler } from "./api";

export type AdminTab = "map" | "event" | "proximity" | "users";
export type SaveState = "idle" | "saving" | "saved" | "error";

interface AdminState {
  tab: AdminTab;
  // Map editor
  draft: MapDocument | null;
  publishedVersion: number;
  publishedAt: string | null;
  dirty: boolean;
  saveState: SaveState;
  /** "" = outdoors, else a building id (its interior). */
  space: string;
  selection: string[];
  snapOn: boolean;
  grid: number;
  /**
   * What a dropdown is hovering over: objects drawn in place of their draft version, plus
   * extra ghost objects (not in the draft). Never saved; the canvas just draws it.
   */
  preview: { replace: Map<string, MapObject>; extra: MapObject[] } | null;
  /** Roads / ground tiles can't be picked (off by default). */
  lockGround: boolean;
  view: "2d" | "3d";
  canUndo: boolean;
  canRedo: boolean;
  /** Errors from parseMapDocument for the current draft (publishing is blocked while any). */
  errors: string[];
}

export const useAdminStore = create<AdminState>()(() => ({
  tab: "map",
  draft: null,
  publishedVersion: 0,
  publishedAt: null,
  dirty: false,
  saveState: "idle",
  space: "",
  selection: [],
  snapOn: true,
  grid: 0.5,
  lockGround: false,
  preview: null,
  view: "2d",
  canUndo: false,
  canRedo: false,
  errors: [],
}));

const set = useAdminStore.setState;
const get = useAdminStore.getState;

/** Leaves the editor state and logs the account out (game and admin share it). */
export function logout(notice: string | null = null) {
  history.clear();
  set({ draft: null, selection: [], tab: "map" });
  logOut(notice);
}
setUnauthorizedHandler(() => logout("Please log in again"));

/* ------------------------------------------------------------------ */
/* Draft, undo/redo, autosave                                         */
/* ------------------------------------------------------------------ */

const history = new History<MapDocument>(100);
let saveTimer: ReturnType<typeof setTimeout> | undefined;
const AUTOSAVE_MS = 800;

function applyMapState(s: AdminMapState) {
  set({
    draft: s.draft,
    publishedVersion: s.publishedVersion,
    publishedAt: s.publishedAt,
    dirty: s.dirty,
    errors: parseMapDocument(s.draft).errors,
  });
}

export async function loadDraft() {
  const s = await api<AdminMapState>("/map");
  history.clear();
  applyMapState(s);
  set({ canUndo: false, canRedo: false, saveState: "idle" });
}

function scheduleSave() {
  clearTimeout(saveTimer);
  set({ saveState: "saving" });
  saveTimer = setTimeout(() => void saveNow(), AUTOSAVE_MS);
}

export async function saveNow() {
  clearTimeout(saveTimer);
  const draft = get().draft;
  if (!draft) return;
  try {
    const res = await api<{ dirty: boolean }>("/map/draft", { method: "PUT", json: { draft } });
    // Only mark saved if nothing changed while the request was in flight.
    if (get().draft === draft) set({ saveState: "saved", dirty: res.dirty });
  } catch {
    set({ saveState: "error" });
  }
}

/** Replace the draft. `record: false` for intermediate drag steps (the drag start was recorded). */
export function commit(next: MapDocument, opts: { record?: boolean } = {}) {
  const prev = get().draft;
  if (!prev || next === prev) return;
  if (opts.record !== false) history.push(prev);
  set({ draft: next, canUndo: history.canUndo, canRedo: history.canRedo, errors: parseMapDocument(next).errors, preview: null });
  // Keep the selection to objects that still exist.
  const ids = new Set(next.objects.map((o) => o.id));
  if (get().selection.some((id) => !ids.has(id))) set({ selection: get().selection.filter((id) => ids.has(id)) });
  if (get().space && !next.objects.some((o) => o.id === get().space && o.type === "building")) set({ space: "" });
  scheduleSave();
}

/** Record the current draft for undo without changing it (start of a drag). */
export function recordUndoPoint() {
  const d = get().draft;
  if (!d) return;
  history.push(d);
  set({ canUndo: true, canRedo: false });
}

export function undo() {
  const d = get().draft;
  const prev = d && history.undo(d);
  if (!prev) return;
  set({ draft: prev, canUndo: history.canUndo, canRedo: history.canRedo, errors: parseMapDocument(prev).errors });
  scheduleSave();
}

export function redo() {
  const d = get().draft;
  const next = d && history.redo(d);
  if (!next) return;
  set({ draft: next, canUndo: history.canUndo, canRedo: history.canRedo, errors: parseMapDocument(next).errors });
  scheduleSave();
}

export async function publish(): Promise<{ ok: boolean; errors: string[]; message?: string }> {
  await saveNow();
  try {
    const s = await api<AdminMapState>("/map/publish", { method: "POST" });
    applyMapState(s);
    return { ok: true, errors: [] };
  } catch (e) {
    const err = e as ApiError;
    return { ok: false, errors: err.details ?? [], message: err.message };
  }
}

export async function revertDraft() {
  clearTimeout(saveTimer);
  const s = await api<AdminMapState>("/map/revert", { method: "POST" });
  history.clear();
  applyMapState(s);
  set({ canUndo: false, canRedo: false, selection: [], saveState: "saved" });
}

/* ------------------------------------------------------------------ */
/* Object helpers                                                      */
/* ------------------------------------------------------------------ */

export const snapValue = (v: number) => (get().snapOn ? snap(v, get().grid) : Math.round(v * 1000) / 1000);

export function updateObject(id: string, fn: (o: MapObject) => MapObject, opts?: { record?: boolean }) {
  const d = get().draft;
  if (!d) return;
  commit({ ...d, objects: d.objects.map((o) => (o.id === id ? fn(o) : o)) }, opts);
}

export function updateObjects(ids: Set<string>, fn: (o: MapObject) => MapObject, opts?: { record?: boolean }) {
  const d = get().draft;
  if (!d) return;
  commit({ ...d, objects: d.objects.map((o) => (ids.has(o.id) ? fn(o) : o)) }, opts);
}

/** Show `fn` applied to objects `ids` without changing the draft (dropdown hover). */
export function previewObjects(ids: Iterable<string>, fn: (o: MapObject) => MapObject) {
  const d = get().draft;
  if (!d) return;
  const want = new Set(ids);
  const replace = new Map<string, MapObject>();
  for (const o of d.objects) if (want.has(o.id)) replace.set(o.id, fn(o));
  set({ preview: { replace, extra: [] } });
}

/** Show ghost objects that aren't in the draft (e.g. what "Add" or "Scatter" would place). */
export function previewExtra(objs: MapObject[]) {
  set({ preview: { replace: new Map(), extra: objs } });
}

export function clearPreview() {
  if (get().preview) set({ preview: null });
}

/** The draft as the canvas should draw it (with the hover preview on top). */
export function withPreview(d: MapDocument, p: AdminState["preview"]): MapDocument {
  if (!p) return d;
  return { ...d, objects: [...d.objects.map((o) => p.replace.get(o.id) ?? o), ...p.extra] };
}

export function deleteSelection() {
  const d = get().draft;
  const sel = get().selection;
  if (!d || !sel.length) return;
  commit(removeObjects(d, sel));
  set({ selection: [] });
}

export function rotateSelection(deg: number) {
  const sel = new Set(get().selection);
  if (!sel.size) return;
  const step = (deg * Math.PI) / 180;
  updateObjects(sel, (o) => ({ ...o, rotation: { ...o.rotation, y: Math.round(normAngle(o.rotation.y + step) * 1000) / 1000 } }));
}

const normAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export function duplicateSelection() {
  const d = get().draft;
  const sel = get().selection;
  if (!d || !sel.length) return;
  const taken = new Set(d.objects.map((o) => o.id));
  const copies: MapObject[] = [];
  for (const id of sel) {
    const o = d.objects.find((x) => x.id === id);
    // Buildings are not duplicated (their interiors would need copying too).
    if (!o || o.type === "building") continue;
    const nid = uniqueId(o.id.replace(/-\d+$/, ""), taken);
    taken.add(nid);
    copies.push({ ...structuredClone(o), id: nid, position: { ...o.position, x: o.position.x + 1, z: o.position.z + 1 } });
  }
  if (!copies.length) return;
  commit({ ...d, objects: [...d.objects, ...copies] });
  set({ selection: copies.map((c) => c.id) });
}

export function addObjects(objs: MapObject[]) {
  const d = get().draft;
  if (!d || !objs.length) return;
  commit({ ...d, objects: [...d.objects, ...objs] });
  set({ selection: objs.map((o) => o.id) });
}

export type NewKind = "model" | "building" | "bulletin" | "podium" | "seat" | "screen" | "stage" | "spawn" | "npc";

/** A new object of `kind` at `pos` (local to the current space), with sensible defaults. */
/** `npc`: which character and look a new NPC gets (default: gingerbread). */
export function createObject(kind: NewKind, pos: { x: number; z: number }, asset?: AssetId, npc?: { character: NpcCharacter; look: string }): MapObject {
  const d = get().draft!;
  const space = get().space;
  const taken = new Set(d.objects.map((o) => o.id));
  const base = {
    position: { x: snapValue(pos.x), y: 0, z: snapValue(pos.z) },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    ...(space ? { parent: space } : {}),
  };
  const s = (n: number) => ({ x: n, y: n, z: n });
  switch (kind) {
    case "model": {
      const a = asset ?? "tree-snow-a";
      // Flat ground pieces sit a hair above the bumpy snow (like the road tiles) so they don't flicker.
      const y = (ASSETS[a] as AssetInfo).group === "ground" ? 0.04 : 0;
      return { ...base, position: { ...base.position, y }, id: uniqueId(a, taken), type: "model", scale: s(ASSETS[a].defaultScale), props: { asset: a } };
    }
    case "building":
      return {
        ...base,
        id: uniqueId("building", taken),
        type: "building",
        scale: s(6),
        props: { name: "New building", asset: asset ?? "building-a", door: { x: 0, z: 3.3 }, interior: { width: 14, depth: 10, theme: "cafe" } },
      };
    case "bulletin":
      return { ...base, id: uniqueId("board", taken), type: "bulletin", props: { title: "New board", file: "/samples/welcome-poster.svg", fileType: "image" } };
    case "podium":
      return { ...base, id: uniqueId("podium", taken), type: "podium", props: {} };
    case "seat":
      return { ...base, id: uniqueId("seat", taken), type: "seat", rotation: { x: 0, y: Math.round(Math.PI * 1000) / 1000, z: 0 }, props: {} };
    case "screen":
      return { ...base, id: uniqueId("screen", taken), type: "screen", position: { ...base.position, y: 4 }, props: { width: 8, height: 4.5 } };
    case "stage":
      return { ...base, id: uniqueId("stage", taken), type: "stage", props: { width: 10, depth: 5, height: 0.6 } };
    case "spawn":
      return { ...base, id: uniqueId("spawn", taken), type: "spawn", props: { radius: 3 } };
    case "npc": {
      const character = npc?.character ?? "gingerbread";
      const look = NPC_LOOKS[character];
      const variant = look.variants.find((v) => v.asset === npc?.look);
      return {
        ...base,
        id: uniqueId("npc", taken),
        type: "npc",
        props: { character, name: look.defaultName, lines: [...look.defaultLines], ...(variant && look.variants.length > 1 ? { look: variant.asset } : {}) },
      };
    }
  }
}

export const spaceObjects = (d: MapDocument, space: string) => objectsInSpace(d, space);
