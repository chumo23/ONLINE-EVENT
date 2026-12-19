import { useFrame } from "@react-three/fiber";
import type { ScreenObject, Vec3 } from "@ves/shared";
import type { VideoTrack } from "livekit-client";
import { useEffect, useRef } from "react";
import { CanvasTexture, SRGBColorSpace, VideoTexture, type Mesh, type MeshBasicMaterial, type Texture } from "three";
import { getStageMedia } from "../av/stageMedia";
import { localPlayer } from "../game/playerRef";
import { getToonGradient } from "../scene/toon";

/**
 * Hidden (but "visible" to LiveKit's adaptive stream) element that feeds a video texture.
 * Its size is the resolution LiveKit sends, so the shared-screen one is large.
 */
function makeVideoElement(width: number, height: number) {
  const v = document.createElement("video");
  v.muted = true;
  v.playsInline = true;
  v.autoplay = true;
  Object.assign(v.style, { position: "fixed", left: "0", bottom: "0", width: `${width}px`, height: `${height}px`, opacity: "0", pointerEvents: "none", zIndex: "-1" });
  document.body.appendChild(v);
  return v;
}

function videoTexture(v: HTMLVideoElement) {
  const t = new VideoTexture(v);
  t.colorSpace = SRGBColorSpace;
  return t;
}

const hasFrame = (v: HTMLVideoElement) => v.readyState >= 2 && v.videoWidth > 0;

