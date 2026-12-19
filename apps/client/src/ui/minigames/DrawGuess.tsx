import { defaultConfig, type DrawGuessView } from "@ves/shared";
import { useEffect, useRef, useState } from "react";
import { gameAction, useMiniGameStore } from "../../game/minigame";
import { Avatar, Countdown, Leaderboard, Penguin, PlayerList, plural } from "./common";

const cfg = defaultConfig.minigames.drawGuess;
/** Drawing resolution of one box (the image sent to the server is this size). */
const BOX_PX = 160;
const INK = "#1d2b44";

interface Stroke {
  erase: boolean;
  pts: number[];
}

/** My sketches this round, by box (kept outside React so strokes never cause re-renders). */
const sketches = new Map<number, { strokes: Stroke[]; url: string | null }>();
const sketchOf = (i: number) => {
  let s = sketches.get(i);
  if (!s) sketches.set(i, (s = { strokes: [], url: null }));
  return s;
};

function paint(canvas: HTMLCanvasElement, strokes: Stroke[], image?: HTMLImageElement | null) {
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, BOX_PX, BOX_PX);
  if (image) g.drawImage(image, 0, 0, BOX_PX, BOX_PX);
  g.lineCap = "round";
  g.lineJoin = "round";
  for (const s of strokes) {
    g.strokeStyle = s.erase ? "#fff" : INK;
    g.lineWidth = s.erase ? 16 : 4;
    g.beginPath();
    g.moveTo(s.pts[0]!, s.pts[1]!);
    for (let i = 2; i < s.pts.length; i += 2) g.lineTo(s.pts[i]!, s.pts[i + 1]!);
    if (s.pts.length === 2) g.lineTo(s.pts[0]! + 0.1, s.pts[1]!);
    g.stroke();
  }
}

/** Compact image of a box for the server (WebP where supported). */
function exportBox(canvas: HTMLCanvasElement): string | null {
  for (const [type, q] of [["image/webp", 0.7], ["image/jpeg", 0.6]] as const) {
    const url = canvas.toDataURL(type, q);
    if (url.startsWith(`data:${type}`) && url.length < 40_000) return url;
  }
  const png = canvas.toDataURL("image/png");
  return png.length < 40_000 ? png : null;
}

/** One numbered drawing box. Only the open box takes strokes. */
function SketchBox({ index, active, tool, serverImage, onDrawn }: { index: number; active: boolean; tool: "pen" | "eraser"; serverImage: string | null; onDrawn: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef<Stroke | null>(null);
  const base = useRef<HTMLImageElement | null>(null);

  // After a reload the strokes are gone: start from the image the server kept.
  useEffect(() => {
    const s = sketchOf(index);
    const canvas = ref.current!;
    if (!s.strokes.length && serverImage) {
      const img = new Image();
      img.onload = () => {
        base.current = img;
        s.url = serverImage;
        paint(canvas, s.strokes, img);
      };
      img.src = serverImage;
    } else paint(canvas, s.strokes, base.current);
  }, [index, serverImage]);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * BOX_PX, ((e.clientY - r.top) / r.height) * BOX_PX] as const;
  };

  return (
    <div className={`dg-box ${active ? "active" : ""}`}>
      <span className="dg-num">{index + 1}</span>
      <canvas
        ref={ref}
        width={BOX_PX}
        height={BOX_PX}
        onPointerDown={(e) => {
          if (!active) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const [x, y] = point(e);
          drawing.current = { erase: tool === "eraser", pts: [x, y] };
          sketchOf(index).strokes.push(drawing.current);
          paint(e.currentTarget, sketchOf(index).strokes, base.current);
        }}
        onPointerMove={(e) => {
          if (!drawing.current) return;
          const [x, y] = point(e);
          drawing.current.pts.push(x, y);
          paint(e.currentTarget, sketchOf(index).strokes, base.current);
        }}
        onPointerUp={() => {
          if (!drawing.current) return;
          drawing.current = null;
          onDrawn();
        }}
      />
    </div>
  );
}

function sendBox(index: number) {
  const canvas = document.querySelector<HTMLCanvasElement>(`.dg-grid .dg-box:nth-child(${index + 1}) canvas`);
  if (!canvas) return;
  const s = sketchOf(index);
  s.url = exportBox(canvas);
  gameAction({ type: "draw", index, image: s.url });
}

