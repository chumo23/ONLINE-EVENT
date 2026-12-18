import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type { DirectionalLight } from "three";
import { localPlayer } from "../game/playerRef";
import { qualitySettings, useQualityStore } from "../game/quality";
import { useLighting } from "./Atmosphere";

const SHADOW_HALF = 35;

/** Directional "sun" whose shadow camera follows the player, so shadows work anywhere on the map. */
export function SunLight() {
  const light = useRef<DirectionalLight>(null);
  const q = qualitySettings(useQualityStore((s) => s.level));
  const lighting = useLighting();
  const OFFSET = lighting.sunOffset;
  useFrame(() => {
    const l = light.current;
    if (!l) return;
    const p = localPlayer.position;
    // Snap to a 2 m grid so shadow edges don't shimmer while walking.
    const x = Math.round(p.x / 2) * 2;
    const z = Math.round(p.z / 2) * 2;
    l.position.set(x + OFFSET.x, OFFSET.y, z + OFFSET.z);
    l.target.position.set(x, 0, z);
    l.target.updateMatrixWorld();
  });
  return (
    <directionalLight
      // Remount when the shadow map size changes (three allocates it once).
      key={q.shadowMapSize}
      ref={light}
      castShadow={q.shadows}
      intensity={lighting.sunIntensity}
      color={lighting.sunColor}
      shadow-mapSize={[q.shadowMapSize, q.shadowMapSize]}
      shadow-camera-left={-SHADOW_HALF}
      shadow-camera-right={SHADOW_HALF}
      shadow-camera-top={SHADOW_HALF}
      shadow-camera-bottom={-SHADOW_HALF}
      shadow-camera-far={90}
      shadow-bias={-0.0005}
    />
  );
}
