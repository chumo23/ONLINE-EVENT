import { EMOJIS, TWO_TRUTHS_PROMPTS, defaultConfig, type TwoTruthsView } from "@ves/shared";
import { useEffect, useState } from "react";
import { gameAction } from "../../game/minigame";
import { sendEmoji } from "../../game/social";
import { Avatar, Countdown, Leaderboard, Penguin, PlayerList, plural } from "./common";

const cfg = defaultConfig.minigames.twoTruths;
const LETTERS = ["A", "B", "C"];

function Rules() {
  return (
    <ol className="mg-rules">
      <li>Write three things about yourself: two true, one made up ({cfg.prepareSeconds} s).</li>
      <li>One by one, everyone is the storyteller. The others have {cfg.voteSeconds} s to vote for the lie.</li>
      <li>
        Spot the lie: <b>+{cfg.pointsCorrect}</b>. Storyteller: <b>+{cfg.pointsPerFooled}</b> for every person fooled.
      </li>
      <li>After the reveal, the storyteller tells the real stories (use your mic!).</li>
    </ol>
  );
}

function Prepare({ v }: { v: TwoTruthsView }) {
  const [statements, setStatements] = useState<string[]>(v.mine?.statements ?? ["", "", ""]);
  const [lie, setLie] = useState<number | null>(v.mine?.lie ?? null);
  const [saved, setSaved] = useState(!!v.mine);
  const ready = statements.every((s) => s.trim()) && lie !== null;
  return (
    <div className="tt-prepare">
      <div className="tt-form">
        <h2>Write two truths and one lie</h2>
        <p className="mg-hint">Keep it fun — nothing too personal. Tick the one that is the lie.</p>
        {statements.map((s, i) => (
          <label key={i} className={`tt-input ${lie === i ? "lie" : ""}`}>
            <span className="tt-letter">{LETTERS[i]}</span>
            <input
              className="mg-input"
              maxLength={140}
              value={s}
              placeholder={TWO_TRUTHS_PROMPTS[(i * 2 + 1) % TWO_TRUTHS_PROMPTS.length] + "…"}
              onChange={(e) => {
                const next = [...statements];
                next[i] = e.target.value;
                setStatements(next);
                setSaved(false);
              }}
            />
            <button type="button" className={`tt-lie-btn ${lie === i ? "on" : ""}`} onClick={() => (setLie(i), setSaved(false))}>
              {lie === i ? "🤥 The lie" : "Mark as lie"}
            </button>
          </label>
        ))}
        <div className="mg-row">
          <button className="mg-btn big" disabled={!ready || saved} onClick={() => (gameAction({ type: "submit", statements: statements.map((s) => s.trim()), lie }), setSaved(true))}>
            {saved ? "✓ Saved — you can still edit" : v.mine ? "Update" : "I'm ready"}
          </button>
          {v.isHost && (
            <button className="mg-btn ghost" onClick={() => gameAction({ type: "beginVoting" })}>
              Start voting now
            </button>
          )}
        </div>
      </div>
      <aside className="tt-prompts">
        <h4>💡 Need an idea?</h4>
        <ul>
          {TWO_TRUTHS_PROMPTS.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </aside>
    </div>
  );
}

function Round({ v }: { v: TwoTruthsView }) {
  const r = v.round!;
  const [choice, setChoice] = useState<number | null>(null);
  useEffect(() => {
    setChoice(null);
  }, [r.teller]);
  const isTeller = r.teller === v.you;
  const voted = r.myVote !== null;
  return (
    <div className={`tt-round ${r.revealed ? "revealed" : ""}`}>
      <div className="tt-teller">
        <Avatar id={r.teller} name={r.tellerName} size={64} />
        <div>
          <span className="mg-hint">Storyteller</span>
          <h2>{isTeller ? "You!" : r.tellerName}</h2>
          {!r.revealed && <p className="mg-hint">{isTeller ? "The others are voting. Give them some context — without giving it away!" : `${r.tellerName} may add some context. Which one is the lie?`}</p>}
        </div>
        <Penguin look="detective" size={r.revealed ? 96 : 72} className={r.revealed ? "reveal-pop" : "sway"} />
      </div>
      <div className="tt-cards">
        {r.statements.map((text, i) => {
          const isLie = r.revealed && r.liePosition === i;
          const voters = r.votesByPosition?.[i] ?? [];
          const picked = (voted ? r.myVote : choice) === i;
          return (
            <button
              key={i}
              className={`tt-card ${picked ? "picked" : ""} ${r.revealed ? (isLie ? "lie" : "truth") : ""}`}
              disabled={isTeller || voted || r.revealed}
              onClick={() => setChoice(i)}
              style={{ animationDelay: `${i * 0.12}s` }}
            >
              <span className="tt-letter">{LETTERS[i]}</span>
              <span className="tt-text">{text}</span>
              {r.revealed && <span className="tt-stamp">{isLie ? "LIE" : "TRUE"}</span>}
              {r.revealed && (
                <span className="tt-voters">
                  {voters.length ? voters.map((p) => <Avatar key={p.id} id={p.id} name={p.name} size={22} />) : <i>no votes</i>}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {!r.revealed && !isTeller && (
        <div className="mg-row center">
          <button className="mg-btn big" disabled={voted || choice === null} onClick={() => choice !== null && gameAction({ type: "vote", choice })}>
            {voted ? "✓ Vote sent" : "Submit vote"}
          </button>
        </div>
      )}
      {r.revealed && <RevealNote v={v} />}
    </div>
  );
}

function RevealNote({ v }: { v: TwoTruthsView }) {
  const r = v.round!;
  const fooled = (r.votesByPosition ?? []).reduce((n, list, i) => (i === r.liePosition ? n : n + list.length), 0);
  const mine = r.myVote;
  return (
    <div className="tt-result">
      {r.teller === v.you ? (
        <p>
          You fooled <b>{plural(fooled, "person", "people")}</b>: +{fooled * cfg.pointsPerFooled} points. Now tell them the real stories!
        </p>
      ) : mine === null ? (
        <p>You didn&rsquo;t vote this time.</p>
      ) : mine === r.liePosition ? (
        <p className="good">🕵️ You caught the lie! +{cfg.pointsCorrect} points</p>
      ) : (
        <p className="bad">Fooled you! 😄</p>
      )}
      <p className="mg-hint">{r.tellerName} can now explain the stories. The host moves on when you&rsquo;re ready.</p>
    </div>
  );
}

function Reactions() {
  return (
    <div className="mg-reactions" aria-label="Reactions">
      {EMOJIS.slice(0, 7).map((e) => (
        <button key={e} onClick={() => sendEmoji(e)} title="React (shows above your head)">
          {e}
        </button>
      ))}
    </div>
  );
}

export function TwoTruthsGame({ v }: { v: TwoTruthsView }) {
  const r = v.round;
  const timer =
    v.phase === "prepare" ? <Countdown ms={v.prepareEndsInMs} total={cfg.prepareSeconds} /> : v.phase === "vote" && r ? <Countdown ms={r.endsInMs} total={cfg.voteSeconds} /> : null;
  const top =
    v.phase === "prepare"
      ? `Writing · ${v.submitted.length} / ${v.players.filter((p) => p.here).length} ready`
      : r && (v.phase === "vote" || v.phase === "reveal")
        ? `Round ${v.roundNo} of ${v.totalRounds}${v.phase === "vote" ? ` · ${r.votedCount} / ${r.voterCount} voted` : ""}`
        : v.phase === "final"
          ? "Game over"
          : "Getting ready";
  return (
    <div className={`mg-game tt phase-${v.phase}`}>
      <div className="mg-subhead">
        <span className="mg-phase">{top}</span>
        {timer}
      </div>
      <div className="mg-body">
        <PlayerList
          players={v.players}
          hostId={v.hostId}
          you={v.you}
          note={v.phase === "prepare" ? (p) => (v.submitted.includes(p.id) ? "✓ ready" : "writing…") : undefined}
        />
        <main className="mg-main" key={`${v.phase}-${r?.teller ?? ""}`}>
          {v.phase === "lobby" && (
            <div className="mg-wait">
              <Penguin look="detective" size={110} className="sway" />
              <h2>Who&rsquo;s telling the truth?</h2>
              <Rules />
              {v.isHost ? (
                <button className="mg-btn big" disabled={v.players.filter((p) => p.here).length < 2} onClick={() => gameAction({ type: "start" })}>
                  🕵️ Start the game
                </button>
              ) : (
                <p>{v.hostName ? `Waiting for ${v.hostName} to start.` : "Waiting for a host."}</p>
              )}
            </div>
          )}
          {v.phase === "prepare" && <Prepare v={v} />}
          {(v.phase === "vote" || v.phase === "reveal") && r && <Round v={v} />}
          {v.phase === "final" && (
            <div className="tt-final">
              <Penguin look="detective" size={110} className="bounce" />
              <h2>Case closed!</h2>
              {!!v.awards?.length && (
                <div className="mg-awards">
                  {v.awards.map((a) => (
                    <div key={a.title} className="mg-award">
                      <span>{a.title === "Best Detective" ? "🔍" : "🎭"}</span>
                      <b>{a.title}</b>
                      <em>{a.name}</em>
                      <small>{a.detail}</small>
                    </div>
                  ))}
                </div>
              )}
              <Leaderboard players={v.players} />
            </div>
          )}
          {v.isHost && (v.phase === "vote" || v.phase === "reveal") && (
            <div className="mg-row center mg-host-actions">
              {v.phase === "vote" ? (
                <button className="mg-btn ghost" onClick={() => gameAction({ type: "reveal" })}>
                  Reveal now
                </button>
              ) : (
                <button className="mg-btn" onClick={() => gameAction({ type: "next" })}>
                  Next storyteller ▶
                </button>
              )}
              <button className="mg-btn ghost" onClick={() => gameAction({ type: "finish" })}>
                Finish game
              </button>
            </div>
          )}
        </main>
      </div>
      {v.phase !== "lobby" && <Reactions />}
    </div>
  );
}
