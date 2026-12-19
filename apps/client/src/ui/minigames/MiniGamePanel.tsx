import { MINIGAME_INFO } from "@ves/shared";
import { useEffect } from "react";
import { gameAction, setGamePanelOpen, useMiniGameStore } from "../../game/minigame";
import { ConnectCluesGame } from "./ConnectClues";
import { DrawGuessGame } from "./DrawGuess";
import { Penguin, type PenguinLook } from "./common";
import { StoryRelayGame } from "./StoryRelay";
import { TwoTruthsGame } from "./TwoTruths";
import { WouldYouRatherGame } from "./WouldYouRather";
import "./minigames.css";

const LOOK: Record<string, PenguinLook> = { "draw-guess": "artist", "two-truths": "detective", "story-relay": "storyteller", "connect-clues": "detective", "would-you-rather": "plain" };

/**
 * The party game of the room you're in: opens when you walk in, Esc / "Minimise" shrinks it to
 * a bar so you can walk around (walking is paused while it's open, since you type in it).
 */
export function MiniGamePanel() {
  const view = useMiniGameStore((s) => s.view);
  const open = useMiniGameStore((s) => s.open);
  const error = useMiniGameStore((s) => s.error);

  useEffect(() => {
    if (!view || !open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setGamePanelOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view, open]);

  if (!view) return null;
  const info = MINIGAME_INFO[view.kind];

  if (!open) {
    return (
      <button className="mg-bar" onClick={() => setGamePanelOpen(true)}>
        <Penguin look={LOOK[view.kind]} size={30} />
        <b>{info.title}</b>
        <span>{view.phase === "lobby" ? "waiting to start" : "game on!"} · Open ▲</span>
      </button>
    );
  }

  return (
    <div className="mg-overlay" role="dialog" aria-label={info.title}>
      <section className={`mg-panel ${view.kind === "connect-clues" ? "wide" : ""}`}>
        <header className="mg-header">
          <Penguin look={LOOK[view.kind]} size={58} className="mascot" />
          <div className="mg-titles">
            <h1>{info.title}</h1>
            <p>{info.tagline}</p>
          </div>
          <div className="mg-hostbox">
            {view.isHost ? (
              <>
                <span className="mg-host-badge">⭐ You&rsquo;re the host</span>
                <button className="mg-link" onClick={() => gameAction({ type: "releaseHost" })} title="Let someone else host">
                  Hand over
                </button>
                {view.phase !== "lobby" && (
                  <button className="mg-link" onClick={() => gameAction({ type: "reset" })} title="Back to the start (scores are cleared)">
                    New game
                  </button>
                )}
              </>
            ) : view.hostId ? (
              <span className="mg-hint">Host: {view.hostName}</span>
            ) : (
              <button className="mg-btn small" onClick={() => gameAction({ type: "claimHost" })}>
                ⭐ Become host
              </button>
            )}
          </div>
          <button className="mg-min" onClick={() => setGamePanelOpen(false)} title="Minimise (Esc) — to walk around">
            ▁
          </button>
        </header>
        {view.kind === "draw-guess" && <DrawGuessGame v={view} />}
        {view.kind === "two-truths" && <TwoTruthsGame v={view} />}
        {view.kind === "story-relay" && <StoryRelayGame v={view} />}
        {view.kind === "connect-clues" && <ConnectCluesGame v={view} />}
        {view.kind === "would-you-rather" && <WouldYouRatherGame v={view} />}
        {error && <div className="mg-error">{error}</div>}
      </section>
    </div>
  );
}
