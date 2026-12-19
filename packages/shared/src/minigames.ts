import { MYSTERY_CASES, getCase, publicCard, type CaseSuspect, type EvidenceCard } from "./clueCases";
import { defaultConfig } from "./config";

/**
 * Party games played by everyone inside a game room (a map room with `game` set).
 *
 * The server keeps one session per room and runs it through this engine; everything here
 * is pure (time and randomness are passed in), so the rules are unit-tested. Clients only
 * send actions and receive a per-player view: secrets (the host's item list, other players'
 * lies, the next keyword, other drawings before the results) never leave the server early.
 */

/** Games for a whole room (map room `game`). */
export type RoomGameKind = "draw-guess" | "two-truths" | "story-relay" | "would-you-rather";
/** Team games for the people seated at one table (map model `props.game`). */
export type TableGameKind = "connect-clues";
export type MiniGameKind = RoomGameKind | TableGameKind;
export const ROOM_GAME_KINDS: readonly RoomGameKind[] = ["draw-guess", "two-truths", "story-relay", "would-you-rather"];
export const TABLE_GAME_KINDS: readonly TableGameKind[] = ["connect-clues"];
export const MINIGAME_KINDS: readonly MiniGameKind[] = [...ROOM_GAME_KINDS, ...TABLE_GAME_KINDS];
export const isMiniGameKind = (v: unknown): v is MiniGameKind => typeof v === "string" && (MINIGAME_KINDS as readonly string[]).includes(v);
export const isRoomGameKind = (v: unknown): v is RoomGameKind => typeof v === "string" && (ROOM_GAME_KINDS as readonly string[]).includes(v);
export const isTableGameKind = (v: unknown): v is TableGameKind => typeof v === "string" && (TABLE_GAME_KINDS as readonly string[]).includes(v);

export const MINIGAME_INFO: Record<MiniGameKind, { title: string; tagline: string }> = {
  "draw-guess": { title: "I Draw, I Guess", tagline: "Draw fast, then remember what your scribbles were" },
  "two-truths": { title: "Two Truths, One Lie", tagline: "Fool your friends, then catch their lies" },
  "story-relay": { title: "Story Relay", tagline: "Write a story together, one sentence at a time" },
  "would-you-rather": { title: "Would You Rather", tagline: "Pick a side, then tell us why — no wrong answers" },
  "connect-clues": { title: "Connect the Clues", tagline: "Share your evidence and crack the case as a team" },
};

export type Rng = () => number;

export interface Member {
  id: string;
  name: string;
}

/* ------------------------------------------------------------------ */
/* Content                                                             */
/* ------------------------------------------------------------------ */

/** Items the host can draw a random list from (things that are quick to sketch). */
export const DRAW_ITEM_BANK = [
  "cat", "dog", "penguin", "snowman", "umbrella", "bicycle", "banana", "rocket", "guitar", "house",
  "tree", "fish", "car", "pizza", "clock", "glasses", "rabbit", "elephant", "moon", "star",
  "cup", "hat", "shoe", "key", "book", "lamp", "phone", "camera", "candle", "bell",
  "chair", "ladder", "apple", "carrot", "mushroom", "cloud", "rainbow", "kite", "boat", "train",
  "snail", "spider", "bird", "turtle", "octopus", "giraffe", "pig", "duck", "owl", "frog",
  "crown", "sword", "ghost", "robot", "dragon", "castle", "sun", "flower", "cactus", "volcano",
  "gift", "candy cane", "reindeer", "sock", "mitten", "scarf", "sled", "igloo", "snowflake", "fireworks",
  "toothbrush", "scissors", "laptop", "headphones", "balloon", "ice cream", "donut", "hamburger", "egg", "lollipop",
];

/** Ideas for players who don't know what to write (nothing sensitive). */
export const TWO_TRUTHS_PROMPTS = [
  "An unusual hobby",
  "A surprising personal experience",
  "A hidden talent",
  "A childhood dream",
  "An interesting achievement",
  "An unexpected fear",
  "A funny university experience",
];

export type HintCategory = "Object" | "Character" | "Event" | "Location" | "Custom";

export const STORY_HINTS: Record<Exclude<HintCategory, "Custom">, string[]> = {
  Object: ["Banana", "Broken laptop", "Magic umbrella", "USB drive"],
  Character: ["Angry lecturer", "Talking cat", "Alien", "Suspicious penguin"],
  Event: ["Power outage", "Zombie invasion", "Time travel", "Winning RM1 million"],
  Location: ["Secret laboratory", "Abandoned university", "Moon", "Convenience store"],
};

export const STORY_THEMES = ["A very strange exam day", "The snowstorm at Snow Town", "Lost in the city at midnight", "The secret club"];

export type StoryReaction = "funny" | "twist" | "creative";
export const STORY_REACTIONS: Record<StoryReaction, { emoji: string; award: string }> = {
  funny: { emoji: "😂", award: "Funniest sentence" },
  twist: { emoji: "🌀", award: "Best plot twist" },
  creative: { emoji: "💡", award: "Most creative" },
};

/* ------------------------------------------------------------------ */
/* Limits and small helpers                                            */
/* ------------------------------------------------------------------ */

export const TEXT_LIMITS = { item: 40, answer: 40, statement: 140, sentence: 220, theme: 80, opening: 220, hint: 40 } as const;
/** Largest drawing (data URL, characters) accepted for one box. */
export const MAX_DRAWING_CHARS = 48_000;
const MAX_CUSTOM_HINTS = 30;

const cleanText = (v: unknown, max: number): string | null => {
  if (typeof v !== "string") return null;
  const t = v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  return t && t.length <= max ? t : null;
};

