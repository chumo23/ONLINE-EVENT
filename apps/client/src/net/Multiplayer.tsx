import type { MapSchema, Schema } from "@colyseus/schema";
import { Callbacks, Client, type Room } from "@colyseus/sdk";
import {
  MessageType,
  ROOM_NAME,
  defaultConfig,
  pushSnapshot,
  sanitizeAppearance,
  type AnimationState,
  type JoinOptions,
  type LiveKitGrantMessage,
  type MoveMessage,
  type NetPlayer,
  type EmojiShownMessage,
  type TeleportDeniedMessage,
  type RoomFullMessage,
  type TeleportedMessage,
  type GameDrawingsMessage,
  type GameErrorMessage,
  type GameStateMessage,
  type UseDeniedMessage,
} from "@ves/shared";
import { useEffect } from "react";
import { getAuthToken, logOut } from "../auth/authStore";
import { connectVoice, disconnectVoice } from "../av/voice";
import { applySelfUsing, onUseDenied, resetSelfUsing, showNotice } from "../game/components";
import { localPlayer } from "../game/playerRef";
import { onEmojiShown } from "../game/social";
import { onGameDrawings, onGameError, onGameState, resetMiniGame } from "../game/minigame";
import { onTeleportDenied, onTeleported } from "../game/teleport";
import { setRoom } from "./roomRef";
import { reloadMap } from "../map/mapStore";
import { loadSettings } from "../settings/settingsStore";
import { useGameStore } from "../game/store";
import { reconnect, remoteBuffers, useRemoteStore } from "./remoteStore";

const { clientSendHz, teleportDistance } = defaultConfig.network;

/** Client-side view of the server's EventRoomState (decoded by reflection, no shared classes needed). */
type PlayerView = NetPlayer & Schema;
interface RoomView extends Schema {
  players: MapSchema<PlayerView>;
}

/**
 * The Colyseus endpoint is always same-origin under /colyseus: the Vite dev server
 * proxies it to the game server, so it also works through a cloudflared https tunnel.
 */
const endpoint = () => `${location.origin}/colyseus`;

function snapshotOf(p: NetPlayer) {
  return { t: performance.now(), x: p.x, y: p.y, z: p.z, rotY: p.rotY };
}

function changed(a: MoveMessage | null, b: MoveMessage) {
  if (!a) return true;
  return (
    a.anim !== b.anim ||
    Math.abs(a.x - b.x) > 0.01 ||
    Math.abs(a.y - b.y) > 0.01 ||
    Math.abs(a.z - b.z) > 0.01 ||
    Math.abs(a.rotY - b.rotY) > 0.01
  );
}

/**
 * Automatic reconnect after an unexpected drop (server restart, network blip):
 * retried with back-off. Not after being replaced by another tab (4001) or a login problem.
 */
const AUTO_RETRY_MAX = 12;
let autoRetries = 0;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
function scheduleRetry() {
  clearTimeout(retryTimer);
  if (autoRetries >= AUTO_RETRY_MAX) return;
  const wait = Math.min(1500 * 2 ** autoRetries, 15000);
  autoRetries++;
  retryTimer = setTimeout(reconnect, wait);
}

/**
 * Joins the shared event room while mounted (play phase) and leaves on unmount.
 * Renders nothing.
 */
