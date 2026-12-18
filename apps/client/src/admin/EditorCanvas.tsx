import { Grid, Helper, MapControls, OrthographicCamera, PerspectiveCamera } from "@react-three/drei";
import { Canvas, useThree, type ThreeEvent } from "@react-three/fiber";
import { Physics } from "@react-three/rapier";
import { getInteriorLayouts, mapModelAssets, type InteriorLayout, type MapObject } from "@ves/shared";
import { memo, Suspense, useEffect, useMemo } from "react";
import { BoxHelper, Plane, Vector3 } from "three";

/** The bits of drei's MapControls we use (avoids importing three-stdlib types directly). */
interface MapControlsImpl {
  target: Vector3;
  enabled: boolean;
  object: { position: Vector3 };
  update: () => void;
}
import { SpaceContext, useSpaceStore } from "../game/space";
import { RoomDoor } from "../map/RoomDoor";
import { roomsIn } from "@ves/shared";
import { Interior } from "../map/Interior";
import { MapObjectView, layoutKey, objectKey } from "../map/MapView";
import { preloadAssets } from "../map/modelCache";
import { Ground } from "../scene/Ground";
import { recordUndoPoint, snapValue, updateObjects, useAdminStore, withPreview } from "./adminStore";

/* ------------------------------------------------------------------ */
/* View centre (for "add here" and the seat generator)                */
/* ------------------------------------------------------------------ */

let controls: MapControlsImpl | null = null;
let spaceOrigin = { x: 0, z: 0 };

/** Centre of the view, in the current space's local coordinates. */
export function getViewCenter(): { x: number; z: number } {
  const t = controls?.target;
  return t ? { x: t.x - spaceOrigin.x, z: t.z - spaceOrigin.z } : { x: 0, z: 0 };
}

function applyFocus(c: MapControlsImpl | null, p: { x: number; z: number }) {
  if (!c) return;
  const x = p.x + spaceOrigin.x;
  const z = p.z + spaceOrigin.z;
  const dx = x - c.target.x;
  const dz = z - c.target.z;
  c.target.set(x, c.target.y, z);
  c.object.position.x += dx;
  c.object.position.z += dz;
  c.update();
}

/**
 * Pan the view so `p` (local to the current space) is in the middle. Waits a moment: a space
 * change remounts the camera and controls, and moving the old ones would tilt the view.
 */
export function focusView(p: { x: number; z: number }) {
  setTimeout(() => applyFocus(controls, p), 150);
}

/* ------------------------------------------------------------------ */
/* Dragging                                                            */
/* ------------------------------------------------------------------ */

const ground = new Plane(new Vector3(0, 1, 0), 0);
const hit = new Vector3();
const drag = {
  active: false,
  moved: false,
  start: new Vector3(),
  starts: new Map<string, { x: number; z: number }>(),
};

function groundPoint(e: ThreeEvent<PointerEvent>) {
  return e.ray.intersectPlane(ground, hit) ? hit.clone() : null;
}

/**
 * Only an object that is ALREADY selected can be dragged. Pressing on anything else does
 * nothing here, so the drag pans the view (MapControls); a double-click selects.
 * That keeps the dense city from moving under you while you look around.
 */
function onDown(e: ThreeEvent<PointerEvent>, o: MapObject) {
  if (e.button !== 0 || e.shiftKey) return;
  const st = useAdminStore.getState();
  if (!st.selection.includes(o.id)) return;
  e.stopPropagation();
  const selection = st.selection;
  const p = groundPoint(e);
  if (!p || !st.draft) return;
  drag.active = true;
  drag.moved = false;
  drag.start.copy(p);
  drag.starts = new Map(
    st.draft.objects.filter((x) => selection.includes(x.id)).map((x) => [x.id, { x: x.position.x, z: x.position.z }]),
  );
  (e.target as unknown as Element).setPointerCapture(e.pointerId);
  if (controls) controls.enabled = false;
}