const isIndex = (v: unknown, length: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < length;

export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

const pick = <T>(items: readonly T[], rng: Rng): T => items[Math.floor(rng() * items.length)]!;

/** Answer comparison: case, spaces, punctuation, articles and simple plurals don't matter. */
export function normalizeAnswer(text: string): string {
  let t = text.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  t = t.replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  t = t.replace(/^(a|an|the)\s+/, "");
  return t
    .split(" ")
    .map((w) => (w.length > 3 && w.endsWith("es") ? w.slice(0, -2) : w.length > 2 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w))
    .join(" ");
}

export const answersMatch = (given: string, expected: string) => normalizeAnswer(given) !== "" && normalizeAnswer(given) === normalizeAnswer(expected);

/** Valid drawing payload: a PNG/WebP/JPEG data URL of bounded size (shown with <img>, never parsed). */
export const isDrawingData = (v: unknown): v is string =>
  typeof v === "string" && v.length <= MAX_DRAWING_CHARS && /^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$/.test(v);

/* ------------------------------------------------------------------ */
/* Session state (server only)                                         */
/* ------------------------------------------------------------------ */

interface SessionBase {
  hostId: string;
  /** Everyone in the room right now, in arrival order. */
  present: string[];
  names: Record<string, string>;
  scores: Record<string, number>;
  /** Bumped on every change; lets clients drop stale views. */
  rev: number;
}

export interface DrawQuestion {
  index: number;
  endsAt: number;
  answers: Record<string, { text: string; correct: boolean }>;
  revealed: boolean;
}

export interface DrawGuessSession extends SessionBase {
  kind: "draw-guess";
  phase: "lobby" | "drawing" | "guessing" | "results";
  items: string[];
  current: number;
  drawEndsAt: number;
  /** Who plays this round (everyone but the host). */
  players: string[];
  drawings: Record<string, (string | null)[]>;
  asked: number[];
  question: DrawQuestion | null;
  /** Item number the host is showing everyone in the results. */
  showcase: number | null;
}

export interface TruthEntry {
  statements: [string, string, string];
  lie: 0 | 1 | 2;
}

export interface TruthRound {
  teller: string;
  /** order[i] = statement index shown at position i. */
  order: number[];
  /** Position voted for (0-2), per voter. */
  votes: Record<string, number>;
  endsAt: number;
  revealed: boolean;
}

export interface TwoTruthsSession extends SessionBase {
  kind: "two-truths";
  phase: "lobby" | "prepare" | "vote" | "reveal" | "final";
  prepareEndsAt: number;
  entries: Record<string, TruthEntry>;
  told: string[];
  round: TruthRound | null;
  roundNo: number;
  correct: Record<string, number>;
  fooled: Record<string, number>;
}

export interface StoryLine {
  by: string;
  name: string;
  text: string;
  keyword: string;
  skipped: boolean;
}

export interface StoryRelaySession extends SessionBase {
  kind: "story-relay";
  phase: "lobby" | "writing" | "final";
  theme: string;
  opening: string;
  customHints: string[];
  turnSeconds: number;
  order: string[];
  turn: number;
  turnEndsAt: number;
  keyword: { text: string; category: HintCategory } | null;
  swapped: boolean;
  lines: StoryLine[];
  /** reactions[line][kind] = voter ids. */
  reactions: Record<number, Partial<Record<StoryReaction, string[]>>>;
}

export type MiniGameSession = DrawGuessSession | TwoTruthsSession | StoryRelaySession | CluesSession | RatherSession;

export function createSession(kind: MiniGameKind, rng: Rng): MiniGameSession {
  const base: SessionBase = { hostId: "", present: [], names: {}, scores: {}, rev: 0 };
  if (kind === "draw-guess") {
    return {
      ...base,
      kind,
      phase: "lobby",
      items: randomItems(rng),
      current: 0,
      drawEndsAt: 0,
      players: [],
      drawings: {},
      asked: [],
      question: null,
      showcase: null,
    };
  }
  if (kind === "connect-clues") return createClues(base, rng);
  if (kind === "would-you-rather") return createRather(base, rng);
  if (kind === "two-truths") {
    return { ...base, kind, phase: "lobby", prepareEndsAt: 0, entries: {}, told: [], round: null, roundNo: 0, correct: {}, fooled: {} };
  }
  return {
    ...base,
    kind,
    phase: "lobby",
    theme: pick(STORY_THEMES, rng),
    opening: "",
    customHints: [],
    turnSeconds: defaultConfig.minigames.storyRelay.turnSecondsDefault,
    order: [],
    turn: 0,
    turnEndsAt: 0,
    keyword: null,
    swapped: false,
    lines: [],
    reactions: {},
  };
}

export function randomItems(rng: Rng, count = defaultConfig.minigames.drawGuess.items): string[] {
  return shuffle(DRAW_ITEM_BANK, rng).slice(0, count);
}

const isPresent = (s: SessionBase, id: string) => s.present.includes(id);
const addScore = (s: SessionBase, id: string, points: number) => {
  s.scores[id] = (s.scores[id] ?? 0) + points;
};

/**
 * Who is in the room now. Returns true when the session changed. The host role is kept
 * while the host is in the room; when they leave anyone can take it over.
 */
export function syncMembers(s: MiniGameSession, members: Member[], now: number, rng: Rng): boolean {
  const ids = members.map((m) => m.id);
  let changed = ids.length !== s.present.length || ids.some((id, i) => s.present[i] !== id);
  for (const m of members) {
    if (s.names[m.id] !== m.name) {
      s.names[m.id] = m.name;
      changed = true;
    }
  }
  if (!changed) return false;
  s.present = ids;
  if (s.hostId && !isPresent(s, s.hostId)) s.hostId = "";
  // Nobody hosting an idle game: the first one in becomes host.
  if (!s.hostId && s.phase === "lobby" && ids.length) s.hostId = ids[0]!;

  if (s.kind === "draw-guess" && (s.phase === "drawing" || s.phase === "guessing")) {
    // Late arrivals join in (they just have fewer drawings).
    for (const id of ids) if (id !== s.hostId && !s.players.includes(id)) s.players.push(id);
    maybeRevealDraw(s);
  }
  if (s.kind === "two-truths" && s.phase === "vote") maybeRevealTruth(s);
  if (s.kind === "connect-clues") syncClues(s);
  if (s.kind === "would-you-rather") syncRather(s);
  if (s.kind === "story-relay" && s.phase === "writing") {
    for (const id of ids) if (!s.order.includes(id)) s.order.push(id);
    // The writer walked out: skip their turn.
    const writer = s.order[s.turn];
    if (writer && !isPresent(s, writer)) advanceStory(s, now, rng, true);
  }
  s.rev++;
  return true;
}

/** Timers. Returns true when the session changed. */
export function tick(s: MiniGameSession, now: number, rng: Rng): boolean {
  let changed = false;
  if (s.kind === "draw-guess") {
    if (s.phase === "drawing" && now >= s.drawEndsAt) {
      s.phase = "guessing";
      changed = true;
    }
    if (s.phase === "guessing" && s.question && !s.question.revealed && now >= s.question.endsAt) {
      revealDraw(s);
      changed = true;
    }
  } else if (s.kind === "two-truths") {
    if (s.phase === "prepare" && now >= s.prepareEndsAt) {
      startNextTeller(s, now, rng);
      changed = true;
    } else if (s.phase === "vote" && s.round && now >= s.round.endsAt) {
      revealTruth(s);
      changed = true;
    }
  } else if (s.kind === "would-you-rather") {
    if (s.phase === "vote" && now >= s.voteEndsAt) {
      s.phase = "results";
      changed = true;
    }
  } else if (s.kind === "connect-clues") {
    if (s.phase === "investigate" && now >= s.endsAt) {
      s.phase = "conclude";
      s.endsAt = now + defaultConfig.minigames.connectClues.concludeSeconds * 1000;
      changed = true;
    } else if (s.phase === "conclude" && now >= s.endsAt) {
      revealClues(s);
      changed = true;
    }
  } else if (s.phase === "writing" && now >= s.turnEndsAt) {
    advanceStory(s, now, rng, true);
    changed = true;
  }
  if (changed) s.rev++;
  return changed;
}

/** When the next timer of this session fires (ms timestamp), or null. */
export function nextDeadline(s: MiniGameSession): number | null {
  if (s.kind === "draw-guess") {
    if (s.phase === "drawing") return s.drawEndsAt;
    if (s.phase === "guessing" && s.question && !s.question.revealed) return s.question.endsAt;
    return null;
  }
  if (s.kind === "two-truths") {
    if (s.phase === "prepare") return s.prepareEndsAt;
    if (s.phase === "vote" && s.round) return s.round.endsAt;
    return null;
  }
  if (s.kind === "connect-clues") return s.phase === "investigate" || s.phase === "conclude" ? s.endsAt : null;
  if (s.kind === "would-you-rather") return s.phase === "vote" ? s.voteEndsAt : null;
  return s.phase === "writing" ? s.turnEndsAt : null;
}

/* ------------------------------------------------------------------ */
/* Actions                                                             */
/* ------------------------------------------------------------------ */

export type ActionResult = { ok: true } | { ok: false; error: string };
const OK: ActionResult = { ok: true };
const fail = (error: string): ActionResult => ({ ok: false, error });

/**
 * One action from player `from` (validated here: `action` comes straight off the network).
 * Mutates the session; on success the caller re-sends everyone's view.
 */
export function handleAction(s: MiniGameSession, from: string, action: unknown, now: number, rng: Rng): ActionResult {
  if (!isPresent(s, from)) return fail("You are not in this room");
  if (typeof action !== "object" || action === null || typeof (action as { type?: unknown }).type !== "string") return fail("Bad action");
  const a = action as Record<string, unknown> & { type: string };
  const isHost = s.hostId === from;

  // Common actions.
  if (a.type === "claimHost") {
    if (s.hostId && s.hostId !== from) return fail("Someone is already hosting");
    if (s.kind === "draw-guess" && s.players.includes(from) && s.phase !== "lobby" && s.phase !== "results") {
      return fail("You are drawing in this round, so you can't see the list");
    }
    s.hostId = from;
    return done(s);
  }
  if (a.type === "releaseHost") {
    if (!isHost) return fail("Only the host can do that");
    s.hostId = "";
    return done(s);
  }
  if (a.type === "reset") {
    if (!isHost) return fail("Only the host can do that");
    // A new case each time at a table (and the same investigation time).
    const fresh = s.kind === "connect-clues" ? Object.assign(createClues({ ...s, rev: 0 }, rng, s.caseId), { minutes: s.minutes, chat: s.chat }) : createSession(s.kind, rng);
    const keep = { hostId: s.hostId, present: s.present, names: s.names, rev: s.rev };
    // Keep the host's prepared content when restarting.
    if (s.kind === "would-you-rather" && fresh.kind === "would-you-rather") fresh.questions = s.questions;
    if (s.kind === "story-relay" && fresh.kind === "story-relay") Object.assign(fresh, { theme: s.theme, opening: s.opening, customHints: s.customHints, turnSeconds: s.turnSeconds });
    for (const k of Object.keys(s)) delete (s as unknown as Record<string, unknown>)[k];
    Object.assign(s, fresh, keep);
    return done(s);
  }

  const r =
    s.kind === "draw-guess"
      ? drawAction(s, from, isHost, a, now, rng)
      : s.kind === "two-truths"
        ? truthAction(s, from, isHost, a, now, rng)
        : s.kind === "connect-clues"
          ? cluesAction(s, from, isHost, a, now, rng)
          : s.kind === "would-you-rather"
            ? ratherAction(s, from, isHost, a, now, rng)
            : storyAction(s, from, isHost, a, now, rng);
  return r.ok ? done(s) : r;
}

function done(s: SessionBase): ActionResult {
  s.rev++;
  return OK;
}

/* ----- I Draw, I Guess ----- */

function drawAction(s: DrawGuessSession, from: string, isHost: boolean, a: Record<string, unknown>, now: number, rng: Rng): ActionResult {
  const cfg = defaultConfig.minigames.drawGuess;
  const hostOnly = () => (isHost ? null : fail("Only the host can do that"));
  switch (a.type) {
    case "randomItems": {
      if (hostOnly()) return hostOnly()!;
      if (s.phase !== "lobby") return fail("The game has started");
      s.items = randomItems(rng);
      return OK;
    }
    case "setItems": {
      if (hostOnly()) return hostOnly()!;
      if (s.phase !== "lobby") return fail("The game has started");
      if (!Array.isArray(a.items) || a.items.length !== cfg.items) return fail(`The list needs exactly ${cfg.items} items`);
      const items = a.items.map((v) => cleanText(v, TEXT_LIMITS.item));
      if (items.some((v) => !v)) return fail(`Every item needs a name (up to ${TEXT_LIMITS.item} letters)`);
      s.items = items as string[];
      return OK;
    }
    case "start": {
      if (hostOnly()) return hostOnly()!;
      if (s.phase !== "lobby") return fail("The game has started");
      s.players = s.present.filter((id) => id !== s.hostId);
      if (!s.players.length) return fail("Wait for at least one player");
      s.phase = "drawing";
      s.current = 0;
      s.drawEndsAt = now + cfg.drawSeconds * 1000;
      s.drawings = {};
      s.asked = [];
      s.question = null;
      s.showcase = null;
      for (const id of s.players) s.scores[id] = 0;
      return OK;
    }
    case "next": {
      if (hostOnly()) return hostOnly()!;
      if (s.phase !== "drawing") return fail("Not drawing now");
      if (s.current >= s.items.length - 1) return fail("That was the last item");
      s.current++;
      return OK;
    }
    case "endDrawing": {
      if (hostOnly()) return hostOnly()!;
      if (s.phase !== "drawing") return fail("Not drawing now");
      s.phase = "guessing";
      return OK;
    }
    case "draw": {
      if (s.phase !== "drawing") return fail("Drawing time is over");
      if (!s.players.includes(from)) return fail("You are not drawing in this round");
      if (!isIndex(a.index, s.items.length) || a.index > s.current) return fail("That box isn't open yet");
      if (a.image !== null && !isDrawingData(a.image)) return fail("Drawing too large");
      const mine = (s.drawings[from] ??= Array.from({ length: s.items.length }, () => null));
      mine[a.index] = a.image as string | null;
      return OK;
    }
    case "ask": {
      if (hostOnly()) return hostOnly()!;
      if (s.phase !== "guessing") return fail("Not in the guessing phase");
      if (s.question && !s.question.revealed) return fail("Reveal the current answer first");
      const left = s.items.map((_, i) => i).filter((i) => !s.asked.includes(i));
      if (!left.length) return fail("Every number has been asked");
      const index = isIndex(a.index, s.items.length) && left.includes(a.index) ? a.index : pick(left, rng);
      s.asked.push(index);
      s.question = { index, endsAt: now + cfg.answerSeconds * 1000, answers: {}, revealed: false };
      return OK;
    }
    case "answer": {
      const q = s.question;
      if (s.phase !== "guessing" || !q || q.revealed) return fail("No question open");
      if (!s.players.includes(from)) return fail("Only players answer");
      if (q.answers[from]) return fail("You already answered");
      const text = cleanText(a.text, TEXT_LIMITS.answer);
      if (!text) return fail("Type an answer");
      q.answers[from] = { text, correct: false };
      maybeRevealDraw(s);
      return OK;
    }
    case "reveal": {
      if (hostOnly()) return hostOnly()!;
      if (!s.question || s.question.revealed) return fail("No question open");
      revealDraw(s);
      return OK;
    }
    case "results": {
      if (hostOnly()) return hostOnly()!;
      if (s.phase !== "guessing") return fail("Not in the guessing phase");
      if (s.question && !s.question.revealed) revealDraw(s);
      s.phase = "results";
      s.showcase = s.asked[0] ?? 0;
      return OK;
    }
    case "showcase": {
      if (hostOnly()) return hostOnly()!;
      if (s.phase !== "results") return fail("Showcase comes after the guessing");
      if (!isIndex(a.index, s.items.length)) return fail("Pick a number");
      s.showcase = a.index;
      return OK;
    }
    default:
      return fail("Unknown action");
  }
}

function maybeRevealDraw(s: DrawGuessSession) {
  const q = s.question;
  if (!q || q.revealed) return;
  const waiting = s.players.filter((id) => isPresent(s, id) && !q.answers[id]);
  if (!waiting.length) revealDraw(s);
}

function revealDraw(s: DrawGuessSession) {
  const q = s.question;
  if (!q || q.revealed) return;
  q.revealed = true;
  const expected = s.items[q.index] ?? "";
  for (const [id, ans] of Object.entries(q.answers)) {
    ans.correct = answersMatch(ans.text, expected);
    if (ans.correct) addScore(s, id, 1);
  }
}

/* ----- Two Truths, One Lie ----- */

function truthAction(s: TwoTruthsSession, from: string, isHost: boolean, a: Record<string, unknown>, now: number, rng: Rng): ActionResult {
  const cfg = defaultConfig.minigames.twoTruths;
  const hostOnly = () => (isHost ? null : fail("Only the host can do that"));
  switch (a.type) {
    case "start": {
      if (hostOnly()) return hostOnly()!;
      if (s.phase !== "lobby") return fail("The game has started");
      if (s.present.length < 2) return fail("You need at least 2 people");
      const fresh: Partial<TwoTruthsSession> = { phase: "prepare", prepareEndsAt: now + cfg.prepareSeconds * 1000, entries: {}, told: [], round: null, roundNo: 0, correct: {}, fooled: {}, scores: {} };
      Object.assign(s, fresh);
      return OK;
    }
    case "submit": {
      if (s.phase !== "prepare") return fail("Writing time is over");
      if (!Array.isArray(a.statements) || a.statements.length !== 3) return fail("Write three statements");
      const st = a.statements.map((v) => cleanText(v, TEXT_LIMITS.statement));
      if (st.some((v) => !v)) return fail(`Each statement needs some text (up to ${TEXT_LIMITS.statement} letters)`);
      if (!isIndex(a.lie, 3)) return fail("Mark which one is the lie");
      s.entries[from] = { statements: st as [string, string, string], lie: a.lie as 0 | 1 | 2 };
      // Everyone is ready: no need to wait for the timer.
      if (s.present.every((id) => s.entries[id])) startNextTeller(s, now, rng);
      return OK;
    }
    case "beginVoting": {
      if (hostOnly()) return hostOnly()!;
      if (s.phase !== "prepare") return fail("Not preparing now");
      startNextTeller(s, now, rng);
      return OK;
    }
    case "vote": {
      const r = s.round;
      if (s.phase !== "vote" || !r) return fail("No vote open");
      if (from === r.teller) return fail("You can't vote on your own statements");
      if (r.votes[from] !== undefined) return fail("You already voted");
      if (!isIndex(a.choice, 3)) return fail("Pick a statement");
      r.votes[from] = a.choice;
      maybeRevealTruth(s);
      return OK;
    }
    case "reveal": {
      if (hostOnly()) return hostOnly()!;
      if (s.phase !== "vote") return fail("No vote open");
      revealTruth(s);
      return OK;
    }
    case "next": {
      if (hostOnly()) return hostOnly()!;
      if (s.phase !== "reveal") return fail("Reveal the lie first");
      startNextTeller(s, now, rng);
      return OK;
    }
    case "finish": {
      if (hostOnly()) return hostOnly()!;
      if (s.phase === "lobby" || s.phase === "final") return fail("Nothing to finish");
      if (s.phase === "vote") revealTruth(s);
      s.phase = "final";
      s.round = null;
      return OK;
    }
    default:
      return fail("Unknown action");
  }
}

function startNextTeller(s: TwoTruthsSession, now: number, rng: Rng) {
  const waiting = s.present.filter((id) => s.entries[id] && !s.told.includes(id));
  if (!waiting.length) {
    s.phase = "final";
    s.round = null;
    return;
  }
  const teller = pick(waiting, rng);
  s.told.push(teller);
  s.roundNo++;
  s.phase = "vote";
  s.round = { teller, order: shuffle([0, 1, 2], rng), votes: {}, endsAt: now + defaultConfig.minigames.twoTruths.voteSeconds * 1000, revealed: false };
}

function maybeRevealTruth(s: TwoTruthsSession) {
  const r = s.round;
  if (s.phase !== "vote" || !r) return;
  const voters = s.present.filter((id) => id !== r.teller);
  if (voters.every((id) => r.votes[id] !== undefined)) revealTruth(s);
}

function revealTruth(s: TwoTruthsSession) {
  const r = s.round;
  if (!r || r.revealed) return;
  const cfg = defaultConfig.minigames.twoTruths;
  r.revealed = true;
  s.phase = "reveal";
  const entry = s.entries[r.teller]!;
  const liePos = r.order.indexOf(entry.lie);
  let fooled = 0;
  for (const [voter, pos] of Object.entries(r.votes)) {
    if (pos === liePos) {
      addScore(s, voter, cfg.pointsCorrect);
      s.correct[voter] = (s.correct[voter] ?? 0) + 1;
    } else fooled++;
  }
  addScore(s, r.teller, fooled * cfg.pointsPerFooled);
  s.fooled[r.teller] = (s.fooled[r.teller] ?? 0) + fooled;
}

/* ----- Story Relay ----- */

function storyAction(s: StoryRelaySession, from: string, isHost: boolean, a: Record<string, unknown>, now: number, rng: Rng): ActionResult {
  const cfg = defaultConfig.minigames.storyRelay;
  const hostOnly = () => (isHost ? null : fail("Only the host can do that"));
  switch (a.type) {
    case "setup": {
      if (hostOnly()) return hostOnly()!;
      if (s.phase !== "lobby") return fail("The story has started");
      if (a.theme !== undefined) {
        const t = cleanText(a.theme, TEXT_LIMITS.theme);
        if (!t) return fail("Give the story a theme");
        s.theme = t;
      }
      if (a.opening !== undefined) {
        const o = a.opening === "" ? "" : cleanText(a.opening, TEXT_LIMITS.opening);
        if (o === null) return fail(`The opening sentence can be up to ${TEXT_LIMITS.opening} letters`);
        s.opening = o;
      }
      if (a.hints !== undefined) {
        if (!Array.isArray(a.hints) || a.hints.length > MAX_CUSTOM_HINTS) return fail(`Up to ${MAX_CUSTOM_HINTS} custom hints`);
        const hints = a.hints.map((h) => cleanText(h, TEXT_LIMITS.hint)).filter((h): h is string => !!h);
        s.customHints = [...new Set(hints)];
      }
      if (a.turnSeconds !== undefined) {
        if (!Number.isInteger(a.turnSeconds) || (a.turnSeconds as number) < cfg.turnSecondsMin || (a.turnSeconds as number) > cfg.turnSecondsMax) {
          return fail(`Turns are ${cfg.turnSecondsMin}-${cfg.turnSecondsMax} seconds`);
        }
        s.turnSeconds = a.turnSeconds as number;
      }
      return OK;
    }
    case "start": {
      if (hostOnly()) return hostOnly()!;
      if (s.phase !== "lobby") return fail("The story has started");
      if (!s.opening) return fail("Write the opening sentence first");
      if (!s.present.length) return fail("Nobody is here");
      s.order = shuffle(s.present, rng);
      s.lines = [];
      s.reactions = {};
      s.turn = -1;
      s.phase = "writing";
      advanceStory(s, now, rng, false);
      return OK;
    }
    case "swapHint": {
      if (s.phase !== "writing" || s.order[s.turn] !== from) return fail("It's not your turn");
      if (s.swapped) return fail("You already swapped your hint");
      s.keyword = randomHint(s, rng, s.keyword?.text);
      s.swapped = true;
      return OK;
    }
    case "write": {
      if (s.phase !== "writing" || s.order[s.turn] !== from) return fail("It's not your turn");
      const text = cleanText(a.text, TEXT_LIMITS.sentence);
      if (!text) return fail("Write a sentence first");
      s.lines.push({ by: from, name: s.names[from] ?? "", text, keyword: s.keyword?.text ?? "", skipped: false });
      advanceStory(s, now, rng, false);
      return OK;
    }
    case "end": {
      if (hostOnly()) return hostOnly()!;
      if (s.phase !== "writing") return fail("The story isn't running");
      finishStory(s);
      return OK;
    }
    case "react": {
      if (s.phase !== "final") return fail("Reactions open when the story is finished");
      if (!isIndex(a.line, s.lines.length) || s.lines[a.line]!.skipped) return fail("Pick a sentence");
      const kind = a.kind as StoryReaction;
      if (!(kind in STORY_REACTIONS)) return fail("Unknown reaction");
      if (s.lines[a.line]!.by === from) return fail("React to other people's sentences");
      const per = (s.reactions[a.line] ??= {});
      const voters = (per[kind] ??= []);
      const i = voters.indexOf(from);
      if (i >= 0) voters.splice(i, 1);
      else voters.push(from);
      return OK;
    }
    default:
      return fail("Unknown action");
  }
}

function randomHint(s: StoryRelaySession, rng: Rng, avoid?: string): { text: string; category: HintCategory } {
  const all: { text: string; category: HintCategory }[] = [
    ...Object.entries(STORY_HINTS).flatMap(([category, list]) => list.map((text) => ({ text, category: category as HintCategory }))),
    ...s.customHints.map((text) => ({ text, category: "Custom" as const })),
  ];
  // Avoid repeating the hint being swapped and the ones already used, while there are others.
  const used = new Set([avoid, ...s.lines.map((l) => l.keyword)]);
  const fresh = all.filter((h) => !used.has(h.text));
  return pick(fresh.length ? fresh : all, rng);
}

/** Move to the next writer (skipping the current one when `skipped`); ends the story after the last. */
function advanceStory(s: StoryRelaySession, now: number, rng: Rng, skipped: boolean) {
  if (skipped && s.turn >= 0) {
    const id = s.order[s.turn]!;
    s.lines.push({ by: id, name: s.names[id] ?? "", text: "", keyword: s.keyword?.text ?? "", skipped: true });
  }
  // Next writer still in the room.
  let next = s.turn + 1;
  while (next < s.order.length && !isPresent(s, s.order[next]!)) next++;
  if (next >= s.order.length) {
    finishStory(s);
    return;
  }
  s.turn = next;
  s.keyword = randomHint(s, rng);
  s.swapped = false;
  s.turnEndsAt = now + s.turnSeconds * 1000;
}

function finishStory(s: StoryRelaySession) {
  s.phase = "final";
  s.keyword = null;
  s.turnEndsAt = 0;
}

/* ------------------------------------------------------------------ */
/* Views (what one player may see)                                     */
/* ------------------------------------------------------------------ */

export interface ViewPlayer {
  id: string;
  name: string;
  score: number;
  here: boolean;
}

interface ViewBase {
  kind: MiniGameKind;
  rev: number;
  you: string;
  hostId: string;
  hostName: string;
  isHost: boolean;
  players: ViewPlayer[];
}

export interface DrawGuessView extends ViewBase {
  kind: "draw-guess";
  phase: DrawGuessSession["phase"];
  itemCount: number;
  /** Only the host sees the list. */
  items: string[] | null;
  current: number;
  drawEndsInMs: number;
  playing: boolean;
  askedCount: number;
  question: {
    index: number;
    endsInMs: number;
    revealed: boolean;
    answeredCount: number;
    total: number;
    myAnswer: { text: string; correct: boolean | null } | null;
    /** After the reveal. */
    item: string | null;
    answers: { id: string; name: string; text: string; correct: boolean }[] | null;
  } | null;
  showcase: number | null;
  /** Item names in the results (everyone sees them then). */
  revealedItems: string[] | null;
}

export interface TwoTruthsView extends ViewBase {
  kind: "two-truths";
  phase: TwoTruthsSession["phase"];
  prepareEndsInMs: number;
  submitted: string[];
  mine: TruthEntry | null;
  roundNo: number;
  totalRounds: number;
  round: {
    teller: string;
    tellerName: string;
    statements: string[];
    endsInMs: number;
    votedCount: number;
    voterCount: number;
    myVote: number | null;
    revealed: boolean;
    liePosition: number | null;
    votesByPosition: { id: string; name: string }[][] | null;
  } | null;
  awards: { title: string; name: string; detail: string }[] | null;
}

export interface StoryRelayView extends ViewBase {
  kind: "story-relay";
  phase: StoryRelaySession["phase"];
  theme: string;
  opening: string;
  customHints: string[] | null;
  turnSeconds: number;
  order: { id: string; name: string }[];
  turn: number;
  turnEndsInMs: number;
  isLast: boolean;
  myKeyword: { text: string; category: HintCategory } | null;
  canSwap: boolean;
  lines: (StoryLine & { reactions: Record<StoryReaction, number>; mine: StoryReaction[] })[];
  awards: { title: string; name: string; text: string }[] | null;
}

export type MiniGameView = DrawGuessView | TwoTruthsView | StoryRelayView | CluesView | RatherView;

const remaining = (endsAt: number, now: number) => Math.max(0, endsAt - now);

function baseView(s: MiniGameSession, you: string): ViewBase {
  const ids = [...new Set([...s.present, ...Object.keys(s.scores)])];
  return {
    kind: s.kind,
    rev: s.rev,
    you,
    hostId: s.hostId,
    hostName: s.hostId ? (s.names[s.hostId] ?? "") : "",
    isHost: s.hostId === you,
    players: ids
      .map((id) => ({ id, name: s.names[id] ?? "?", score: s.scores[id] ?? 0, here: s.present.includes(id) }))
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name)),
  };
}

