import { KeyboardControls, PerformanceMonitor } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { defaultConfig } from "@ves/shared";
import { keyboardMap } from "./game/controls";
import { useGameStore } from "./game/store";
import { Multiplayer } from "./net/Multiplayer";
import { World } from "./scene/World";
import { CharacterCreator } from "./ui/CharacterCreator";
import { useMapStore } from "./map/mapStore";
import { ErrorBoundary, FatalScreen, hasWebGL } from "./ui/ErrorBoundary";
import { LoadingScreen } from "./ui/LoadingScreen";
import { useState } from "react";
import { BulletinViewer } from "./ui/BulletinViewer";
import { MiniGamePanel } from "./ui/minigames/MiniGamePanel";
import { Hud } from "./ui/Hud";
import { qualitySettings, stepQuality, useQualityStore } from "./game/quality";
import { PerfStats, statsEnabled } from "./scene/PerfStats";
import { useEffect } from "react";
import { AuthScreen } from "./auth/AuthScreen";
import { refreshMe, useAuthStore } from "./auth/authStore";

export function App() {
  const phase = useGameStore((s) => s.phase);
  const { fov, offset } = defaultConfig.camera;

  const quality = useQualityStore((s) => s.level);
  const maxDpr = Math.min(qualitySettings(quality).dpr, window.devicePixelRatio || 1);
  const mapStatus = useMapStore((s) => s.status);
  const [webgl] = useState(hasWebGL);
  const [contextLost, setContextLost] = useState(false);
  const token = useAuthStore((s) => s.token);
  useEffect(() => {
    if (token) void refreshMe();
  }, [token]);

  // Everyone logs in first (players, co-admins and admins alike).
  if (!token) return <AuthScreen subtitle="Log in or sign up to join the event" />;
  if (phase === "create") return <CharacterCreator />;
  if (!webgl) return <FatalScreen title="This browser can't show 3D graphics" detail="Please use an up-to-date Chrome, Edge, Firefox or Safari with hardware acceleration turned on." />;
  if (contextLost) return <FatalScreen title="The graphics card stopped responding" detail="The computer may be busy or the driver was reset. Reload to continue." />;
  if (mapStatus !== "ready") return <LoadingScreen />;

  return (
    <KeyboardControls map={keyboardMap}>
      <ErrorBoundary>
      <Canvas
        onCreated={({ gl }) => {
          gl.domElement.addEventListener("webglcontextlost", (e) => {
            e.preventDefault();
            setContextLost(true);
          });
        }}
        shadows
        dpr={maxDpr}
        camera={{ fov, near: 0.1, far: 200, position: [offset.x, offset.y, offset.z] }}
      >
        {/* Lower the quality when the frame rate stays low, raise it again when there is headroom. */}
        <PerformanceMonitor bounds={() => [40, 58]} flipflops={4} onDecline={() => stepQuality(-1)} onIncline={() => stepQuality(1)} />
        <World />
        {statsEnabled && <PerfStats />}
      </Canvas>
      </ErrorBoundary>
      <LoadingScreen />
      <Multiplayer />
      <Hud />
      <BulletinViewer />
      <MiniGamePanel />
    </KeyboardControls>
  );
}
