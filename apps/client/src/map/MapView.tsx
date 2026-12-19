import { InstancedModels, InstancedSeats } from "./InstancedObjects";
import type { InstanceTransform } from "./instancing";
import { useFrame } from "@react-three/fiber";
import {
  MINIGAME_INFO,
  NPC_TALK_DISTANCE,
  USE_DISTANCE,
  mapModelAssets,
  defaultConfig,
  type AssetId,
  worldPosition,
  type BulletinObject,
  type ComponentInfo,
  roomsIn,
  type InteriorLayout,
  type MapDocument,
  type MapObject,
  type NpcObject,
} from "@ves/shared";
import { Suspense, useEffect, useMemo, useRef } from "react";
import type { Group } from "three";
import { useInteractStore } from "../game/interact";
import { SpaceContext, syncSpace } from "../game/space";
import { localPlayer } from "../game/playerRef";
import { Ground } from "../scene/Ground";
import { BuildingDoor } from "./BuildingDoor";
import { RoomDoor } from "./RoomDoor";
import { Bulletin } from "./Bulletin";
import { NpcView } from "./Npc";
import { checkTalkDistance, npcPositions } from "../game/npc";
import { Interior, themeWallHeight } from "./Interior";
import { MapModel } from "./MapModel";
import { Podium } from "./Podium";
import { Seat } from "./Seat";
import { SpaceHtml } from "./SpaceHtml";
import { Stage } from "./Stage";
import { StageScreen } from "./StageScreen";
import { preloadAssets } from "./modelCache";
import { useMapStore } from "./mapStore";

/**
 * React key of a map object: changes whenever the object does, so an edited object is
 * remounted (fixed rigid bodies don't follow prop changes after they are created).
 */
export function objectKey(o: MapObject) {
  const s = JSON.stringify(o);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return `${o.id}:${h >>> 0}`;
}

export const layoutKey = (l: InteriorLayout) => `${l.buildingId}:${l.origin.x}:${l.width}x${l.depth}:${l.theme}:${l.name}`;

/**
 * Splits one space's objects into the ones drawn with GPU instancing (repeated models and
 * seats; their colliders are still separate objects) and the rest.
 */
function planInstancing(objects: MapObject[], layouts: Map<string, InteriorLayout>) {
  const min = defaultConfig.performance.instanceMinCount;
  const counts = new Map<AssetId, number>();
  for (const o of objects) if (o.type === "model") counts.set(o.props.asset, (counts.get(o.props.asset) ?? 0) + 1);
  const byAsset = new Map<AssetId, InstanceTransform[]>();
  const seats: InstanceTransform[] = [];
  const ids = new Set<string>();
  const seatCount = objects.filter((o) => o.type === "seat").length;
  for (const o of objects) {
    const t = { position: worldPosition(o, layouts), rotationY: o.rotation.y, scale: o.scale };
    if (o.type === "model" && (counts.get(o.props.asset) ?? 0) >= min) {
      if (!byAsset.has(o.props.asset)) byAsset.set(o.props.asset, []);
      byAsset.get(o.props.asset)!.push(t);
      ids.add(o.id);
    } else if (o.type === "seat" && seatCount >= min) {
      seats.push(t);
      ids.add(o.id);
    }
  }
  return { byAsset, seats, ids };
}

/** One space (outdoors or a room): instanced repeats + individual objects. */
function SpaceObjects({ objects, layouts, withLayoutKey }: { objects: MapObject[]; layouts: Map<string, InteriorLayout>; withLayoutKey?: boolean }) {
  const plan = useMemo(() => planInstancing(objects, layouts), [objects, layouts]);
  return (
    <>
      <Suspense fallback={null}>
        <InstancedModels byAsset={plan.byAsset} />
        {plan.seats.length > 0 && <InstancedSeats items={plan.seats} />}
      </Suspense>
      {/* Each object waits for its own model, so one slow download never hides the whole town. */}
      {objects.map((o) => {
        const key = objectKey(o) + (withLayoutKey && o.type === "building" ? layoutKey(layouts.get(o.id) ?? ({} as InteriorLayout)) : "");
        return (
          <Suspense key={key} fallback={null}>
            <MapObjectView o={o} layouts={layouts} instanced={plan.ids.has(o.id)} />
          </Suspense>
        );
      })}
    </>
  );
}

/** How close (m) the player must be to a bulletin board to read it. */
const READ_DISTANCE = 2.4;

export function MapObjectView({ o, layouts, instanced = false }: { o: MapObject; layouts: Map<string, InteriorLayout>; instanced?: boolean }) {
  const pos = worldPosition(o, layouts);
  switch (o.type) {
    case "model":
      return (
        <>
          <MapModel asset={o.props.asset} collider={o.props.collider} position={pos} rotationY={o.rotation.y} scale={o.scale} visual={!instanced} />
          {o.props.game && (
            <SpaceHtml position={[pos.x, pos.y + 1.45, pos.z]} center zIndexRange={[10, 0]} pointerEvents="none">
              <div className="map-label clue-table">🔍 {MINIGAME_INFO[o.props.game].title} · sit to play</div>
            </SpaceHtml>
          )}
        </>
      );
    case "building": {
      const layout = layouts.get(o.id);
      return (
        <>
          <MapModel asset={o.props.asset} collider="box" position={pos} rotationY={o.rotation.y} scale={o.scale} />
          {layout && <BuildingDoor layout={layout} rotationY={o.rotation.y} />}
        </>
      );
    }
    case "bulletin":
      return <Bulletin board={o} position={pos} />;
    case "stage":
      return <Stage stage={o} position={pos} roomHeight={o.parent ? themeWallHeight(layouts.get(o.parent)?.theme ?? "cafe") : 0} />;
    case "podium":
      return <Podium podium={o} position={pos} />;
    case "seat":
      return instanced ? null : <Seat seat={o} position={pos} />; // no collider: nothing left to draw
    case "screen":
      return <StageScreen screen={o} position={pos} />;
    case "npc":
      return <NpcView npc={o} position={pos} buildingId={o.parent ?? ""} />;
    case "spawn":
      return null; // invisible
  }
}

