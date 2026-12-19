import { createSession, handleAction, syncMembers, viewFor, type MiniGameKind, type MiniGameSession } from "@ves/shared";
import { useEffect, useState } from "react";
import { useMiniGameStore } from "../game/minigame";
import { MiniGamePanel } from "../ui/minigames/MiniGamePanel";

/**
 * Dev-only preview of the party game panels (http://localhost:5173/?debug=minigames):
 * runs the real rules engine locally with pretend players, no server or login needed.
 */
const PEOPLE = [
  { id: "host", name: "Holly" },
  { id: "me", name: "Max" },
  { id: "p2", name: "Nora" },
  { id: "p3", name: "Omar" },
];

let seed = 7;
const rng = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

function scenario(kind: MiniGameKind, step: number): MiniGameSession {
  const s = createSession(kind, rng);
  const now = Date.now();
  syncMembers(s, PEOPLE, now, rng);
  const a = (who: string, action: Record<string, unknown> & { type: string }) => handleAction(s, who, action, now, rng);
  if (kind === "draw-guess" && step >= 1) {
    a("host", { type: "start" });
    for (let i = 0; i < 6; i++) a("host", { type: "next" });
    if (step >= 2) {
      a("host", { type: "endDrawing" });
      a("host", { type: "ask", index: 2 });
      if (step >= 3) {
        a("p2", { type: "answer", text: s.kind === "draw-guess" ? s.items[2]! : "" });
        a("p3", { type: "answer", text: "a sock" });
        a("me", { type: "answer", text: "cat" });
      }
      if (step >= 4) a("host", { type: "results" });
    }
  }
  if (kind === "two-truths" && step >= 1) {
    a("host", { type: "start" });
    if (step >= 2) {
      a("p2", { type: "submit", statements: ["I once ate 40 dumplings in one go", "I can whistle with my fingers", "I have never seen snow"], lie: 2 });
      a("host", { type: "submit", statements: ["I sang on TV as a child", "I'm afraid of geese", "I speak four languages"], lie: 0 });
      a("p3", { type: "submit", statements: ["I built my own PC", "I was born on a boat", "I collect stamps"], lie: 1 });
      a("me", { type: "submit", statements: ["I can juggle", "I met a real penguin", "I hate chocolate"], lie: 2 });
      if (s.kind === "two-truths" && s.round && s.round.teller === "me") a("host", { type: "next" });
      if (step >= 3) {
        for (const id of ["host", "p2", "p3"]) a(id, { type: "vote", choice: id === "p2" ? 1 : 2 });
        a("me", { type: "vote", choice: 0 });
      }
      if (step >= 4) a("host", { type: "finish" });
    }
  }
  if (kind === "connect-clues" && step >= 1 && s.kind === "connect-clues") {
    a("host", { type: "setup", caseId: "missing-penguin", minutes: 8 });
    a("host", { type: "start" });
    // Everyone but me pins a couple of cards; strings, a mark, a note, chat and a hint.
    for (const id of ["host", "p2", "p3"]) for (const card of s.hands[id]!.slice(0, 2)) a(id, { type: "publish", card });
    const pinned = Object.keys(s.board);
    a("p2", { type: "link", a: pinned[0], b: pinned[1] });
    a("p3", { type: "link", a: pinned[2], b: pinned[4] });
    a("p3", { type: "mark", card: pinned[3] });
    a("host", { type: "note", text: "Who is badge M-07??", x: 0.5, y: 0.86 });
    a("p2", { type: "suspect", id: "grace", status: "cleared" });
    a("p3", { type: "suspect", id: "maya", status: "suspect" });
    a("host", { type: "chat", text: "Hi team! My cards are about the front desk." });
    a("p2", { type: "chat", text: "I have the cafeteria till — Leo was eating at 18:36." });
    a("host", { type: "hint" });
    if (step >= 2) {
      for (const id of ["host", "p2", "p3", "me"]) for (const card of [...s.hands[id]!]) a(id, { type: "publish", card });
      a("host", { type: "conclude" });
      a("p2", { type: "draft", suspect: "maya", motive: "costume", evidence: ["E1", "E2", "E3", "E4", "E6"] });
      a("p2", { type: "agree" });
      a("p3", { type: "agree" });
    }
    if (step >= 3) {
      a("me", { type: "agree" });
      a("host", { type: "agree" });
    }
  }
  if (kind === "would-you-rather" && step >= 1) {
    a("host", { type: "start" });
    if (step === 2) {
      // Last question of the set, results open, someone invited to share.
      for (let i = 0; i < 4; i++) {
        a("host", { type: "reveal" });
        a("host", { type: "next" });
      }
    }
    a("p2", { type: "vote", choice: 0 });
    a("p3", { type: "vote", choice: 1 });
    if (step >= 2) {
      a("me", { type: "vote", choice: 1 });
      a("host", { type: "vote", choice: 1 });
      a("host", { type: "spotlight", id: "p2" });
    }
    if (step >= 3) {
      a("host", { type: "next" });
      a("p2", { type: "vote", choice: 1 });
      a("me", { type: "vote", choice: 0 });
      a("host", { type: "reveal" });
      a("host", { type: "end" });
    }
  }
  if (kind === "story-relay" && step >= 1) {
    a("host", { type: "setup", opening: "It was a quiet night in Snow Town, until the lights went out." });
    a("host", { type: "start" });
    if (s.kind === "story-relay") {
      // Write until it's my turn (step 1) or to the end (step 2).
      for (let i = 0; i < 6 && s.phase === "writing"; i++) {
        const w = s.order[s.turn]!;
        if (w === "me" && step === 1) break;
        a(w, { type: "write", text: `${s.names[w]} grabbed the ${s.keyword?.text.toLowerCase()} and ran outside.` });
      }
      if (step >= 2) {
        a("p2", { type: "react", line: 0, kind: "funny" });
        a("p3", { type: "react", line: 1, kind: "twist" });
      }
    }
  }
  return s;
}

