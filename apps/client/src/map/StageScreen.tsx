import { useFrame } from "@react-three/fiber";
import { getOccupants, podiumSpeaker, type ScreenObject, type Vec3 } from "@ves/shared";
import { ConnectionState, Track, type VideoTrack } from "livekit-client";
import { useEffect, useRef } from "react";
import { CanvasTexture, SRGBColorSpace, VideoTexture, type MeshBasicMaterial, type Texture } from "three";
import { getVoiceRoom } from "../av/voice";
import { localPlayer } from "../game/playerRef";
import { useGameStore } from "../game/store";
import { useRemoteStore } from "../net/remoteStore";
import { useMapStore } from "./mapStore";
import { getToonGradient } from "../scene/toon";

const SELF_KEY = "\0self";

/** Hidden (but "visible" to LiveKit's adaptive stream) element that feeds the video texture. */
function makeVideoElement() {
  const v = document.createElement("video");
  v.muted = true;
  v.playsInline = true;
  v.autoplay = true;
  Object.assign(v.style, { position: "fixed", left: "0", bottom: "0", width: "320px", height: "180px", opacity: "0", pointerEvents: "none", zIndex: "-1" });
  document.body.appendChild(v);
  return v;
}

function drawCard(canvas: HTMLCanvasElement, title: string, subtitle: string) {
  const g = canvas.getContext("2d")!;
  const { width: W, height: H } = canvas;
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#14284d");
  bg.addColorStop(1, "#24467a");
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  g.fillStyle = "rgba(255,255,255,0.75)";
  for (let i = 0; i < 70; i++) {
    const x = (i * 97.3) % W;
    const y = (i * 53.7 + (i % 7) * 31) % H;
    g.beginPath();
    g.arc(x, y, 2 + (i % 3), 0, Math.PI * 2);
    g.fill();
  }
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#ffffff";
  g.font = `bold ${Math.round(H * 0.11)}px "Microsoft YaHei", "PingFang SC", sans-serif`;
  g.fillText(title, W / 2, H * 0.44);
  g.fillStyle = "#cfe0ff";
  g.font = `${Math.round(H * 0.06)}px "Microsoft YaHei", "PingFang SC", sans-serif`;
  g.fillText(subtitle, W / 2, H * 0.62);
}

/**
 * Big screen showing the camera of whoever is on the podium of the same building.
 * Everything happens in useFrame with direct texture swaps (no React state per frame).
 */
export function StageScreen({ screen, position }: { screen: ScreenObject; position: Vec3 }) {
  const { width: w, height: h } = screen.props;
  const buildingId = screen.parent ?? "";
  const material = useRef<MeshBasicMaterial>(null);

  // Created and destroyed in pairs (StrictMode-safe); read by useFrame through the ref.
  const resRef = useRef<{ video: HTMLVideoElement; videoTex: VideoTexture; canvas: HTMLCanvasElement; cardTex: CanvasTexture } | null>(null);
  const state = useRef({ track: null as VideoTrack | null, card: "", map: null as Texture | null, aspect: 0 });

  useEffect(() => {
    const video = makeVideoElement();
    const videoTex = new VideoTexture(video);
    videoTex.colorSpace = SRGBColorSpace;
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = Math.round((1024 * h) / w);
    const cardTex = new CanvasTexture(canvas);
    cardTex.colorSpace = SRGBColorSpace;
    resRef.current = { video, videoTex, canvas, cardTex };
    const s = state.current;
    return () => {
      s.track?.detach(video);
      Object.assign(s, { track: null, card: "", map: null, aspect: 0 });
      if (material.current) material.current.map = null;
      video.remove();
      videoTex.dispose();
      cardTex.dispose();
      resRef.current = null;
    };
  }, [w, h]);

  useFrame(() => {
    const mat = material.current;
    const res = resRef.current;
    if (!mat || !res || localPlayer.buildingId !== buildingId) return; // only work while someone can see it
    const s = state.current;

    // Who is on this building's podium? (same occupancy rule the server uses)
    const players = useRemoteStore.getState().players;
    const occupants = getOccupants([[SELF_KEY, localPlayer], ...Object.entries(players)]);
    const speaker = podiumSpeaker(useMapStore.getState().components, occupants, buildingId);
    const name = speaker === SELF_KEY ? useGameStore.getState().username : speaker ? (players[speaker]?.username ?? "") : "";

    // Their camera track, if published and (for remote speakers) subscribed by ProximityAV.
    const room = getVoiceRoom();
    let track: VideoTrack | null = null;
    if (speaker && room?.state === ConnectionState.Connected) {
      const participant = speaker === SELF_KEY ? room.localParticipant : room.remoteParticipants.get(speaker);
      const pub = participant?.getTrackPublication(Track.Source.Camera);
      if (pub && !pub.isMuted && pub.videoTrack) track = pub.videoTrack as VideoTrack;
    }
    if (track !== s.track) {
      s.track?.detach(res.video);
      if (track) track.attach(res.video);
      s.track = track;
    }

    const showVideo = !!track && res.video.readyState >= 2 && res.video.videoWidth > 0;
    if (showVideo) {
      // "Cover" the screen: crop the camera image instead of stretching it.
      const aspect = res.video.videoWidth / res.video.videoHeight;
      if (aspect !== s.aspect) {
        s.aspect = aspect;
        const screenAspect = w / h;
        const t = res.videoTex;
        if (aspect < screenAspect) t.repeat.set(1, aspect / screenAspect);
        else t.repeat.set(screenAspect / aspect, 1);
        t.offset.set((1 - t.repeat.x) / 2, (1 - t.repeat.y) / 2);
      }
    } else {
      const card = speaker ? `🎤 ${name}|is on the podium${track ? "" : " (camera off)"}` : "🎄 Christmas Stage|Nobody is on the podium — step up and press E to speak";
      if (card !== s.card) {
        s.card = card;
        const [title, subtitle] = card.split("|");
        drawCard(res.canvas, title!, subtitle!);
        res.cardTex.needsUpdate = true;
      }
    }
    const map = showVideo ? res.videoTex : res.cardTex;
    if (s.map !== map) {
      s.map = map;
      mat.map = map;
      mat.needsUpdate = true;
    }
  });

  return (
    <group position={[position.x, position.y, position.z]} rotation={[0, screen.rotation.y, 0]}>
      {/* Frame */}
      <mesh position={[0, 0, -0.08]}>
        <boxGeometry args={[w + 0.5, h + 0.5, 0.12]} />
        <meshToonMaterial color="#2a2a33" gradientMap={getToonGradient()} />
      </mesh>
      <mesh position={[0, 0, -0.03]}>
        <boxGeometry args={[w + 0.2, h + 0.2, 0.04]} />
        <meshToonMaterial color="#d8ad48" gradientMap={getToonGradient()} />
      </mesh>
      <mesh>
        <planeGeometry args={[w, h]} />
        <meshBasicMaterial ref={material} toneMapped={false} />
      </mesh>
    </group>
  );
}
