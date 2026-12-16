import { useEffect, useRef, useState } from "react";
import { isStaff } from "@ves/shared";
import { logOut, useAuthStore } from "../auth/authStore";
import { useMapStore } from "../map/mapStore";
import { formatEventTime, useSettingsStore } from "../settings/settingsStore";
import { useComponentStore } from "../game/components";
import { parseUsingComponent } from "@ves/shared";
import { enableAudioPlayback, toggleCam, toggleMic, useVoiceStore, type VoiceStatus } from "../av/voice";
import { useInteractStore } from "../game/interact";
import { DeviceHelp } from "./DeviceHelp";
import { useGameStore } from "../game/store";
import { reconnect, useRemoteStore, type ConnectionStatus } from "../net/remoteStore";

const STATUS_TEXT: Record<ConnectionStatus, string> = {
  idle: "Offline",
  connecting: "Connecting…",
  connected: "Connected",
  disconnected: "Disconnected",
  error: "Can't connect",
};

const VOICE_TEXT: Record<VoiceStatus, string> = {
  off: "Voice offline",
  connecting: "Connecting voice…",
  connected: "",
  reconnecting: "Reconnecting voice…",
  error: "Voice unavailable",
};

/** Mic / camera toggles (bottom centre). */
function AvControls() {
  const { status, error, micOn, camOn, busy, canPlayAudio, permissions } = useVoiceStore();
  const ready = status === "connected" && !busy;
  // Already blocked in the browser: say so on the button (clicking still shows how to fix it).
  const blocked = (d: "mic" | "cam") => permissions[d] === "denied";
  return (
    <div className="av-controls">
      {!canPlayAudio && (
        <button className="av-button warn" onClick={enableAudioPlayback}>
          🔈 Click to enable sound
        </button>
      )}
      <button
        className={`av-button ${micOn ? "on" : ""} ${blocked("mic") ? "blocked" : ""}`}
        disabled={!ready}
        onClick={toggleMic}
        title={blocked("mic") ? "The browser blocked the microphone — click to see how to allow it" : "Toggle microphone"}
      >
        {micOn ? "🎙️ Mic on" : blocked("mic") ? "⛔ Mic blocked" : "🔇 Mic off"}
      </button>
      <button
        className={`av-button ${camOn ? "on" : ""} ${blocked("cam") ? "blocked" : ""}`}
        disabled={!ready}
        onClick={toggleCam}
        title={blocked("cam") ? "The browser blocked the camera — click to see how to allow it" : "Toggle camera"}
      >
        {camOn ? "📷 Camera on" : blocked("cam") ? "⛔ Camera blocked" : "🚫 Camera off"}
      </button>
      {status !== "connected" && (
        <div className="av-note" title={error ?? undefined}>
          {error ?? VOICE_TEXT[status]}
        </div>
      )}
      <DeviceHelp />
    </div>
  );
}

/** "Press E to view" when a bulletin board is in reach. */
/** Event name (admin-editable); click for the time and introduction. */
function EventTitle() {
  const event = useSettingsStore((s) => s.event);
  const [open, setOpen] = useState(false);
  const time = formatEventTime(event.startsAt);
  return (
    <>
      <h1>
        <button className="event-title" onClick={() => setOpen((o) => !o)} title="About the event">
          ❄️ {event.name} <span>{open ? "▲" : "ℹ️"}</span>
        </button>
      </h1>
      {open && (
        <div className="event-info">
          {time && <div className="event-time">🗓️ {time}</div>}
          {event.description && <p>{event.description}</p>}
        </div>
      )}
    </>
  );
}

/** Short toast after an admin published a new map (applied live). */
function MapUpdatedToast() {
  const revision = useMapStore((s) => s.revision);
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (!revision) return;
    setShown(revision);
    const t = setTimeout(() => setShown(0), 3000);
    return () => clearTimeout(t);
  }, [revision]);
  return shown ? <div className="map-updated-toast">✨ The map was updated</div> : null;
}

/** Who is using a podium / seat (null = free), from the synced player list. */
function useOccupantName(componentId: string | undefined) {
  return useRemoteStore((s) => {
    if (!componentId) return null;
    for (const p of Object.values(s.players)) if (parseUsingComponent(p.usingComponent)?.id === componentId) return p.username;
    return null;
  });
}