export function viewFor(s: MiniGameSession, you: string, now: number): MiniGameView {
  const base = baseView(s, you);
  if (s.kind === "connect-clues") return cluesView(s, base, you, now);
  if (s.kind === "would-you-rather") return ratherView(s, base, you, now);
  if (s.kind === "draw-guess") {
    const q = s.question;
    const isHost = base.isHost;
    const results = s.phase === "results";
    return {
      ...base,
      kind: "draw-guess",
      phase: s.phase,
      itemCount: s.items.length,
      items: isHost ? [...s.items] : null,
      current: s.current,
      drawEndsInMs: s.phase === "drawing" ? remaining(s.drawEndsAt, now) : 0,
      playing: s.players.includes(you),
      askedCount: s.asked.length,
      question: q
        ? {
            index: q.index,
            endsInMs: q.revealed ? 0 : remaining(q.endsAt, now),
            revealed: q.revealed,
            answeredCount: Object.keys(q.answers).length,
            total: s.players.filter((id) => isPresent(s, id)).length,
            myAnswer: q.answers[you] ? { text: q.answers[you]!.text, correct: q.revealed ? q.answers[you]!.correct : null } : null,
            item: q.revealed ? (s.items[q.index] ?? "") : null,
            answers: q.revealed ? Object.entries(q.answers).map(([id, a]) => ({ id, name: s.names[id] ?? "?", text: a.text, correct: a.correct })) : null,
          }
        : null,
      showcase: results ? s.showcase : null,
      revealedItems: results ? [...s.items] : null,
    };
  }
  if (s.kind === "two-truths") {
    const r = s.round;
    const entry = r ? s.entries[r.teller] : undefined;
    const final = s.phase === "final";
    let awards: TwoTruthsView["awards"] = null;
    if (final) {
      awards = [];
      const best = (rec: Record<string, number>) => Object.entries(rec).sort((a, b) => b[1] - a[1])[0];
      const teller = best(s.fooled);
      if (teller && teller[1] > 0) awards.push({ title: "Best Storyteller", name: s.names[teller[0]] ?? "?", detail: `fooled ${teller[1]} ${teller[1] === 1 ? "person" : "people"}` });
      const detective = best(s.correct);
      if (detective && detective[1] > 0) awards.push({ title: "Best Detective", name: s.names[detective[0]] ?? "?", detail: `spotted ${detective[1]} ${detective[1] === 1 ? "lie" : "lies"}` });
    }
    return {
      ...base,
      kind: "two-truths",
      phase: s.phase,
      prepareEndsInMs: s.phase === "prepare" ? remaining(s.prepareEndsAt, now) : 0,
      submitted: Object.keys(s.entries),
      mine: s.entries[you] ?? null,
      roundNo: s.roundNo,
      totalRounds: Object.keys(s.entries).length,
      round:
        r && entry
          ? {
              teller: r.teller,
              tellerName: s.names[r.teller] ?? "?",
              statements: r.order.map((i) => entry.statements[i]!),
              endsInMs: r.revealed ? 0 : remaining(r.endsAt, now),
              votedCount: Object.keys(r.votes).length,
              voterCount: s.present.filter((id) => id !== r.teller).length,
              myVote: r.votes[you] ?? null,
              revealed: r.revealed,
              liePosition: r.revealed ? r.order.indexOf(entry.lie) : null,
              votesByPosition: r.revealed
                ? [0, 1, 2].map((pos) =>
                    Object.entries(r.votes)
                      .filter(([, p]) => p === pos)
                      .map(([id]) => ({ id, name: s.names[id] ?? "?" })),
                  )
                : null,
            }
          : null,
      awards,
    };
  }
  const writer = s.order[s.turn];
  const final = s.phase === "final";
  let awards: StoryRelayView["awards"] = null;
  if (final) {
    awards = [];
    for (const kind of Object.keys(STORY_REACTIONS) as StoryReaction[]) {
      let bestLine = -1;
      let bestCount = 0;
      s.lines.forEach((_, i) => {
        const n = s.reactions[i]?.[kind]?.length ?? 0;
        if (n > bestCount) {
          bestCount = n;
          bestLine = i;
        }
      });
      if (bestLine >= 0) awards.push({ title: STORY_REACTIONS[kind].award, name: s.lines[bestLine]!.name, text: s.lines[bestLine]!.text });
    }
  }
  return {
    ...base,
    kind: "story-relay",
    phase: s.phase,
    theme: s.theme,
    opening: s.opening,
    customHints: base.isHost ? [...s.customHints] : null,
    turnSeconds: s.turnSeconds,
    order: s.order.map((id) => ({ id, name: s.names[id] ?? "?" })),
    turn: s.turn,
    turnEndsInMs: s.phase === "writing" ? remaining(s.turnEndsAt, now) : 0,
    isLast: s.phase === "writing" && !s.order.slice(s.turn + 1).some((id) => isPresent(s, id)),
    myKeyword: s.phase === "writing" && writer === you ? s.keyword : null,
    canSwap: s.phase === "writing" && writer === you && !s.swapped,
    lines: s.lines.map((l, i) => {
      const per = s.reactions[i] ?? {};
      return {
        ...l,
        reactions: { funny: per.funny?.length ?? 0, twist: per.twist?.length ?? 0, creative: per.creative?.length ?? 0 },
        mine: (Object.keys(per) as StoryReaction[]).filter((k) => per[k]?.includes(you)),
      };
    }),
    awards,
  };
}

