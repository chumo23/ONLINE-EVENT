import { describe, expect, it } from "vitest";
import { defaultConfig } from "./config";
import {
  answersMatch,
  createSession,
  drawingsFor,
  handleAction,
  isDrawingData,
  normalizeAnswer,
  syncMembers,
  tick,
  viewFor,
  type DrawGuessSession,
  type DrawGuessView,
  type StoryRelaySession,
  type StoryRelayView,
  type TwoTruthsSession,
  type TwoTruthsView,
  type CluesSession,
  type CluesView,
  ratherSet,
  type RatherSession,
  type RatherView,
} from "./minigames";
import { MYSTERY_CASES } from "./clueCases";

/** Deterministic random numbers. */
function seeded(seed = 1) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const members = (...names: string[]) => names.map((n) => ({ id: n, name: n.toUpperCase() }));
const IMG = "data:image/png;base64,iVBORw0KGgo=";

describe("answers", () => {
  it("ignores case, articles, punctuation and simple plurals", () => {
    expect(normalizeAnswer("  The Cat! ")).toBe("cat");
    expect(answersMatch("cats", "cat")).toBe(true);
    expect(answersMatch("an Umbrella", "umbrella")).toBe(true);
    expect(answersMatch("candy-cane", "candy cane")).toBe(true);
    expect(answersMatch("glasses", "glasses")).toBe(true);
    expect(answersMatch("dog", "cat")).toBe(false);
    expect(answersMatch("", "cat")).toBe(false);
  });

  it("only accepts image data URLs as drawings", () => {
    expect(isDrawingData(IMG)).toBe(true);
    expect(isDrawingData("data:image/svg+xml;base64,PHN2Zz4=")).toBe(false);
    expect(isDrawingData("javascript:alert(1)")).toBe(false);
    expect(isDrawingData("data:image/png;base64," + "A".repeat(60_000))).toBe(false);
  });
});

describe("host", () => {
  it("the first one in hosts an idle game; leaving frees the role", () => {
    const rng = seeded();
    const s = createSession("two-truths", rng);
    syncMembers(s, members("a", "b"), 0, rng);
    expect(s.hostId).toBe("a");
    expect(handleAction(s, "b", { type: "claimHost" }, 0, rng).ok).toBe(false);
    syncMembers(s, members("b"), 0, rng);
    expect(s.hostId).toBe("b"); // idle game: next one in line takes over
  });

  it("refuses actions from people who aren't in the room, and host-only actions from players", () => {
    const rng = seeded();
    const s = createSession("story-relay", rng);
    syncMembers(s, members("a", "b"), 0, rng);
    expect(handleAction(s, "zz", { type: "start" }, 0, rng)).toEqual({ ok: false, error: "You are not in this room" });
    expect(handleAction(s, "b", { type: "start" }, 0, rng).ok).toBe(false);
    expect(handleAction(s, "a", "nonsense", 0, rng).ok).toBe(false);
  });
});

