import { defaultConfig, type LiveKitGrantMessage } from "@ves/shared";
import {
  ConnectionState,
  MediaDeviceFailure,
  Room,
  RoomEvent,
  Track,
  type RemoteTrack,
} from "livekit-client";
import { create } from "zustand";

/**
 * LiveKit connection (voice + camera) for the whole map.
 *
 * Every player joins the same LiveKit room with their Colyseus sessionId as identity.
 * Tracks are NOT auto-subscribed: ProximityAV decides every frame, from getAudibility(),
 * which tracks to subscribe to, how loud each one is, and how visible each video is.
 */

export type VoiceStatus = "off" | "connecting" | "connected" | "reconnecting" | "error";

export type AvDevice = "mic" | "cam";
/** Why a microphone / camera could not be started (drives the help card in the HUD). */
export type DeviceReason = "denied" | "system" | "notFound" | "inUse" | "insecure" | "other";
export interface DeviceProblem {
  device: AvDevice;
  reason: DeviceReason;
}
/** Browser permission state per device ("unknown" where the Permissions API can't tell). */
export type PermissionInfo = PermissionState | "unknown";

interface VoiceState {
  status: VoiceStatus;
  error: string | null;
  micOn: boolean;
  camOn: boolean;
  /** Sharing this computer's screen (only offered on a podium). */
  screenOn: boolean;
  /** Mic/camera toggle in progress (waiting for the permission prompt, etc.). */
  busy: boolean;
  /** Last mic/camera failure, shown in the HUD as a help card. */
  deviceError: DeviceProblem | null;
  permissions: Record<AvDevice, PermissionInfo>;
  /** false when the browser blocked audio autoplay → show a "click to enable sound" button. */
  canPlayAudio: boolean;
}

export const useVoiceStore = create<VoiceState>()(() => ({
  status: "off",
  error: null,
  micOn: false,
  camOn: false,
  screenOn: false,
  busy: false,
  deviceError: null,
  permissions: { mic: "unknown", cam: "unknown" },
  canPlayAudio: true,
}));

/**
 * Follow the browser's permission state, so the buttons can show "blocked" up front and
 * the help card closes by itself once the user allows access in the site settings.
 */
async function watchPermissions() {
  if (!navigator.permissions?.query) return;
  for (const [device, name] of [
    ["mic", "microphone"],
    ["cam", "camera"],
  ] as const) {
    try {
      const status = await navigator.permissions.query({ name: name as PermissionName });
      const apply = () => {
        const st = useVoiceStore.getState();
        useVoiceStore.setState({ permissions: { ...st.permissions, [device]: status.state } });
        if (status.state === "granted" && st.deviceError?.device === device && st.deviceError.reason === "denied") {
          useVoiceStore.setState({ deviceError: null });
        }
      };
      apply();
      status.addEventListener("change", apply);
    } catch {
      // Not supported for this device in this browser: stays "unknown".
    }
  }
}
void watchPermissions();

let room: Room | null = null;
/** Hidden container for remote <audio> elements. */
let audioRoot: HTMLDivElement | null = null;
/** The <audio> element created for each subscribed remote audio track. */
const audioElements = new WeakMap<RemoteTrack, HTMLMediaElement>();

/** The current LiveKit room, read every frame by ProximityAV (null when not connected). */
export const getVoiceRoom = () => room;

