import { useKeyboardControls } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider, RigidBody, type RapierRigidBody } from "@react-three/rapier";
import {
  buildingAt,
  defaultConfig,
  findDoorTransition,
  isRoomFull,
  pickAnimation,
  parseUsingComponent,
  pickSpawn,
  type AnimationState,
} from "@ves/shared";
import { useEffect, useRef, useState } from "react";
import { Group, Vector3 } from "three";
import { Character, CHARACTER_HEIGHT } from "../character/Character";
import { SELF } from "../av/overhead";
import { Nameplate } from "../character/Nameplate";
import type { Control } from "../game/controls";
import { requestRelease, showNotice } from "../game/components";
import { interact, useInteractStore } from "../game/interact";
import { useMapStore } from "../map/mapStore";
import { localPlayer } from "../game/playerRef";
import { useGameStore } from "../game/store";
import { useRemoteStore } from "../net/remoteStore";

const { walkSpeed, runSpeed, turnSmoothing } = defaultConfig.movement;
const BODY_HALF = { x: 0.3, y: 0.6, z: 0.3 };

const move = new Vector3();
/** After going through a door, ignore doors for this long (s) so you don't bounce back. */
const DOOR_COOLDOWN = 0.6;
/** After "room is full", wait this long (s) before trying that door again. */
const ROOM_FULL_COOLDOWN = 2.5;
/** Other players in space `id` right now. */
const countIn = (id: string) => Object.values(useRemoteStore.getState().players).filter((r) => r.buildingId === id).length;
/** Below this height the player fell out of the world: respawn. */
const FALL_LIMIT = -10;

/** Smallest signed difference between two angles (radians). */
const NO_KEYS: Record<Control, boolean> = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  run: false,
  sit: false,
  interact: false,
};

function angleDelta(from: number, to: number) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

