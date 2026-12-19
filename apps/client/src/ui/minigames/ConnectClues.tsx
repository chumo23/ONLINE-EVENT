import { CLUE_LIMITS, EVIDENCE_KIND_LABEL, type CluesView, type EvidenceCard } from "@ves/shared";
import { useEffect, useRef, useState, type DragEvent, type PointerEvent as ReactPointerEvent } from "react";
import { requestRelease } from "../../game/components";
import { gameAction } from "../../game/minigame";
import { Avatar, Penguin, plural, useMsLeft } from "./common";

/**
 * "Connect the Clues": a team mystery for the people seated at one Game House table.
 * Top: case + timer + progress. Left: suspects and team. Centre: the shared corkboard
 * (pinned evidence, strings, sticky notes). Right: your private cards and hints.
 * Bottom: team discussion and the final answer.
 */
export function ConnectCluesGame({ v }: { v: CluesView }) {
  if (v.phase === "lobby") return <CaseLobby v={v} />;
  if (v.phase === "reveal") return <CaseReveal v={v} />;
  return <Investigation v={v} />;
}

/* ---------------------------------------------------------------- lobby */

function CaseLobby({ v }: { v: CluesView }) {
  const here = v.players.filter((p) => p.here);
  return (
    <div className="mg-body cc-lobby">
      <div className="mg-main">
        <div className="cc-lobby-head">
          <Penguin look="detective" size={92} />
          <div>
            <h2 className="cc-hand">Detectives wanted!</h2>
            <p>
              Everyone at this table is one team. Each detective gets <b>different secret evidence</b> — nobody can solve the case alone. Talk it through (your table can
              hear each other), pin your evidence on the shared board, connect the clues and agree on <b>who did it, and why</b>.
            </p>
          </div>
        </div>

        <h3 className="cc-sub">{v.isHost ? "Pick a case" : "Today's case"}</h3>
        <div className="cc-cases">
          {v.cases.map((c) => (
            <button
              key={c.id}
              className={`cc-case ${c.id === v.caseId ? "on" : ""}`}
              disabled={!v.isHost && c.id !== v.caseId}
              onClick={() => v.isHost && gameAction({ type: "setup", caseId: c.id })}
            >
              <span className="cc-case-icon">{c.icon}</span>
              <b>{c.title}</b>
              <small>{c.tagline}</small>
            </button>
          ))}
        </div>

        {v.isHost ? (
          <div className="cc-start">
            <label>
              Investigation time: <b>{v.minutes} min</b>
              <input
                type="range"
                min={v.minutesRange[0]}
                max={v.minutesRange[1]}
                value={v.minutes}
                onChange={(e) => gameAction({ type: "setup", minutes: Number(e.target.value) })}
              />
            </label>
            <button className="mg-btn big" disabled={here.length < 2} onClick={() => gameAction({ type: "start" })}>
              🔍 Open the case ({plural(here.length, "detective")})
            </button>
            {here.length < 2 && <span className="mg-hint">Wait for at least one more detective to sit down (4–6 is best).</span>}
          </div>
        ) : (
          <p className="mg-hint">{v.hostName ? `${v.hostName} will open the case soon.` : "Nobody is hosting — press “Become host” to start."}</p>
        )}

        <ol className="cc-rules">
          <li>Read your private evidence. Share what you know — out loud or in the team chat.</li>
          <li>Pin evidence to the board, connect related cards with string, mark anything suspicious, add notes.</li>
          <li>Stuck? Ask for a hint (3 levels, −5 points each, the whole team sees it).</li>
          <li>When time is up, pick the suspect, the motive and the supporting evidence. Everyone votes to agree.</li>
          <li>Points for the right suspect (40), motive (30) and each key piece of evidence (5).</li>
        </ol>
      </div>
      <aside className="mg-players">
        <h3>At this table</h3>
        <ul>
          {here.map((p) => (
            <li key={p.id} className={p.id === v.you ? "me" : ""}>
              <Avatar id={p.id} name={p.name} size={26} />
              <span className="name">{p.name}</span>
              {p.id === v.hostId && <span className="tag">host</span>}
              {p.score > 0 && <span className="score">{p.score}</span>}
            </li>
          ))}
        </ul>
        <StandUp />
      </aside>
    </div>
  );
}

