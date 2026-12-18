import type { AnimationState, EmoteAnimation } from "@ves/shared";
import { Vector3 } from "three";

/**
 * High-frequency player state shared between scene components and the network layer.
 * Mutated in place every frame (never put this in React state).
 */
export const localPlayer = {
  /** Feet position. */
  position: new Vector3(0, 0, 6),
  /** Facing angle around Y (radians). */
  rotY: 0,
  speed: 0,
  sitting: false,
  anim: "idle" as AnimationState,
  /** HUD action playing until `until` (Date.now ms); moving or sitting cancels it. */
  emote: null as { anim: EmoteAnimation; until: number } | null,
  /** Set by the network layer (e.g. server spawn point); Player.tsx applies it on the next frame. */
  pendingTeleport: null as { x: number; z: number; y?: number } | null,
  /** Building the player is in ("" = outdoors). Set by building triggers from stage 5. */
  buildingId: "",
  /** Component in use, "<kind>:<id>" or "" (see @ves/shared usingComponent helpers). Stage 6. */
  usingComponent: "",
};

// Dev-only handle for debugging from the browser console.
if (import.meta.env.DEV) (window as unknown as { __localPlayer: typeof localPlayer }).__localPlayer = localPlayer;
