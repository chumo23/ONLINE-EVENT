import { STORY_HINTS, STORY_REACTIONS, STORY_THEMES, defaultConfig, type StoryReaction, type StoryRelayView } from "@ves/shared";
import { useEffect, useRef, useState } from "react";
import { gameAction } from "../../game/minigame";
import { Avatar, Countdown, Penguin, colorFor } from "./common";

const cfg = defaultConfig.minigames.storyRelay;
const CATEGORY_ICON: Record<string, string> = { Object: "🎁", Character: "🧑‍🎤", Event: "⚡", Location: "📍", Custom: "⭐" };

/** Highlights the keyword inside a sentence (case-insensitive). */
function withKeyword(text: string, keyword: string) {
  const i = keyword ? text.toLowerCase().indexOf(keyword.toLowerCase()) : -1;
  if (i < 0) return text;
  return (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + keyword.length)}</mark>
      {text.slice(i + keyword.length)}
    </>
  );
}

function HostSetup({ v }: { v: StoryRelayView }) {
  const [theme, setTheme] = useState(v.theme);
  const [opening, setOpening] = useState(v.opening);
  const [hints, setHints] = useState((v.customHints ?? []).join(", "));
  const [seconds, setSeconds] = useState(v.turnSeconds);
  const hintList = hints.split(",").map((h) => h.trim()).filter(Boolean);
  const save = () => gameAction({ type: "setup", theme: theme.trim() || v.theme, opening: opening.trim(), hints: hintList, turnSeconds: seconds });
  const changed =
    (theme.trim() || v.theme) !== v.theme || opening.trim() !== v.opening || hintList.join("|") !== (v.customHints ?? []).join("|") || seconds !== v.turnSeconds;
  const here = v.players.filter((p) => p.here).length;
  return (
    <div className="sr-setup">
      <label>
        <span>Story theme</span>
        <input className="mg-input" maxLength={80} value={theme} onChange={(e) => setTheme(e.target.value)} />
      </label>
      <div className="sr-chips">
        {STORY_THEMES.map((t) => (
          <button key={t} className="mg-chip" onClick={() => setTheme(t)}>
            {t}
          </button>
        ))}
      </div>
      <label>
        <span>Opening sentence</span>
        <textarea className="mg-input" rows={2} maxLength={220} value={opening} placeholder="It was a quiet night in Snow Town, until…" onChange={(e) => setOpening(e.target.value)} />
      </label>
      <label>
        <span>Your own hints (optional, comma separated)</span>
        <input className="mg-input" value={hints} placeholder="Snowball fight, Lost passport, Grandma" onChange={(e) => setHints(e.target.value)} />
      </label>
      <label className="sr-seconds">
        <span>Time per turn: {seconds} s</span>
        <input type="range" min={cfg.turnSecondsMin} max={cfg.turnSecondsMax} step={5} value={seconds} onChange={(e) => setSeconds(Number(e.target.value))} />
      </label>
      <div className="mg-row">
        <button className="mg-btn ghost" disabled={!changed} onClick={save}>
          Save
        </button>
        <button className="mg-btn big" disabled={changed || !v.opening || here === 0} onClick={() => gameAction({ type: "start" })}>
          📖 Start the story ({here} {here === 1 ? "writer" : "writers"})
        </button>
      </div>
      {(changed || !v.opening) && <p className="mg-hint">{changed ? "Save your changes first." : "Write and save an opening sentence first."}</p>}
      <details className="sr-hint-list">
        <summary>Built-in hints players can get</summary>
        {Object.entries(STORY_HINTS).map(([cat, list]) => (
          <p key={cat}>
            {CATEGORY_ICON[cat]} <b>{cat}:</b> {list.join(" · ")}
          </p>
        ))}
      </details>
    </div>
  );
}

