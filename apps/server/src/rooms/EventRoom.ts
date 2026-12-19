import { Room, type Client } from "@colyseus/core";
import {
  MessageType,
  buildingAt,
  checkUse,
  clampToLand,
  defaultConfig,
  getOccupants,
  isDoorJump,
  isRoomFull,
  type RoomFullMessage,
  isEmoji,
  isOnLand,
  pickSpawn,
  normalizeUsername,
  parseUsingComponent,
  relocateAfterMapChange,
  resolveTeleport,
  sanitizeAppearance,
  sanitizeMove,
  shouldRelease,
  usingValue,
  validateUsername,
  type EmojiShownMessage,
  type JoinOptions,
  type LiveKitGrantMessage,
  type MapUpdatedMessage,
  type TeleportDeniedMessage,
  type TeleportedMessage,
} from "@ves/shared";
import { isDevBotToken, roleOf, userFromToken } from "../accounts";
import { LIVEKIT_ROOM, createLiveKitToken, livekitPublicUrl } from "../livekit";
import { getMap, mapEvents, type LoadedMap } from "../map";
import { settingsEvents } from "../settings";
import { GAME_TICK_MS, MiniGames } from "./minigames";
import { AppearanceState, EventRoomState, PlayerState } from "./schema";

const { network, movement } = defaultConfig;

/** Generous allowance for network bunching before a move counts as too fast. */
const SPEED_TOLERANCE = 1.6;
const MAX_STEP_SLACK = 0.75;
/** After a publish moved players, ignore their stale far-away moves for this long (ms). */
const RELOCATE_GRACE_MS = 3000;
/** Deterministic spawn choice so the client computes the same relocation. */
const RELOCATE_RANDOM = () => 0.5;

/**
 * The single shared event room: everyone on the map is in it.
 * Movement is client-authoritative (the client runs the physics), but the server
 * validates every message and caps how far a player can move per update.
 */
export class EventRoom extends Room {
  maxClients = network.maxPlayersPerRoom;
  state = new EventRoomState();
  /** Party games in game rooms (membership comes from players' buildingId). */
  private games = new MiniGames({ clients: this.clients, players: this.state.players });

  /** Server time of each player's last accepted move (ms). */
  private lastMoveAt = new Map<string, number>();
  /** Players moved by a publish or teleport: until this time, moves far from the new spot are ignored. */
  private relocatedUntil = new Map<string, number>();
  /** Server time of each player's last teleport (ms), for the cooldown. */
  private lastTeleportAt = new Map<string, number>();
  /** Server time of each player's last emoji (ms), for the cooldown. */
  private lastEmojiAt = new Map<string, number>();

  private onPublished = (next: LoadedMap, prev: LoadedMap) => {
    const until = Date.now() + RELOCATE_GRACE_MS;
    this.state.players.forEach((player, id) => {
      const to = relocateAfterMapChange(prev.layouts, next.doc, next.layouts, player, RELOCATE_RANDOM);
      if (to) {
        player.x = to.x;
        player.z = to.z;
        this.relocatedUntil.set(id, until);
      }
      player.buildingId = buildingAt(next.layouts, player.x, player.z);
      // A removed (or moved) podium / seat frees its user.
      if (shouldRelease(next.components, player.usingComponent, player)) player.usingComponent = "";
    });
    const msg: MapUpdatedMessage = { version: next.version };
    this.broadcast(MessageType.mapUpdated, msg);
  };

  private onSettings = () => this.broadcast(MessageType.settingsUpdated, {});