export function Multiplayer() {
  const username = useGameStore((s) => s.username);
  const appearance = useGameStore((s) => s.appearance);
  const attempt = useRemoteStore((s) => s.connectAttempt);

  useEffect(() => {
    let cancelled = false;
    let room: Room<any, RoomView> | null = null;
    let sendTimer: ReturnType<typeof setInterval> | undefined;
    const set = useRemoteStore.setState;

    const reset = () => {
      remoteBuffers.clear();
      set({ players: {}, selfId: null });
    };

    set({ status: "connecting", error: null });
    const options: JoinOptions = { username, appearance };

    const client = new Client(endpoint());
    client.auth.token = getAuthToken() ?? ""; // the room only lets logged-in accounts in
    client
      .joinOrCreate<RoomView>(ROOM_NAME, options)
      .then((joined) => {
        if (cancelled) {
          void joined.leave();
          return;
        }
        room = joined;
        setRoom(joined);
        const selfId = joined.sessionId;
        set({ status: "connected", selfId });
        autoRetries = 0;

        const cb = Callbacks.get(joined);

        cb.onAdd("players", (p, id) => {
          if (id === selfId) {
            // The server picks the spawn point.
            localPlayer.pendingTeleport = { x: p.x, z: p.z };
            // The server decides who is on which podium / seat.
            applySelfUsing(p.usingComponent);
            cb.listen(p, "usingComponent", (value: string) => applySelfUsing(value));
            return;
          }
          const buffer = [snapshotOf(p)];
          remoteBuffers.set(id, buffer);
          set((s) => ({
            players: {
              ...s.players,
              [id]: {
                username: p.username,
                appearance: sanitizeAppearance(p.appearance),
                anim: p.anim as AnimationState,
                buildingId: p.buildingId,
                usingComponent: p.usingComponent,
              },
            },
          }));

          cb.onChange(p, () => {
            pushSnapshot(buffer, snapshotOf(p), teleportDistance);
            const info = useRemoteStore.getState().players[id];
            if (
              info &&
              (info.anim !== p.anim || info.buildingId !== p.buildingId || info.usingComponent !== p.usingComponent)
            ) {
              const next = { ...info, anim: p.anim as AnimationState, buildingId: p.buildingId, usingComponent: p.usingComponent };
              set((s) => ({ players: { ...s.players, [id]: next } }));
            }
          });
        });

        cb.onRemove("players", (_p, id) => {
          remoteBuffers.delete(id);
          set((s) => {
            const { [id]: _gone, ...rest } = s.players;
            return { players: rest };
          });
        });

        // Voice/video: the server sends LiveKit credentials right after we join.
        joined.onMessage(MessageType.livekit, (grant: LiveKitGrantMessage) => {
          if (!cancelled) void connectVoice(grant);
        });

        joined.onMessage(MessageType.useDenied, (msg: UseDeniedMessage) => onUseDenied(msg));
        joined.onMessage(MessageType.teleported, (msg: TeleportedMessage) => onTeleported(msg));
        joined.onMessage(MessageType.teleportDenied, (msg: TeleportDeniedMessage) => onTeleportDenied(msg));
        joined.onMessage(MessageType.roomFull, (msg: RoomFullMessage) => showNotice(`${String(msg?.name ?? "That room")} is full`));
        joined.onMessage(MessageType.emojiShown, (msg: EmojiShownMessage) => onEmojiShown(msg));
        joined.onMessage(MessageType.gameState, (msg: GameStateMessage) => onGameState(msg));
        joined.onMessage(MessageType.gameDrawings, (msg: GameDrawingsMessage) => onGameDrawings(msg));
        joined.onMessage(MessageType.gameError, (msg: GameErrorMessage) => onGameError(msg));
        // Admin published something: apply it live (no page reload).
        joined.onMessage(MessageType.mapUpdated, () => void reloadMap());
        joined.onMessage(MessageType.settingsUpdated, () => void loadSettings());

        joined.onLeave((code: number) => {
          setRoom(null);
          resetSelfUsing();
          resetMiniGame();
          disconnectVoice();
          // 4001: the same account joined from another tab or device.
          if (!cancelled) {
            set({ status: "disconnected", error: code === 4001 ? "You joined from another tab or device" : null });
            if (code !== 4001) scheduleRetry();
          }
          clearInterval(sendTimer);
          reset();
        });

        // Send our own state clientSendHz times a second, only when something changed.
        let last: MoveMessage | null = null;
        sendTimer = setInterval(() => {
          const p = localPlayer.position;
          const msg: MoveMessage = { x: p.x, y: p.y, z: p.z, rotY: localPlayer.rotY, anim: localPlayer.anim };
          if (!changed(last, msg)) return;
          joined.send(MessageType.move, msg);
          last = msg;
        }, 1000 / clientSendHz);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        console.error("[net] could not join room", err);
        const message = err instanceof Error ? err.message : String(err);
        if (/log in/i.test(message)) logOut("Please log in again");
        set({ status: "error", error: message });
        if (!/log in|another tab/i.test(message)) scheduleRetry();
      });

    return () => {
      cancelled = true;
      clearTimeout(retryTimer);
      clearInterval(sendTimer);
      setRoom(null);
      resetSelfUsing();
      void room?.leave();
      disconnectVoice();
      reset();
      set({ status: "idle" });
    };
  }, [username, appearance, attempt]);

  return null;
}
