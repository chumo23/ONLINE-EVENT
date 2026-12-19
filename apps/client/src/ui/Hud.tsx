import { useEffect, useRef, useState } from "react";
import { EMOJIS, EMOTES, getTeleportTargets, isStaff } from "@ves/shared";
import { logOut, useAuthStore } from "../auth/authStore";
import { useMapStore } from "../map/mapStore";
import { formatEventTime, useSettingsStore } from "../settings/settingsStore";
import { useComponentStore } from "../game/components";
import { parseUsingComponent } from "@ves/shared";
import { enableAudioPlayback, toggleCam, toggleMic, useVoiceStore, type VoiceStatus } from "../av/voice";
import { useInteractStore } from "../game/interact";
import { useNpcTalkStore } from "../game/npc";
import { DeviceHelp } from "./DeviceHelp";
import { useGameStore } from "../game/store";
import { reconnect, useRemoteStore, type ConnectionStatus } from "../net/remoteStore";
import { useSpaceStore } from "../game/space";
import { requestTeleport, useTeleportStore } from "../game/teleport";
import { playEmote, sendEmoji } from "../game/social";
import { Minimap } from "./Minimap";
import { Ambience, MusicToggle } from "../audio/Ambience";
import { PLACE_ICON } from "./placeIcons";
import { ShareScreenButton, SharedScreen } from "./ScreenShare";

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

/** Microphone / camera icon, with a red slash when off. */
function DeviceIcon({ kind, off }: { kind: "mic" | "cam"; off: boolean }) {
  return (
    <svg className="av-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {kind === "mic" ? (
        <>
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
        </>
      ) : (
        <>
          <rect x="3" y="7" width="12" height="10" rx="2" />
          <path d="M15 11l6-3v8l-6-3z" />
        </>
      )}
      {off && <path d="M4 4l16 16" stroke="#ff5a5f" strokeWidth="2.6" />}
    </svg>
  );
}