/**
 * Drawings one player may see: their own (to redraw the sketchbook after a reload) and, in the
 * results, everyone's drawing of one item number.
 */
export function drawingsFor(s: MiniGameSession, you: string, index: number | null): { mine: (string | null)[]; item: { index: number; drawings: { id: string; name: string; image: string | null }[] } | null } | null {
  if (s.kind !== "draw-guess") return null;
  const mine = s.drawings[you] ?? [];
  const item =
    s.phase === "results" && index !== null && isIndex(index, s.items.length)
      ? { index, drawings: s.players.map((id) => ({ id, name: s.names[id] ?? "?", image: s.drawings[id]?.[index] ?? null })) }
      : null;
  return { mine, item };
}

/* ------------------------------------------------------------------ */
/* Messages                                                            */
/* ------------------------------------------------------------------ */

/** Client → server. */
export interface GameActionMessage {
  room: string;
  action: { type: string; [key: string]: unknown };
}

/** Server → client: your view of the game in the room you're in (null = left the game room). */
export interface GameStateMessage {
  room: string;
  view: MiniGameView | null;
}

/** Server → client: drawings (see drawingsFor). */
export interface GameDrawingsMessage {
  room: string;
  mine: (string | null)[];
  item: { index: number; drawings: { id: string; name: string; image: string | null }[] } | null;
}

