import { ambienceMix } from "@ves/shared";
import { useEffect } from "react";
import { useSpaceStore } from "../game/space";
import { useMapStore } from "../map/mapStore";
import { applyMix, startAmbience, stopAmbience, useAmbienceStore } from "./musicEngine";

/** Runs the background music while in the game; volume follows where the player is. */
export function Ambience() {
  const space = useSpaceStore((s) => s.space);
  const layouts = useMapStore((s) => s.layouts);
  const muted = useAmbienceStore((s) => s.muted);
  const theme = space ? (layouts.get(space)?.theme ?? null) : null;

  useEffect(() => applyMix(ambienceMix(theme, muted)), [theme, muted]);

  // Browsers only allow audio after a user gesture.
  useEffect(() => {
    const start = () => startAmbience();
    window.addEventListener("pointerdown", start);
    window.addEventListener("keydown", start);
    return () => {
      window.removeEventListener("pointerdown", start);
      window.removeEventListener("keydown", start);
      stopAmbience();
    };
  }, []);

  return null;
}

export function MusicToggle() {
  const muted = useAmbienceStore((s) => s.muted);
  const toggle = useAmbienceStore((s) => s.toggleMuted);
  return (
    <button
      type="button"
      className={`music-toggle${muted ? " off" : ""}`}
      title={muted ? "Turn the music on" : "Mute the music"}
      onClick={(e) => {
        toggle();
        e.currentTarget.blur();
      }}
    >
      {muted ? "🔇" : "🎵"} <span>Music</span>
    </button>
  );
}
