import type { VideoTrack } from "livekit-client";
import { useEffect, useRef, useState } from "react";
import { parseUsingComponent } from "@ves/shared";
import { SELF_KEY, getStageMedia } from "../av/stageMedia";
import { canShareScreen, setScreenShare, toggleScreen, useVoiceStore } from "../av/voice";
import { useComponentStore } from "../game/components";
import { closeViewer, useInteractStore } from "../game/interact";
import { localPlayer } from "../game/playerRef";

/** How often the HUD checks whether the podium speaker is sharing (not per frame). */
const POLL_MS = 500;

const onPodium = (using: string | null) => parseUsingComponent(using ?? "")?.kind === "podium";

/** "Share screen" button, only while standing on a podium (bottom-right with mic/cam). */
export function ShareScreenButton({ ready }: { ready: boolean }) {
  const using = useComponentStore((s) => s.using);
  const screenOn = useVoiceStore((s) => s.screenOn);
  const podium = onPodium(using);

  // Stepping down from the podium ends the presentation.
  useEffect(() => {
    if (!podium && screenOn) void setScreenShare(false);
  }, [podium, screenOn]);

  if (!podium || !canShareScreen()) return null;
  return (
    <button className={`av-button ${screenOn ? "on share" : ""}`} disabled={!ready} onClick={toggleScreen} title="Show your screen on the big screen to everyone in this building">
      <span aria-hidden>🖥️</span>
      {screenOn ? "Stop sharing" : "Share screen"}
    </button>
  );
}

interface Presenter {
  /** "" = nobody (else) on the podium of my building. */
  name: string;
  screen: boolean;
  camera: boolean;
  mic: boolean;
  speaking: boolean;
}
const NOBODY: Presenter = { name: "", screen: false, camera: false, mic: false, speaking: false };
const samePresenter = (a: Presenter, b: Presenter) => a.name === b.name && a.screen === b.screen && a.camera === b.camera && a.mic === b.mic && a.speaking === b.speaking;

/** Someone else on the podium of my building, and what they are sending (polled, not per frame). */
function usePresenter(): Presenter {
  const [p, setP] = useState<Presenter>(NOBODY);
  useEffect(() => {
    const tick = () => {
      const b = localPlayer.buildingId;
      const m = b ? getStageMedia(b) : null;
      // I'm the presenter myself: nothing to watch.
      const next: Presenter =
        m?.speaker && m.speaker !== SELF_KEY ? { name: m.name || "The speaker", screen: !!m.screen, camera: !!m.camera, mic: m.mic, speaking: m.speaking } : NOBODY;
      setP((prev) => (samePresenter(prev, next) ? prev : next));
    };
    tick();
    const t = setInterval(tick, POLL_MS);
    return () => clearInterval(t);
  }, []);
  return p;
}

/**
 * For the audience: "Watch full screen" whenever someone presents on the podium of this
 * building, and the full-screen viewer it opens (their shared screen with their camera in the
 * corner, or just their camera). Their voice is already heard by everyone in the building.
 */
export function SharedScreen() {
  const presenter = usePresenter();
  const watching = useInteractStore((s) => s.watchingScreen);

  // The presenter stepped down or I walked out: close the viewer.
  useEffect(() => {
    if (!presenter.name && watching) closeViewer();
  }, [presenter.name, watching]);

  if (!presenter.name) return null;
  if (watching) return <ScreenViewer p={presenter} />;
  const what = presenter.screen ? "is sharing a screen" : presenter.camera ? "is presenting" : "is speaking";
  return (
    <button className="watch-screen" onClick={() => useInteractStore.setState({ watchingScreen: true })}>
      {presenter.screen ? "🖥️" : "🎤"} {presenter.name} {what} — <b>Watch full screen</b>
    </button>
  );
}

/** Attaches whatever track `pick()` returns to the video element, re-checking as tracks change. */
function useAttachedTrack(ref: React.RefObject<HTMLVideoElement | null>, pick: () => VideoTrack | null) {
  const [has, setHas] = useState(false);
  useEffect(() => {
    let current: VideoTrack | null = null;
    const sync = () => {
      const el = ref.current;
      const next = pick();
      if (!el || next === current) return;
      if (current) current.detach(el);
      next?.attach(el);
      current = next;
      setHas(!!next);
    };
    sync();
    const t = setInterval(sync, POLL_MS);
    return () => {
      clearInterval(t);
      if (ref.current) current?.detach(ref.current);
    };
    // pick only reads stores, so it is stable enough to run once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return has;
}

function ScreenViewer({ p }: { p: Presenter }) {
  const mainRef = useRef<HTMLVideoElement>(null);
  const camRef = useRef<HTMLVideoElement>(null);
  // Main view: the shared screen, else the camera. Corner: the camera while a screen is shown.
  const hasMain = useAttachedTrack(mainRef, () => {
    const m = getStageMedia(localPlayer.buildingId);
    return m.screen ?? m.camera;
  });
  const hasCam = useAttachedTrack(camRef, () => {
    const m = getStageMedia(localPlayer.buildingId);
    return m.screen ? m.camera : null;
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Escape") closeViewer();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="viewer" role="dialog" aria-label={`${p.name} presenting`} onClick={(e) => e.target === e.currentTarget && closeViewer()}>
      <div className="viewer-header">
        <h2>
          {p.screen ? "🖥️" : "🎤"} {p.name}
          {p.screen ? "'s screen" : ""}
        </h2>
        <span className={`stage-mic ${p.mic ? (p.speaking ? "speaking" : "on") : "off"}`}>{p.mic ? (p.speaking ? "🔊 Speaking" : "🎤 Mic on") : "🔇 Mic off"}</span>
        <span className="viewer-hint">Esc or E to close</span>
        <button className="viewer-close" onClick={closeViewer} aria-label="Close">
          ✕
        </button>
      </div>
      <div className={`viewer-content screen-share-view ${p.screen ? "" : "camera-only"}`}>
        <video ref={mainRef} autoPlay playsInline muted style={{ display: hasMain ? "" : "none" }} />
        <video ref={camRef} className="screen-share-cam" autoPlay playsInline muted style={{ display: hasCam ? "" : "none" }} />
        {!hasMain && (
          <div className="stage-namecard">
            <span className="stage-avatar">{(p.name.trim()[0] ?? "?").toUpperCase()}</span>
            <b>{p.name}</b>
            <span>{p.camera ? "Connecting the video…" : "Camera is off — you can still hear them"}</span>
          </div>
        )}
      </div>
    </div>
  );
}