/** Server → client: an action was refused. */
export interface GameErrorMessage {
  room: string;
  error: string;
}

/* ------------------------------------------------------------------ */
/* Connect the Clues (team game at a Game House table)                 */
/* ------------------------------------------------------------------ */

export const CLUE_LIMITS = { note: 120, chat: 200, notes: 30, chatLines: 80, links: 40, draftEvidence: 10 } as const;

export interface BoardCard {
  by: string;
  /** Position on the board, 0..1 (left → right, top → bottom). */
  x: number;
  y: number;
  suspicious: boolean;
  /** Put on the board automatically because its holder left the table. */
  dropped: boolean;
}
export interface BoardNote {
  id: number;
  text: string;
  by: string;
  x: number;
  y: number;
}
export interface CluesDraft {
  suspect: string | null;
  motive: string | null;
  /** Supporting evidence (cards on the board). */
  evidence: string[];
}
export interface CluesResult {
  suspect: boolean;
  motive: boolean;
  keyFound: number;
  keyTotal: number;
  wrong: number;
  hintsUsed: number;
  points: { suspect: number; motive: number; evidence: number; hints: number; total: number };
}
export type SuspectMark = "cleared" | "suspect";

export interface CluesSession extends SessionBase {
  kind: "connect-clues";
  phase: "lobby" | "investigate" | "conclude" | "reveal";
  caseId: string;
  minutes: number;
  endsAt: number;
  /** Everyone dealt cards at the start. */
  team: string[];
  /** Private cards still held (not on the board). */
  hands: Record<string, string[]>;
  board: Record<string, BoardCard>;
  links: { a: string; b: string; by: string }[];
  notes: BoardNote[];
  nextNote: number;
  suspects: Record<string, SuspectMark>;
  hintsUsed: number;
  chat: { by: string; text: string }[];
  draft: CluesDraft;
  /** Who agrees with the current draft (cleared when it changes). */
  agree: string[];
  result: CluesResult | null;
}

