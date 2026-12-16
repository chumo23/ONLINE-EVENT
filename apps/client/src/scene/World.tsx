import { Physics } from "@react-three/rapier";
import { Suspense } from "react";
import { ProximityAV } from "../av/ProximityAV";
import { CameraRig } from "./CameraRig";
import { MapView } from "../map/MapView";
import { Player } from "./Player";
import { RemotePlayers } from "./RemotePlayers";
import { Snowfall } from "./Snowfall";
import { SunLight } from "./SunLight";

const SKY = "#cfe0ee";

export function World() {
  return (
    <>
      <color attach="background" args={[SKY]} />
      <fog attach="fog" args={[SKY, 30, 85]} />

      <hemisphereLight args={["#eaf4ff", "#9fb3c8", 1.2]} />
      <SunLight />

      <Physics gravity={[0, -20, 0]}>
        <MapView />
        <Suspense fallback={null}>
          <Player />
        </Suspense>
        <RemotePlayers />
        <ProximityAV />
      </Physics>

      <Snowfall />
      <CameraRig />
    </>
  );
}