const STEPS: Record<MiniGameKind, string[]> = {
  "draw-guess": ["Lobby", "Drawing", "Question", "Revealed", "Results"],
  "two-truths": ["Lobby", "Writing", "Voting", "Reveal", "Final"],
  "story-relay": ["Lobby", "Writing", "Final"],
  "connect-clues": ["Lobby", "Investigate", "Vote", "Reveal"],
  "would-you-rather": ["Lobby", "Voting", "Results", "Summary"],
};

export function MiniGameDebug() {
  const [kind, setKind] = useState<MiniGameKind>("draw-guess");
  const [step, setStep] = useState(0);
  const [as, setAs] = useState("me");
  useEffect(() => {
    const s = scenario(kind, step);
    useMiniGameStore.setState({ room: "debug", view: viewFor(s, as, Date.now()), receivedAt: Date.now(), open: true, mine: null, compare: null });
  }, [kind, step, as]);
  return (
    <div style={{ position: "fixed", inset: 0, background: "#3a5f8f" }}>
      <div style={{ position: "fixed", zIndex: 100, top: 6, left: 6, display: "flex", gap: 6, flexWrap: "wrap", font: "13px sans-serif" }}>
        {(Object.keys(STEPS) as MiniGameKind[]).map((k) => (
          <button key={k} onClick={() => (setKind(k), setStep(0))} style={{ fontWeight: k === kind ? 700 : 400 }}>
            {k}
          </button>
        ))}
        |
        {STEPS[kind].map((label, i) => (
          <button key={label} onClick={() => setStep(i)} style={{ fontWeight: i === step ? 700 : 400 }}>
            {label}
          </button>
        ))}
        |
        {["me", "host"].map((id) => (
          <button key={id} onClick={() => setAs(id)} style={{ fontWeight: id === as ? 700 : 400 }}>
            as {id}
          </button>
        ))}
      </div>
      <MiniGamePanel />
    </div>
  );
}
