import type { AnimationState, Appearance, Snapshot } from "@ves/shared";
import { create } from "zustand";

export type ConnectionStatus = "idle" | "connecting" | "connected" | "disconnected" | "error";

/** Low-frequency data about a remote player (changes rarely → fine as React state). */
export interface RemoteInfo {
  username: string;
  appearance: Appearance;
  anim: AnimationState;
  /** Used by the audio rules (getAudibility). */
  buildingId: string;
  usingComponent: string;
}

interface RemoteState {
  status: ConnectionStatus;
  error: string | null;
  selfId: string | null;
  players: Record<string, RemoteInfo>;
  /** Bumped to force a fresh connection (the "reconnect" button). */
  connectAttempt: number;
}

export const useRemoteStore = create<RemoteState>()(() => ({
  status: "idle",
  error: null,
  selfId: null,
  players: {},
  connectAttempt: 0,
}));

export const reconnect = () => useRemoteStore.setState((s) => ({ connectAttempt: s.connectAttempt + 1 }));

/**
 * High-frequency position history per remote player (sessionId → snapshots).
 * Kept outside React; RemotePlayer reads it every frame.
 */
export const remoteBuffers = new Map<string, Snapshot[]>();

// Dev-only handle for debugging from the browser console.
if (import.meta.env.DEV) {
  (window as unknown as { __remote: unknown }).__remote = { buffers: remoteBuffers, store: useRemoteStore };
}