function onMove(e: ThreeEvent<PointerEvent>) {
  if (!drag.active) return;
  const p = groundPoint(e);
  if (!p) return;
  const dx = p.x - drag.start.x;
  const dz = p.z - drag.start.z;
  if (!drag.moved) {
    if (Math.hypot(dx, dz) < 0.15) return; // a click, not a drag
    recordUndoPoint();
    drag.moved = true;
  }
  const ids = new Set(drag.starts.keys());
  updateObjects(
    ids,
    (o) => {
      const s = drag.starts.get(o.id)!;
      return { ...o, position: { ...o.position, x: snapValue(s.x + dx), z: snapValue(s.z + dz) } };
    },
    { record: false },
  );
}

/** Shift+click adds/removes an object; a plain click does nothing (so panning never selects). */
function onClick(e: ThreeEvent<MouseEvent>, o: MapObject) {
  e.stopPropagation(); // only the front-most object
  if (!e.shiftKey || e.delta > 4) return;
  const st = useAdminStore.getState();
  const sel = st.selection.includes(o.id) ? st.selection.filter((id) => id !== o.id) : [...st.selection, o.id];
  useAdminStore.setState({ selection: sel });
}

/** Double-click selects the front-most object (roads included). */
function onDoubleClick(e: ThreeEvent<MouseEvent>, o: MapObject) {
  e.stopPropagation();
  if (e.shiftKey) return;
  const st = useAdminStore.getState();
  if (!(st.selection.length === 1 && st.selection[0] === o.id)) useAdminStore.setState({ selection: [o.id] });
}

/** Road and ground tiles: optionally locked ("Lock roads") so double-clicks go to what's on them. */
export const isGroundTile = (o: MapObject) => o.type === "model" && /^(road-|tile-)/.test(o.props.asset);

function onUp(e: ThreeEvent<PointerEvent>) {
  if (!drag.active) return;
  drag.active = false;
  (e.target as unknown as Element).releasePointerCapture?.(e.pointerId);
  if (controls) controls.enabled = true;
}

/* ------------------------------------------------------------------ */
/* Objects                                                             */
/* ------------------------------------------------------------------ */

/** Spawn points are invisible in the game; draw a ring so they can be picked and moved. */
function SpawnGizmo({ o, origin }: { o: MapObject & { type: "spawn" }; origin: { x: number; z: number } }) {
  const r = Math.max(o.props.radius, 0.6);
  return (
    <group position={[origin.x + o.position.x, 0.08, origin.z + o.position.z]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[r - 0.15, r, 40]} />
        <meshBasicMaterial color="#2e9d5b" />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[r - 0.15, 40]} />
        <meshBasicMaterial color="#2e9d5b" transparent opacity={0.18} />
      </mesh>
      <mesh position={[0, 0.8, 0]}>
        <coneGeometry args={[0.35, 1.6, 4]} />
        <meshBasicMaterial color="#2e9d5b" />
      </mesh>
    </group>
  );
}

const Selectable = memo(function Selectable({
  o,
  layouts,
  selected,
  origin,
  locked,
}: {
  o: MapObject;
  layouts: Map<string, InteriorLayout>;
  selected: boolean;
  origin: { x: number; z: number };
  locked: boolean;
}) {
  // Locked objects get no handlers at all, so R3F doesn't even raycast them.
  const handlers = locked
    ? {}
    : { onPointerDown: (e: ThreeEvent<PointerEvent>) => onDown(e, o), onPointerMove: onMove, onPointerUp: onUp, onClick: (e: ThreeEvent<MouseEvent>) => onClick(e, o), onDoubleClick: (e: ThreeEvent<MouseEvent>) => onDoubleClick(e, o) };
  return (
    <group {...handlers}>
      <MapObjectView o={o} layouts={layouts} />
      {o.type === "spawn" && <SpawnGizmo o={o} origin={origin} />}
      {selected && <Helper type={BoxHelper} args={["#ff9f1a"]} />}
    </group>
  );
});

/** Fit the top-down camera to the space once, using the real canvas size. */
function FitOrtho({ extent, fitKey }: { extent: number; fitKey: string }) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  useEffect(() => {
    if (!("isOrthographicCamera" in camera) || !size.width) return;
    camera.zoom = Math.min(size.width, size.height) / (extent * 1.05);
    camera.updateProjectionMatrix();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refit only when the space/view changes
  }, [camera, fitKey, size.width > 0]);
  return null;
}

/* ------------------------------------------------------------------ */
/* Canvas                                                              */
/* ------------------------------------------------------------------ */

