import { useFrame } from "@react-three/fiber";
import {
  SILENT,
  defaultConfig,
  getAudibility,
  pickVisibleVideos,
  type Audibility,
  type VideoCandidate,
  parseUsingComponent,
  type AudioParticipant,
  type AudioWorld,
} from "@ves/shared";
import { ConnectionState, Track, type TrackPublication } from "livekit-client";
import { localPlayer } from "../game/playerRef";
import { useRemoteStore } from "../net/remoteStore";
import { useMapStore } from "../map/mapStore";
import { useSettingsStore } from "../settings/settingsStore";
import { SELF, overheads, remotePositions, type OverheadEls } from "./overhead";
import { getVoiceRoom } from "./voice";

/** Below this the video box is hidden and the speaking glow is off. */
const MIN_VISIBLE = 0.02;

/** Last volume applied per participant, to avoid calling setVolume every frame. */
const appliedVolume = new Map<string, number>();

/** Remote videos currently received/shown (at most performance.maxVisibleVideos). */
let shownVideos = new Set<string>();
/** Per-frame scratch, reused to avoid allocations. */
const frameAud = new Map<string, Audibility>();
const candidates: VideoCandidate[] = [];

function applyOverhead(els: OverheadEls, cam: TrackPublication | undefined, opacity: number, speaking: boolean, capped = false) {
  const track = cam?.videoTrack;
  const show = !capped && !!track && !cam.isMuted && opacity >= MIN_VISIBLE && !!els.video;
  // Camera on but not shown because of the video limit: a small 📷 badge on the nameplate.
  if (els.plate && els.lastCapped !== capped) {
    els.plate.classList.toggle("cam-capped", capped);
    els.lastCapped = capped;
  }
  if (show && els.video && !track.attachedElements.includes(els.video)) track.attach(els.video);
  if (els.videoBox) {
    if (els.lastShown !== show) {
      els.videoBox.style.display = show ? "" : "none";
      els.lastShown = show;
    }
    const o = opacity.toFixed(2);
    if (show && els.lastOpacity !== o) {
      els.videoBox.style.opacity = o;
      els.lastOpacity = o;
    }
  }
  if (els.plate && els.lastSpeaking !== speaking) {
    els.plate.classList.toggle("speaking", speaking);
    els.lastSpeaking = speaking;
  }
}

/**
 * Applies the audio rule engine every frame: for each remote LiveKit participant,
 * getAudibility() decides subscription, volume, video opacity and speaking glow.
 * Renders nothing; lives inside the Canvas to run in the render loop.
 */
export function ProximityAV() {
  useFrame(() => {
    const room = getVoiceRoom();
    const connected = room?.state === ConnectionState.Connected;

    // Distances are admin-editable (/admin → Distances) and can change while playing.
    const world: AudioWorld = { proximity: useSettingsStore.getState().proximity };
    const components = useMapStore.getState().components;
    // Seated at a game table: that table's team talks together (getAudibility rule 2).
    const tableOf = (using: string) => {
      const use = parseUsingComponent(using);
      return use?.kind === "seat" ? (components.get(use.id)?.table ?? null) : null;
    };
    const listener: AudioParticipant = {
      position: localPlayer.position,
      buildingId: localPlayer.buildingId,
      component: parseUsingComponent(localPlayer.usingComponent)?.kind ?? null,
      table: tableOf(localPlayer.usingComponent),
    };
    const players = useRemoteStore.getState().players;

    // Pass 1: rule engine for everyone with a nameplate, and who could show a camera video.
    frameAud.clear();
    candidates.length = 0;
    if (connected) {
      for (const id of overheads.keys()) {
        if (id === SELF) continue;
        const participant = room.remoteParticipants.get(id);
        const info = players[id];
        const pos = remotePositions.get(id);
        if (!participant || !info || !pos) continue;
        const kind = parseUsingComponent(info.usingComponent)?.kind ?? null;
        const aud = getAudibility(listener, { position: pos, buildingId: info.buildingId, component: kind, table: tableOf(info.usingComponent) }, world);
        frameAud.set(id, aud);
        const cam = participant.getTrackPublication(Track.Source.Camera);
        if (cam && !cam.isMuted && aud.subscribed && aud.videoOpacity >= MIN_VISIBLE) {
          const d = Math.hypot(pos.x - listener.position.x, pos.z - listener.position.z);
          candidates.push({ id, distance: d, priority: kind === "podium" });
        }
      }
    }
    // Decoding many videos is expensive: only the closest few (podium speaker first).
    shownVideos = pickVisibleVideos(candidates, defaultConfig.performance.maxVisibleVideos, shownVideos);

    for (const [id, els] of overheads) {
      if (id === SELF) {
        const me = connected ? room.localParticipant : undefined;
        applyOverhead(els, me?.getTrackPublication(Track.Source.Camera), 1, !!me && me.isMicrophoneEnabled && me.isSpeaking);
        continue;
      }
      const participant = connected ? room.remoteParticipants.get(id) : undefined;
      if (!participant) {
        applyOverhead(els, undefined, 0, false);
        continue;
      }
      const aud = frameAud.get(id) ?? SILENT;
      const videoAllowed = shownVideos.has(id);

      // Subscribe only to people we can (almost) hear: saves bandwidth beyond unsubscribeDistance.
      // Camera tracks additionally need a slot in the video limit; a shared screen is only
      // received from someone on a podium (getAudibility already limits that to the same building).
      const onPodium = parseUsingComponent(players[id]?.usingComponent ?? "")?.kind === "podium";
      for (const pub of participant.trackPublications.values()) {
        const screen = pub.source === Track.Source.ScreenShare || pub.source === Track.Source.ScreenShareAudio;
        const want = aud.subscribed && (screen ? onPodium : pub.source !== Track.Source.Camera || videoAllowed);
        if (pub.isDesired !== want) pub.setSubscribed(want);
      }
      // Stored by LiveKit per participant, so it also applies to tracks subscribed later.
      const last = appliedVolume.get(id);
      if (last === undefined || Math.abs(last - aud.volume) > 0.005 || (aud.volume === 0 && last !== 0)) {
        participant.setVolume(aud.volume);
        participant.setVolume(aud.volume, Track.Source.ScreenShareAudio);
        appliedVolume.set(id, aud.volume);
      }
      const cam = participant.getTrackPublication(Track.Source.Camera);
      const capped = !videoAllowed && !!cam && !cam.isMuted && aud.subscribed && aud.videoOpacity >= MIN_VISIBLE;
      applyOverhead(els, cam, aud.videoOpacity, participant.isSpeaking && aud.volume >= MIN_VISIBLE, capped);
    }

    // Participants without a rendered player yet (just joined) stay unsubscribed.
    if (connected) {
      for (const [id, participant] of room.remoteParticipants) {
        if (overheads.has(id)) continue;
        for (const pub of participant.trackPublications.values()) if (pub.isDesired) pub.setSubscribed(false);
      }
    }
  });
  return null;
}

// Dev-only: inspect what the rule engine decided for each participant.
if (import.meta.env.DEV) (window as unknown as { __appliedVolume: unknown }).__appliedVolume = appliedVolume;
