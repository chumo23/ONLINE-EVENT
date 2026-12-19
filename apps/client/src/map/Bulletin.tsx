import { SpaceHtml } from "./SpaceHtml";
import { useTexture } from "@react-three/drei";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import type { BulletinObject, Vec3 } from "@ves/shared";
import { Component, Suspense, useMemo, type ReactNode } from "react";
import { CanvasTexture, SRGBColorSpace } from "three";
import { getToonGradient } from "../scene/toon";
import { fileUrl } from "../net/server";

const BOARD_W = 1.7;
const BOARD_H = 1.2;
const BOARD_Y = 1.45; // board centre height

function pdfTexture(title: string) {
  const c = document.createElement("canvas");
  c.width = 340;
  c.height = 240;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fdfdfb";
  g.fillRect(0, 0, 340, 240);
  g.fillStyle = "#d6453d";
  g.fillRect(24, 28, 64, 84);
  g.fillStyle = "#fff";
  g.font = "bold 22px sans-serif";
  g.fillText("PDF", 33, 80);
  g.fillStyle = "#c9d3de";
  for (let i = 0; i < 5; i++) g.fillRect(108, 36 + i * 18, 200 - i * 14, 8);
  g.fillStyle = "#1d2a3a";
  g.font = "bold 26px 'Microsoft YaHei', 'PingFang SC', sans-serif";
  g.fillText(title.slice(0, 11), 24, 170);
  g.font = "18px 'Microsoft YaHei', 'PingFang SC', sans-serif";
  g.fillStyle = "#6b7a8c";
  g.fillText("Press E to view", 24, 206);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

function ImageFace({ url }: { url: string }) {
  const tex = useTexture(url);
  tex.colorSpace = SRGBColorSpace;
  return <meshBasicMaterial map={tex} toneMapped={false} />;
}

/** A poster that fails to load (missing or broken file) must not take the whole game down: show a blank face. */
class FaceBoundary extends Component<{ children: ReactNode; url: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(e: unknown) {
    console.warn(`[bulletin] could not load ${this.props.url}`, e);
  }
  render() {
    return this.state.failed ? <meshBasicMaterial color="#e8eef5" /> : this.props.children;
  }
}

/** A bulletin board on two posts; its face shows the image (or a PDF card). */
export function Bulletin({ board, position }: { board: BulletinObject; position: Vec3 }) {
  const { title, fileType } = board.props;
  const file = fileUrl(board.props.file);
  const pdf = useMemo(() => (fileType === "pdf" ? pdfTexture(title) : null), [fileType, title]);
  const toon = getToonGradient();

  return (
    <RigidBody type="fixed" colliders={false} position={[position.x, position.y, position.z]} rotation={[0, board.rotation.y, 0]}>
      <CuboidCollider args={[BOARD_W / 2 + 0.1, 1.1, 0.12]} position={[0, 1.1, 0]} />
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (BOARD_W / 2 + 0.02), 1.05, -0.02]} castShadow>
          <boxGeometry args={[0.1, 2.1, 0.1]} />
          <meshToonMaterial color="#7a4a2a" gradientMap={toon} />
        </mesh>
      ))}
      {/* Frame */}
      <mesh position={[0, BOARD_Y, -0.03]} castShadow>
        <boxGeometry args={[BOARD_W + 0.16, BOARD_H + 0.16, 0.08]} />
        <meshToonMaterial color="#8b5a35" gradientMap={toon} />
      </mesh>
      {/* Snow on top */}
      <mesh position={[0, BOARD_Y + BOARD_H / 2 + 0.11, -0.03]}>
        <boxGeometry args={[BOARD_W + 0.24, 0.08, 0.18]} />
        <meshToonMaterial color="#ffffff" gradientMap={toon} />
      </mesh>
      {/* Face */}
      <mesh position={[0, BOARD_Y, 0.012]}>
        <planeGeometry args={[BOARD_W, BOARD_H]} />
        {pdf ? (
          <meshBasicMaterial map={pdf} toneMapped={false} />
        ) : (
          <FaceBoundary key={file} url={file}>
            <Suspense fallback={<meshBasicMaterial color="#e8eef5" />}>
              <ImageFace url={file} />
            </Suspense>
          </FaceBoundary>
        )}
      </mesh>
      <SpaceHtml position={[0, BOARD_Y + BOARD_H / 2 + 0.45, 0]} center zIndexRange={[10, 0]} pointerEvents="none">
        <div className="map-label board">📋 {title}</div>
      </SpaceHtml>
    </RigidBody>
  );
}