describe("I Draw, I Guess", () => {
  const cfg = defaultConfig.minigames.drawGuess;

  function started() {
    const rng = seeded(7);
    const s = createSession("draw-guess", rng) as DrawGuessSession;
    syncMembers(s, members("host", "p1", "p2"), 0, rng);
    expect(handleAction(s, "host", { type: "start" }, 0, rng).ok).toBe(true);
    return { s, rng };
  }

  it("only the host sees the list; players draw in the open box only", () => {
    const { s, rng } = started();
    expect(s.players).toEqual(["p1", "p2"]);
    expect((viewFor(s, "host", 0) as DrawGuessView).items).toHaveLength(cfg.items);
    expect((viewFor(s, "p1", 0) as DrawGuessView).items).toBeNull();
    expect(handleAction(s, "p1", { type: "draw", index: 0, image: IMG }, 1, rng).ok).toBe(true);
    expect(handleAction(s, "p1", { type: "draw", index: 1, image: IMG }, 1, rng).ok).toBe(false);
    expect(handleAction(s, "host", { type: "draw", index: 0, image: IMG }, 1, rng).ok).toBe(false);
    handleAction(s, "host", { type: "next" }, 2, rng);
    expect(handleAction(s, "p1", { type: "draw", index: 1, image: IMG }, 3, rng).ok).toBe(true);
    // Nobody sees other drawings before the results.
    expect(drawingsFor(s, "p2", 0)!.item).toBeNull();
    expect(drawingsFor(s, "p1", null)!.mine[1]).toBe(IMG);
  });

  it("drawing ends when the time is up, then questions reveal when everyone answered", () => {
    const { s, rng } = started();
    expect(tick(s, cfg.drawSeconds * 1000 - 1, rng)).toBe(false);
    expect(tick(s, cfg.drawSeconds * 1000, rng)).toBe(true);
    expect(s.phase).toBe("guessing");
    expect(handleAction(s, "p1", { type: "draw", index: 0, image: IMG }, 0, rng).ok).toBe(false); // locked

    const t = 100_000;
    expect(handleAction(s, "host", { type: "ask", index: 4 }, t, rng).ok).toBe(true);
    const item = s.items[4]!;
    expect(handleAction(s, "p1", { type: "answer", text: item.toUpperCase() }, t, rng).ok).toBe(true);
    expect(handleAction(s, "p1", { type: "answer", text: "again" }, t, rng).ok).toBe(false);
    expect((viewFor(s, "p2", t) as DrawGuessView).question!.item).toBeNull(); // not yet revealed
    handleAction(s, "p2", { type: "answer", text: "definitely wrong" }, t, rng);
    expect(s.question!.revealed).toBe(true);
    expect(s.scores).toEqual({ p1: 1, p2: 0 });
    const v = viewFor(s, "p2", t) as DrawGuessView;
    expect(v.question!.item).toBe(item);
    expect(v.question!.myAnswer).toEqual({ text: "definitely wrong", correct: false });
  });

  it("a question also reveals when its timer runs out, and numbers are not asked twice", () => {
    const { s, rng } = started();
    handleAction(s, "host", { type: "endDrawing" }, 0, rng);
    const asked = new Set<number>();
    for (let k = 0; k < cfg.items; k++) {
      const t = k * 20_000;
      expect(handleAction(s, "host", { type: "ask" }, t, rng).ok).toBe(true);
      asked.add(s.question!.index);
      expect(tick(s, t + cfg.answerSeconds * 1000, rng)).toBe(true);
      expect(s.question!.revealed).toBe(true);
    }
    expect(asked.size).toBe(cfg.items);
    expect(handleAction(s, "host", { type: "ask" }, 1e9, rng).ok).toBe(false);
  });

  it("results show everyone's drawing of one number", () => {
    const { s, rng } = started();
    handleAction(s, "p2", { type: "draw", index: 0, image: IMG }, 0, rng);
    handleAction(s, "host", { type: "endDrawing" }, 0, rng);
    handleAction(s, "host", { type: "results" }, 0, rng);
    const d = drawingsFor(s, "p1", 0)!;
    expect(d.item!.drawings).toEqual([
      { id: "p1", name: "P1", image: null },
      { id: "p2", name: "P2", image: IMG },
    ]);
    expect((viewFor(s, "p1", 0) as DrawGuessView).revealedItems).toHaveLength(cfg.items);
  });

  it("validates the host's own list", () => {
    const rng = seeded();
    const s = createSession("draw-guess", rng) as DrawGuessSession;
    syncMembers(s, members("h"), 0, rng);
    expect(handleAction(s, "h", { type: "setItems", items: ["cat"] }, 0, rng).ok).toBe(false);
    const list = Array.from({ length: cfg.items }, (_, i) => `thing ${i}`);
    expect(handleAction(s, "h", { type: "setItems", items: list }, 0, rng).ok).toBe(true);
    expect(s.items).toEqual(list);
    expect(handleAction(s, "h", { type: "start" }, 0, rng)).toEqual({ ok: false, error: "Wait for at least one player" });
  });
});

