import { Physics } from "@react-three/rapier";
import { Suspense } from "react";
import { ProximityAV } from "../av/ProximityAV";
import { CameraRig } from "./CameraRig";
import { MapView } from "../map/MapView";
import { Player } from "./Player";
import { RemotePlayers } from "./RemotePlayers";
import { Snowfall } from "./Snowfall";
import { SunLight } from "./SunLight";
import { Atmosphere } from "./Atmosphere";
import { ChimneySmoke } from "./ChimneySmoke";
import { Twinkle } from "./twinkle";
import { WarmUp } from "./WarmUp";

export function World() {
  return (
    <>
      <Atmosphere />
      <SunLight />
      <Twinkle />
      <ChimneySmoke />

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
      <WarmUp />
    </>
  );
}
