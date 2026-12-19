import type { BulletinObject, ComponentInfo, NpcObject } from "@ves/shared";
import { create } from "zustand";
import { localPlayer } from "./playerRef";
import { requestRelease, requestUse } from "./components";
import { talkTo } from "./npc";
import { gamePanelOpen } from "./minigame";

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
  /** The podium speaker's shared screen is open full-screen. */
  watchingScreen: boolean;
}

export const useInteractStore = create<InteractState>()(() => ({ nearby: null, component: null, npc: null, viewing: null, watchingScreen: false }));

export const closeViewer = () => useInteractStore.setState({ viewing: null, watchingScreen: false });
/** The keyboard belongs to a full-screen viewer (bulletin or shared screen). */
export const viewerOpen = () => {
  const s = useInteractStore.getState();
  return !!s.viewing || s.watchingScreen || gamePanelOpen();
};

/** E: close the viewer / leave the podium or seat / use the nearby podium or seat / open the nearby board. */
export function interact() {
  const { nearby, component, npc } = useInteractStore.getState();
  if (viewerOpen()) closeViewer();
  else if (localPlayer.usingComponent) requestRelease();
  else if (npc) talkTo(npc);
  else if (component) requestUse(component.id);
  else if (nearby) useInteractStore.setState({ viewing: nearby });
}