function createClues(base: SessionBase, rng: Rng, avoid?: string): CluesSession {
  const options = MYSTERY_CASES.filter((c) => c.id !== avoid);
  return {
    ...base,
    kind: "connect-clues",
    phase: "lobby",
    caseId: pick(options.length ? options : MYSTERY_CASES, rng).id,
    minutes: defaultConfig.minigames.connectClues.minutesDefault,
    endsAt: 0,
    team: [],
    hands: {},
    board: {},
    links: [],
    notes: [],
    nextNote: 1,
    suspects: {},
    hintsUsed: 0,
    chat: [],
    draft: { suspect: null, motive: null, evidence: [] },
    agree: [],
    result: null,
  };
}

const clamp01 = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback);

/** A free-ish spot for a new card: fills the board in rows, left to right. */
function boardSlot(s: CluesSession): { x: number; y: number } {
  const n = Object.keys(s.board).length;
  return { x: 0.13 + (n % 5) * 0.185, y: 0.22 + (Math.floor(n / 5) % 2) * 0.38 };
}

function putOnBoard(s: CluesSession, card: string, by: string, dropped: boolean, at?: { x: unknown; y: unknown }) {
  const slot = boardSlot(s);
  s.board[card] = { by, x: clamp01(at?.x, slot.x), y: clamp01(at?.y, slot.y), suspicious: false, dropped };
}

/** Members who walked away mid-game leave their cards on the board for the team. */
function syncClues(s: CluesSession) {
  if (s.phase !== "investigate" && s.phase !== "conclude") return;
  for (const id of s.team) {
    if (isPresent(s, id)) continue;
    const hand = s.hands[id] ?? [];
    for (const card of hand) putOnBoard(s, card, id, true);
    s.hands[id] = [];
  }
  s.agree = s.agree.filter((id) => isPresent(s, id));
  maybeAgreed(s);
}

function maybeAgreed(s: CluesSession) {
  if (s.phase !== "conclude" || !s.draft.suspect || !s.draft.motive) return;
  if (s.present.length && s.present.every((id) => s.agree.includes(id))) revealClues(s);
}

function revealClues(s: CluesSession) {
  const c = getCase(s.caseId)!;
  const pts = defaultConfig.minigames.connectClues.points;
  const keys = new Set(c.evidence.filter((e) => e.key).map((e) => e.id));
  const suspect = s.draft.suspect === c.solution.suspect;
  const motive = s.draft.motive === c.solution.motive;
  const keyFound = s.draft.evidence.filter((id) => keys.has(id)).length;
  const wrong = s.draft.evidence.length - keyFound;
  const p = {
    suspect: suspect ? pts.suspect : 0,
    motive: motive ? pts.motive : 0,
    evidence: Math.max(0, keyFound * pts.perKeyEvidence - wrong * pts.perWrongEvidence),
    hints: s.hintsUsed * pts.perHint,
    total: 0,
  };
  p.total = Math.max(0, p.suspect + p.motive + p.evidence - p.hints);
  s.result = { suspect, motive, keyFound, keyTotal: keys.size, wrong, hintsUsed: s.hintsUsed, points: p };
  for (const id of new Set([...s.team, ...s.present])) addScore(s, id, p.total);
  s.phase = "reveal";
}

