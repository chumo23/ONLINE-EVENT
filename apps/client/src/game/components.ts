import { MessageType, parseUsingComponent, type UseDeniedMessage, type UseMessage } from "@ves/shared";
import { create } from "zustand";
import { useMapStore } from "../map/mapStore";
import { sendToServer } from "../net/roomRef";
import { localPlayer } from "./playerRef";

/**
 * Podium / seat use on the client. The client only ASKS; the server decides (one user at a
 * time) and the result arrives as our own synced `usingComponent`, handled by applySelfUsing.
 * What using a component does to audio/video is decided by getAudibility() in @ves/shared.
 */
interface ComponentState {
  /** Our own `usingComponent` as confirmed by the server ("" = none). */
  using: string;
  /** Short message shown in the HUD (e.g. "The podium is in use"). */
  notice: string | null;
}

export const useComponentStore = create<ComponentState>()(() => ({ using: "", notice: null }));

let noticeTimer: ReturnType<typeof setTimeout> | undefined;
export function showNotice(text: string) {
  clearTimeout(noticeTimer);
  useComponentStore.setState({ notice: text });
  noticeTimer = setTimeout(() => useComponentStore.setState({ notice: null }), 2500);
}

let releaseSent = false;

export function requestUse(id: string) {
  const msg: UseMessage = { id };
  sendToServer(MessageType.use, msg);
}

/** Leave the podium / seat (E or any movement key). Sent once until the server answers. */
export function requestRelease() {
  if (!localPlayer.usingComponent || releaseSent) return;
  releaseSent = true;
  sendToServer(MessageType.release);
}

/** Disconnected: forget the component without moving the player. */
export function resetSelfUsing() {
  releaseSent = false;
  if (localPlayer.usingComponent) localPlayer.sitting = false;
  localPlayer.usingComponent = "";
  useComponentStore.setState({ using: "" });
}

/** Our `usingComponent` changed on the server: snap onto the component, or step off it. */
export function applySelfUsing(value: string) {
  const prev = localPlayer.usingComponent;
  if (value === prev) return;
  releaseSent = false;
  const { components } = useMapStore.getState();
  localPlayer.usingComponent = value;
  const now = parseUsingComponent(value);
  const before = parseUsingComponent(prev);
  if (now) {
    const c = components.get(now.id);
    if (c) localPlayer.pendingTeleport = { x: c.usePosition.x, y: c.usePosition.y, z: c.usePosition.z };
    localPlayer.sitting = now.kind === "seat";
  } else {
    localPlayer.sitting = false;
    // Stepping off the podium puts you in front of the stage (the server does the same).
    const c = before ? components.get(before.id) : undefined;
    if (c?.kind === "podium") localPlayer.pendingTeleport = { x: c.exitPosition.x, y: c.exitPosition.y, z: c.exitPosition.z };
  }
  useComponentStore.setState({ using: value });
}

const DENIED_TEXT: Record<UseDeniedMessage["reason"], string> = {
  occupied: "is taken",
  "too-far": "— move a bit closer",
  "wrong-building": "is in another building",
  busy: "— leave your current spot first",
  unknown: "doesn't exist anymore",
};

export function onUseDenied(msg: UseDeniedMessage) {
  const kind = useMapStore.getState().components.get(msg.id)?.kind;
  showNotice(`${kind === "podium" ? "The podium" : "This seat"} ${DENIED_TEXT[msg.reason] ?? "can't be used"}`);
}