export function EditorCanvas() {
  const realDraft = useAdminStore((s) => s.draft)!;
  const preview = useAdminStore((s) => s.preview);
  // Dropdown hover previews are drawn on top of the draft (never saved).
  const draft = useMemo(() => withPreview(realDraft, preview), [realDraft, preview]);
  const ghosts = useMemo(() => new Set(preview?.extra.map((o) => o.id)), [preview]);
  const space = useAdminStore((s) => s.space);
  const selection = useAdminStore((s) => s.selection);
  const view = useAdminStore((s) => s.view);
  const grid = useAdminStore((s) => s.grid);
  const snapOn = useAdminStore((s) => s.snapOn);
  const lockGround = useAdminStore((s) => s.lockGround);

  const layouts = useMemo(() => getInteriorLayouts(draft), [draft]);
  const layout = space ? layouts.get(space) : undefined;
  const origin = layout ? { x: layout.origin.x, z: layout.origin.z } : { x: 0, z: 0 };
  spaceOrigin = origin;
  const objects = useMemo(() => draft.objects.filter((o) => (o.parent ?? "") === space), [draft, space]);
  const selected = useMemo(() => new Set(selection), [selection]);

  // Labels (drei <Html>) only show for the space being edited.
  useEffect(() => useSpaceStore.setState({ space }), [space]);
  useEffect(() => {
    preloadAssets(mapModelAssets(draft));
  }, [draft]);

  const extent = layout ? Math.max(layout.width, layout.depth) + 4 : 90;
  const camKey = `${view}:${space}`;

  return (
    <Canvas
      className="editor-canvas"
      shadows={false}
      dpr={[1, 2]}
      onPointerMissed={(e) => {
        if (!e.shiftKey && e.button === 0) useAdminStore.setState({ selection: [] });
      }}
    >
      <color attach="background" args={[space ? "#3b3f4a" : "#dfe8f0"]} />
      {view === "2d" ? (
        <>
          <OrthographicCamera key={camKey} makeDefault position={[origin.x, 120, origin.z + 0.001]} zoom={10} near={0.1} far={400} />
          <FitOrtho extent={extent} fitKey={camKey} />
        </>
      ) : (
        <PerspectiveCamera key={camKey} makeDefault position={[origin.x, extent * 0.55, origin.z + extent * 0.65]} fov={45} near={0.1} far={600} />
      )}
      <MapControls
        key={`c-${camKey}`}
        ref={(c) => void (controls = c as unknown as MapControlsImpl | null)}
        target={[origin.x, 0, origin.z]}
        enableRotate={view === "3d"}
        enableDamping={false}
        screenSpacePanning={false}
      />
      <ambientLight intensity={1.1} />
      <hemisphereLight args={["#eaf4ff", "#8a9bb0", 0.8]} />
      <directionalLight position={[30, 60, 20]} intensity={1.6} />
      <Physics paused>
        <SpaceContext.Provider value={space}>
          {!space && <Ground key={draft.groundHalfSize} halfSize={draft.groundHalfSize} />}
          {layout && <Interior key={layoutKey(layout)} layout={layout} hasScreen={draft.objects.some((o) => o.type === "screen" && o.parent === layout.buildingId)} />}
          {layout && roomsIn(layouts, layout.buildingId).map((r) => <RoomDoor key={layoutKey(r)} room={r} lobby={layout} />)}
          {/* One boundary per object: previewing a not-yet-loaded model must not blank the whole map. */}
          {objects.map((o) => (
            <Suspense key={objectKey(o)} fallback={null}>
              <Selectable
                o={o}
                layouts={layouts}
                selected={selected.has(o.id)}
                origin={origin}
                locked={ghosts.has(o.id) || (lockGround && isGroundTile(o) && !selected.has(o.id))}
              />
            </Suspense>
          ))}
        </SpaceContext.Provider>
      </Physics>
      {snapOn && (
        <Grid
          position={[origin.x, 0.07, origin.z]}
          args={[extent * 2, extent * 2]}
          cellSize={grid}
          sectionSize={grid >= 1 ? grid * 6 : 6}
          cellColor="#7d8ca3"
          sectionColor="#4a5b78"
          cellThickness={0.6}
          sectionThickness={1}
          fadeDistance={extent * 3}
          infiniteGrid
        />
      )}
    </Canvas>
  );
}
