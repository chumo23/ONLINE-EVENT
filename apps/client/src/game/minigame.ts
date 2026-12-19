import {
  MessageType,
  type GameActionMessage,
  type GameDrawingsMessage,
  type GameErrorMessage,
  type GameStateMessage,
  type MiniGameView,
} from "@ves/shared";
import { create } from "zustand";
import { sendToServer } from "../net/roomRef";

/**
 * The party game of the room I'm standing in. The server sends my view whenever it changes
 * (null when I walk out); countdowns arrive as "ms left" and are turned into local deadlines.
 */
interface MiniGameState {
  room: string | null;
  view: MiniGameView | null;
  /** Local time (Date.now()) the current view arrived; add its *InMs fields to get deadlines. */
  receivedAt: number;
  /** "I Draw, I Guess": my own sketches as the server has them (after a reload). */
  mine: (string | null)[] | null;
  /** "I Draw, I Guess" results: everyone's drawing of one item. */
  compare: GameDrawingsMessage["item"];
  error: string | null;
  /** Panel shown full size (false = small bar, so you can walk around). */
  open: boolean;
}

export const useMiniGameStore = create<MiniGameState>()(() => ({
  room: null,
  view: null,
  receivedAt: 0,
  mine: null,
  compare: null,
  error: null,
  open: true,
}));

let errorTimer: ReturnType<typeof setTimeout> | undefined;

export function onGameState(msg: GameStateMessage) {
  const st = useMiniGameStore.getState();
  if (!msg.view) {
    if (st.room === msg.room) useMiniGameStore.setState({ room: null, view: null, mine: null, compare: null, error: null });
    return;
  }
  // Walking into a game room opens the panel.
  const entering = st.room !== msg.room;
  useMiniGameStore.setState({
    room: msg.room,
    view: msg.view,
    receivedAt: Date.now(),
    ...(entering ? { open: true, mine: null, compare: null, error: null } : {}),
  });
}

export function onGameDrawings(msg: GameDrawingsMessage) {
  if (useMiniGameStore.getState().room !== msg.room) return;
  useMiniGameStore.setState(msg.item ? { mine: msg.mine, compare: msg.item } : { mine: msg.mine });
}

export function onGameError(msg: GameErrorMessage) {
  if (useMiniGameStore.getState().room !== msg.room) return;
  useMiniGameStore.setState({ error: msg.error });
  clearTimeout(errorTimer);
  errorTimer = setTimeout(() => useMiniGameStore.setState({ error: null }), 3500);
}

export function gameAction(action: GameActionMessage["action"]) {
  const room = useMiniGameStore.getState().room;
  if (!room) return;
  const msg: GameActionMessage = { room, action };
  sendToServer(MessageType.game, msg);
}

export const setGamePanelOpen = (open: boolean) => useMiniGameStore.setState({ open });

/** The keyboard belongs to the game panel while it is open (typing, drawing). */
export const gamePanelOpen = () => {
  const s = useMiniGameStore.getState();
  return !!s.view && s.open;
};

/** Leaving the event room (disconnect): forget the game. */
export const resetMiniGame = () => useMiniGameStore.setState({ room: null, view: null, mine: null, compare: null, error: null });
