import { useFrame } from "@react-three/fiber";
import { NPC_LOOK_DISTANCE, NPC_LOOKS, npcAsset, npcWander, type NpcObject, type Vec3 } from "@ves/shared";
import { useEffect, useMemo, useRef } from "react";
import type { Group } from "three";
import { npcPositions, useNpcTalkStore } from "../game/npc";
import { localPlayer } from "../game/playerRef";
import { MapModel } from "./MapModel";
import { usePreparedModel } from "./modelCache";
import { SpaceHtml } from "./SpaceHtml";

const TURN_SPEED = 5; // how fast they turn towards you
const angleDelta = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/**
 * A friendly character. Everything here is local and driven by the clock: standing NPCs
 * bob and turn to face you when you come close; the cat pads around its spot.
 * Press E nearby to see its next line in a speech bubble (see game/npc.ts).
 */
export function NpcView({ npc, position, buildingId }: { npc: NpcObject; position: Vec3; buildingId: string }) {
  const look = NPC_LOOKS[npc.props.character];
  const asset = npcAsset(npc);
  const { template, bounds } = usePreparedModel(asset);
  const object = useMemo(() => template.clone(true), [template]);
  const root = useRef<Group>(null);
  const body = useRef<Group>(null);
  const talking = useNpcTalkStore((s) => (s.talking?.id === npc.id ? s.talking.line : -1));
  const seed = useMemo(() => [...npc.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 1000, 7) / 100, [npc.id]);
  const s = look.scale * npc.scale.x;

  useEffect(() => () => void npcPositions.delete(npc.id), [npc.id]);

  useFrame(({ clock }) => {
    const g = root.current;
    const b = body.current;
    if (!g || !b) return;
    const t = clock.elapsedTime;
    let x = position.x;
    let z = position.z;
    let moving = false;
    if (look.wanders && talking < 0) {
      const w = npcWander(t, seed);
      x += w.x;
      z += w.z;
      moving = w.moving;
      if (moving) {
        // Face the way it walks.
        const ahead = npcWander(t + 0.2, seed);
        g.rotation.y = Math.atan2(position.x + ahead.x - x, position.z + ahead.z - z);
      }
    }
    g.position.set(x, position.y, z);
    npcPositions.set(npc.id, { x, z, buildingId });

    // Turn to face the player when close (and in the same space).
    const p = localPlayer.position;
    const d = Math.hypot(p.x - x, p.z - z);
    if (!moving) {
      const target = d < NPC_LOOK_DISTANCE && localPlayer.buildingId === buildingId ? Math.atan2(p.x - x, p.z - z) : npc.rotation.y;
      g.rotation.y += angleDelta(g.rotation.y, target) * Math.min(1, TURN_SPEED * (1 / 60));
    }

    // Idle life: a gentle bob; a little hop while talking; a trot while walking.
    const k = talking >= 0 ? 2.2 : 1;
    b.position.y = moving ? Math.abs(Math.sin(t * 10)) * 0.04 * s : Math.max(0, Math.sin(t * 2.2 * k + seed)) * 0.025 * s * k;
    // Penguins waddle.
    const sway = npc.props.character === "noot" ? 0.09 : 0.03;
    b.rotation.z = moving ? 0 : Math.sin(t * (sway > 0.05 ? 3 : 1.3) + seed) * sway;
  });

  const line = talking >= 0 ? npc.props.lines[talking] : undefined;
  const top = bounds.max.y * s;

  return (
    <>
      {/* Standing NPCs block the way like any model; the cat doesn't. */}
      {!look.wanders && <MapModel asset={asset} position={position} rotationY={npc.rotation.y} scale={{ x: s, y: s, z: s }} visual={false} />}
      <group ref={root} position={[position.x, position.y, position.z]} rotation={[0, npc.rotation.y, 0]}>
        <group ref={body}>
          <primitive object={object} scale={[s, s, s]} />
        </group>
        <SpaceHtml position={[0, top + 0.35, 0]} center zIndexRange={[12, 0]} pointerEvents="none">
          <div className="npc-overhead">
            {line && <div className="npc-bubble">{line}</div>}
            <div className="map-label npc">
              {look.icon} {npc.props.name}
            </div>
          </div>
        </SpaceHtml>
      </group>
    </>
  );
}
