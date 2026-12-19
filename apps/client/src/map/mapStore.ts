import {
  relocateAfterMapChange,
  mapModelAssets,
  getComponents,
  getInteriorLayouts,
  getWorldBounds,
  parseMapDocument,
  type ComponentInfo,
  type InteriorLayout,
  type MapDocument,
  type Rect,
} from "@ves/shared";
import { create } from "zustand";
import { localPlayer } from "../game/playerRef";
import { preloadAssets } from "./modelCache";
import { serverUrl } from "../net/server";

/**
 * The map currently shown. Fetched from the server's /api/map (a JSON document, see
 * @ves/shared map.ts). Stage 7 will push a new document when an admin publishes;
 * replacing `map` here re-renders the world.
 */
interface MapState {
  status: "loading" | "ready" | "error";
  error: string | null;
  map: MapDocument | null;
  layouts: Map<string, InteriorLayout>;
  bounds: Rect | null;
  /** Podiums and seats with their world poses. */
  components: Map<string, ComponentInfo>;
  /** Bumped every time a published map is applied live (for the "map updated" toast). */
  revision: number;
}

export const useMapStore = create<MapState>()(() => ({
  status: "loading",
  error: null,
  map: null,
  layouts: new Map(),
  bounds: null,
  components: new Map(),
  revision: 0,
}));

export function setMap(map: MapDocument) {
  const layouts = getInteriorLayouts(map);
  useMapStore.setState({
    status: "ready",
    error: null,
    map,
    layouts,
    bounds: getWorldBounds(map, layouts),
    components: getComponents(map, layouts),
  });
}

/** Same deterministic spawn choice as the server's EventRoom.onPublished. */
const RELOCATE_RANDOM = () => 0.5;

/**
 * An admin published a new map: swap it in without a page reload. The player is moved
 * exactly like the server moved them (their room may have moved, or been removed).
 */
export async function reloadMap() {
  try {
    const res = await fetch(serverUrl("/api/map"), { cache: "no-cache" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { map, errors } = parseMapDocument(await res.json());
    if (!map) throw new Error(errors.slice(0, 3).join("; "));
    const oldLayouts = useMapStore.getState().layouts;
    const newLayouts = getInteriorLayouts(map);
    const to = relocateAfterMapChange(oldLayouts, map, newLayouts, localPlayer.position, RELOCATE_RANDOM);
    if (to) localPlayer.pendingTeleport = { x: to.x, z: to.z };
    setMap(map);
    useMapStore.setState((s) => ({ revision: s.revision + 1 }));
  } catch (err) {
    console.error("[map] could not apply the new map", err); // keep the current one
  }
}

export async function loadMap() {
  useMapStore.setState({ status: "loading", error: null });
  try {
    const res = await fetch(serverUrl("/api/map"), { cache: "no-cache" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { map, errors } = parseMapDocument(await res.json());
    if (!map) throw new Error(errors.slice(0, 3).join("; "));
    setMap(map);
    // Start downloading the models now (usually while the player is on the character creator).
    preloadAssets(mapModelAssets(map));
  } catch (err) {
    console.error("[map] could not load", err);
    useMapStore.setState({ status: "error", error: err instanceof Error ? err.message : String(err) });
  }
}

if (import.meta.env.DEV) (window as unknown as { __map: unknown }).__map = useMapStore;