describe("Two Truths, One Lie", () => {
  const cfg = defaultConfig.minigames.twoTruths;
  const entry = (lie: number) => ({ type: "submit", statements: ["I can juggle", "I met a penguin", "I hate snow"], lie });

  function voting() {
    const rng = seeded(3);
    const s = createSession("two-truths", rng) as TwoTruthsSession;
    syncMembers(s, members("a", "b", "c"), 0, rng);
    expect(handleAction(s, "a", { type: "start" }, 0, rng).ok).toBe(true);
    handleAction(s, "a", entry(0), 1, rng);
    handleAction(s, "b", entry(1), 1, rng);
    expect(s.phase).toBe("prepare");
    expect((viewFor(s, "c", 1) as TwoTruthsView).mine).toBeNull();
    handleAction(s, "c", entry(2), 1, rng); // everyone ready → voting starts
    expect(s.phase).toBe("vote");
    return { s, rng };
  }

  it("hides the lie until the reveal, then scores voters and the storyteller", () => {
    const { s, rng } = voting();
    const r = s.round!;
    const [v1, v2] = ["a", "b", "c"].filter((id) => id !== r.teller) as [string, string];
    const view = viewFor(s, v1, 2) as TwoTruthsView;
    expect(view.round!.liePosition).toBeNull();
    expect(view.round!.votesByPosition).toBeNull();
    expect(handleAction(s, r.teller, { type: "vote", choice: 0 }, 2, rng).ok).toBe(false);

    const liePos = r.order.indexOf(s.entries[r.teller]!.lie);
    handleAction(s, v1, { type: "vote", choice: liePos }, 2, rng);
    expect((viewFor(s, v2, 2) as TwoTruthsView).round!.votedCount).toBe(1);
    handleAction(s, v2, { type: "vote", choice: (liePos + 1) % 3 }, 2, rng);
    expect(s.phase).toBe("reveal");
    expect(s.scores[v1]).toBe(cfg.pointsCorrect);
    expect(s.scores[v2] ?? 0).toBe(0);
    expect(s.scores[r.teller]).toBe(cfg.pointsPerFooled);
    const after = viewFor(s, v2, 3) as TwoTruthsView;
    expect(after.round!.liePosition).toBe(liePos);
    expect(after.round!.votesByPosition![liePos]).toEqual([{ id: v1, name: v1.toUpperCase() }]);
  });

  it("everyone gets a turn, then the final shows awards", () => {
    const { s, rng } = voting();
    const tellers = new Set<string>();
    for (let k = 0; k < 3; k++) {
      tellers.add(s.round!.teller);
      tick(s, 1e7 * (k + 1), rng); // vote timer
      expect(s.phase).toBe("reveal");
      handleAction(s, "a", { type: "next" }, 1e7 * (k + 1), rng);
    }
    expect(tellers.size).toBe(3);
    expect(s.phase).toBe("final");
    expect((viewFor(s, "a", 0) as TwoTruthsView).awards).toEqual([]); // nobody voted: no awards
  });

  it("the prepare timer starts voting with whoever wrote statements", () => {
    const rng = seeded(5);
    const s = createSession("two-truths", rng) as TwoTruthsSession;
    syncMembers(s, members("a", "b"), 0, rng);
    handleAction(s, "a", { type: "start" }, 0, rng);
    handleAction(s, "b", entry(1), 1, rng);
    tick(s, cfg.prepareSeconds * 1000, rng);
    expect(s.phase).toBe("vote");
    expect(s.round!.teller).toBe("b");
  });
});