function StandUp() {
  return (
    <button className="mg-btn small ghost cc-stand" onClick={() => requestRelease()} title="Leave this table">
      🚶 Leave table
    </button>
  );
}

/* --------------------------------------------------------- investigation */

function Clock({ ms }: { ms: number }) {
  const left = useMsLeft(ms);
  const s = Math.ceil(left / 1000);
  return <span className={`cc-clock ${s <= 30 ? "hurry" : ""}`}>⏱ {Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}</span>;
}

function Investigation({ v }: { v: CluesView }) {
  const [selected, setSelected] = useState<string | null>(null);
  const [linking, setLinking] = useState<string | null>(null);
  const [reading, setReading] = useState<EvidenceCard | null>(null);
  const pinned = v.board.length;
  return (
    <div className="cc-game">
      <div className="cc-casebar">
        <span className="cc-case-title">
          {v.case.icon} {v.case.title}
        </span>
        <span className={`cc-phase ${v.phase}`}>{v.phase === "investigate" ? "🔍 Investigation" : "⚖️ Final answer"}</span>
        <Clock ms={v.endsInMs} />
        <span className="cc-progress" title="Evidence pinned on the board">
          <span className="bar">
            <i style={{ width: `${(pinned / v.totalCards) * 100}%` }} />
          </span>
          {pinned}/{v.totalCards} clues on the board
        </span>
      </div>

      <aside className="cc-left">
        <details className="cc-brief" open>
          <summary>📁 Case file</summary>
          <p>{v.case.intro}</p>
        </details>
        <h3>Suspects</h3>
        {v.case.suspects.map((p) => {
          const mark = v.suspects[p.id];
          const next = mark === undefined ? "suspect" : mark === "suspect" ? "cleared" : "none";
          return (
            <div key={p.id} className={`cc-suspect ${mark ?? ""}`}>
              <span className="cc-mug">{p.icon}</span>
              <div>
                <b>{p.name}</b> <small>{p.role}</small>
                <p>{p.bio}</p>
              </div>
              <button className="cc-mark" onClick={() => gameAction({ type: "suspect", id: p.id, status: next })} title="Suspect → cleared → unmarked">
                {mark === "suspect" ? "❓" : mark === "cleared" ? "✅" : "·"}
              </button>
            </div>
          );
        })}
        <h3>Team</h3>
        <ul className="cc-team">
          {v.team.map((t) => (
            <li key={t.id} className={`${t.id === v.you ? "me" : ""} ${t.here ? "" : "gone"}`}>
              <Avatar id={t.id} name={t.name} size={22} />
              <span>{t.name}</span>
              <small title="Private cards not yet shared">{t.here ? `🃏 ${t.cards}` : "left"}</small>
            </li>
          ))}
        </ul>
        <StandUp />
      </aside>

      <Board v={v} selected={selected} setSelected={setSelected} linking={linking} setLinking={setLinking} onRead={setReading} />

      <aside className="cc-right">
        <h3>
          🔒 Your private evidence <small>({v.hand.length})</small>
        </h3>
        {v.hand.length === 0 && <p className="mg-hint">All your cards are on the board. Help connect them!</p>}
        <div className="cc-hand-cards">
          {v.hand.map((c) => (
            <div
              key={c.id}
              className="cc-card private"
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData("text/clue", c.id);
                e.dataTransfer.effectAllowed = "move";
              }}
            >
              <CardFace c={c} />
              <button className="mg-btn small" onClick={() => gameAction({ type: "publish", card: c.id })}>
                📌 Pin to board
              </button>
            </div>
          ))}
        </div>
        <Hints v={v} />
      </aside>

      <div className="cc-bottom">
        <Chat v={v} />
        <FinalAnswer v={v} />
      </div>

      {reading && <CardReader c={reading} onClose={() => setReading(null)} />}
    </div>
  );
}