/**
 * Finds what is in reach every frame (the closest bulletin board, podium or seat);
 * only touches the store when it changes.
 */
function useNearbyInteractable(map: MapDocument, layouts: Map<string, InteriorLayout>, components: Map<string, ComponentInfo>) {
  const boards = useMemo(
    () =>
      map.objects
        .filter((o): o is BulletinObject => o.type === "bulletin")
        .map((b) => ({ board: b, pos: worldPosition(b, layouts), buildingId: b.parent ?? "" })),
    [map, layouts],
  );
  const npcs = useMemo(() => map.objects.filter((o): o is NpcObject => o.type === "npc"), [map]);
  useFrame(() => {
    const p = localPlayer.position;
    let best: BulletinObject | null = null;
    let bestD = READ_DISTANCE;
    for (const b of boards) {
      if (b.buildingId !== localPlayer.buildingId) continue;
      const d = Math.hypot(b.pos.x - p.x, b.pos.z - p.z);
      if (d < bestD) {
        bestD = d;
        best = b.board;
      }
    }
    let comp: ComponentInfo | null = null;
    let compD = USE_DISTANCE;
    if (!localPlayer.usingComponent) {
      for (const c of components.values()) {
        if (c.buildingId !== localPlayer.buildingId) continue;
        const d = Math.hypot(c.anchor.x - p.x, c.anchor.z - p.z);
        if (d < compD) {
          compD = d;
          comp = c;
        }
      }
    }
    let npc: NpcObject | null = null;
    let npcD = NPC_TALK_DISTANCE;
    if (!localPlayer.usingComponent) {
      for (const n of npcs) {
        const at = npcPositions.get(n.id);
        if (!at || at.buildingId !== localPlayer.buildingId) continue;
        const d = Math.hypot(at.x - p.x, at.z - p.z);
        if (d < npcD) {
          npcD = d;
          npc = n;
        }
      }
    }
    checkTalkDistance(p.x, p.z, localPlayer.buildingId);
    // Only the closest thing gets the "Press E" prompt.
    const closest = Math.min(best ? bestD : Infinity, comp ? compD : Infinity, npc ? npcD : Infinity);
    if (best && bestD !== closest) best = null;
    if (comp && compD !== closest) comp = null;
    if (npc && npcD !== closest) npc = null;
    if (best && comp) comp = null;
    if (npc && (best || comp)) npc = null;
    const s = useInteractStore.getState();
    if (s.nearby?.id !== best?.id || s.component?.id !== comp?.id || s.npc?.id !== npc?.id) useInteractStore.setState({ nearby: best, component: comp, npc });
  });
}

/**
 * Renders the map document: ground, outdoor objects, and one room per enterable building.
 * Only the space the local player is in is drawn (the others stay loaded but hidden).
 */
const NONE: MapObject[] = [];

export function MapView() {
  const map = useMapStore((s) => s.map)!;
  const layouts = useMapStore((s) => s.layouts);
  const outdoor = useRef<Group>(null);
  const rooms = useRef(new Map<string, Group>());

  useEffect(() => {
    preloadAssets(mapModelAssets(map));
  }, [map]);

  const groups = useMemo(() => {
    const byParent = new Map<string, MapObject[]>();
    for (const o of map.objects) {
      const key = o.parent ?? "";
      if (!byParent.has(key)) byParent.set(key, []);
      byParent.get(key)!.push(o);
    }
    return byParent;
  }, [map]);

  const components = useMapStore((s) => s.components);
  useNearbyInteractable(map, layouts, components);

  useFrame(() => {
    const here = localPlayer.buildingId;
    syncSpace(here);
    if (outdoor.current) outdoor.current.visible = here === "";
    for (const [id, g] of rooms.current) g.visible = here === id;
  });

  return (
    <>
      <group ref={outdoor}>
        <Ground key={map.groundHalfSize} halfSize={map.groundHalfSize} />
        <SpaceContext.Provider value="">
          <SpaceObjects objects={groups.get("") ?? NONE} layouts={layouts} withLayoutKey />
        </SpaceContext.Provider>
      </group>
      {[...layouts.values()].map((l) => (
        <group
          key={layoutKey(l)}
          visible={false}
          ref={(g) => {
            if (!g) return;
            rooms.current.set(l.buildingId, g);
            // React 19 ref cleanup: only forget it if a remounted room hasn't replaced it.
            return () => {
              if (rooms.current.get(l.buildingId) === g) rooms.current.delete(l.buildingId);
            };
          }}
        >
          <SpaceContext.Provider value={l.buildingId}>
            <Interior layout={l} />
            {roomsIn(layouts, l.buildingId).map((r) => (
              <RoomDoor key={layoutKey(r)} room={r} lobby={l} />
            ))}
            <SpaceObjects objects={groups.get(l.buildingId) ?? NONE} layouts={layouts} />
          </SpaceContext.Provider>
        </group>
      ))}
    </>
  );
}