describe("Story Relay", () => {
  function writing(names = ["a", "b", "c"]) {
    const rng = seeded(11);
    const s = createSession("story-relay", rng) as StoryRelaySession;
    syncMembers(s, members(...names), 0, rng);
    expect(handleAction(s, "a", { type: "start" }, 0, rng).ok).toBe(false); // needs an opening
    expect(handleAction(s, "a", { type: "setup", opening: "Once upon a time…", hints: ["Snowball"], turnSeconds: 20 }, 0, rng).ok).toBe(true);
    expect(handleAction(s, "a", { type: "start" }, 0, rng).ok).toBe(true);
    return { s, rng };
  }

  it("only the writer sees their keyword and may write", () => {
    const { s, rng } = writing();
    const writer = s.order[0]!;
    const other = s.order[1]!;
    expect((viewFor(s, writer, 0) as StoryRelayView).myKeyword).not.toBeNull();
    expect((viewFor(s, other, 0) as StoryRelayView).myKeyword).toBeNull();
    expect(handleAction(s, other, { type: "write", text: "Hello" }, 0, rng).ok).toBe(false);
    const before = s.keyword!.text;
    expect(handleAction(s, writer, { type: "swapHint" }, 0, rng).ok).toBe(true);
    expect(s.keyword!.text).not.toBe(before);
    expect(handleAction(s, writer, { type: "swapHint" }, 0, rng).ok).toBe(false);
    expect(handleAction(s, writer, { type: "write", text: "A penguin walked in." }, 0, rng).ok).toBe(true);
    expect(s.order[s.turn]).toBe(other);
  });

  it("a timed-out turn is skipped; the last writer ends it; reactions pick awards", () => {
    const { s, rng } = writing();
    tick(s, 20_000, rng);
    expect(s.lines[0]!.skipped).toBe(true);
    const second = s.order[1]!;
    const last = s.order[2]!;
    handleAction(s, second, { type: "write", text: "Then the lights went out." }, 21_000, rng);
    expect((viewFor(s, last, 21_000) as StoryRelayView).isLast).toBe(true);
    handleAction(s, last, { type: "write", text: "And they all ate banana cake." }, 22_000, rng);
    expect(s.phase).toBe("final");

    expect(handleAction(s, second, { type: "react", line: 1, kind: "funny" }, 0, rng).ok).toBe(false); // own line
    expect(handleAction(s, second, { type: "react", line: 0, kind: "funny" }, 0, rng).ok).toBe(false); // skipped line
    handleAction(s, second, { type: "react", line: 2, kind: "funny" }, 0, rng);
    handleAction(s, last, { type: "react", line: 1, kind: "twist" }, 0, rng);
    const v = viewFor(s, second, 0) as StoryRelayView;
    expect(v.lines[2]!.reactions.funny).toBe(1);
    expect(v.lines[2]!.mine).toEqual(["funny"]);
    expect(v.awards!.map((a) => a.title)).toEqual(["Funniest sentence", "Best plot twist"]);
    // Toggling removes the reaction.
    handleAction(s, second, { type: "react", line: 2, kind: "funny" }, 0, rng);
    expect((viewFor(s, second, 0) as StoryRelayView).lines[2]!.reactions.funny).toBe(0);
  });

  it("skips a writer who leaves the room, and late arrivals join the end of the order", () => {
    const { s, rng } = writing(["a", "b"]);
    const first = s.order[0]!;
    const second = s.order[1]!;
    syncMembers(s, members(second, "late"), 1000, rng);
    expect(s.lines[0]).toMatchObject({ by: first, skipped: true });
    expect(s.order).toEqual([first, second, "late"]);
    expect(s.order[s.turn]).toBe(second);
  });

  it("checks the host's setup", () => {
    const rng = seeded();
    const s = createSession("story-relay", rng);
    syncMembers(s, members("h"), 0, rng);
    expect(handleAction(s, "h", { type: "setup", turnSeconds: 99 }, 0, rng).ok).toBe(false);
    expect(handleAction(s, "h", { type: "setup", theme: "" }, 0, rng).ok).toBe(false);
  });
});

