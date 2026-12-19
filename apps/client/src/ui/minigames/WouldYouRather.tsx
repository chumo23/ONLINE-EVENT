import { RATHER_LIMITS, type RatherView } from "@ves/shared";
import { useState } from "react";
import { gameAction } from "../../game/minigame";
import { Avatar, Countdown, Penguin, plural } from "./common";

/**
 * "Would You Rather": one question with two options, everyone picks within 15 s without seeing
 * the others, then the split is shown with faces and the host invites people to say why.
 * No right answers, no points.
 */
export function WouldYouRatherGame({ v }: { v: RatherView }) {
  return (
    <div className="mg-body">
      <div className="mg-main">
        {v.phase === "lobby" && <Lobby v={v} />}
        {(v.phase === "vote" || v.phase === "results") && <Question v={v} />}
        {v.phase === "end" && <Summary v={v} />}
      </div>
      {/* No points in this game: just who's here. */}
      <aside className="mg-players">
        <h3>In the room</h3>
        <ul>
          {v.players
            .filter((p) => p.here)
            .map((p) => (
              <li key={p.id} className={p.id === v.you ? "me" : ""}>
                <Avatar id={p.id} name={p.name} size={26} />
                <span className="name">{p.name}</span>
                {p.id === v.hostId && <span className="tag">host</span>}
                {v.phase === "vote" && p.id === v.you && v.myVote !== null && <span className="tag">✓</span>}
              </li>
            ))}
        </ul>
      </aside>
    </div>
  );
}

function HostTips() {
  return (
    <div className="wyr-tips">
      <b>🎙️ Host tips</b>
      <ul>
        <li>Start light and funny, then go deeper.</li>
        <li>The interesting part is <i>why</i> people chose, not what.</li>
        <li>Invite someone from each side — respect every view, no "right" answers.</li>
        <li>Nobody has to speak if they don't want to.</li>
      </ul>
    </div>
  );
}

function Lobby({ v }: { v: RatherView }) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  if (!v.isHost) {
    return (
      <div className="mg-center">
        <Penguin size={110} />
        <h2 className="mg-hand">Would you rather…?</h2>
        <p>{v.hostName ? `${v.hostName} is getting the questions ready.` : "Nobody is hosting yet — press “Become host” to start."}</p>
        <ol className="wyr-rules">
          <li>Each round shows one question with two options.</li>
          <li>Pick the one you'd rather within 15 seconds — nobody sees your choice yet.</li>
          <li>Then everyone sees how the room split, with faces.</li>
          <li>The host may invite you to share why. Sharing is always optional.</li>
          <li>No right or wrong answers, no points — just getting to know each other.</li>
        </ol>
      </div>
    );
  }
  const qs = v.questions ?? [];
  return (
    <div className="wyr-lobby">
      <div className="wyr-lobby-head">
        <h2 className="mg-hand">Your questions ({qs.length})</h2>
        <button className="mg-btn small ghost" onClick={() => gameAction({ type: "newSet" })}>
          🎲 New set
        </button>
        <button className="mg-btn big" disabled={!qs.length} onClick={() => gameAction({ type: "start" })}>
          ▶ Start
        </button>
      </div>
      <ol className="wyr-list">
        {qs.map((q, i) => (
          <li key={`${i}-${q.a}`} className={q.deep ? "deep" : "fun"}>
            <span className="tag">{q.deep ? "deeper" : "warm-up"}</span>
            <span>
              <b>{q.a}</b> <i>or</i> <b>{q.b}</b>
            </span>
            <button className="mg-link dark" onClick={() => gameAction({ type: "remove", index: i })} title="Remove">
              ✕
            </button>
          </li>
        ))}
      </ol>
      <form
        className="wyr-add"
        onSubmit={(e) => {
          e.preventDefault();
          gameAction({ type: "add", a, b, deep: true });
          setA("");
          setB("");
        }}
      >
        <span>Add your own:</span>
        <input className="mg-input" placeholder="Option A" maxLength={RATHER_LIMITS.option} value={a} onChange={(e) => setA(e.target.value)} />
        <i>or</i>
        <input className="mg-input" placeholder="Option B" maxLength={RATHER_LIMITS.option} value={b} onChange={(e) => setB(e.target.value)} />
        <button className="mg-btn small" disabled={!a.trim() || !b.trim()}>
          Add
        </button>
      </form>
      <HostTips />
    </div>
  );
}

