/**
 * Multiplayer protocol shared by the Colyseus server and the client.
 * The server state schema (apps/server) mirrors NetPlayer field for field.
 */
import type { Rect } from "./map";
import type { AnimationState, Appearance } from "./player";

export const ROOM_NAME = "event";

/** Sent once when joining the room. Validated on the server. */
export interface JoinOptions {
  username: string;
  appearance: Appearance;
}

export const MessageType = {
  /** Client → server: the sender's own position, ~clientSendHz times per second. */
  move: "move",
  /** Server → client, once after joining: credentials for the LiveKit (voice/video) room. */
  livekit: "livekit",
  /** Client → server: start using a podium/seat ({ id }). */
  use: "use",
  /** Client → server: stop using the current podium/seat. */
  release: "release",
  /** Server → client: a use request was refused ({ id, reason }). */
  useDenied: "useDenied",
  /** Server → client: an admin published a new map ({ version }); refetch /api/map. */
  mapUpdated: "mapUpdated",
  /** Server → client: event info / distance parameters changed; refetch /api/settings. */
  settingsUpdated: "settingsUpdated",
  /** Client → server: quick travel to the plaza or a building ({ target }). */
  teleport: "teleport",
  /** Server → client: you were moved ({ x, y, z }); apply it locally. */
  teleported: "teleported",
  /** Server → client: a teleport was refused ({ reason }). */
  teleportDenied: "teleportDenied",
  /** Client → server: show an emoji above my head ({ emoji }, one of EMOJIS). */
  emoji: "emoji",
  /** Server → every client: someone showed an emoji ({ id: sessionId, emoji }). */
  emojiShown: "emojiShown",
  /** Server → client: that room is full ({ name }); you are also sent back out with `teleported`. */
  roomFull: "roomFull",
  /** Client → server: an action in the party game of the room I'm in (GameActionMessage). */
  game: "game",
  /** Server → client: my view of the party game in my room (GameStateMessage). */
  gameState: "gameState",
  /** Server → client: drawings for "I Draw, I Guess" (GameDrawingsMessage). */
  gameDrawings: "gameDrawings",
  /** Server → client: a game action was refused (GameErrorMessage). */
  gameError: "gameError",
} as const;

/** The fixed emoji choices (HUD emoji button); anything else is ignored by the server. */
export const EMOJIS = ["👋", "😄", "😂", "😮", "❤️", "👏", "🎉", "🎄", "❄️", "👍"] as const;
export type Emoji = (typeof EMOJIS)[number];
export const isEmoji = (v: unknown): v is Emoji => typeof v === "string" && (EMOJIS as readonly string[]).includes(v);

export interface EmojiMessage {
  emoji: Emoji;
}

export interface EmojiShownMessage {
  /** Colyseus sessionId of the player showing it. */
  id: string;
  emoji: Emoji;
}

export interface TeleportMessage {
  /** "plaza" or a building id (see getTeleportTargets). */
  target: string;
}

export interface TeleportedMessage {
  x: number;
  y: number;
  z: number;
  /** Not a requested teleport: the server snapped a client that drifted out of sync back to where it really is. */
  resync?: boolean;
}

export interface TeleportDeniedMessage {
  reason: "unknown" | "cooldown";
  /** For "cooldown": ms until the next teleport is allowed. */
  retryInMs?: number;
}

export interface UseDeniedMessage {
  id: string;
  reason: "unknown" | "occupied" | "too-far" | "wrong-building" | "busy";
}

export interface UseMessage {
  id: string;
}

/**
 * LiveKit join credentials. The participant identity inside the token is the
 * player's Colyseus sessionId, so the client can match LiveKit participants to players.
 */
export interface LiveKitGrantMessage {
  token: string;
  /** LiveKit room name (one room for the whole map). */
  room: string;
  /**
   * Public LiveKit URL if the server has one configured (LIVEKIT_PUBLIC_URL);
   * otherwise the client uses its own origin's /livekit proxy.
   */
  url?: string;
}

export interface MoveMessage {
  x: number;
  y: number;
  z: number;
  /** Facing angle around Y (radians). */
  rotY: number;
  anim: AnimationState;
}

/** What every client sees about every player (synced by Colyseus). */
export interface NetPlayer extends MoveMessage {
  username: string;
  appearance: Appearance;
  /** Building the player is inside, "" = outdoors (used from stage 5). */
  buildingId: string;
  /** Interactive component in use (podium / seat id), "" = none (used from stage 6). */
  usingComponent: string;
}

const ANIMS: readonly AnimationState[] = ["idle", "walk", "run", "sit", "wave", "dance", "jump"];
const MIN_Y = -5;
const MAX_Y = 50;

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Validates an untrusted move message. Returns null if it is malformed. Positions are clamped to `bounds`. */
export function sanitizeMove(input: unknown, bounds: Rect): MoveMessage | null {
  if (typeof input !== "object" || input === null) return null;
  const m = input as Record<string, unknown>;
  if (!finite(m.x) || !finite(m.y) || !finite(m.z) || !finite(m.rotY)) return null;
  if (typeof m.anim !== "string" || !ANIMS.includes(m.anim as AnimationState)) return null;
  return {
    x: clamp(m.x, bounds.minX, bounds.maxX),
    y: clamp(m.y, MIN_Y, MAX_Y),
    z: clamp(m.z, bounds.minZ, bounds.maxZ),
    rotY: Math.atan2(Math.sin(m.rotY), Math.cos(m.rotY)), // normalise to (-π, π]
    anim: m.anim as AnimationState,
  };
}

/** Server → client: the room you walked into is full (you were sent back to its door). */
export interface RoomFullMessage {
  name: string;
}