  onCreate() {
    this.setPatchRate(1000 / network.serverPatchHz);
    mapEvents.on("published", this.onPublished);
    settingsEvents.on("changed", this.onSettings);
    this.onMessage(MessageType.game, (client, message: unknown) => this.games.onAction(client, message));
    this.clock.setInterval(() => this.games.update(), GAME_TICK_MS);

    this.onMessage(MessageType.move, (client, message: unknown) => {
      const player = this.state.players.get(client.sessionId);
      const map = getMap();
      const move = sanitizeMove(message, map.bounds);
      if (!player || !move) return;

      // Cap the distance moved since the last accepted update (anti-teleport).
      const now = Date.now();
      const elapsed = Math.min((now - (this.lastMoveAt.get(client.sessionId) ?? now)) / 1000, 1);
      const maxStep = movement.runSpeed * SPEED_TOLERANCE * elapsed + MAX_STEP_SLACK;
      const dx = move.x - player.x;
      const dz = move.z - player.z;
      const dist = Math.hypot(dx, dz);
      // Just relocated by a publish: drop moves still coming from the old spot.
      const grace = this.relocatedUntil.get(client.sessionId);
      if (grace !== undefined) {
        if (now < grace && dist > maxStep) return;
        if (now >= grace || dist <= maxStep) this.relocatedUntil.delete(client.sessionId);
      }
      // Going through a door is a legitimate long jump (street ↔ interior room).
      const k = dist > maxStep && !isDoorJump(map.layouts, player, move) ? maxStep / dist : 1;
      this.lastMoveAt.set(client.sessionId, now);

      player.x += dx * k;
      player.z += dz * k;
      // Outdoors the island ends at the water: pull anything past the shore wall back
      // (with a little slack for physics jitter; the client walls normally stop players first).
      if (buildingAt(map.layouts, player.x, player.z) === "" && !isOnLand(map.island, player.x, player.z, 0.5)) {
        const c = clampToLand(map.island, player.x, player.z);
        player.x = c.x;
        player.z = c.z;
      }
      player.y = move.y;
      player.rotY = move.rotY;
      player.anim = move.anim;
      // Derived from the position, never trusted from the client.
      const before = player.buildingId;
      player.buildingId = buildingAt(map.layouts, player.x, player.z);
      // Walked into a room that is already full: send them back to its door in the lobby.
      if (player.buildingId !== before && player.buildingId) {
        const roomId = player.buildingId;
        let others = 0;
        this.state.players.forEach((p, id) => {
          if (id !== client.sessionId && p.buildingId === roomId) others++;
        });
        if (isRoomFull(map.layouts, roomId, others)) {
          const l = map.layouts.get(roomId)!;
          const back = l.exitSpawn;
          player.x = back.x;
          player.z = back.z;
          player.buildingId = buildingAt(map.layouts, back.x, back.z);
          this.relocatedUntil.set(client.sessionId, now + RELOCATE_GRACE_MS);
          const msg: TeleportedMessage = { x: back.x, y: 0, z: back.z };
          client.send(MessageType.teleported, msg);
          const full: RoomFullMessage = { name: l.name };
          client.send(MessageType.roomFull, full);
          return;
        }
      }
      // The client is somewhere the server didn't accept (e.g. inside a room it never walked into):
      // put it back where the server has it, otherwise the two stay apart for good and podiums /
      // seats / voice all follow the server's idea of where the player is.
      if (Math.hypot(move.x - player.x, move.z - player.z) > movement.desyncDistance) {
        const msg: TeleportedMessage = { x: player.x, y: player.y, z: player.z, resync: true };
        client.send(MessageType.teleported, msg);
        this.relocatedUntil.set(client.sessionId, now + RELOCATE_GRACE_MS);
        console.log(`[room] ${player.username} was out of sync; moved back to the server's position`);
      }
      // Walked / teleported away from the podium or seat → no longer using it.
      if (shouldRelease(map.components, player.usingComponent, player)) player.usingComponent = "";
    });

    // Podium / seat: one user at a time, decided here (the client only asks).
    this.onMessage(MessageType.use, (client, message: unknown) => {
      const player = this.state.players.get(client.sessionId);
      const id = typeof message === "object" && message !== null ? (message as { id?: unknown }).id : undefined;
      if (!player || typeof id !== "string" || id.length > 100) return;
      const map = getMap();
      const result = checkUse(
        map.components,
        getOccupants(this.state.players.entries()),
        { sessionId: client.sessionId, position: player, buildingId: player.buildingId, usingComponent: player.usingComponent },
        id,
      );
      if (result !== "ok") {
        client.send(MessageType.useDenied, { id, reason: result });
        return;
      }
      const c = map.components.get(id)!;
      player.usingComponent = usingValue(c);
      // Snap to the component so everyone sees the speaker / audience member in place.
      player.x = c.usePosition.x;
      player.y = c.usePosition.y;
      player.z = c.usePosition.z;
      player.rotY = c.useRotY;
      console.log(`[room] ${player.username} → ${player.usingComponent}`);
    });

    // Quick travel to the plaza or a building: the server picks the spot and tells the client.
    this.onMessage(MessageType.teleport, (client, message: unknown) => {
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      const target = typeof message === "object" && message !== null ? (message as { target?: unknown }).target : undefined;
      const now = Date.now();
      const wait = (this.lastTeleportAt.get(client.sessionId) ?? 0) + movement.teleportCooldownMs - now;
      if (wait > 0) {
        const denied: TeleportDeniedMessage = { reason: "cooldown", retryInMs: wait };
        client.send(MessageType.teleportDenied, denied);
        return;
      }
      const map = getMap();
      const to = resolveTeleport(map.doc, map.layouts, target);
      if (!to) {
        const denied: TeleportDeniedMessage = { reason: "unknown" };
        client.send(MessageType.teleportDenied, denied);
        return;
      }
      this.lastTeleportAt.set(client.sessionId, now);
      // Leaving a podium / seat by teleporting: just free it (no step off the stage).
      player.usingComponent = "";
      player.x = to.x;
      player.y = to.y;
      player.z = to.z;
      player.buildingId = buildingAt(map.layouts, to.x, to.z);
      // Moves still in flight from the old spot must not drag the player back.
      this.relocatedUntil.set(client.sessionId, now + RELOCATE_GRACE_MS);
      this.lastMoveAt.set(client.sessionId, now);
      const msg: TeleportedMessage = { x: to.x, y: to.y, z: to.z };
      client.send(MessageType.teleported, msg);
      console.log(`[room] ${player.username} teleported to ${String(target)}`);
    });

    // Emoji above the head: only the fixed list, rate-limited, relayed to everyone (tiny message).
    this.onMessage(MessageType.emoji, (client, message: unknown) => {
      if (!this.state.players.has(client.sessionId)) return;
      const emoji = typeof message === "object" && message !== null ? (message as { emoji?: unknown }).emoji : undefined;
      if (!isEmoji(emoji)) return;
      const now = Date.now();
      if (now - (this.lastEmojiAt.get(client.sessionId) ?? 0) < movement.emojiCooldownMs) return;
      this.lastEmojiAt.set(client.sessionId, now);
      const shown: EmojiShownMessage = { id: client.sessionId, emoji };
      this.broadcast(MessageType.emojiShown, shown);
    });

    this.onMessage(MessageType.release, (client) => {
      const player = this.state.players.get(client.sessionId);
      if (!player?.usingComponent) return;
      console.log(`[room] ${player.username} left ${player.usingComponent}`);
      // Stepping off the podium puts you in front of the stage (the client does the same jump).
      const c = getMap().components.get(parseUsingComponent(player.usingComponent)?.id ?? "");
      if (c?.kind === "podium") {
        player.x = c.exitPosition.x;
        player.y = c.exitPosition.y;
        player.z = c.exitPosition.z;
      }
      player.usingComponent = "";
    });
  }