function Rules() {
  return (
    <ol className="mg-rules">
      <li>The host reads out {cfg.items} things, one by one, within {cfg.drawSeconds} seconds.</li>
      <li>Draw each one fast in its numbered box. No words, letters or hints!</li>
      <li>Then the host asks &ldquo;What was item No. 7?&rdquo;. Check your own drawing and answer within {cfg.answerSeconds} s.</li>
      <li>1 point per correct answer. Finally, compare everyone&rsquo;s drawings.</li>
    </ol>
  );
}

function HostLobby({ v }: { v: DrawGuessView }) {
  const [text, setText] = useState((v.items ?? []).join("\n"));
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (!dirty) setText((v.items ?? []).join("\n"));
  }, [v.items, dirty]);
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const players = v.players.filter((p) => p.here && p.id !== v.hostId).length;
  return (
    <div className="dg-host-lobby">
      <div>
        <h3>Your secret list ({lines.length} / {cfg.items})</h3>
        <p className="mg-hint">Only you can see this. One item per line.</p>
        <textarea
          className="dg-list"
          value={text}
          rows={12}
          onChange={(e) => {
            setText(e.target.value);
            setDirty(true);
          }}
        />
        <div className="mg-row">
          <button className="mg-btn ghost" onClick={() => (setDirty(false), gameAction({ type: "randomItems" }))}>
            🎲 Random list
          </button>
          {dirty && (
            <button className="mg-btn" disabled={lines.length !== cfg.items} onClick={() => (gameAction({ type: "setItems", items: lines }), setDirty(false))}>
              Save list
            </button>
          )}
        </div>
      </div>
      <div className="dg-host-start">
        <Rules />
        <button className="mg-btn big" disabled={dirty || players === 0} onClick={() => gameAction({ type: "start" })}>
          ✏️ Start drawing ({plural(players, "player")})
        </button>
        {players === 0 && <p className="mg-hint">Wait for players to walk in.</p>}
        {dirty && <p className="mg-hint">Save the list first.</p>}
      </div>
    </div>
  );
}

function HostDrawing({ v }: { v: DrawGuessView }) {
  const items = v.items ?? [];
  return (
    <div className="dg-host-drawing">
      <div className="dg-readout">
        <span>Read out item No. {v.current + 1}</span>
        <strong>{items[v.current]}</strong>
        <div className="mg-row">
          <button className="mg-btn big" disabled={v.current >= items.length - 1} onClick={() => gameAction({ type: "next" })}>
            Next item ▶
          </button>
          <button className="mg-btn ghost" onClick={() => gameAction({ type: "endDrawing" })}>
            Stop drawing
          </button>
        </div>
      </div>
      <ol className="dg-host-list">
        {items.map((it, i) => (
          <li key={i} className={i === v.current ? "now" : i < v.current ? "done" : ""}>
            <b>{i + 1}</b> {it}
          </li>
        ))}
      </ol>
    </div>
  );
}

function PlayerDrawing({ v }: { v: DrawGuessView }) {
  const mine = useMiniGameStore((s) => s.mine);
  const [tool, setTool] = useState<"pen" | "eraser">("pen");
  const locked = v.phase !== "drawing";
  return (
    <div className="dg-sketchbook">
      <div className="dg-tools">
        <span className="dg-progress">
          Item <b>{v.current + 1}</b> / {v.itemCount}
        </span>
        <button className={`mg-tool ${tool === "pen" ? "on" : ""}`} onClick={() => setTool("pen")} title="Pen">
          ✏️ Pen
        </button>
        <button className={`mg-tool ${tool === "eraser" ? "on" : ""}`} onClick={() => setTool("eraser")} title="Eraser">
          🧽 Eraser
        </button>
        <button
          className="mg-tool"
          title="Undo the last stroke"
          onClick={() => {
            const s = sketchOf(v.current);
            if (!s.strokes.pop()) return;
            const canvas = document.querySelector<HTMLCanvasElement>(`.dg-grid .dg-box:nth-child(${v.current + 1}) canvas`);
            if (canvas) paint(canvas, s.strokes);
            sendBox(v.current);
          }}
        >
          ↩ Undo
        </button>
        <span className="mg-hint">No words or letters — pictures only!</span>
      </div>
      <div className="dg-grid">
        {Array.from({ length: v.itemCount }, (_, i) => (
          <SketchBox key={i} index={i} active={!locked && i === v.current} tool={tool} serverImage={mine?.[i] ?? null} onDrawn={() => sendBox(i)} />
        ))}
      </div>
    </div>
  );
}

