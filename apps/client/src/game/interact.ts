import type { BulletinObject, ComponentInfo, NpcObject } from "@ves/shared";
import { create } from "zustand";
import { localPlayer } from "./playerRef";
import { requestRelease, requestUse } from "./components";
import { talkTo } from "./npc";

/**
 * Interaction state: which bulletin board is in reach (for the "Press E" prompt) and which
 * one is open in the full-screen viewer. Changes only on enter/leave/open/close.
 */
interface InteractState {
  /** Bulletin board in reach (null when a podium/seat is closer). */
  nearby: BulletinObject | null;
  /** Podium or seat in reach (null when a bulletin is closer). */
  component: ComponentInfo | null;
  /** NPC in reach (only the closest of board / component / NPC is set). */
  npc: NpcObject | null;
  viewing: BulletinObject | null;
}

export const useInteractStore = create<InteractState>()(() => ({ nearby: null, component: null, npc: null, viewing: null }));

export const closeViewer = () => useInteractStore.setState({ viewing: null });

/** E: close the viewer / leave the podium or seat / use the nearby podium or seat / open the nearby board. */
export function interact() {
  const { nearby, component, npc, viewing } = useInteractStore.getState();
  if (viewing) closeViewer();
  else if (localPlayer.usingComponent) requestRelease();
  else if (npc) talkTo(npc);
  else if (component) requestUse(component.id);
  else if (nearby) useInteractStore.setState({ viewing: nearby });
}