function Storybook({ v, reactions }: { v: StoryRelayView; reactions: boolean }) {
  const end = useRef<HTMLDivElement>(null);
  const count = v.lines.length;
  useEffect(() => {
    // While writing, follow the newest sentence (the finished book opens at the top, with the awards).
    if (!reactions) end.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [count, reactions]);
  return (
    <div className="sr-book">
      <h3 className="sr-title">{v.theme}</h3>
      <p className="sr-line opening">{v.opening}</p>
      {v.lines.map((l, i) => (
        <div key={i} className={`sr-line page-turn ${l.skipped ? "skipped" : ""}`} style={{ borderColor: colorFor(l.by) }}>
          <span className="sr-by">
            <Avatar id={l.by} name={l.name} size={20} /> {l.name}
          </span>
          {l.skipped ? <i>…ran out of time ⏰</i> : <span>{withKeyword(l.text, l.keyword)}</span>}
          {reactions && !l.skipped && (
            <span className="sr-react">
              {(Object.keys(STORY_REACTIONS) as StoryReaction[]).map((k) => (
                <button
                  key={k}
                  className={l.mine.includes(k) ? "on" : ""}
                  disabled={l.by === v.you}
                  title={STORY_REACTIONS[k].award}
                  onClick={() => gameAction({ type: "react", line: i, kind: k })}
                >
                  {STORY_REACTIONS[k].emoji} {l.reactions[k] || ""}
                </button>
              ))}
            </span>
          )}
        </div>
      ))}
      <div ref={end} />
    </div>
  );
}

function Writing({ v }: { v: StoryRelayView }) {
  const [text, setText] = useState("");
  const writer = v.order[v.turn];
  const mine = writer?.id === v.you;
  useEffect(() => {
    setText("");
  }, [v.turn]);
  const kw = v.myKeyword;
  const usesKeyword = !!kw && text.toLowerCase().includes(kw.text.toLowerCase());
  return (
    <div className="sr-writing">
      <Storybook v={v} reactions={false} />
      <aside className="sr-side">
        {mine && kw ? (
          <div className="sr-keyword">
            <span className="mg-hint">Your secret keyword</span>
            <b>
              {CATEGORY_ICON[kw.category]} {kw.text}
            </b>
            <small>{kw.category}</small>
            <button className="mg-btn ghost small" disabled={!v.canSwap} onClick={() => gameAction({ type: "swapHint" })}>
              {v.canSwap ? "🔄 Swap once" : "Swapped"}
            </button>
          </div>
        ) : (
          <div className="sr-keyword locked">
            <span>🔒</span>
            <b>{writer ? `${writer.name} is writing…` : "…"}</b>
            <small>Their keyword is a secret</small>
          </div>
        )}
      </aside>
      {mine && (
        <form
          className="sr-input"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) gameAction({ type: "write", text: text.trim() });
          }}
        >
          <span className="sr-prompt">{v.isLast ? "✨ You write the ending!" : "Continue the story"}</span>
          <input className="mg-input" autoFocus maxLength={220} value={text} onChange={(e) => setText(e.target.value)} placeholder={kw ? `Use “${kw.text}” in your sentence…` : ""} />
          <button className="mg-btn" disabled={!text.trim()}>
            Add ✍️
          </button>
          {text && !usesKeyword && <span className="mg-hint warn">Try to use your keyword!</span>}
        </form>
      )}
    </div>
  );
}

export function StoryRelayGame({ v }: { v: StoryRelayView }) {
  const timer = v.phase === "writing" ? <Countdown ms={v.turnEndsInMs} total={v.turnSeconds} /> : null;
  const writer = v.order[v.turn];
  const top =
    v.phase === "writing" ? `Turn ${v.turn + 1} of ${v.order.length} · ${writer?.id === v.you ? "your turn!" : `${writer?.name ?? ""} is writing`}` : v.phase === "final" ? "The End" : "Getting ready";
  return (
    <div className={`mg-game sr phase-${v.phase}`}>
      <div className="mg-subhead">
        <span className="mg-phase">{top}</span>
        {timer}
      </div>
      <div className="mg-body">
        <aside className="mg-players">
          <h4>{v.phase === "lobby" ? "Writers" : "Turn order"}</h4>
          <ul>
            {(v.phase === "lobby" ? v.players.filter((p) => p.here).map((p) => ({ id: p.id, name: p.name })) : v.order).map((p, i) => (
              <li key={p.id} className={`${v.phase === "writing" && i === v.turn ? "now" : ""} ${v.phase !== "lobby" && i < v.turn ? "done" : ""} ${p.id === v.you ? "me" : ""}`}>
                <span className="rank">{v.phase === "lobby" ? "•" : i + 1}</span>
                <Avatar id={p.id} name={p.name} size={28} />
                <span className="name">
                  {p.name}
                  {p.id === v.hostId && <em className="mg-host-tag">host</em>}
                </span>
                {v.phase === "writing" && i === v.turn && <span className="note">✍️</span>}
              </li>
            ))}
          </ul>
        </aside>
        <main className="mg-main" key={v.phase}>
          {v.phase === "lobby" &&
            (v.isHost ? (
              <HostSetup v={v} />
            ) : (
              <div className="mg-wait">
                <Penguin look="storyteller" size={110} className="bounce" />
                <h2>Story Relay</h2>
                <p>
                  Theme: <b>{v.theme}</b>
                </p>
                <ol className="mg-rules">
                  <li>The host writes the first sentence.</li>
                  <li>In a random order, everyone adds one sentence using a secret keyword ({cfg.turnSecondsMin}–{cfg.turnSecondsMax} s).</li>
                  <li>Stuck? Swap your keyword once. Too slow? Your turn is skipped.</li>
                  <li>The last writer creates the ending — then vote for your favourite lines!</li>
                </ol>
                <p className="mg-hint">{v.hostName ? `${v.hostName} is setting up the story.` : "Waiting for a host."}</p>
              </div>
            ))}
          {v.phase === "writing" && <Writing v={v} />}
          {v.phase === "final" && (
            <div className="sr-final">
              <div className="sr-final-head">
                <Penguin look="storyteller" size={90} className="bounce" />
                <div>
                  <h2>The End 📖</h2>
                  <p className="mg-hint">React to your favourite sentences: 😂 funniest, 🌀 best plot twist, 💡 most creative.</p>
                </div>
              </div>
              {!!v.awards?.length && (
                <div className="mg-awards">
                  {v.awards.map((a) => (
                    <div key={a.title} className="mg-award">
                      <b>{a.title}</b>
                      <em>{a.name}</em>
                      <small>&ldquo;{a.text}&rdquo;</small>
                    </div>
                  ))}
                </div>
              )}
              <Storybook v={v} reactions />
            </div>
          )}
          {v.isHost && v.phase === "writing" && (
            <div className="mg-row center mg-host-actions">
              <button className="mg-btn ghost" onClick={() => gameAction({ type: "end" })}>
                End the story now
              </button>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