function InteractPrompt() {
  const nearby = useInteractStore((s) => s.nearby);
  const component = useInteractStore((s) => s.component);
  const viewing = useInteractStore((s) => s.viewing);
  const using = useComponentStore((s) => s.using);
  const occupant = useOccupantName(component?.id);
  if (viewing || using) return null;
  if (component) {
    const what = component.kind === "podium" ? "Podium" : "Seat";
    if (occupant) return <div className="interact-prompt busy">{what} in use: {occupant}</div>;
    return (
      <div className="interact-prompt">
        Press <kbd>E</kbd> {component.kind === "podium" ? "to step up to the podium" : "to sit down (you'll only hear the podium)"}
      </div>
    );
  }
  if (!nearby) return null;
  return (
    <div className="interact-prompt">
      Press <kbd>E</kbd> to view “{nearby.props.title}”
    </div>
  );
}

/** Banner while on a podium / seat, plus short notices (e.g. "The podium is in use"). */
function ComponentStatus() {
  const using = useComponentStore((s) => s.using);
  const notice = useComponentStore((s) => s.notice);
  const kind = parseUsingComponent(using)?.kind;
  return (
    <>
      {kind && (
        <div className={`component-status ${kind}`}>
          {kind === "podium" ? (
            <>
              🎤 You're on the podium: everyone in this building can hear and see you (your camera is on the big screen)
              <span>
                Press <kbd>E</kbd> or move to step down
              </span>
            </>
          ) : (
            <>
              💺 Seated: you only hear the podium, and nobody hears you
              <span>
                Press <kbd>E</kbd> or move to stand up
              </span>
            </>
          )}
        </div>
      )}
      {notice && <div className="component-notice">{notice}</div>}
    </>
  );
}

const ROLE_LABEL = { user: "Player", coadmin: "Co-admin", admin: "Admin" } as const;

/** Top-right account button: change look, admin panel (staff only), log out. */
function AccountMenu({ username, openCreator }: { username: string; openCreator: () => void }) {
  const user = useAuthStore((s) => s.user);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);
  return (
    <div className="account" ref={ref}>
      <button className="hud-button" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        👤 {username} ▾
      </button>
      {open && (
        <div className="account-menu">
          {user && (
            <div className="account-who">
              <strong>{user.email}</strong>
              <span className={`role-badge ${user.role}`}>{ROLE_LABEL[user.role]}</span>
            </div>
          )}
          <button onClick={() => (setOpen(false), openCreator())}>🎨 Change look</button>
          {isStaff(user?.role) && (
            <a href="/admin" target="_blank" rel="noreferrer">
              ⚙️ Admin panel
            </a>
          )}
          <button className="danger" onClick={() => logOut()}>
            ↩ Log out
          </button>
        </div>
      )}
    </div>
  );
}

export function Hud() {
  const openCreator = useGameStore((s) => s.openCreator);
  const username = useGameStore((s) => s.username);
  const status = useRemoteStore((s) => s.status);
  const others = useRemoteStore((s) => Object.keys(s.players).length);
  const error = useRemoteStore((s) => s.error);

  return (
    <>
      <div className="hud">
        <EventTitle />
        <div>
          <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> move · <kbd>Shift</kbd> run
          <br />
          <kbd>C</kbd> sit/stand · <kbd>E</kbd> boards · podium · seats · walk into a door to enter
        </div>
      </div>
      <div className={`net-status ${status}`} title={error ?? undefined}>
        <span className="dot" />
        {STATUS_TEXT[status]}
        {status === "connected" && ` · ${others + 1} online`}
        {status === "disconnected" && error && ` · ${error}`}
        {(status === "disconnected" || status === "error") && (
          <button className="link-button" onClick={reconnect}>
            Reconnect
          </button>
        )}
      </div>
      <AvControls />
      <InteractPrompt />
      <ComponentStatus />
      <MapUpdatedToast />
      <AccountMenu username={username} openCreator={openCreator} />
    </>
  );
}