/** Same-origin LiveKit URL: Vite proxies /livekit to the LiveKit server (works through a tunnel too). */
function defaultUrl() {
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${location.host}/livekit`;
}

function audioContainer() {
  if (!audioRoot) {
    audioRoot = document.createElement("div");
    audioRoot.id = "remote-audio";
    audioRoot.style.display = "none";
    document.body.appendChild(audioRoot);
  }
  return audioRoot;
}

/** Classifies a getUserMedia / LiveKit failure. */
export function classifyDeviceError(err: unknown): DeviceReason {
  if (!window.isSecureContext || !navigator.mediaDevices) return "insecure";
  const failure = MediaDeviceFailure.getFailure(err as Error);
  if (failure === MediaDeviceFailure.PermissionDenied) {
    // Chrome/Edge say "Permission denied by system" when the OS (Windows/macOS privacy settings) blocks it.
    return /system/i.test((err as Error)?.message ?? "") ? "system" : "denied";
  }
  if (failure === MediaDeviceFailure.NotFound) return "notFound";
  if (failure === MediaDeviceFailure.DeviceInUse) return "inUse";
  return "other";
}

export async function connectVoice(grant: LiveKitGrantMessage) {
  disconnectVoice();
  const set = useVoiceStore.setState;
  set({ status: "connecting", error: null, micOn: false, camOn: false, screenOn: false, deviceError: null });

  const r = new Room({
    adaptiveStream: true, // only receive the video resolution the billboard actually needs
    dynacast: true, // stop sending video layers nobody is watching
    videoCaptureDefaults: { resolution: { width: 320, height: 240, frameRate: 15 } },
    audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
  room = r;

  r.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
    // Video is attached by ProximityAV to the billboard; audio goes to hidden <audio> elements.
    // The volume was already set per participant (RemoteParticipant.setVolume), which applies here too.
    if (track.kind !== Track.Kind.Audio) return;
    const el = track.attach();
    audioElements.set(track, el);
    audioContainer().appendChild(el);
  });
  r.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
    // LiveKit may already have detached the element itself, so remove the one we stored.
    track.detach();
    audioElements.get(track)?.remove();
    audioElements.delete(track);
  });
  // The browser's own "Stop sharing" bar ends the screen track without going through toggleScreen.
  r.on(RoomEvent.LocalTrackUnpublished, (pub) => {
    if (pub.source === Track.Source.ScreenShare) set({ screenOn: false });
  });
  r.on(RoomEvent.AudioPlaybackStatusChanged, () => set({ canPlayAudio: r.canPlaybackAudio }));
  r.on(RoomEvent.ConnectionStateChanged, (state) => {
    if (room !== r) return;
    if (state === ConnectionState.Connected) set({ status: "connected", error: null });
    else if (state === ConnectionState.Reconnecting || state === ConnectionState.SignalReconnecting) set({ status: "reconnecting" });
  });
  r.on(RoomEvent.Disconnected, () => {
    if (room !== r) return;
    set({ status: "error", error: "Voice service disconnected", micOn: false, camOn: false, screenOn: false });
  });

  try {
    await r.connect(grant.url ?? defaultUrl(), grant.token, { autoSubscribe: false });
    if (room !== r) return;
    set({ status: "connected", canPlayAudio: r.canPlaybackAudio });
  } catch (err) {
    if (room !== r) return;
    console.warn("[voice] could not connect to LiveKit", err);
    set({ status: "error", error: "Can't reach the voice service (is LiveKit running?)" });
  }
}

export function disconnectVoice() {
  const r = room;
  room = null;
  if (r) void r.disconnect();
  audioRoot?.replaceChildren();
  useVoiceStore.setState({ status: "off", error: null, micOn: false, camOn: false, screenOn: false, busy: false });
}

async function toggle(kind: "mic" | "cam") {
  const r = room;
  const state = useVoiceStore.getState();
  if (!r || state.status !== "connected" || state.busy) return;
  const on = kind === "mic" ? !state.micOn : !state.camOn;
  useVoiceStore.setState({ busy: true, deviceError: null });
  // A click is a user gesture: a good moment to unlock audio playback too.
  void r.startAudio().catch(() => {});
  try {
    if (kind === "mic") await r.localParticipant.setMicrophoneEnabled(on);
    else await r.localParticipant.setCameraEnabled(on);
    useVoiceStore.setState(kind === "mic" ? { micOn: on } : { camOn: on });
  } catch (err) {
    console.warn(`[voice] ${kind} toggle failed`, err);
    useVoiceStore.setState({ deviceError: { device: kind, reason: classifyDeviceError(err) } });
  } finally {
    useVoiceStore.setState({ busy: false });
  }
}

/** Screen sharing needs getDisplayMedia (desktop browsers; not phones). */
export const canShareScreen = () => typeof navigator !== "undefined" && !!navigator.mediaDevices?.getDisplayMedia;

/** Start/stop sharing this computer's screen (with its audio, where the browser offers it). */
export async function setScreenShare(on: boolean) {
  const r = room;
  const state = useVoiceStore.getState();
  if (!r || state.status !== "connected" || state.busy || state.screenOn === on) return;
  useVoiceStore.setState({ busy: true });
  try {
    const { width, height, frameRate } = defaultConfig.performance.screenShare;
    await r.localParticipant.setScreenShareEnabled(on, { audio: true, contentHint: "detail", resolution: { width, height, frameRate } });
    useVoiceStore.setState({ screenOn: on });
  } catch (err) {
    // Cancelling the browser's "choose what to share" dialog lands here too: nothing to report.
    console.warn("[voice] screen share failed", err);
    useVoiceStore.setState({ screenOn: r.localParticipant.isScreenShareEnabled });
  } finally {
    useVoiceStore.setState({ busy: false });
  }
}
export const toggleScreen = () => setScreenShare(!useVoiceStore.getState().screenOn);

export const dismissDeviceError = () => useVoiceStore.setState({ deviceError: null });

export const toggleMic = () => toggle("mic");
export const toggleCam = () => toggle("cam");

export function enableAudioPlayback() {
  void room
    ?.startAudio()
    .then(() => useVoiceStore.setState({ canPlayAudio: true }))
    .catch(() => {});
}

// Dev-only handle for debugging from the browser console.
if (import.meta.env.DEV) {
  (window as unknown as { __voice: unknown }).__voice = { getRoom: getVoiceRoom, store: useVoiceStore };
}