/** Crop the texture so the image covers a box of `boxAspect` (no stretching). */
function cover(t: Texture, aspect: number, boxAspect: number) {
  if (aspect < boxAspect) t.repeat.set(1, aspect / boxAspect);
  else t.repeat.set(boxAspect / aspect, 1);
  t.offset.set((1 - t.repeat.x) / 2, (1 - t.repeat.y) / 2);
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

/** Camera picture-in-picture while the speaker shares a screen (fraction of the screen width). */
const PIP_WIDTH = 0.22;
const PIP_ASPECT = 4 / 3;

interface Resources {
  main: HTMLVideoElement;
  mainTex: VideoTexture;
  pip: HTMLVideoElement;
  pipTex: VideoTexture;
  canvas: HTMLCanvasElement;
  cardTex: CanvasTexture;
}

/**
 * Big screen of a building: the podium speaker's shared screen (with their camera in a corner),
 * else their camera, else a name card. Everything happens in useFrame with direct texture swaps
 * (no React state per frame).
 */
export function StageScreen({ screen, position }: { screen: ScreenObject; position: Vec3 }) {
  const { width: w, height: h } = screen.props;
  const buildingId = screen.parent ?? "";
  const mainMesh = useRef<Mesh>(null);
  const mainMat = useRef<MeshBasicMaterial>(null);
  const pipMesh = useRef<Mesh>(null);
  const pipMat = useRef<MeshBasicMaterial>(null);

  // Created and destroyed in pairs (StrictMode-safe); read by useFrame through the ref.
  const resRef = useRef<Resources | null>(null);
  const state = useRef({
    main: null as VideoTrack | null,
    pip: null as VideoTrack | null,
    card: "",
    map: null as Texture | null,
    /** "<screen|camera>:<aspect>" last applied to the main image. */
    fit: "",
    pipAspect: 0,
  });

  useEffect(() => {
    const main = makeVideoElement(1280, 720);
    const pip = makeVideoElement(320, 240);
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = Math.round((1024 * h) / w);
    const cardTex = new CanvasTexture(canvas);
    cardTex.colorSpace = SRGBColorSpace;
    const res: Resources = { main, mainTex: videoTexture(main), pip, pipTex: videoTexture(pip), canvas, cardTex };
    resRef.current = res;
    if (pipMat.current) pipMat.current.map = res.pipTex;
    const s = state.current;
    return () => {
      s.main?.detach(main);
      s.pip?.detach(pip);
      Object.assign(s, { main: null, pip: null, card: "", map: null, fit: "", pipAspect: 0 });
      if (mainMat.current) mainMat.current.map = null;
      if (pipMat.current) pipMat.current.map = null;
      main.remove();
      pip.remove();
      res.mainTex.dispose();
      res.pipTex.dispose();
      cardTex.dispose();
      resRef.current = null;
    };
  }, [w, h]);

  useFrame(() => {
    const mat = mainMat.current;
    const mesh = mainMesh.current;
    const res = resRef.current;
    if (!mat || !mesh || !res || localPlayer.buildingId !== buildingId) return; // only work while someone can see it
    const s = state.current;

    const media = getStageMedia(buildingId);
    // A shared screen wins the big screen; the camera then moves to the corner.
    const mainTrack = media.screen ?? media.camera;
    const pipTrack = media.screen ? media.camera : null;
    if (mainTrack !== s.main) {
      s.main?.detach(res.main);
      mainTrack?.attach(res.main);
      s.main = mainTrack;
    }
    if (pipTrack !== s.pip) {
      s.pip?.detach(res.pip);
      pipTrack?.attach(res.pip);
      s.pip = pipTrack;
    }

    const showVideo = !!mainTrack && hasFrame(res.main);
    if (showVideo) {
      const aspect = res.main.videoWidth / res.main.videoHeight;
      const fit = `${media.screen ? "screen" : "camera"}:${aspect}`;
      if (fit !== s.fit) {
        s.fit = fit;
        const screenAspect = w / h;
        if (media.screen) {
          // Slides must not be cropped: letterbox inside the frame instead.
          res.mainTex.repeat.set(1, 1);
          res.mainTex.offset.set(0, 0);
          if (aspect > screenAspect) mesh.scale.set(1, screenAspect / aspect, 1);
          else mesh.scale.set(aspect / screenAspect, 1, 1);
        } else {
          cover(res.mainTex, aspect, screenAspect);
          mesh.scale.set(1, 1, 1);
        }
      }
    } else {
      if (s.fit) {
        s.fit = "";
        mesh.scale.set(1, 1, 1);
      }
      const card = media.speaker
        ? `🎤 ${media.name}|is on the podium${media.camera ? "" : " (camera off)"}`
        : "🎄 Christmas Stage|Nobody is on the podium — step up and press E to speak";
      if (card !== s.card) {
        s.card = card;
        const [title, subtitle] = card.split("|");
        drawCard(res.canvas, title!, subtitle!);
        res.cardTex.needsUpdate = true;
      }
    }
    const map = showVideo ? res.mainTex : res.cardTex;
    if (s.map !== map) {
      s.map = map;
      mat.map = map;
      mat.needsUpdate = true;
    }

    const pipVisible = showVideo && !!pipTrack && hasFrame(res.pip);
    if (pipMesh.current && pipMesh.current.visible !== pipVisible) pipMesh.current.visible = pipVisible;
    if (pipVisible) {
      const aspect = res.pip.videoWidth / res.pip.videoHeight;
      if (aspect !== s.pipAspect) {
        s.pipAspect = aspect;
        cover(res.pipTex, aspect, PIP_ASPECT);
      }
    }
  });

  const pipW = w * PIP_WIDTH;
  const pipH = pipW / PIP_ASPECT;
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
      {/* Black behind a letterboxed shared screen */}
      <mesh position={[0, 0, -0.005]}>
        <planeGeometry args={[w, h]} />
        <meshBasicMaterial color="#05070c" toneMapped={false} />
      </mesh>
      <mesh ref={mainMesh}>
        <planeGeometry args={[w, h]} />
        <meshBasicMaterial ref={mainMat} toneMapped={false} />
      </mesh>
      {/* Speaker's camera in the corner while sharing */}
      <mesh ref={pipMesh} position={[w / 2 - pipW / 2 - 0.12, -h / 2 + pipH / 2 + 0.12, 0.01]} visible={false}>
        <planeGeometry args={[pipW, pipH]} />
        <meshBasicMaterial ref={pipMat} toneMapped={false} />
      </mesh>
    </group>
  );
}