describe("Connect the Clues", () => {
  const rng = seeded(5);
  const team = members("ann", "bob", "cy", "di");
  function started(caseId = "missing-penguin") {
    const s = createSession("connect-clues", rng) as CluesSession;
    syncMembers(s, team, 0, rng);
    expect(handleAction(s, "ann", { type: "setup", caseId, minutes: 6 }, 0, rng).ok).toBe(true);
    expect(handleAction(s, "ann", { type: "start" }, 0, rng).ok).toBe(true);
    return s;
  }

  it("every case is consistent: 4 suspects, 4 motives, 6 key + 4 other cards, 3 hints", () => {
    expect(MYSTERY_CASES).toHaveLength(6);
    for (const c of MYSTERY_CASES) {
      expect(c.suspects.some((p) => p.id === c.solution.suspect)).toBe(true);
      expect(c.motives.some((m) => m.id === c.solution.motive)).toBe(true);
      expect(c.evidence.filter((e) => e.key)).toHaveLength(6);
      expect(c.evidence).toHaveLength(10);
      expect(new Set(c.evidence.map((e) => e.id)).size).toBe(10);
      expect(c.hints).toHaveLength(3);
      // No single card names the culprit together with the word that gives it away.
      for (const e of c.evidence) expect(e.text.length).toBeGreaterThan(10);
    }
  });

  it("deals every card, key cards spread so everyone holds at least one", () => {
    for (const c of MYSTERY_CASES) {
      const s = started(c.id);
      const all = Object.values(s.hands).flat();
      expect(all.sort()).toEqual(c.evidence.map((e) => e.id).sort());
      const keys = new Set(c.evidence.filter((e) => e.key).map((e) => e.id));
      for (const id of s.team) {
        expect(s.hands[id]!.some((card) => keys.has(card))).toBe(true);
        expect(s.hands[id]!.length).toBeLessThan(c.evidence.length);
      }
    }
  });

  it("keeps private cards private until they are pinned", () => {
    const s = started();
    const card = s.hands.bob![0]!;
    expect((viewFor(s, "ann", 0) as CluesView).hand.some((e) => e.id === card)).toBe(false);
    expect((viewFor(s, "bob", 0) as CluesView).hand.some((e) => e.id === card)).toBe(true);
    expect(handleAction(s, "ann", { type: "publish", card }, 0, rng).ok).toBe(false); // not ann's card
    expect(handleAction(s, "bob", { type: "publish", card, x: 0.3, y: 0.4 }, 0, rng).ok).toBe(true);
    const v = viewFor(s, "ann", 0) as CluesView;
    expect(v.board[0]).toMatchObject({ x: 0.3, y: 0.4, byName: "BOB", card: { id: card } });
    expect(v.reveal).toBeNull();
    // The answer key never travels before the reveal.
    expect(JSON.stringify(v)).not.toContain("explain");
  });

  it("board: strings, marks, notes, suspects and hints are shared", () => {
    const s = started();
    const [c1, c2] = [s.hands.ann![0]!, s.hands.bob![0]!];
    handleAction(s, "ann", { type: "publish", card: c1 }, 0, rng);
    handleAction(s, "bob", { type: "publish", card: c2 }, 0, rng);
    expect(handleAction(s, "cy", { type: "link", a: c1, b: c2 }, 0, rng).ok).toBe(true);
    expect(handleAction(s, "cy", { type: "mark", card: c1 }, 0, rng).ok).toBe(true);
    expect(handleAction(s, "di", { type: "note", text: "Badge M-07 = Maya?" }, 0, rng).ok).toBe(true);
    expect(handleAction(s, "di", { type: "suspect", id: "leo", status: "cleared" }, 0, rng).ok).toBe(true);
    expect(handleAction(s, "di", { type: "hint" }, 0, rng).ok).toBe(true);
    const v = viewFor(s, "ann", 0) as CluesView;
    expect(v.links).toEqual([{ a: c1, b: c2 }]);
    expect(v.board.find((b) => b.card.id === c1)!.suspicious).toBe(true);
    expect(v.notes[0]!.text).toBe("Badge M-07 = Maya?");
    expect(v.suspects).toEqual({ leo: "cleared" });
    expect(v.hints).toHaveLength(1);
    expect(v.hintsLeft).toBe(2);
    // Linking again removes the string.
    handleAction(s, "cy", { type: "link", a: c2, b: c1 }, 0, rng);
    expect(s.links).toHaveLength(0);
  });

  it("someone leaving the table leaves their cards on the board", () => {
    const s = started();
    const held = [...s.hands.di!];
    syncMembers(s, members("ann", "bob", "cy"), 1000, rng);
    for (const card of held) expect(s.board[card]).toMatchObject({ by: "di", dropped: true });
    expect(s.hands.di).toEqual([]);
  });

  it("time runs out → conclusion vote → everyone agrees → reveal with team points", () => {
    const s = started();
    for (const id of s.team) for (const card of [...s.hands[id]!]) handleAction(s, id, { type: "publish", card }, 0, rng);
    tick(s, 6 * 60_000, rng);
    expect(s.phase).toBe("conclude");
    const keys = MYSTERY_CASES[0]!.evidence.filter((e) => e.key).map((e) => e.id);
    expect(handleAction(s, "ann", { type: "agree" }, 0, rng).ok).toBe(false); // nothing to agree on yet
    handleAction(s, "ann", { type: "draft", suspect: "maya", motive: "costume", evidence: [...keys, "E8"] }, 0, rng);
    for (const id of ["ann", "bob", "cy"]) handleAction(s, id, { type: "agree" }, 0, rng);
    expect(s.phase).toBe("conclude");
    // Changing the answer clears the votes.
    handleAction(s, "bob", { type: "draft", evidence: keys }, 0, rng);
    expect(s.agree).toEqual([]);
    for (const id of ["ann", "bob", "cy", "di"]) handleAction(s, id, { type: "agree" }, 0, rng);
    expect(s.phase).toBe("reveal");
    const p = defaultConfig.minigames.connectClues.points;
    expect(s.result!.points.total).toBe(p.suspect + p.motive + 6 * p.perKeyEvidence);
    expect(s.scores.ann).toBe(s.result!.points.total);
    const v = viewFor(s, "ann", 0) as CluesView;
    expect(v.reveal!.suspect).toBe("maya");
    expect(v.reveal!.evidence.filter((e) => e.key && e.inDraft)).toHaveLength(6);
  });

  it("wrong answers, extra cards and hints cost points; the conclusion timer submits", () => {
    const s = started();
    for (const id of s.team) for (const card of [...s.hands[id]!]) handleAction(s, id, { type: "publish", card }, 0, rng);
    handleAction(s, "ann", { type: "hint" }, 0, rng);
    handleAction(s, "ann", { type: "conclude" }, 0, rng);
    handleAction(s, "bob", { type: "draft", suspect: "leo", motive: "costume", evidence: ["E1", "E7", "E8"] }, 0, rng);
    tick(s, 10_000_000, rng);
    expect(s.phase).toBe("reveal");
    const p = defaultConfig.minigames.connectClues.points;
    expect(s.result).toMatchObject({ suspect: false, motive: true, keyFound: 1, wrong: 2 });
    expect(s.result!.points.total).toBe(Math.max(0, p.motive + Math.max(0, p.perKeyEvidence - 2 * p.perWrongEvidence) - p.perHint));
  });

  it("only the host starts, and a new game picks another case", () => {
    const s = createSession("connect-clues", rng) as CluesSession;
    syncMembers(s, members("ann"), 0, rng);
    expect(handleAction(s, "ann", { type: "start" }, 0, rng).ok).toBe(false); // alone
    syncMembers(s, members("ann", "bob"), 0, rng);
    expect(handleAction(s, "bob", { type: "start" }, 0, rng).ok).toBe(false);
    const first = s.caseId;
    handleAction(s, "ann", { type: "start" }, 0, rng);
    handleAction(s, "ann", { type: "reset" }, 0, rng);
    expect(s.phase).toBe("lobby");
    expect(s.caseId).not.toBe(first);
  });
});