/** Mic / camera toggles (bottom right). */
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
        <DeviceIcon kind="mic" off={!micOn} />
        {micOn ? "Mic On" : blocked("mic") ? "Mic Blocked" : "Mic Off"}
      </button>
      <button
        className={`av-button ${camOn ? "on" : ""} ${blocked("cam") ? "blocked" : ""}`}
        disabled={!ready}
        onClick={toggleCam}
        title={blocked("cam") ? "The browser blocked the camera — click to see how to allow it" : "Toggle camera"}
      >
        <DeviceIcon kind="cam" off={!camOn} />
        {camOn ? "Cam On" : blocked("cam") ? "Cam Blocked" : "Cam Off"}
      </button>
      <ShareScreenButton ready={ready} />
      {status !== "connected" && (
        // Friendly status for players; the technical reason stays in the tooltip.
        <div className="av-note" title={error ?? undefined}>
          {status === "connecting" || status === "reconnecting" ? VOICE_TEXT[status] : "Voice offline · Browse mode"}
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
  const npc = useInteractStore((s) => s.npc);
  const talking = useNpcTalkStore((s) => s.talking);
  const using = useComponentStore((s) => s.using);
  const occupant = useOccupantName(component?.id);
  if (viewing || using) return null;
  if (npc) {
    const more = talking?.id === npc.id;
    return (
      <div className="interact-prompt">
        Press <kbd>E</kbd> {more ? "to keep chatting with" : "to talk to"} {npc.props.name}
      </div>
    );
  }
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
              🎤 You're on the podium: everyone in this building can hear and see you (your camera, or your shared screen, is on the big screen)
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


/** Quick travel (right edge): the plaza and every enterable building, straight from the map. */
type DockMenu = "goto" | "actions" | "emoji";

/** White line icons for the dock (drawn with currentColor). */
const iconProps = {
  width: 26,
  height: 26,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;
const DOCK_ICON: Record<DockMenu, React.ReactNode> = {
  // Map pin
  goto: (
    <svg {...iconProps}>
      <path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z" />
      <circle cx="12" cy="10" r="2.4" />
    </svg>
  ),
  // Running / dancing figure
  actions: (
    <svg {...iconProps}>
      <circle cx="14.5" cy="4" r="2" fill="currentColor" stroke="none" />
      <path d="M8 9.5l3.5-2 3 1.5 2 3.5M11.5 7.5L10 13l3.5 2.5-1 5.5M10 13l-3.5 2.5-2 0M14.5 9l3.5 1" />
    </svg>
  ),
  // Smiley
  emoji: (
    <svg {...iconProps}>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 14.5c1 1.5 2.4 2.2 4 2.2s3-.7 4-2.2" />
      <circle cx="9" cy="10" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="15" cy="10" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  ),
};

/** Right-edge dock: three round buttons, each opening a small menu to its left. */
function QuickDock() {
  const [open, setOpen] = useState<DockMenu | null>(null);
  const dock = useRef<HTMLElement>(null);

  // Close on Esc or a click anywhere else (including the 3D view).
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!dock.current?.contains(e.target as Node)) setOpen(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const close = () => setOpen(null);
  const toggle = (m: DockMenu) => (e: React.MouseEvent<HTMLButtonElement>) => {
    setOpen((cur) => (cur === m ? null : m));
    // Give the keyboard back to the game (WASD), not to the button.
    e.currentTarget.blur();
  };
  const button = (m: DockMenu, icon: React.ReactNode, label: string) => (
    <button type="button" className={`dock-button${open === m ? " open" : ""}`} onClick={toggle(m)} aria-expanded={open === m} aria-label={label} title={label}>
      {icon}
      <span className="dock-label">{label}</span>
    </button>
  );

  return (
    <nav className="quick-dock" ref={dock} aria-label="Quick menu">
      <div className="dock-item">
        {button("goto", DOCK_ICON.goto, "Go to")}
        {open === "goto" && <TeleportMenu onDone={close} />}
      </div>
      <div className="dock-item">
        {button("actions", DOCK_ICON.actions, "Actions")}
        {open === "actions" && <ActionsMenu onDone={close} />}
      </div>
      <div className="dock-item">
        {button("emoji", DOCK_ICON.emoji, "Emoji")}
        {open === "emoji" && <EmojiMenu onDone={close} />}
      </div>
    </nav>
  );
}

function TeleportMenu({ onDone }: { onDone: () => void }) {
  const map = useMapStore((s) => s.map);
  const layouts = useMapStore((s) => s.layouts);
  const here = useSpaceStore((s) => s.space);
  const pending = useTeleportStore((s) => s.pending);
  const readyAt = useTeleportStore((s) => s.readyAt);
  const status = useRemoteStore((s) => s.status);
  const [, rerender] = useState(0);
  // Re-enable the buttons when the cooldown ends.
  useEffect(() => {
    const wait = readyAt - Date.now();
    if (wait <= 0) return;
    const t = setTimeout(() => rerender((n) => n + 1), wait + 20);
    return () => clearTimeout(t);
  }, [readyAt]);
  const targets = map ? getTeleportTargets(map, layouts) : [];
  const cooling = Date.now() < readyAt;
  const offline = status !== "connected";

  return (
    <div className="dock-panel teleport-panel" role="menu">
      <div className="dock-title">Go to</div>
      {targets.length === 0 && <div className="dock-empty">No places yet</div>}
      {targets.map((t) => {
        const current = t.kind === "plaza" ? false : here === t.id;
        return (
          <button
            key={t.id}
            type="button"
            role="menuitem"
            className={`teleport-button${current ? " here" : ""}${pending === t.id ? " going" : ""}`}
            disabled={offline || cooling || !!pending}
            onClick={() => {
              requestTeleport(t.id);
              onDone();
            }}
            title={current ? `You are in ${t.label} (teleport back to its entrance)` : `Teleport to ${t.label}`}
          >
            <span className="teleport-icon" aria-hidden>
              {PLACE_ICON[t.kind]}
            </span>
            <span className="teleport-label">{t.label}</span>
          </button>
        );
      })}
      {cooling && <div className="teleport-cooldown" key={readyAt} style={{ animationDuration: `${Math.max(0, readyAt - Date.now())}ms` }} />}
    </div>
  );
}

function ActionsMenu({ onDone }: { onDone: () => void }) {
  return (
    <div className="dock-panel" role="menu">
      <div className="dock-title">Actions</div>
      {EMOTES.map((e) => (
        <button
          key={e.anim}
          type="button"
          role="menuitem"
          className="teleport-button"
          onClick={() => {
            playEmote(e.anim);
            onDone();
          }}
        >
          <span className="teleport-icon" aria-hidden>
            {e.icon}
          </span>
          <span className="teleport-label">{e.label}</span>
        </button>
      ))}
    </div>
  );
}

function EmojiMenu({ onDone }: { onDone: () => void }) {
  const offline = useRemoteStore((s) => s.status) !== "connected";
  return (
    <div className="dock-panel" role="menu">
      <div className="dock-title">Emoji</div>
      {offline && (
        <div className="dock-offline">
          Not connected, so others can't see emoji.
          <button type="button" className="link-button" onClick={reconnect}>
            Reconnect
          </button>
        </div>
      )}
      <div className="emoji-grid">
        {EMOJIS.map((e) => (
          <button
            key={e}
            type="button"
            role="menuitem"
            className="emoji-button"
            disabled={offline}
            onClick={() => {
              sendEmoji(e);
              onDone();
            }}
          >
            {e}
          </button>
        ))}
      </div>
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
      <div className="top-bar">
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
      <MusicToggle />
      <AccountMenu username={username} openCreator={openCreator} />
      </div>
      <AvControls />
      <Ambience />
      <Minimap />
      <QuickDock />
      <InteractPrompt />
      <ComponentStatus />
      <SharedScreen />
      <MapUpdatedToast />
    </>
  );
}
