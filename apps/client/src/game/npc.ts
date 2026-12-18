import { NPC_LOOK_DISTANCE, nextNpcLine, type NpcObject } from "@ves/shared";
import { create } from "zustand";

/**
 * Talking to NPCs is local only: nothing is sent to the server, nobody else sees it.
 * `npcPositions` holds where each NPC is drawn right now (wandering ones move), written by
 * NpcView every frame and read by the "what's in reach" check in MapView.
 */
export const npcPositions = new Map<string, { x: number; z: number; buildingId: string }>();

interface TalkState {
  /** NPC being talked to and the line shown (index into its lines). */
  talking: { id: string; line: number } | null;
}

export const useNpcTalkStore = create<TalkState>()(() => ({ talking: null }));

/** E next to an NPC: show its next line. */
export function talkTo(npc: NpcObject) {
  const cur = useNpcTalkStore.getState().talking;
  const line = nextNpcLine(cur?.id === npc.id ? cur.line : -1, npc.props.lines.length);
  useNpcTalkStore.setState({ talking: { id: npc.id, line } });
}

export const stopTalking = () => {
  if (useNpcTalkStore.getState().talking) useNpcTalkStore.setState({ talking: null });
};

/** Ends the chat when the player walks away from the NPC or into another space. */
export function checkTalkDistance(px: number, pz: number, buildingId: string) {
  const t = useNpcTalkStore.getState().talking;
  if (!t) return;
  const at = npcPositions.get(t.id);
  if (!at || at.buildingId !== buildingId || Math.hypot(at.x - px, at.z - pz) > NPC_LOOK_DISTANCE) stopTalking();
}