function Guessing({ v }: { v: DrawGuessView }) {
  const mine = useMiniGameStore((s) => s.mine);
  const [answer, setAnswer] = useState("");
  const q = v.question;
  useEffect(() => {
    setAnswer("");
  }, [q?.index]);
  const left = cfg.items - v.askedCount;

  if (v.isHost) {
    return (
      <div className="dg-guess host">
        {q ? (
          <div className="dg-question">
            <span className="dg-q-label">Question {v.askedCount}</span>
            <h2>What was item No. {q.index + 1}?</h2>
            <p className="dg-answer-key">
              Answer: <b>{v.items?.[q.index]}</b>
            </p>
            {!q.revealed ? (
              <p>
                {q.answeredCount} / {q.total} answered
              </p>
            ) : (
              <AnswerList q={q} />
            )}
          </div>
        ) : (
          <div className="dg-question">
            <Penguin look="artist" size={90} className="bounce" />
            <h2>Drawing time is over!</h2>
            <p>Pick a random number and ask everyone what it was.</p>
          </div>
        )}
        <div className="mg-row center">
          {q && !q.revealed ? (
            <button className="mg-btn big" onClick={() => gameAction({ type: "reveal" })}>
              Reveal answer now
            </button>
          ) : (
            <button className="mg-btn big" disabled={left === 0} onClick={() => gameAction({ type: "ask" })}>
              🎲 Random number {left > 0 ? `(${left} left)` : ""}
            </button>
          )}
          <button className="mg-btn ghost" onClick={() => gameAction({ type: "results" })}>
            🏆 Show results
          </button>
        </div>
      </div>
    );
  }

  if (!q) {
    return (
      <div className="dg-guess">
        <Penguin look="artist" size={90} className="bounce" />
        <h2>Pens down! 🔒</h2>
        <p>Your drawings are locked. The host will ask about a random number — look at your sketches below.</p>
        <MiniGallery mine={mine} />
      </div>
    );
  }
  const myImage = sketches.get(q.index)?.url ?? mine?.[q.index] ?? null;
  return (
    <div className="dg-guess">
      <span className="dg-q-label">Question {v.askedCount}</span>
      <h2>What was item No. {q.index + 1}?</h2>
      <div className="dg-enlarged">{myImage ? <img src={myImage} alt={`Your drawing No. ${q.index + 1}`} /> : <span>You didn&rsquo;t draw this one 🙈</span>}</div>
      {!q.revealed ? (
        v.playing && !q.myAnswer ? (
          <form
            className="mg-row center"
            onSubmit={(e) => {
              e.preventDefault();
              if (answer.trim()) gameAction({ type: "answer", text: answer.trim() });
            }}
          >
            <input className="mg-input" autoFocus maxLength={40} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Your answer…" />
            <button className="mg-btn" disabled={!answer.trim()}>
              Submit
            </button>
          </form>
        ) : (
          <p className="mg-hint">
            {q.myAnswer ? `You answered “${q.myAnswer.text}”. ` : ""}Waiting for the others… ({q.answeredCount} / {q.total})
          </p>
        )
      ) : (
        <div className="dg-reveal">
          <p>
            It was <b className="dg-item">{q.item}</b>
          </p>
          {q.myAnswer ? <p className={q.myAnswer.correct ? "good" : "bad"}>{q.myAnswer.correct ? "✓ Correct! +1 point" : `✗ You said “${q.myAnswer.text}”`}</p> : <p className="bad">No answer in time</p>}
          <AnswerList q={q} />
        </div>
      )}
    </div>
  );
}

function AnswerList({ q }: { q: NonNullable<DrawGuessView["question"]> }) {
  if (!q.answers?.length) return <p className="mg-hint">Nobody answered.</p>;
  return (
    <ul className="dg-answers">
      {q.answers.map((a) => (
        <li key={a.id} className={a.correct ? "good" : "bad"}>
          <Avatar id={a.id} name={a.name} size={22} /> {a.name}: <i>{a.text}</i> {a.correct ? "✓" : "✗"}
        </li>
      ))}
    </ul>
  );
}