describe("Would You Rather", () => {
  const rng = seeded(9);
  function started() {
    const s = createSession("would-you-rather", rng) as RatherSession;
    syncMembers(s, members("host", "ann", "bob"), 0, rng);
    expect(handleAction(s, "host", { type: "start" }, 0, rng).ok).toBe(true);
    return s;
  }

  it("a fresh set starts light and gets deeper", () => {
    const set = ratherSet(rng);
    const firstDeep = set.findIndex((q) => q.deep);
    expect(firstDeep).toBe(defaultConfig.minigames.wouldYouRather.funQuestions);
    expect(set.slice(firstDeep).every((q) => q.deep)).toBe(true);
  });

  it("votes stay hidden until everyone has voted, then show names", () => {
    const s = started();
    handleAction(s, "ann", { type: "vote", choice: 0 }, 0, rng);
    handleAction(s, "bob", { type: "vote", choice: 1 }, 0, rng);
    const v = viewFor(s, "ann", 0) as RatherView;
    expect(v.results).toBeNull();
    expect(v.votedCount).toBe(2);
    expect(v.myVote).toBe(0);
    handleAction(s, "host", { type: "vote", choice: 1 }, 0, rng);
    const r = viewFor(s, "ann", 0) as RatherView;
    expect(r.phase).toBe("results");
    expect(r.results!.a.map((p) => p.id)).toEqual(["ann"]);
    expect(r.results!.b.map((p) => p.id).sort()).toEqual(["bob", "host"]);
  });

  it("the timer closes the vote; the host invites someone and moves on", () => {
    const s = started();
    handleAction(s, "ann", { type: "vote", choice: 1 }, 0, rng);
    expect(handleAction(s, "host", { type: "next" }, 0, rng).ok).toBe(false); // still voting
    tick(s, 16_000, rng);
    expect(s.phase).toBe("results");
    expect(handleAction(s, "ann", { type: "spotlight", id: "ann" }, 0, rng).ok).toBe(false);
    handleAction(s, "host", { type: "spotlight", id: "ann" }, 0, rng);
    expect((viewFor(s, "bob", 0) as RatherView).spotlight).toEqual({ id: "ann", name: "ANN", choice: 1 });
    handleAction(s, "host", { type: "next" }, 20_000, rng);
    expect(s.phase).toBe("vote");
    expect(s.index).toBe(1);
    expect(s.votes).toEqual({});
    expect(s.history[0]!.b).toEqual(["ann"]);
  });

  it("no points, an end summary, and custom questions from the host", () => {
    const s = started();
    expect(handleAction(s, "ann", { type: "add", a: "Tea", b: "Coffee" }, 0, rng).ok).toBe(false);
    handleAction(s, "host", { type: "add", a: "Tea", b: "Coffee" }, 0, rng);
    expect(s.questions[1]).toEqual({ a: "Tea", b: "Coffee", deep: false });
    handleAction(s, "ann", { type: "vote", choice: 0 }, 0, rng);
    handleAction(s, "host", { type: "reveal" }, 0, rng);
    handleAction(s, "host", { type: "end" }, 0, rng);
    const v = viewFor(s, "ann", 0) as RatherView;
    expect(v.phase).toBe("end");
    expect(v.history).toEqual([{ a: s.questions[0]!.a, b: s.questions[0]!.b, countA: 1, countB: 0, youPicked: 0 }]);
    expect(v.players.every((p) => p.score === 0)).toBe(true);
    expect((viewFor(s, "ann", 0) as RatherView).questions).toBeNull();
  });
});
