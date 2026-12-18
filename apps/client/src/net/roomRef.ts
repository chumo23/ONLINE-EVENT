import type { Room } from "@colyseus/sdk";

/** The joined Colyseus room (null when not connected), for code outside Multiplayer.tsx. */
let current: Room | null = null;

export const setRoom = (room: Room | null) => void (current = room);

/** Our Colyseus sessionId (null when not connected). */
export const getSessionId = () => current?.sessionId ?? null;

/** Sends a message to the game server; ignored while disconnected. */
export function sendToServer(type: string, payload?: unknown) {
  current?.send(type, payload);
}