function MiniGallery({ mine }: { mine: (string | null)[] | null }) {
  return (
    <div className="dg-mini">
      {Array.from({ length: cfg.items }, (_, i) => {
        const url = sketches.get(i)?.url ?? mine?.[i] ?? null;
        return (
          <div key={i}>
            <span>{i + 1}</span>
            {url && <img src={url} alt="" />}
          </div>
        );
      })}
    </div>
  );
}

function Results({ v }: { v: DrawGuessView }) {
  const compare = useMiniGameStore((s) => s.compare);
  const [pick, setPick] = useState(v.showcase ?? 0);
  // Follow the host's showcase; players can still browse other numbers.
  useEffect(() => {
    if (v.showcase !== null) setPick(v.showcase);
  }, [v.showcase]);
  useEffect(() => {
    gameAction({ type: "viewDrawings", index: pick });
  }, [pick]);
  const items = v.revealedItems ?? [];
  return (
    <div className="dg-results">
      <div className="dg-board">
        <h3>🏆 Final scores</h3>
        <Leaderboard players={v.players.filter((p) => p.id !== v.hostId)} unit="pts" />
      </div>
      <div className="dg-compare">
        <h3>
          Compare the drawings {v.isHost ? <span className="mg-hint">(your pick is shown to everyone)</span> : v.showcase !== null && <span className="mg-hint">host is showing No. {v.showcase + 1}</span>}
        </h3>
        <div className="dg-picks">
          {items.map((it, i) => (
            <button
              key={i}
              className={`dg-pick ${i === pick ? "on" : ""} ${i === v.showcase ? "showcase" : ""}`}
              onClick={() => (setPick(i), v.isHost && gameAction({ type: "showcase", index: i }))}
              title={it}
            >
              {i + 1}
            </button>
          ))}
        </div>
        <h2 className="dg-compare-title">
          No. {pick + 1}: <b>{items[pick]}</b>
        </h2>
        <div className="dg-compare-grid">
          {compare?.index === pick
            ? compare.drawings.map((d) => (
                <figure key={d.id}>
                  {d.image ? <img src={d.image} alt={`${d.name}'s drawing`} /> : <div className="dg-empty">nothing 🙈</div>}
                  <figcaption>
                    <Avatar id={d.id} name={d.name} size={20} /> {d.name}
                  </figcaption>
                </figure>
              ))
            : "Loading…"}
        </div>
      </div>
    </div>
  );
}

export function DrawGuessGame({ v }: { v: DrawGuessView }) {
  // New round: forget last round's strokes.
  useEffect(() => {
    if (v.phase === "lobby") sketches.clear();
  }, [v.phase]);

  const timer = v.phase === "drawing" ? <Countdown ms={v.drawEndsInMs} total={cfg.drawSeconds} /> : v.phase === "guessing" && v.question && !v.question.revealed ? <Countdown ms={v.question.endsInMs} total={cfg.answerSeconds} /> : null;
  const phaseLabel = { lobby: "Getting ready", drawing: "Phase 1 · Listen and draw", guessing: "Phase 2 · Recall and guess", results: "Phase 3 · Results" }[v.phase];

  return (
    <div className={`mg-game dg phase-${v.phase}`}>
      <div className="mg-subhead">
        <span className="mg-phase">{phaseLabel}</span>
        {timer}
      </div>
      <div className="mg-body">
        {v.phase !== "results" && <PlayerList players={v.players.filter((p) => p.id !== v.hostId || !p.here)} hostId={v.hostId} you={v.you} />}
        <main className="mg-main" key={v.phase}>
          {v.phase === "lobby" &&
            (v.isHost ? (
              <HostLobby v={v} />
            ) : (
              <div className="mg-wait">
                <Penguin look="artist" size={110} className="bounce" />
                <h2>Grab your pencil!</h2>
                <p>{v.hostName ? `${v.hostName} is preparing the list.` : "Waiting for a host."} The game starts soon.</p>
                <Rules />
              </div>
            ))}
          {v.phase === "drawing" &&
            (v.isHost ? (
              <HostDrawing v={v} />
            ) : v.playing ? (
              <PlayerDrawing v={v} />
            ) : (
              <div className="mg-wait">
                <p>Drawing is in progress…</p>
              </div>
            ))}
          {v.phase === "guessing" && <Guessing v={v} />}
          {v.phase === "results" && <Results v={v} />}
        </main>
      </div>
    </div>
  );
}
