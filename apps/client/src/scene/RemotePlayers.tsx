import { useFrame } from "@react-three/fiber";
import { defaultConfig, parseUsingComponent, pruneSnapshots, sampleSnapshots } from "@ves/shared";
import { Suspense, useEffect, useLayoutEffect, useRef } from "react";
import type { Group } from "three";
import { create } from "zustand";
import { localPlayer } from "../game/playerRef";
import { useSettingsStore } from "../settings/settingsStore";
import { remotePositions } from "../av/overhead";
import { Character, CHARACTER_HEIGHT } from "../character/Character";
import { Nameplate } from "../character/Nameplate";
import { useSpaceStore } from "../game/space";
import { remoteBuffers, useRemoteStore } from "../net/remoteStore";

const { interpolationDelayMs, maxExtrapolationMs } = defaultConfig.network;
const perf = defaultConfig.performance;

/**
 * Remote players whose nameplate (DOM + video box) is mounted. Written by each RemotePlayer
 * only when its own state flips (not every frame). Unmounted nameplates also keep that
 * player's tracks unsubscribed in ProximityAV, so the distance must stay beyond the
 * (admin-editable) unsubscribe distance.
 */
const useNearStore = create<Record<string, boolean>>()(() => ({}));

function setNear(id: string, near: boolean) {
  if ((useNearStore.getState()[id] ?? false) !== near) useNearStore.setState({ [id]: near });
}

function RemotePlayer({ id }: { id: string }) {
  const info = useRemoteStore((s) => s.players[id]);
  // Players in another space (other building / outdoors) are not drawn; their nameplate (DOM)
  // is unmounted too, which also keeps their tracks unsubscribed in ProximityAV.
  const here = useSpaceStore((s) => s.space === (info?.buildingId ?? ""));
  const near = useNearStore((s) => s[id] ?? false);
  const root = useRef<Group>(null);
  const visual = useRef<Group>(null);

  const applyPose = () => {
    const buffer = remoteBuffers.get(id);
    if (!buffer || !root.current || !visual.current) return;
    // Draw the player slightly in the past so we always interpolate between real updates.
    const renderTime = performance.now() - interpolationDelayMs;
    pruneSnapshots(buffer, renderTime);
    const pose = sampleSnapshots(buffer, renderTime, maxExtrapolationMs);
    if (!pose) return;
    root.current.position.set(pose.x, pose.y, pose.z);
    visual.current.rotation.y = pose.rotY;
    // The audio rules use where the player is drawn, so sound matches what you see.
    remotePositions.set(id, root.current.position);

    // Distance LOD. The podium speaker is heard in the whole building: always keep them.
    const p = localPlayer.position;
    const d = Math.hypot(pose.x - p.x, pose.z - p.z);
    const player = useRemoteStore.getState().players[id];
    const onPodium = parseUsingComponent(player?.usingComponent ?? "")?.kind === "podium";
    const sameSpace = (player?.buildingId ?? "") === localPlayer.buildingId;
    const unsubscribe = useSettingsStore.getState().proximity.unsubscribeDistance;
    const plateRange = Math.max(perf.nameplateDistance, unsubscribe + 4);
    setNear(id, sameSpace && (onPodium || d < plateRange));
    const drawn = sameSpace && (onPodium || d < Math.max(perf.playerHideDistance, plateRange));
    if (root.current.visible !== drawn) root.current.visible = drawn;
  };
  useEffect(
    () => () => {
      remotePositions.delete(id);
      useNearStore.setState({ [id]: false });
    },
    [id],
  );

  useLayoutEffect(applyPose); // place correctly before the first frame
  useFrame(applyPose);

  if (!info) return null;
  return (
    <group ref={root} visible={false}>
      <group ref={visual}>
        <Character appearance={info.appearance} animation={info.anim} />
      </group>
      {here && near && <Nameplate name={info.username} height={CHARACTER_HEIGHT + 0.35} avKey={id} />}
    </group>
  );
}

export function RemotePlayers() {
  const ids = useRemoteStore((s) => Object.keys(s.players).join(","));
  return (
    <>
      {ids &&
        ids.split(",").map((id) => (
          <Suspense key={id} fallback={null}>
            <RemotePlayer id={id} />
          </Suspense>
        ))}
    </>
  );
}
