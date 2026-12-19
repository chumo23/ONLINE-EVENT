import type { ViewPlayer } from "@ves/shared";
import { useEffect, useState, type ReactNode } from "react";
import { useMiniGameStore } from "../../game/minigame";

export type PenguinLook = "plain" | "artist" | "detective" | "storyteller";

/** The Snow Town penguin mascot, dressed for each game. Pure SVG, animated with CSS. */
export function Penguin({ look = "plain", size = 72, className = "" }: { look?: PenguinLook; size?: number; className?: string }) {
  return (
    <svg className={`penguin ${look} ${className}`} width={size} height={size} viewBox="0 0 100 100" aria-hidden>
      {/* body */}
      <ellipse cx="50" cy="60" rx="30" ry="34" fill="#1d2b44" />
      <ellipse cx="50" cy="66" rx="20" ry="25" fill="#fffaf0" />
      {/* eyes and beak */}
      <circle cx="41" cy="44" r="5" fill="#fff" />
      <circle cx="59" cy="44" r="5" fill="#fff" />
      <circle cx="42" cy="45" r="2.4" fill="#1d2b44" />
      <circle cx="58" cy="45" r="2.4" fill="#1d2b44" />
      <path d="M44 52 L56 52 L50 59 Z" fill="#f4a23a" />
      {/* cheeks + scarf */}
      <circle cx="35" cy="54" r="3.5" fill="#ff9aa2" opacity="0.7" />
      <circle cx="65" cy="54" r="3.5" fill="#ff9aa2" opacity="0.7" />
      <path d="M28 64 Q50 74 72 64 L72 70 Q50 80 28 70 Z" fill="#c0392b" />
      {/* flippers and feet */}
      <ellipse className="flipper-l" cx="22" cy="68" rx="6" ry="15" fill="#1d2b44" transform="rotate(18 22 68)" />
      <ellipse className="flipper-r" cx="78" cy="68" rx="6" ry="15" fill="#1d2b44" transform="rotate(-18 78 68)" />
      <ellipse cx="40" cy="95" rx="8" ry="3.5" fill="#f4a23a" />
      <ellipse cx="60" cy="95" rx="8" ry="3.5" fill="#f4a23a" />
      {look === "artist" && (
        <>
          <ellipse cx="50" cy="27" rx="22" ry="7" fill="#c0392b" />
          <circle cx="50" cy="20" r="3" fill="#c0392b" />
          <rect className="prop" x="80" y="50" width="5" height="26" rx="2" fill="#ffd98a" transform="rotate(25 82 63)" />
        </>
      )}
      {look === "detective" && (
        <>
          <path d="M26 31 Q50 10 74 31 Z" fill="#8a6a43" />
          <rect x="22" y="29" width="56" height="5" rx="2.5" fill="#6d5233" />
          <g className="prop">
            <circle cx="86" cy="58" r="9" fill="#cfe8ff" stroke="#6d5233" strokeWidth="3" />
            <rect x="80" y="66" width="4" height="14" rx="2" fill="#6d5233" transform="rotate(-30 82 73)" />
          </g>
        </>
      )}
      {look === "storyteller" && (
        <>
          <path d="M30 30 Q50 6 70 30 Z" fill="#2f8f5b" />
          <circle cx="70" cy="30" r="3.5" fill="#ffd98a" />
          <g className="prop">
            <rect x="8" y="70" width="22" height="16" rx="2" fill="#c0392b" />
            <rect x="10" y="72" width="18" height="12" fill="#fffaf0" />
          </g>
        </>
      )}
    </svg>
  );
}

/** Milliseconds left on a server countdown (from the view's *InMs value), refreshed 4× a second. */
export function useMsLeft(msAtReceive: number) {
  const receivedAt = useMiniGameStore((s) => s.receivedAt);
  const [, force] = useState(0);
  const left = Math.max(0, receivedAt + msAtReceive - Date.now());
  useEffect(() => {
    if (left <= 0) return;
    const t = setInterval(() => force((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [left > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  return left;
}

/** Big round timer; turns red in the last few seconds. */
export function Countdown({ ms, total }: { ms: number; total: number }) {
  const left = useMsLeft(ms);
  const s = Math.ceil(left / 1000);
  const frac = total > 0 ? Math.min(1, left / (total * 1000)) : 0;
  return (
    <div className={`mg-timer ${s <= 5 ? "hurry" : ""}`} style={{ ["--frac" as string]: frac }} title="Time left">
      <span>{s}</span>
    </div>
  );
}

const AVATAR_COLORS = ["#c0392b", "#2f8f5b", "#2f6fb8", "#d68a1e", "#8e44ad", "#16a085", "#d35485", "#5d6d7e"];
export const colorFor = (id: string) => AVATAR_COLORS[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_COLORS.length]!;

export function Avatar({ id, name, size = 34 }: { id: string; name: string; size?: number }) {
  return (
    <span className="mg-avatar" style={{ background: colorFor(id), width: size, height: size, fontSize: size * 0.45 }} title={name}>
      {(name.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
}

/** Left column: who's here, with scores (and a note per player, e.g. "✓ ready"). */
export function PlayerList({ players, hostId, you, note, title = "Players" }: { players: ViewPlayer[]; hostId: string; you: string; note?: (p: ViewPlayer) => ReactNode; title?: string }) {
  return (
    <aside className="mg-players">
      <h4>{title}</h4>
      <ul>
        {players.map((p, i) => (
          <li key={p.id} className={`${p.here ? "" : "away"} ${p.id === you ? "me" : ""}`}>
            <span className="rank">{i + 1}</span>
            <Avatar id={p.id} name={p.name} size={28} />
            <span className="name">
              {p.name}
              {p.id === hostId && <em className="mg-host-tag">host</em>}
              {p.id === you && <em className="mg-you-tag">you</em>}
            </span>
            {note ? <span className="note">{note(p)}</span> : <b className="score">{p.score}</b>}
          </li>
        ))}
      </ul>
    </aside>
  );
}

/** Final scores, podium style. */
export function Leaderboard({ players, unit = "pts" }: { players: ViewPlayer[]; unit?: string }) {
  const ranked = players.filter((p) => p.here || p.score > 0);
  return (
    <ol className="mg-leaderboard">
      {ranked.map((p, i) => (
        <li key={p.id} className={i < 3 ? `top top${i + 1}` : ""}>
          <span className="medal">{["🥇", "🥈", "🥉"][i] ?? i + 1}</span>
          <Avatar id={p.id} name={p.name} />
          <span className="name">{p.name}</span>
          <b>
            {p.score} {unit}
          </b>
        </li>
      ))}
    </ol>
  );
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