function Question({ v }: { v: RatherView }) {
  const q = v.question!;
  const r = v.results;
  const here = v.players.filter((p) => p.here).length;
  const total = r ? r.a.length + r.b.length : 0;
  const pct = (n: number) => (total ? Math.round((n / total) * 100) : 0);
  const sides = [
    { key: 0 as const, text: q.a, people: r?.a ?? [] },
    { key: 1 as const, text: q.b, people: r?.b ?? [] },
  ];
  return (
    <div className="wyr-round">
      <div className="wyr-top">
        <span className="mg-phase">
          Question {v.index + 1} of {v.count}
          {q.deep ? " · deeper" : " · warm-up"}
        </span>
        {v.phase === "vote" ? <Countdown ms={v.voteEndsInMs} total={15} /> : <span className="wyr-closed">Votes are in!</span>}
      </div>
      <h2 className="wyr-title mg-hand">Would you rather…</h2>
      <div className={`wyr-options ${r ? "revealed" : ""}`}>
        {sides.map((s, i) => (
          <div key={s.key} className="wyr-side-wrap">
            <button
              className={`wyr-option ${s.key === 0 ? "a" : "b"} ${v.myVote === s.key ? "mine" : ""}`}
              disabled={v.phase !== "vote"}
              onClick={() => gameAction({ type: "vote", choice: s.key })}
            >
              <span className="wyr-letter">{s.key === 0 ? "A" : "B"}</span>
              <span className="wyr-text">{s.text}</span>
              {v.myVote === s.key && <span className="wyr-picked">✓ your pick</span>}
              {r && (
                <span className="wyr-result">
                  <span className="wyr-pct">{pct(s.people.length)}%</span>
                  <span className="wyr-count">{plural(s.people.length, "person", "people")}</span>
                  <span className="wyr-bar">
                    <i style={{ width: `${pct(s.people.length)}%` }} />
                  </span>
                </span>
              )}
            </button>
            {r && (
              <div className="wyr-faces">
                {s.people.map((p) => (
                  <button
                    key={p.id}
                    className={`wyr-face ${v.spotlight?.id === p.id ? "on" : ""}`}
                    disabled={!v.isHost}
                    title={v.isHost ? `Invite ${p.name} to share why` : p.name}
                    onClick={() => gameAction({ type: "spotlight", id: v.spotlight?.id === p.id ? null : p.id })}
                  >
                    <Avatar id={p.id} name={p.name} size={34} />
                    <small>{p.name}</small>
                  </button>
                ))}
              </div>
            )}
            {i === 0 && <span className="wyr-or">OR</span>}
          </div>
        ))}
      </div>

      {v.phase === "vote" && (
        <p className="wyr-status">
          {v.votedCount}/{here} have chosen · {v.myVote === null ? "Pick one! (you can change your mind until time's up)" : "Waiting for the others…"}
        </p>
      )}

      {v.spotlight && (
        <div className="wyr-spotlight">
          <Avatar id={v.spotlight.id} name={v.spotlight.name} size={44} />
          <div>
            <b>🎤 {v.spotlight.id === v.you ? "You're invited to share!" : `${v.spotlight.name}, would you like to share?`}</b>
            <span>
              Why {v.spotlight.choice === null ? "this one" : <>“{v.spotlight.choice === 0 ? q.a : q.b}”</>}? (Only if you want to — unmute and tell us.)
            </span>
          </div>
        </div>
      )}
      {r && !v.spotlight && <p className="wyr-status">{v.isHost ? "Click a face to invite someone to share why they chose it." : "Why did you choose it? The host may invite a few people to share."}</p>}

      {v.isHost && (
        <div className="wyr-host">
          {v.phase === "vote" && (
            <button className="mg-btn ghost small" onClick={() => gameAction({ type: "reveal" })}>
              Show results now
            </button>
          )}
          {v.phase === "results" && (
            <button className="mg-btn big" onClick={() => gameAction({ type: "next" })}>
              {v.index + 1 >= v.count ? "Finish" : "Next question ▶"}
            </button>
          )}
          <button className="mg-btn ghost small" onClick={() => gameAction({ type: "end" })}>
            End game
          </button>
          <AddQuick />
        </div>
      )}
    </div>
  );
}

/** Host: slip in a question right after this one. */
function AddQuick() {
  const [open, setOpen] = useState(false);
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  if (!open)
    return (
      <button className="mg-link dark" onClick={() => setOpen(true)}>
        + add a question next
      </button>
    );
  return (
    <form
      className="wyr-add"
      onSubmit={(e) => {
        e.preventDefault();
        gameAction({ type: "add", a, b, deep: true });
        setA("");
        setB("");
        setOpen(false);
      }}
    >
      <input className="mg-input" placeholder="Option A" maxLength={RATHER_LIMITS.option} value={a} onChange={(e) => setA(e.target.value)} autoFocus />
      <i>or</i>
      <input className="mg-input" placeholder="Option B" maxLength={RATHER_LIMITS.option} value={b} onChange={(e) => setB(e.target.value)} />
      <button className="mg-btn small" disabled={!a.trim() || !b.trim()}>
        Add
      </button>
    </form>
  );
}

function Summary({ v }: { v: RatherView }) {
  return (
    <div className="wyr-summary">
      <div className="mg-center">
        <Penguin size={90} />
        <h2 className="mg-hand">That's how this room thinks!</h2>
        <p>No right answers — thanks for sharing.</p>
      </div>
      <ol className="wyr-history">
        {v.history.map((h, i) => {
          const total = h.countA + h.countB || 1;
          return (
            <li key={i}>
              <span className={`side a ${h.youPicked === 0 ? "mine" : ""}`}>{h.a}</span>
              <span className="split">
                <i className="a" style={{ width: `${(h.countA / total) * 100}%` }}>
                  {h.countA}
                </i>
                <i className="b" style={{ width: `${(h.countB / total) * 100}%` }}>
                  {h.countB}
                </i>
              </span>
              <span className={`side b ${h.youPicked === 1 ? "mine" : ""}`}>{h.b}</span>
            </li>
          );
        })}
      </ol>
      {v.isHost && (
        <div className="wyr-host">
          <button className="mg-btn big" onClick={() => gameAction({ type: "reset" })}>
            Play again
          </button>
        </div>
      )}
    </div>
  );
}