function cluesAction(s: CluesSession, from: string, isHost: boolean, a: Record<string, unknown>, now: number, rng: Rng): ActionResult {
  const cfg = defaultConfig.minigames.connectClues;
  const hostOnly = () => (isHost ? null : fail("Only the host can do that"));
  const playing = s.phase === "investigate" || s.phase === "conclude";
  const c = getCase(s.caseId)!;
  const onBoard = (id: unknown): id is string => typeof id === "string" && id in s.board;
  const draftChanged = () => {
    s.agree = [];
  };
  switch (a.type) {
    case "setup": {
      const no = hostOnly();
      if (no) return no;
      if (s.phase !== "lobby") return fail("The case has already started");
      if (a.caseId !== undefined) {
        if (typeof a.caseId !== "string" || !getCase(a.caseId)) return fail("Unknown case");
        s.caseId = a.caseId;
      }
      if (a.minutes !== undefined) {
        if (!Number.isInteger(a.minutes)) return fail("Bad time");
        s.minutes = Math.min(cfg.minutesMax, Math.max(cfg.minutesMin, a.minutes as number));
      }
      return OK;
    }
    case "start": {
      const no = hostOnly();
      if (no) return no;
      if (s.phase !== "lobby") return fail("The case has already started");
      if (s.present.length < cfg.minPlayers) return fail(`You need at least ${cfg.minPlayers} detectives at the table`);
      const team = shuffle(s.present, rng);
      // Key cards first, round-robin, so every detective holds at least one that matters.
      const deck = [...shuffle(c.evidence.filter((e) => e.key), rng), ...shuffle(c.evidence.filter((e) => !e.key), rng)];
      const hands: Record<string, string[]> = Object.fromEntries(team.map((id) => [id, []]));
      deck.forEach((e, i) => hands[team[i % team.length]!]!.push(e.id));
      const fresh: Partial<CluesSession> = {
        phase: "investigate",
        endsAt: now + s.minutes * 60_000,
        team,
        hands,
        board: {},
        links: [],
        notes: [],
        suspects: {},
        hintsUsed: 0,
        draft: { suspect: null, motive: null, evidence: [] },
        agree: [],
        result: null,
      };
      Object.assign(s, fresh);
      return OK;
    }
    case "publish": {
      if (!playing) return fail("Not now");
      const hand = s.hands[from] ?? [];
      const card = a.card;
      if (typeof card !== "string" || !hand.includes(card)) return fail("That card isn't in your hand");
      s.hands[from] = hand.filter((id) => id !== card);
      putOnBoard(s, card, from, false, { x: a.x, y: a.y });
      return OK;
    }
    case "move": {
      if (!playing) return fail("Not now");
      if (onBoard(a.card)) {
        const b = s.board[a.card]!;
        b.x = clamp01(a.x, b.x);
        b.y = clamp01(a.y, b.y);
        return OK;
      }
      const note = s.notes.find((n) => n.id === a.note);
      if (!note) return fail("Nothing to move");
      note.x = clamp01(a.x, note.x);
      note.y = clamp01(a.y, note.y);
      return OK;
    }
    case "mark": {
      if (!playing) return fail("Not now");
      if (!onBoard(a.card)) return fail("Pin the card on the board first");
      s.board[a.card]!.suspicious = !s.board[a.card]!.suspicious;
      return OK;
    }
    case "link": {
      if (!playing) return fail("Not now");
      if (!onBoard(a.a) || !onBoard(a.b) || a.a === a.b) return fail("Connect two cards on the board");
      const i = s.links.findIndex((l) => (l.a === a.a && l.b === a.b) || (l.a === a.b && l.b === a.a));
      if (i >= 0) s.links.splice(i, 1);
      else {
        if (s.links.length >= CLUE_LIMITS.links) return fail("The board is full of strings!");
        s.links.push({ a: a.a, b: a.b as string, by: from });
      }
      return OK;
    }
    case "note": {
      if (!playing) return fail("Not now");
      const text = cleanText(a.text, CLUE_LIMITS.note);
      if (!text) return fail("Write something first");
      if (s.notes.length >= CLUE_LIMITS.notes) return fail("Too many notes — remove one first");
      s.notes.push({ id: s.nextNote++, text, by: from, x: clamp01(a.x, 0.5), y: clamp01(a.y, 0.85) });
      return OK;
    }
    case "removeNote": {
      const i = s.notes.findIndex((n) => n.id === a.id);
      if (i < 0) return fail("No such note");
      if (s.notes[i]!.by !== from && !isHost) return fail("Only its writer or the host can remove a note");
      s.notes.splice(i, 1);
      return OK;
    }
    case "suspect": {
      if (!playing) return fail("Not now");
      if (typeof a.id !== "string" || !c.suspects.some((p) => p.id === a.id)) return fail("Unknown suspect");
      if (a.status === "cleared" || a.status === "suspect") s.suspects[a.id] = a.status;
      else delete s.suspects[a.id];
      return OK;
    }
    case "hint": {
      if (!playing) return fail("Not now");
      if (s.hintsUsed >= c.hints.length) return fail("No more hints");
      s.hintsUsed++;
      return OK;
    }
    case "chat": {
      const text = cleanText(a.text, CLUE_LIMITS.chat);
      if (!text) return fail("Write something first");
      s.chat.push({ by: from, text });
      if (s.chat.length > CLUE_LIMITS.chatLines) s.chat.splice(0, s.chat.length - CLUE_LIMITS.chatLines);
      return OK;
    }
    case "conclude": {
      const no = hostOnly();
      if (no) return no;
      if (s.phase !== "investigate") return fail("Not now");
      s.phase = "conclude";
      s.endsAt = now + cfg.concludeSeconds * 1000;
      return OK;
    }
    case "draft": {
      if (!playing) return fail("Not now");
      if (a.suspect !== undefined) {
        if (a.suspect !== null && !c.suspects.some((p) => p.id === a.suspect)) return fail("Unknown suspect");
        s.draft.suspect = a.suspect as string | null;
      }
      if (a.motive !== undefined) {
        if (a.motive !== null && !c.motives.some((m) => m.id === a.motive)) return fail("Unknown motive");
        s.draft.motive = a.motive as string | null;
      }
      if (a.evidence !== undefined) {
        if (!Array.isArray(a.evidence) || a.evidence.length > CLUE_LIMITS.draftEvidence || !a.evidence.every(onBoard)) {
          return fail("Supporting evidence must be cards on the board");
        }
        s.draft.evidence = [...new Set(a.evidence as string[])];
      }
      draftChanged();
      return OK;
    }
    case "agree": {
      if (s.phase !== "conclude") return fail("Voting opens when the investigation ends");
      if (!s.draft.suspect || !s.draft.motive) return fail("Pick a suspect and a motive first");
      if (s.agree.includes(from)) s.agree = s.agree.filter((id) => id !== from);
      else s.agree.push(from);
      maybeAgreed(s);
      return OK;
    }
    case "submit": {
      const no = hostOnly();
      if (no) return no;
      if (s.phase !== "conclude") return fail("Not now");
      revealClues(s);
      return OK;
    }
    default:
      return fail("Unknown action");
  }
}

export interface CluesView extends ViewBase {
  kind: "connect-clues";
  phase: CluesSession["phase"];
  cases: { id: string; title: string; icon: string; tagline: string }[];
  caseId: string;
  minutes: number;
  minutesRange: [number, number];
  endsInMs: number;
  case: { title: string; icon: string; intro: string; suspects: CaseSuspect[]; motives: { id: string; text: string }[] };
  /** Detectives dealt in, and how many private cards each still holds. */
  team: { id: string; name: string; cards: number; here: boolean }[];
  hand: EvidenceCard[];
  totalCards: number;
  board: (BoardCard & { card: EvidenceCard; byName: string })[];
  links: { a: string; b: string }[];
  notes: (BoardNote & { byName: string })[];
  suspects: Record<string, SuspectMark>;
  hints: string[];
  hintsLeft: number;
  chat: { by: string; name: string; text: string }[];
  draft: CluesDraft;
  agree: string[];
  reveal: {
    suspect: string;
    motive: string;
    timeline: { time: string; text: string }[];
    evidence: (EvidenceCard & { key: boolean; explain: string; inDraft: boolean })[];
    result: CluesResult;
  } | null;
}

function cluesView(s: CluesSession, base: ViewBase, you: string, now: number): CluesView {
  const c = getCase(s.caseId)!;
  const card = (id: string) => publicCard(c.evidence.find((e) => e.id === id)!);
  const name = (id: string) => s.names[id] ?? "?";
  const playing = s.phase === "investigate" || s.phase === "conclude";
  return {
    ...base,
    kind: "connect-clues",
    phase: s.phase,
    cases: MYSTERY_CASES.map((m) => ({ id: m.id, title: m.title, icon: m.icon, tagline: m.tagline })),
    caseId: s.caseId,
    minutes: s.minutes,
    minutesRange: [defaultConfig.minigames.connectClues.minutesMin, defaultConfig.minigames.connectClues.minutesMax],
    endsInMs: playing ? remaining(s.endsAt, now) : 0,
    case: { title: c.title, icon: c.icon, intro: c.intro, suspects: c.suspects, motives: c.motives },
    team: s.team.map((id) => ({ id, name: name(id), cards: s.hands[id]?.length ?? 0, here: isPresent(s, id) })),
    hand: (s.hands[you] ?? []).map(card),
    totalCards: c.evidence.length,
    board: Object.entries(s.board).map(([id, b]) => ({ ...b, card: card(id), byName: name(b.by) })),
    links: s.links.map(({ a, b }) => ({ a, b })),
    notes: s.notes.map((n) => ({ ...n, byName: name(n.by) })),
    suspects: { ...s.suspects },
    hints: c.hints.slice(0, s.hintsUsed),
    hintsLeft: c.hints.length - s.hintsUsed,
    chat: s.chat.map((l) => ({ ...l, name: name(l.by) })),
    draft: { ...s.draft, evidence: [...s.draft.evidence] },
    agree: [...s.agree],
    reveal:
      s.phase === "reveal" && s.result
        ? {
            suspect: c.solution.suspect,
            motive: c.solution.motive,
            timeline: c.timeline,
            evidence: c.evidence.map((e) => ({ ...publicCard(e), key: e.key, explain: e.explain, inDraft: s.draft.evidence.includes(e.id) })),
            result: s.result,
          }
        : null,
  };
}

/* ------------------------------------------------------------------ */
/* Would You Rather (whole room; no points, it's about the "why")      */
/* ------------------------------------------------------------------ */

export interface RatherQuestion {
  a: string;
  b: string;
  /** Deeper question (values, work, the future) vs a light warm-up. */
  deep: boolean;
}