export function Player() {
  const body = useRef<RapierRigidBody>(null);
  const visual = useRef<Group>(null);
  const [subscribeKeys, getKeys] = useKeyboardControls<Control>();
  const appearance = useGameStore((s) => s.appearance);
  const username = useGameStore((s) => s.username);

  // React state only changes on animation transitions, not every frame.
  const [animation, setAnimation] = useState<AnimationState>("idle");
  const animRef = useRef<AnimationState>("idle");

  const doorCooldown = useRef(0);

  // C toggles sitting, E interacts. Event-based so a quick tap is never missed between frames.
  useEffect(() => {
    const offSit = subscribeKeys(
      (s) => s.sit,
      (pressed) => {
        if (!pressed || useInteractStore.getState().viewing) return;
        // On a podium / seat, C stands up (leaves it) like E does.
        if (localPlayer.usingComponent) requestRelease();
        else localPlayer.sitting = !localPlayer.sitting;
      },
    );
    const offInteract = subscribeKeys(
      (s) => s.interact,
      (pressed) => {
        if (pressed) interact();
      },
    );
    return () => {
      offSit();
      offInteract();
    };
  }, [subscribeKeys]);

  useFrame((_, delta) => {
    const rb = body.current;
    const vis = visual.current;
    if (!rb || !vis) return;
    const dt = Math.min(delta, 0.1);

    // Server-assigned position (spawn point).
    const tp = localPlayer.pendingTeleport;
    if (tp) {
      rb.setTranslation({ x: tp.x, y: (tp.y ?? 0) + BODY_HALF.y + 0.05, z: tp.z }, true);
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      localPlayer.pendingTeleport = null;
    }

    // While a bulletin is open, the keyboard belongs to the viewer.
    const k = useInteractStore.getState().viewing ? NO_KEYS : getKeys();
    // Camera looks from +Z toward -Z with no yaw, so "forward" is world -Z.
    move.set(Number(k.right) - Number(k.left), 0, Number(k.backward) - Number(k.forward));
    const wantsMove = move.lengthSq() > 0;

    // On a podium / seat: stay put, facing the component's direction; moving leaves it.
    const using = parseUsingComponent(localPlayer.usingComponent);
    const comp = using ? useMapStore.getState().components.get(using.id) : undefined;
    if (comp) {
      if (wantsMove) requestRelease();
      const p = rb.translation();
      const target = comp.usePosition;
      if (!tp && Math.hypot(p.x - target.x, p.z - target.z) > 0.05) {
        rb.setTranslation({ x: target.x, y: target.y + BODY_HALF.y + 0.02, z: target.z }, true);
      }
      rb.setLinvel({ x: 0, y: Math.min(rb.linvel().y, 0), z: 0 }, true);
      vis.rotation.y = comp.useRotY;
      localPlayer.sitting = using!.kind === "seat";
      const q = rb.translation();
      localPlayer.position.set(q.x, q.y - BODY_HALF.y, q.z);
      localPlayer.buildingId = buildingAt(useMapStore.getState().layouts, q.x, q.z);
      localPlayer.speed = 0;
      localPlayer.rotY = vis.rotation.y;
      if (localPlayer.sitting) localPlayer.emote = null;
      const anim = pickAnimation(0, localPlayer.sitting, walkSpeed, localPlayer.emote, Date.now());
      localPlayer.anim = anim;
      if (anim !== animRef.current) {
        animRef.current = anim;
        setAnimation(anim);
      }
      return;
    }

    // Any movement key stands up.
    if (wantsMove) localPlayer.sitting = false;

    const speed = wantsMove ? (k.run ? runSpeed : walkSpeed) : 0;
    if (wantsMove) move.normalize().multiplyScalar(speed);

    const v = rb.linvel();
    rb.setLinvel({ x: move.x, y: v.y, z: move.z }, true);

    // Face the movement direction smoothly.
    if (wantsMove) {
      const target = Math.atan2(move.x, move.z);
      const t = 1 - Math.exp(-turnSmoothing * dt);
      vis.rotation.y += angleDelta(vis.rotation.y, target) * t;
    }

    const p = rb.translation();
    localPlayer.position.set(p.x, p.y - BODY_HALF.y, p.z);

    const { layouts, map } = useMapStore.getState();
    localPlayer.buildingId = buildingAt(layouts, p.x, p.z);
    // Doors: walking onto a door mat takes you in / out of the building.
    doorCooldown.current = Math.max(0, doorCooldown.current - dt);
    if (doorCooldown.current === 0 && !localPlayer.pendingTeleport) {
      const door = findDoorTransition(layouts, p.x, p.z);
      if (door && door.to && layouts.get(door.to)?.parentId && isRoomFull(layouts, door.to, countIn(door.to))) {
        // A full game room: stay in the lobby (the server would send us back anyway).
        showNotice(`${layouts.get(door.to)!.name} is full`);
        doorCooldown.current = ROOM_FULL_COOLDOWN;
      } else if (door) {
        localPlayer.pendingTeleport = { x: door.spawn.x, z: door.spawn.z };
        doorCooldown.current = DOOR_COOLDOWN;
      }
    }
    if (p.y < FALL_LIMIT && map) {
      const s = pickSpawn(map);
      localPlayer.pendingTeleport = { x: s.x, z: s.z };
    }
    localPlayer.speed = speed;
    localPlayer.rotY = vis.rotation.y;

    // Moving or sitting down ends a HUD action (it doesn't resume afterwards).
    if (speed > 0 || localPlayer.sitting) localPlayer.emote = null;
    const next = pickAnimation(speed, localPlayer.sitting, walkSpeed, localPlayer.emote, Date.now());
    localPlayer.anim = next;
    if (next !== animRef.current) {
      animRef.current = next;
      setAnimation(next);
    }
  });

  return (
    <RigidBody
      ref={body}
      colliders={false}
      position={[localPlayer.position.x, BODY_HALF.y + 0.05, localPlayer.position.z]}
      enabledRotations={[false, false, false]}
      linearDamping={0}
      friction={0}
      canSleep={false}
    >
      <CuboidCollider args={[BODY_HALF.x, BODY_HALF.y, BODY_HALF.z]} />
      {/* Visual origin at the feet */}
      <group position={[0, -BODY_HALF.y, 0]}>
        <group ref={visual}>
          <Character appearance={appearance} animation={animation} />
        </group>
        <Nameplate name={username} height={CHARACTER_HEIGHT + 0.35} avKey={SELF} mirror />
      </group>
    </RigidBody>
  );
}
