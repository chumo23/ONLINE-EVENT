import {
  MessageType,
  defaultConfig,
  type TeleportDeniedMessage,
  type TeleportMessage,
  type TeleportedMessage,
} from "@ves/shared";
import { create } from "zustand";
import { sendToServer } from "../net/roomRef";
import { resetSelfUsing, showNotice } from "./components";
import { localPlayer } from "./playerRef";

/**
 * Quick travel (HUD teleport bar). The client only ASKS; the server picks the landing spot
 * (see resolveTeleport in @ves/shared), frees any podium / seat, and answers `teleported`.
 */
interface TeleportState {
  /** Target the request was sent for, until the server answers. */
  pending: string | null;
  /** Local time (ms) until the next teleport is allowed (mirrors the server cooldown). */
  readyAt: number;
}

export const useTeleportStore = create<TeleportState>()(() => ({ pending: null, readyAt: 0 }));

/** If the server never answers (e.g. disconnected), allow trying again after this long. */
const PENDING_TIMEOUT_MS = 4000;
let pendingTimer: ReturnType<typeof setTimeout> | undefined;

export function requestTeleport(target: string) {
  const s = useTeleportStore.getState();
  if (s.pending || Date.now() < s.readyAt) return;
  const msg: TeleportMessage = { target };
  sendToServer(MessageType.teleport, msg);
  useTeleportStore.setState({ pending: target });
  clearTimeout(pendingTimer);
  pendingTimer = setTimeout(() => useTeleportStore.setState({ pending: null }), PENDING_TIMEOUT_MS);
}

export function onTeleported(msg: TeleportedMessage) {
  clearTimeout(pendingTimer);
  // The server already freed our podium / seat: forget it here without the usual
  // "step off the stage" move, which would otherwise override the teleport.
  resetSelfUsing();
  localPlayer.pendingTeleport = { x: msg.x, y: msg.y, z: msg.z };
  // A resync is not a teleport the player asked for: it doesn't start the "Go to" cooldown.
  if (msg.resync) return;
  useTeleportStore.setState({ pending: null, readyAt: Date.now() + defaultConfig.movement.teleportCooldownMs });
}

export function onTeleportDenied(msg: TeleportDeniedMessage) {
  clearTimeout(pendingTimer);
  if (msg.reason === "cooldown") {
    const wait = Math.max(0, msg.retryInMs ?? 0);
    useTeleportStore.setState({ pending: null, readyAt: Date.now() + wait });
    showNotice(`Wait ${Math.ceil(wait / 1000)} s before teleporting again`);
  } else {
    useTeleportStore.setState({ pending: null });
    showNotice("That place doesn't exist anymore");
  }
}
