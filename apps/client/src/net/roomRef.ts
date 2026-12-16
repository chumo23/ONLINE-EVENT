import type { Room } from "@colyseus/sdk";

/** The joined Colyseus room (null when not connected), for code outside Multiplayer.tsx. */
let current: Room | null = null;

export const setRoom = (room: Room | null) => void (current = room);

/** Sends a message to the game server; ignored while disconnected. */
export function sendToServer(type: string, payload?: unknown) {
  current?.send(type, payload);
}
