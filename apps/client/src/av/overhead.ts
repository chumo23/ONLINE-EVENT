import type { Vector3 } from "three";

/**
 * DOM elements above each character's head, keyed by Colyseus sessionId (SELF for the
 * local player). ProximityAV writes to them directly every frame (opacity, video,
 * speaking glow) so none of that goes through React state.
 */
export interface OverheadEls {
  videoBox?: HTMLDivElement | null;
  video?: HTMLVideoElement | null;
  plate?: HTMLDivElement | null;
  /** Emoji bubble above the nameplate (written by game/social.ts). */
  emoji?: HTMLDivElement | null;
  /** Last applied values, to skip redundant DOM writes. */
  lastOpacity?: string;
  lastShown?: boolean;
  lastSpeaking?: boolean;
  lastCapped?: boolean;
}

export const SELF = "self";
export const overheads = new Map<string, OverheadEls>();

/** Rendered (interpolated) position of each remote player, written by RemotePlayer every frame. */
export const remotePositions = new Map<string, Vector3>();