  /** Only logged-in accounts (any role) may join; dev bots carry a "bot:" token outside production. */
  async onAuth(_client: Client, _options: unknown, context: { token?: string }) {
    const token = context?.token;
    if (isDevBotToken(token)) return { userId: "bot", role: "user" };
    const user = await userFromToken(token);
    if (!user) throw new Error("Please log in again");
    return { userId: user.id, role: roleOf(user) };
  }

  onJoin(client: Client, options: Partial<JoinOptions> = {}) {
    // One game tab per account: a newer join replaces the older one.
    const userId = (client.auth as { userId?: string } | undefined)?.userId;
    if (userId && userId !== "bot") {
      for (const other of this.clients) {
        if (other !== client && (other.auth as { userId?: string } | undefined)?.userId === userId) other.leave(4001, "Signed in somewhere else");
      }
    }
    const raw = typeof options.username === "string" ? options.username : "";
    const username = validateUsername(raw) === null ? normalizeUsername(raw) : `Guest-${client.sessionId.slice(0, 4)}`;
    const look = sanitizeAppearance(options.appearance);

    const player = new PlayerState();
    player.username = username;
    player.appearance = new AppearanceState();
    Object.assign(player.appearance, look);
    // Spawn at one of the map's spawn points (spread out so players don't stack).
    const spawn = pickSpawn(getMap().doc);
    player.x = spawn.x;
    player.z = spawn.z;
    player.y = 0;
    player.rotY = Math.PI;
    player.anim = "idle";
    player.buildingId = "";
    player.usingComponent = "";

    this.state.players.set(client.sessionId, player);
    this.lastMoveAt.set(client.sessionId, Date.now());
    console.log(`[room] ${username} joined (${this.clients.length} online)`);

    // Voice/video: hand out a LiveKit token bound to this sessionId.
    createLiveKitToken(client.sessionId, username)
      .then((token) => {
        const grant: LiveKitGrantMessage = { token, room: LIVEKIT_ROOM, url: livekitPublicUrl };
        client.send(MessageType.livekit, grant);
      })
      .catch((err) => console.error("[livekit] token error", err));
  }

  onLeave(client: Client) {
    const name = this.state.players.get(client.sessionId)?.username;
    this.state.players.delete(client.sessionId);
    this.lastMoveAt.delete(client.sessionId);
    this.relocatedUntil.delete(client.sessionId);
    this.lastTeleportAt.delete(client.sessionId);
    this.lastEmojiAt.delete(client.sessionId);
    console.log(`[room] ${name ?? client.sessionId} left (${this.clients.length} online)`);
  }

  onDispose() {
    mapEvents.off("published", this.onPublished);
    settingsEvents.off("changed", this.onSettings);
  }
}
