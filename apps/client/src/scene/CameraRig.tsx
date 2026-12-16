import { useFrame, useThree } from "@react-three/fiber";
import { defaultConfig, parseUsingComponent } from "@ves/shared";
import { useRef } from "react";
import { Vector3 } from "three";
import { localPlayer } from "../game/playerRef";
import { useMapStore } from "../map/mapStore";

const { offset, followSmoothing } = defaultConfig.camera;
const desired = new Vector3();
const SNAP_DISTANCE = 20;
/** Audience view: camera behind and above the seat, looking at the stage screen. */
const AUDIENCE_OFFSET = { y: 4.2, back: 6.5 };

/** The screen of the building the player is seated in, if any (world position of its centre). */
function audienceTarget(): { x: number; y: number; z: number } | null {
  const use = parseUsingComponent(localPlayer.usingComponent);
  if (use?.kind !== "seat" || !localPlayer.buildingId) return null;
  const { map, layouts } = useMapStore.getState();
  const screen = map?.objects.find((o) => o.type === "screen" && o.parent === localPlayer.buildingId);
  const l = screen && layouts.get(localPlayer.buildingId);
  if (!screen || !l) return null;
  return { x: l.origin.x + screen.position.x, y: l.origin.y + screen.position.y, z: l.origin.z + screen.position.z };
}

/** Top-down third-person camera that smoothly follows the local player. */
export function CameraRig() {
  const camera = useThree((s) => s.camera);
  const lookAt = useRef(new Vector3().copy(localPlayer.position));

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    const t = 1 - Math.exp(-followSmoothing * dt); // frame-rate independent smoothing
    const p = localPlayer.position;
    const screen = audienceTarget();
    if (screen) {
      // Seated in a hall: look over the audience at the stage and its screen.
      const dx = p.x - screen.x;
      const dz = p.z - screen.z;
      const len = Math.hypot(dx, dz) || 1;
      desired.set(p.x + (dx / len) * AUDIENCE_OFFSET.back, p.y + AUDIENCE_OFFSET.y, p.z + (dz / len) * AUDIENCE_OFFSET.back);
      camera.position.lerp(desired, t);
      lookAt.current.lerp(desired.set(screen.x, screen.y - 1.8, screen.z), t);
      camera.lookAt(lookAt.current);
      return;
    }
    desired.set(p.x + offset.x, p.y + offset.y, p.z + offset.z);
    // Went through a door (or spawned): jump instead of sweeping across the map.
    const snap = camera.position.distanceToSquared(desired) > SNAP_DISTANCE ** 2;
    camera.position.lerp(desired, snap ? 1 : t);
    lookAt.current.lerp(desired.set(p.x, p.y + 0.8, p.z), snap ? 1 : t);
    camera.lookAt(lookAt.current);
  });

  return null;
}