/** Light warm-ups first, then deeper ones (the host can shuffle, add and remove). */
export const RATHER_BANK: RatherQuestion[] = [
  { a: "Have a pet penguin", b: "Have a pet polar bear cub", deep: false },
  { a: "Eat only pizza for a year", b: "Eat only noodles for a year", deep: false },
  { a: "Be able to fly", b: "Be invisible whenever you want", deep: false },
  { a: "Live where it's always winter", b: "Live where it's always summer", deep: false },
  { a: "Sing everything you say", b: "Dance everywhere you walk", deep: false },
  { a: "Have a rewind button for your life", b: "Have a pause button for your life", deep: false },
  { a: "Talk to animals", b: "Speak every human language", deep: false },
  { a: "Explore the deep ocean", b: "Explore outer space", deep: false },
  { a: "Give up your phone for a week", b: "Give up sweets for a year", deep: false },
  { a: "Be internet famous", b: "Be quietly rich", deep: false },
  { a: "Always be 10 minutes early", b: "Always be 10 minutes late", deep: false },
  { a: "Have a personal chef", b: "Have a personal driver", deep: false },
  { a: "Be an expert in one field", b: "Have skills across many fields", deep: true },
  { a: "Have unlimited time", b: "Have unlimited resources", deep: true },
  { a: "Plan everything ahead", b: "Try things and adjust as you go", deep: true },
  { a: "Start your own company", b: "Join a great tech company", deep: true },
  { a: "Have a teammate with strong technical skills", b: "Have a teammate with a strong sense of responsibility", deep: true },
  { a: "Do work you love for less money", b: "Do work you're neutral about for more money", deep: true },
  { a: "Get honest feedback that stings", b: "Get kind feedback that's vague", deep: true },
  { a: "Lead the team", b: "Be the key specialist on the team", deep: true },
  { a: "Work remotely from anywhere", b: "Work in an office with your favourite team", deep: true },
  { a: "Fail early and learn fast", b: "Succeed early and learn later", deep: true },
  { a: "Be known for your creativity", b: "Be known for your reliability", deep: true },
  { a: "Make a big difference for a few people", b: "Make a small difference for many people", deep: true },
  { a: "Master one big project for a year", b: "Finish many small projects", deep: true },
  { a: "Know your whole career path today", b: "Be surprised by where you end up", deep: true },
];

export const RATHER_LIMITS = { option: 90, questions: 40 } as const;

export interface RatherSession extends SessionBase {
  kind: "would-you-rather";
  phase: "lobby" | "vote" | "results" | "end";
  questions: RatherQuestion[];
  index: number;
  voteEndsAt: number;
  /** player → 0 (A) / 1 (B) for the current question. */
  votes: Record<string, 0 | 1>;
  /** Who the host invited to share their reason. */
  spotlight: string;
  /** Results of the questions already played. */
  history: { q: RatherQuestion; a: string[]; b: string[] }[];
}

/** A fresh set: some light questions first, then deeper ones. */
export function ratherSet(rng: Rng): RatherQuestion[] {
  const cfg = defaultConfig.minigames.wouldYouRather;
  const fun = shuffle(RATHER_BANK.filter((q) => !q.deep), rng).slice(0, cfg.funQuestions);
  const deep = shuffle(RATHER_BANK.filter((q) => q.deep), rng).slice(0, cfg.deepQuestions);
  return [...fun, ...deep];
}

function createRather(base: SessionBase, rng: Rng): RatherSession {
  return { ...base, kind: "would-you-rather", phase: "lobby", questions: ratherSet(rng), index: 0, voteEndsAt: 0, votes: {}, spotlight: "", history: [] };
}

function syncRather(s: RatherSession) {
  if (s.spotlight && !isPresent(s, s.spotlight)) s.spotlight = "";
  maybeRevealRather(s);
}

/** Everyone in the room has voted: no need to wait for the timer. */
function maybeRevealRather(s: RatherSession) {
  if (s.phase === "vote" && s.present.length > 0 && s.present.every((id) => id in s.votes)) s.phase = "results";
}

function recordRather(s: RatherSession) {
  const q = s.questions[s.index];
  if (!q || s.history.length > s.index) return;
  const ids = Object.keys(s.votes);
  s.history.push({ q, a: ids.filter((id) => s.votes[id] === 0), b: ids.filter((id) => s.votes[id] === 1) });
}

function askRather(s: RatherSession, index: number, now: number) {
  s.index = index;
  s.votes = {};
  s.spotlight = "";
  s.phase = "vote";
  s.voteEndsAt = now + defaultConfig.minigames.wouldYouRather.voteSeconds * 1000;
}

function ratherAction(s: RatherSession, from: string, isHost: boolean, a: Record<string, unknown>, now: number, rng: Rng): ActionResult {
  const hostOnly = () => (isHost ? null : fail("Only the host can do that"));
  switch (a.type) {
    case "newSet": {
      const no = hostOnly();
      if (no) return no;
      if (s.phase !== "lobby") return fail("Not now");
      s.questions = ratherSet(rng);
      return OK;
    }
    case "add": {
      const no = hostOnly();
      if (no) return no;
      const qa = cleanText(a.a, RATHER_LIMITS.option);
      const qb = cleanText(a.b, RATHER_LIMITS.option);
      if (!qa || !qb) return fail("Write both options");
      if (s.questions.length >= RATHER_LIMITS.questions) return fail("That's a lot of questions already!");
      // Mid-game it goes right after the current question.
      const at = s.phase === "lobby" || s.phase === "end" ? s.questions.length : s.index + 1;
      s.questions.splice(at, 0, { a: qa, b: qb, deep: a.deep === true });
      return OK;
    }
    case "remove": {
      const no = hostOnly();
      if (no) return no;
      if (!isIndex(a.index, s.questions.length)) return fail("No such question");
      if (s.phase !== "lobby" && (a.index as number) <= s.index) return fail("That question was already asked");
      s.questions.splice(a.index as number, 1);
      return OK;
    }
    case "start": {
      const no = hostOnly();
      if (no) return no;
      if (s.phase !== "lobby" && s.phase !== "end") return fail("Already playing");
      if (!s.questions.length) return fail("Add some questions first");
      s.history = [];
      askRather(s, 0, now);
      return OK;
    }
    case "vote": {
      if (s.phase !== "vote") return fail("Voting is closed");
      if (a.choice !== 0 && a.choice !== 1) return fail("Pick A or B");
      s.votes[from] = a.choice;
      maybeRevealRather(s);
      return OK;
    }
    case "reveal": {
      const no = hostOnly();
      if (no) return no;
      if (s.phase !== "vote") return fail("Not now");
      s.phase = "results";
      return OK;
    }
    case "spotlight": {
      const no = hostOnly();
      if (no) return no;
      if (s.phase !== "results") return fail("Invite people after the results");
      if (a.id === null || a.id === "") s.spotlight = "";
      else if (typeof a.id === "string" && isPresent(s, a.id)) s.spotlight = a.id;
      else return fail("They're not here");
      return OK;
    }
    case "next": {
      const no = hostOnly();
      if (no) return no;
      if (s.phase !== "results") return fail("Show the results first");
      recordRather(s);
      if (s.index + 1 >= s.questions.length) {
        s.phase = "end";
        s.spotlight = "";
      } else askRather(s, s.index + 1, now);
      return OK;
    }
    case "end": {
      const no = hostOnly();
      if (no) return no;
      if (s.phase !== "vote" && s.phase !== "results") return fail("Not now");
      if (s.phase === "results") recordRather(s);
      s.phase = "end";
      s.spotlight = "";
      return OK;
    }
    default:
      return fail("Unknown action");
  }
}

export interface RatherView extends ViewBase {
  kind: "would-you-rather";
  phase: RatherSession["phase"];
  /** The host sees and edits the whole list; others only the current question. */
  questions: RatherQuestion[] | null;
  count: number;
  index: number;
  question: RatherQuestion | null;
  voteEndsInMs: number;
  myVote: 0 | 1 | null;
  votedCount: number;
  /** Who picked what — only after the vote closes. */
  results: { a: { id: string; name: string }[]; b: { id: string; name: string }[] } | null;
  spotlight: { id: string; name: string; choice: 0 | 1 | null } | null;
  history: { a: string; b: string; countA: number; countB: number; youPicked: 0 | 1 | null }[];
}

function ratherView(s: RatherSession, base: ViewBase, you: string, now: number): RatherView {
  const person = (id: string) => ({ id, name: s.names[id] ?? "?" });
  const open = s.phase === "results";
  const ids = Object.keys(s.votes);
  return {
    ...base,
    kind: "would-you-rather",
    phase: s.phase,
    questions: base.isHost ? s.questions.map((q) => ({ ...q })) : null,
    count: s.questions.length,
    index: s.index,
    question: s.phase === "vote" || s.phase === "results" ? (s.questions[s.index] ?? null) : null,
    voteEndsInMs: s.phase === "vote" ? remaining(s.voteEndsAt, now) : 0,
    myVote: s.votes[you] ?? null,
    votedCount: ids.length,
    results: open ? { a: ids.filter((id) => s.votes[id] === 0).map(person), b: ids.filter((id) => s.votes[id] === 1).map(person) } : null,
    spotlight: open && s.spotlight ? { ...person(s.spotlight), choice: s.votes[s.spotlight] ?? null } : null,
    history: s.history.map((h) => ({ a: h.q.a, b: h.q.b, countA: h.a.length, countB: h.b.length, youPicked: h.a.includes(you) ? 0 : h.b.includes(you) ? 1 : null })),
  };
}
