import type { Client } from "@colyseus/core";
import {
  MessageType,
  createSession,
  drawingsFor,
  handleAction,
  parseUsingComponent,
  syncMembers,
  tick,
  viewFor,
  type GameDrawingsMessage,
  type GameErrorMessage,
  type GameStateMessage,
  type Member,
  type MiniGameKind,
  type MiniGameSession,
} from "@ves/shared";
import { getMap } from "../map";

/** How often membership and game timers are checked (ms). */
export const GAME_TICK_MS = 250;

interface PlayerLike {
  username: string;
  buildingId: string;
  usingComponent: string;
}

interface Host {
  clients: Iterable<Client>;
  players: { forEach(cb: (p: PlayerLike, id: string) => void): void; get(id: string): PlayerLike | undefined };
}

/**
 * Where a player plays: the game table whose seat they sit in, else the room they stand in.
 * (Tables and rooms have different ids, so one map holds both.)
 */
function placeOf(p: PlayerLike): string {
  const use = parseUsingComponent(p.usingComponent);
  if (use?.kind === "seat") {
    const table = getMap().components.get(use.id)?.table;
    if (table) return table;
  }
  return p.buildingId;
}

/**
 * The party games of the event room: one session per game room (a map room with `game`),
 * played by whoever is inside it, and one per game table (a map model with `game`), played
 * by whoever sits at it. Rules live in `@ves/shared/minigames.ts`; this class only
 * keeps the sessions, feeds them membership / time / actions, and sends each player their view.
 */
export class MiniGames {
  private sessions = new Map<string, { kind: MiniGameKind; s: MiniGameSession; sentRev: number }>();
  /** Game room each player was last sent a view for. */
  private inRoom = new Map<string, string>();

  constructor(private host: Host) {}

  private client(id: string): Client | undefined {
    for (const c of this.host.clients) if (c.sessionId === id) return c;
    return undefined;
  }

  /** Membership + timers for every game room; sends views that changed. */
  update(now = Date.now()) {
    const games = new Map<string, MiniGameKind>();
    for (const l of getMap().layouts.values()) if (l.game) games.set(l.buildingId, l.game);
    for (const t of getMap().tables.values()) games.set(t.id, t.game);

    // Rooms that stopped being game rooms (map published): drop their sessions.
    for (const [roomId, g] of this.sessions) if (games.get(roomId) !== g.kind) this.sessions.delete(roomId);

    const here = new Map<string, Member[]>();
    this.host.players.forEach((p, id) => {
      const place = placeOf(p);
      if (!games.has(place)) return;
      let list = here.get(place);
      if (!list) here.set(place, (list = []));
      list.push({ id, name: p.username });
    });

    for (const [roomId, kind] of games) {
      const members = here.get(roomId) ?? [];
      let g = this.sessions.get(roomId);
      if (!g) {
        if (!members.length) continue; // created when the first player walks in
        g = { kind, s: createSession(kind, Math.random), sentRev: -1 };
        this.sessions.set(roomId, g);
      }
      // Keep arrival order: who was here stays in place, newcomers go last.
      const prev = g.s.present.filter((id) => members.some((m) => m.id === id));
      const ordered = [...prev, ...members.filter((m) => !prev.includes(m.id)).map((m) => m.id)].map((id) => members.find((m) => m.id === id)!);
      syncMembers(g.s, ordered, now, Math.random);
      tick(g.s, now, Math.random);
      if (g.s.rev !== g.sentRev) this.send(roomId, now);
    }

    // Players who walked out of a game room or stood up from a table (or left): close their panel.
    for (const [id, roomId] of this.inRoom) {
      const p = this.host.players.get(id);
      if (p && placeOf(p) === roomId) continue;
      this.inRoom.delete(id);
      const msg: GameStateMessage = { room: roomId, view: null };
      this.client(id)?.send(MessageType.gameState, msg);
    }
  }

  /** Sends everyone in the room their own view (and a newcomer their drawings). */
  private send(roomId: string, now: number) {
    const g = this.sessions.get(roomId);
    if (!g) return;
    g.sentRev = g.s.rev;
    for (const id of g.s.present) {
      const c = this.client(id);
      if (!c) continue;
      const msg: GameStateMessage = { room: roomId, view: viewFor(g.s, id, now) };
      c.send(MessageType.gameState, msg);
      if (this.inRoom.get(id) !== roomId) {
        this.inRoom.set(id, roomId);
        // Back in the room after a reload: give them their own sketches again.
        if (g.s.kind === "draw-guess" && g.s.phase !== "lobby") this.sendDrawings(c, roomId, null);
      }
    }
  }

  private sendDrawings(c: Client, roomId: string, index: number | null) {
    const g = this.sessions.get(roomId);
    const d = g && drawingsFor(g.s, c.sessionId, index);
    if (!d) return;
    const msg: GameDrawingsMessage = { room: roomId, ...d };
    c.send(MessageType.gameDrawings, msg);
  }

  /** An action from a client; only accepted for the game room the player is standing in. */
  onAction(client: Client, message: unknown) {
    const player = this.host.players.get(client.sessionId);
    if (!player || typeof message !== "object" || message === null) return;
    const { room, action } = message as { room?: unknown; action?: unknown };
    if (typeof room !== "string" || room !== placeOf(player)) return;
    const g = this.sessions.get(room);
    if (!g) return;
    if (typeof action === "object" && action !== null && (action as { type?: unknown }).type === "viewDrawings") {
      const index = (action as { index?: unknown }).index;
      this.sendDrawings(client, room, Number.isInteger(index) ? (index as number) : null);
      return;
    }
    const now = Date.now();
    const result = handleAction(g.s, client.sessionId, action, now, Math.random);
    if (!result.ok) {
      const msg: GameErrorMessage = { room, error: result.error };
      client.send(MessageType.gameError, msg);
      return;
    }
    // Strokes arrive often and change nothing anyone else sees: no broadcast for those.
    if ((action as { type: string }).type === "draw") {
      g.sentRev = g.s.rev;
      return;
    }
    this.send(room, now);
  }
}