function CardFace({ c, short = false }: { c: EvidenceCard; short?: boolean }) {
  return (
    <>
      <div className="cc-card-top">
        <span className="cc-card-icon">{c.icon}</span>
        <span className="cc-card-id">{c.id}</span>
        <span className="cc-card-kind">{EVIDENCE_KIND_LABEL[c.kind]}</span>
      </div>
      <b className="cc-card-title">{c.title}</b>
      <p className={short ? "short" : ""}>{c.text}</p>
    </>
  );
}

function CardReader({ c, onClose }: { c: EvidenceCard; onClose: () => void }) {
  return (
    <div className="cc-reader" onClick={onClose}>
      <div className="cc-card big" onClick={(e) => e.stopPropagation()}>
        <CardFace c={c} />
        <button className="mg-btn small ghost" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- the board */

interface BoardProps {
  v: CluesView;
  selected: string | null;
  setSelected: (id: string | null) => void;
  linking: string | null;
  setLinking: (id: string | null) => void;
  onRead: (c: EvidenceCard) => void;
}

/** Local positions while dragging (the server gets the drop position only). */
type Drag = { kind: "card" | "note"; id: string; x: number; y: number; moved: boolean; startX: number; startY: number };

function Board({ v, selected, setSelected, linking, setLinking, onRead }: BoardProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [noteText, setNoteText] = useState("");

  const toBoard = (clientX: number, clientY: number) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (clientY - r.top) / r.height)) };
  };
  const pos = (kind: "card" | "note", id: string, x: number, y: number) => (drag && drag.kind === kind && drag.id === id ? drag : { x, y });

  const startDrag = (e: ReactPointerEvent, kind: "card" | "note", id: string, x: number, y: number) => {
    if ((e.target as HTMLElement).closest("button")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ kind, id, x, y, moved: false, startX: e.clientX, startY: e.clientY });
  };
  const onMove = (e: ReactPointerEvent) => {
    if (!drag) return;
    const moved = drag.moved || Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 4;
    setDrag({ ...drag, ...toBoard(e.clientX, e.clientY), moved });
  };
  const endDrag = () => {
    if (!drag) return;
    if (drag.moved) gameAction({ type: "move", [drag.kind]: drag.kind === "note" ? Number(drag.id) : drag.id, x: drag.x, y: drag.y });
    else if (drag.kind === "card") clickCard(drag.id);
    setDrag(null);
  };

  const clickCard = (id: string) => {
    if (linking && linking !== id) {
      gameAction({ type: "link", a: linking, b: id });
      setLinking(null);
      setSelected(null);
      return;
    }
    setSelected(selected === id ? null : id);
  };

  const onDrop = (e: DragEvent) => {
    const card = e.dataTransfer.getData("text/clue");
    if (!card) return;
    e.preventDefault();
    gameAction({ type: "publish", card, ...toBoard(e.clientX, e.clientY) });
  };

  const where = new Map(v.board.map((b) => [b.card.id, pos("card", b.card.id, b.x, b.y)]));
  const sel = v.board.find((b) => b.card.id === selected);

  return (
    <section className="cc-center">
      <div className="cc-board-tools">
        {linking ? (
          <span className="cc-linking">
            🧵 Click another card to tie a string to <b>{linking}</b>{" "}
            <button className="mg-link dark" onClick={() => setLinking(null)}>
              cancel
            </button>
          </span>
        ) : sel ? (
          <>
            <b>{sel.card.id}</b>
            <button className="mg-btn small" onClick={() => setLinking(sel.card.id)}>
              🧵 Connect
            </button>
            <button className="mg-btn small ghost" onClick={() => gameAction({ type: "mark", card: sel.card.id })}>
              {sel.suspicious ? "Unmark" : "❗ Suspicious"}
            </button>
            <button className="mg-btn small ghost" onClick={() => onRead(sel.card)}>
              🔎 Read
            </button>
          </>
        ) : (
          <span className="mg-hint">Drag cards here · click a card to connect, mark or read it</span>
        )}
        <form
          className="cc-note-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!noteText.trim()) return;
            gameAction({ type: "note", text: noteText, x: 0.12 + Math.random() * 0.76, y: 0.8 + Math.random() * 0.12 });
            setNoteText("");
          }}
        >
          <input className="mg-input" placeholder="Sticky note…" maxLength={CLUE_LIMITS.note} value={noteText} onChange={(e) => setNoteText(e.target.value)} />
          <button className="mg-btn small" disabled={!noteText.trim()}>
            📝
          </button>
        </form>
      </div>
      <div
        ref={ref}
        className={`cc-board ${linking ? "linking" : ""}`}
        onPointerMove={onMove}
        onPointerUp={endDrag}
        onPointerCancel={() => setDrag(null)}
        onDragOver={(e) => e.preventDefault()}
        onDrop={onDrop}
        onClick={(e) => e.target === e.currentTarget && setSelected(null)}
      >
        <svg className="cc-strings" viewBox="0 0 100 100" preserveAspectRatio="none">
          {v.links.map((l) => {
            const a = where.get(l.a);
            const b = where.get(l.b);
            if (!a || !b) return null;
            return <line key={`${l.a}-${l.b}`} x1={a.x * 100} y1={a.y * 100} x2={b.x * 100} y2={b.y * 100} vectorEffect="non-scaling-stroke" />;
          })}
        </svg>
        {v.board.length === 0 && v.notes.length === 0 && (
          <div className="cc-empty">
            <Penguin look="detective" size={70} />
            <p>The board is empty. Pin your evidence here!</p>
          </div>
        )}
        {v.board.map((b) => {
          const p = where.get(b.card.id)!;
          return (
            <div
              key={b.card.id}
              className={`cc-pin ${b.suspicious ? "sus" : ""} ${selected === b.card.id ? "sel" : ""} ${linking === b.card.id ? "from" : ""}`}
              style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
              onPointerDown={(e) => startDrag(e, "card", b.card.id, b.x, b.y)}
              onDoubleClick={() => onRead(b.card)}
              title={`${b.card.title} — pinned by ${b.byName}${b.dropped ? " (left behind)" : ""}`}
            >
              <i className="tack" />
              <CardFace c={b.card} short />
              <small className="by">
                📌 {b.byName}
                {b.dropped ? " (left)" : ""}
              </small>
              {b.suspicious && <span className="cc-stamp">?!</span>}
            </div>
          );
        })}
        {v.notes.map((n) => {
          const p = pos("note", String(n.id), n.x, n.y);
          return (
            <div key={n.id} className="cc-note" style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }} onPointerDown={(e) => startDrag(e, "note", String(n.id), n.x, n.y)}>
              {n.text}
              <small>— {n.byName}</small>
              {(n.by === v.you || v.isHost) && (
                <button className="cc-note-x" onClick={() => gameAction({ type: "removeNote", id: n.id })} title="Remove note">
                  ✕
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* ------------------------------------------------------- hints, chat, answer */

function Hints({ v }: { v: CluesView }) {
  const level = v.hints.length + 1;
  return (
    <div className="cc-hints">
      <h3>💡 Hints</h3>
      {v.hints.map((h, i) => (
        <p key={i} className="cc-hint">
          <b>Level {i + 1}</b> {h}
        </p>
      ))}
      {v.hintsLeft > 0 ? (
        <button className="mg-btn small ghost" onClick={() => gameAction({ type: "hint" })} title="The whole team sees it; costs the team 5 points">
          Get a level {level} hint (−5 pts)
        </button>
      ) : (
        <p className="mg-hint">No more hints — you've got this!</p>
      )}
    </div>
  );
}

function Chat({ v }: { v: CluesView }) {
  const [text, setText] = useState("");
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [v.chat.length]);
  return (
    <div className="cc-chat">
      <h3>🗨️ Team discussion</h3>
      <div className="cc-chat-list" ref={list}>
        {v.chat.length === 0 && <p className="mg-hint">Say hi! Share what your cards say, ask what others have.</p>}
        {v.chat.map((l, i) => (
          <p key={i} className={l.by === v.you ? "me" : ""}>
            <b style={{ color: l.by === v.you ? undefined : "inherit" }}>{l.name}:</b> {l.text}
          </p>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          gameAction({ type: "chat", text });
          setText("");
        }}
      >
        <input className="mg-input" placeholder="Message your team…" maxLength={CLUE_LIMITS.chat} value={text} onChange={(e) => setText(e.target.value)} />
        <button className="mg-btn small" disabled={!text.trim()}>
          Send
        </button>
      </form>
    </div>
  );
}

function FinalAnswer({ v }: { v: CluesView }) {
  const d = v.draft;
  const voting = v.phase === "conclude";
  const agreed = v.agree.includes(v.you);
  const here = v.players.filter((p) => p.here).length;
  const toggleEvidence = (id: string) => gameAction({ type: "draft", evidence: d.evidence.includes(id) ? d.evidence.filter((e) => e !== id) : [...d.evidence, id] });
  return (
    <div className={`cc-answer ${voting ? "voting" : ""}`}>
      <h3>⚖️ Team conclusion {voting ? "— vote now!" : <small>(anyone can edit; voting opens when time is up)</small>}</h3>
      <div className="cc-answer-row">
        <span className="lbl">Suspect</span>
        {v.case.suspects.map((p) => (
          <button key={p.id} className={`cc-chip ${d.suspect === p.id ? "on" : ""}`} onClick={() => gameAction({ type: "draft", suspect: d.suspect === p.id ? null : p.id })}>
            {p.icon} {p.name}
          </button>
        ))}
      </div>
      <div className="cc-answer-row">
        <span className="lbl">Motive</span>
        {v.case.motives.map((m) => (
          <button key={m.id} className={`cc-chip ${d.motive === m.id ? "on" : ""}`} onClick={() => gameAction({ type: "draft", motive: d.motive === m.id ? null : m.id })}>
            {m.text}
          </button>
        ))}
      </div>
      <div className="cc-answer-row">
        <span className="lbl">Evidence</span>
        {v.board.length === 0 && <span className="mg-hint">Pin cards to the board to use them as evidence.</span>}
        {v.board.map((b) => (
          <button key={b.card.id} className={`cc-chip small ${d.evidence.includes(b.card.id) ? "on" : ""}`} onClick={() => toggleEvidence(b.card.id)} title={b.card.title}>
            {b.card.icon} {b.card.id}
          </button>
        ))}
      </div>
      <div className="cc-answer-row actions">
        <button className={`mg-btn ${agreed ? "" : "big"}`} disabled={!voting || !d.suspect || !d.motive} onClick={() => gameAction({ type: "agree" })}>
          {agreed ? "✋ Take back my vote" : "✋ I agree with this answer"}
        </button>
        <span className="cc-votes">
          {v.agree.length}/{here} agree
          {v.agree.map((id) => {
            const p = v.players.find((x) => x.id === id);
            return p ? <Avatar key={id} id={id} name={p.name} size={20} /> : null;
          })}
        </span>
        {v.isHost && v.phase === "investigate" && (
          <button className="mg-btn small ghost" onClick={() => gameAction({ type: "conclude" })}>
            End investigation now
          </button>
        )}
        {v.isHost && voting && (
          <button className="mg-btn small ghost" disabled={!d.suspect || !d.motive} onClick={() => gameAction({ type: "submit" })}>
            Submit for the team
          </button>
        )}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- reveal */

function CaseReveal({ v }: { v: CluesView }) {
  const r = v.reveal!;
  const res = r.result;
  const culprit = v.case.suspects.find((p) => p.id === r.suspect)!;
  const motive = v.case.motives.find((m) => m.id === r.motive)!;
  const yourSuspect = v.case.suspects.find((p) => p.id === v.draft.suspect);
  const yourMotive = v.case.motives.find((m) => m.id === v.draft.motive);
  const key = r.evidence.filter((e) => e.key);
  const other = r.evidence.filter((e) => !e.key);
  return (
    <div className="mg-body">
      <div className="mg-main cc-reveal">
        <div className="cc-closed">
          <Penguin look="detective" size={96} />
          <div>
            <span className="cc-closed-stamp">CASE CLOSED</span>
            <h2 className="cc-hand">
              {v.case.icon} {v.case.title}
            </h2>
          </div>
        </div>

        <div className="cc-verdict">
          <div className="cc-culprit">
            <span className="cc-mug big">{culprit.icon}</span>
            <div>
              <small>It was…</small>
              <b>{culprit.name}</b>
              <span>{culprit.role}</span>
              <p>Motive: {motive.text}</p>
            </div>
          </div>
          <div className="cc-score">
            <h3>Your team: {res.points.total} pts</h3>
            <ul>
              <li className={res.suspect ? "ok" : "no"}>
                {res.suspect ? "✓" : "✗"} Suspect: {yourSuspect ? yourSuspect.name : "none"} <b>+{res.points.suspect}</b>
              </li>
              <li className={res.motive ? "ok" : "no"}>
                {res.motive ? "✓" : "✗"} Motive: {yourMotive ? yourMotive.text : "none"} <b>+{res.points.motive}</b>
              </li>
              <li className={res.keyFound ? "ok" : "no"}>
                🔑 Key evidence: {res.keyFound}/{res.keyTotal}
                {res.wrong ? `, ${res.wrong} not needed` : ""} <b>+{res.points.evidence}</b>
              </li>
              {res.hintsUsed > 0 && (
                <li className="no">
                  💡 {plural(res.hintsUsed, "hint")} used <b>−{res.points.hints}</b>
                </li>
              )}
            </ul>
          </div>
        </div>

        <h3 className="cc-sub">What really happened</h3>
        <ol className="cc-timeline">
          {r.timeline.map((t, i) => (
            <li key={i} style={{ animationDelay: `${0.15 * i}s` }}>
              <span className="time">{t.time}</span>
              <span>{t.text}</span>
            </li>
          ))}
        </ol>

        <h3 className="cc-sub">How the evidence connects</h3>
        <div className="cc-explain">
          {key.map((e) => (
            <div key={e.id} className={`cc-explain-card key ${e.inDraft ? "used" : ""}`}>
              <span className="cc-card-icon">{e.icon}</span>
              <div>
                <b>
                  {e.id} · {e.title}
                </b>
                {e.inDraft && <span className="tag">in your answer ✓</span>}
                <p>{e.explain}</p>
              </div>
            </div>
          ))}
        </div>
        <h3 className="cc-sub">Red herrings and alibis</h3>
        <div className="cc-explain">
          {other.map((e) => (
            <div key={e.id} className={`cc-explain-card ${e.inDraft ? "wrong" : ""}`}>
              <span className="cc-card-icon">{e.icon}</span>
              <div>
                <b>
                  {e.id} · {e.title}
                </b>
                {e.inDraft && <span className="tag">in your answer</span>}
                <p>{e.explain}</p>
              </div>
            </div>
          ))}
        </div>
        {v.isHost ? (
          <button className="mg-btn big" onClick={() => gameAction({ type: "reset" })}>
            🔍 Next case
          </button>
        ) : (
          <p className="mg-hint">The host can start the next case.</p>
        )}
      </div>
      <aside className="mg-players">
        <h3>Team scores</h3>
        <ul>
          {v.players.map((p) => (
            <li key={p.id} className={p.id === v.you ? "me" : ""}>
              <Avatar id={p.id} name={p.name} size={26} />
              <span className="name">{p.name}</span>
              <span className="score">{p.score}</span>
            </li>
          ))}
        </ul>
        <StandUp />
      </aside>
    </div>
  );
}
