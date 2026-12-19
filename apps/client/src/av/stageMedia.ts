import { getOccupants, podiumSpeaker } from "@ves/shared";
import { ConnectionState, Track, type VideoTrack } from "livekit-client";
import { localPlayer } from "../game/playerRef";
import { useGameStore } from "../game/store";
import { useMapStore } from "../map/mapStore";
import { useRemoteStore } from "../net/remoteStore";
import { getVoiceRoom } from "./voice";

/** Key used for the local player in the occupancy list. */
export const SELF_KEY = "\0self";

export interface StageMedia {
  /** Speaker key (Colyseus sessionId, or SELF_KEY), "" when the podium is free. */
  speaker: string;
  name: string;
  camera: VideoTrack | null;
  screen: VideoTrack | null;
  /** Their microphone is published and unmuted. */
  mic: boolean;
  /** LiveKit says they are talking right now. */
  speaking: boolean;
}

const NONE: StageMedia = { speaker: "", name: "", camera: null, screen: null, mic: false, speaking: false };

function participantOf(speaker: string) {
  const room = getVoiceRoom();
  if (!room || room.state !== ConnectionState.Connected) return null;
  return (speaker === SELF_KEY ? room.localParticipant : room.remoteParticipants.get(speaker)) ?? null;
}

function videoOf(source: Track.Source, speaker: string): VideoTrack | null {
  const pub = participantOf(speaker)?.getTrackPublication(source);
  return pub && !pub.isMuted && pub.videoTrack ? (pub.videoTrack as VideoTrack) : null;
}

/**
 * Who is on the podium of `buildingId` (same occupancy rule as the server), with their camera
 * and shared screen when published and received (remote tracks are subscribed by ProximityAV).
 * Cheap enough to call every frame; allocates nothing when the podium is free.
 */
export function getStageMedia(buildingId: string): StageMedia {
  const players = useRemoteStore.getState().players;
  const occupants = getOccupants([[SELF_KEY, localPlayer], ...Object.entries(players)]);
  const speaker = podiumSpeaker(useMapStore.getState().components, occupants, buildingId);
  if (!speaker) return NONE;
  const name = speaker === SELF_KEY ? useGameStore.getState().username : (players[speaker]?.username ?? "");
  const participant = participantOf(speaker);
  const mic = participant?.getTrackPublication(Track.Source.Microphone);
  return {
    speaker,
    name,
    camera: videoOf(Track.Source.Camera, speaker),
    screen: videoOf(Track.Source.ScreenShare, speaker),
    mic: !!mic && !mic.isMuted,
    speaking: participant?.isSpeaking ?? false,
  };
}
