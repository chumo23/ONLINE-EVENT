import { SpaceHtml } from "./SpaceHtml";
import { useMapStore } from "./mapStore";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import type { InteriorLayout, InteriorTheme } from "@ves/shared";
import { useLayoutEffect, useMemo, useRef } from "react";
import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  DoubleSide,
  Float32BufferAttribute,
  type InstancedMesh,
  type Material,
  Matrix4,
  MeshToonMaterial,
  Object3D,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
} from "three";
import { getToonGradient } from "../scene/toon";
import { registerTwinkle } from "../scene/twinkle";

/**
 * Room themes: plank floor, wallpaper above wood wainscoting, posts, and a garland with
 * twinkling bulbs along the top of the walls. Everything repeated is instanced, so a big
 * room costs a handful of draw calls. Furniture (fireplaces, sconces, windows…) lives in
 * the map as ordinary models.
 */
interface Theme {
  wallH: number;
  floor: [string, string];
  /** Floor pattern: wooden planks (default) or a big checkerboard. */
  floorKind?: "plank" | "checker";
  paper: { base: string; ink: string; kind: "stripe" | "dots" | "damask" | "candy" };
  wainscot: string;
  panel: string;
  trim: string;
  /** Height of the garland (m). */
  garlandY: number;
  light: string;
}

const THEME: Record<InteriorTheme, Theme> = {
  cafe: { wallH: 3.2, floor: ["#b98a5e", "#a5764c"], paper: { base: "#f3e2c7", ink: "#e3c9a2", kind: "stripe" }, wainscot: "#8f5c3b", panel: "#774829", trim: "#5a3622", garlandY: 2.85, light: "#ffd6a0" },
  shop: { wallH: 3.2, floor: ["#d4ad83", "#c39a70"], paper: { base: "#f7e4e2", ink: "#e9b9b6", kind: "candy" }, wainscot: "#2f5d46", panel: "#264d3a", trim: "#7a2a26", garlandY: 2.85, light: "#ffdcb0" },
  gallery: { wallH: 3.2, floor: ["#c9a77c", "#b8956a"], paper: { base: "#e9edf3", ink: "#cfd9e6", kind: "dots" }, wainscot: "#34465f", panel: "#2b3b52", trim: "#c9a043", garlandY: 2.85, light: "#ffe2b8" },
  // Tall walls so the stage screen fits.
  // Game rooms: a bright checkerboard floor, candy-coloured dots on deep purple walls.
  arcade: { wallH: 3.4, floor: ["#e9e0f5", "#d3c3ea"], floorKind: "checker", paper: { base: "#3d2a6b", ink: "#ffcf4a", kind: "dots" }, wainscot: "#1f8a8a", panel: "#176e6e", trim: "#ffcf4a", garlandY: 3.05, light: "#ffd9f0" },
  hall: { wallH: 9.6, floor: ["#7a4a2c", "#6b3f26"], paper: { base: "#6e1f2a", ink: "#83303a", kind: "damask" }, wainscot: "#4e2c1a", panel: "#3f2416", trim: "#c9a043", garlandY: 8.7, light: "#ffd9a8" },
};

/** Wall height of a room theme (the stage uses it to size its curtains). */
export const themeWallHeight = (theme: InteriorTheme) => THEME[theme].wallH;

/** The front (+z) wall is drawn low so the top-down camera can see into the room. */
const FRONT_H = 0.7;
const T = 0.3; // wall thickness
const WAINSCOT_H = 1.1;
const BULB_COLORS = ["#ff5a4f", "#ffd75e", "#5fe08a", "#6fb6ff"];

const textures = new Map<string, CanvasTexture>();

/** 2 m × 2 m of staggered planks. */
/** A checkerboard: 4 × 4 squares per tile (tiled every 4 m → 1 m squares). */
export function checkerTexture([a, b]: [string, string]) {
  const key = `checker|${a}|${b}`;
  let t = textures.get(key);
  if (t) return t;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) {
      g.fillStyle = (i + j) % 2 ? b : a;
      g.fillRect(i * 64, j * 64, 64, 64);
      g.fillStyle = "rgba(60,30,90,0.08)"; // soft grout line
      g.fillRect(i * 64, j * 64, 64, 2);
      g.fillRect(i * 64, j * 64, 2, 64);
    }
  t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 4;
  textures.set(key, t);
  return t;
}

export function plankTexture([a, b]: [string, string]) {
  const key = `plank|${a}|${b}`;
  let t = textures.get(key);
  if (t) return t;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  let s = 9;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const rows = 8;
  const rh = 256 / rows;
  for (let r = 0; r < rows; r++) {
    let x = -rnd() * 120;
    while (x < 256) {
      const len = 70 + rnd() * 90;
      g.fillStyle = rnd() < 0.5 ? a : b;
      g.fillRect(x, r * rh, len, rh);
      g.fillStyle = "rgba(0,0,0,0.06)"; // grain
      for (let k = 0; k < 3; k++) g.fillRect(x + 6, r * rh + 5 + rnd() * (rh - 10), len - 12, 1);
      g.fillStyle = "rgba(30,15,5,0.45)";
      g.fillRect(x, r * rh, 2, rh); // end seam
      x += len;
    }
    g.fillStyle = "rgba(30,15,5,0.5)";
    g.fillRect(0, r * rh, 256, 2); // row seam
  }
  t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 4;
  textures.set(key, t);
  return t;
}

/** 1 m × 1 m of wallpaper. */
function paperTexture({ base, ink, kind }: Theme["paper"]) {
  const key = `paper|${base}|${ink}|${kind}`;
  let t = textures.get(key);
  if (t) return t;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = base;
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = ink;
  if (kind === "stripe") {
    for (let x = 0; x < 128; x += 32) { g.fillRect(x, 0, 10, 128); g.fillRect(x + 14, 0, 2, 128); }
  } else if (kind === "candy") {
    for (let x = 0; x < 128; x += 32) g.fillRect(x, 0, 14, 128);
    g.fillStyle = "rgba(255,255,255,0.5)";
    for (let x = 16; x < 128; x += 32) g.fillRect(x, 0, 2, 128);
  } else if (kind === "dots") {
    // Little snowflakes
    for (const [x, y] of [[32, 32], [96, 96], [96, 32], [32, 96]] as const) {
      for (let k = 0; k < 3; k++) {
        g.save();
        g.translate(x, y);
        g.rotate((k * Math.PI) / 3);
        g.fillRect(-9, -1, 18, 2);
        g.restore();
      }
    }
  } else {
    // Damask-ish diamonds with a dot
    for (const [x, y] of [[0, 0], [64, 64], [128, 0], [0, 128], [128, 128]] as const) {
      g.beginPath();
      g.moveTo(x, y - 22);
      g.lineTo(x + 14, y);
      g.lineTo(x, y + 22);
      g.lineTo(x - 14, y);
      g.closePath();
      g.fill();
    }
    g.fillStyle = "rgba(233,185,73,0.35)";
    for (const [x, y] of [[64, 0], [0, 64], [128, 64], [64, 128]] as const) {
      g.beginPath();
      g.arc(x, y, 4, 0, Math.PI * 2);
      g.fill();
    }
  }
  t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  textures.set(key, t);
  return t;
}

export function tiled(tex: CanvasTexture, rx: number, ry: number) {
  const t = tex.clone();
  t.repeat.set(rx, ry);
  t.needsUpdate = true;
  return t;
}

function Toon({ color, map }: { color: string; map?: CanvasTexture }) {
  return <meshToonMaterial color={map ? "#ffffff" : color} map={map ?? null} gradientMap={getToonGradient()} />;
}

/** One instanced mesh from a list of matrices (static). */
function Instances({ geometry, material, matrices, castShadow }: { geometry: BufferGeometry; material: Material; matrices: Matrix4[]; castShadow?: boolean }) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    matrices.forEach((mat, i) => m.setMatrixAt(i, mat));
    m.count = matrices.length;
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [matrices]);
  if (!matrices.length) return null;
  return <instancedMesh ref={ref} args={[geometry, material, matrices.length]} castShadow={castShadow} frustumCulled={false} />;
}

const toonCache = new Map<string, MeshToonMaterial>();
function toon(color: string) {
  let m = toonCache.get(color);
  if (!m) toonCache.set(color, (m = new MeshToonMaterial({ color, gradientMap: getToonGradient() })));
  return m;
}

/** Bulb materials, shared by every room and registered with the twinkle animation once. */
let bulbMats: MeshToonMaterial[] | null = null;
function getBulbMaterials() {
  if (!bulbMats) {
    bulbMats = BULB_COLORS.map((c, i) => {
      const m = new MeshToonMaterial({ color: c, emissive: c, emissiveIntensity: 1.4, gradientMap: getToonGradient() });
      registerTwinkle(m, (i % 2) as 0 | 1);
      return m;
    });
  }
  return bulbMats;
}

const UNIT_BOX = new BoxGeometry(1, 1, 1);
const tmp = new Object3D();

function boxMatrix(center: Vector3, size: [number, number, number], lookAt?: Vector3) {
  tmp.position.copy(center);
  tmp.rotation.set(0, 0, 0);
  if (lookAt) tmp.lookAt(lookAt);
  tmp.scale.set(...size);
  tmp.updateMatrix();
  return tmp.matrix.clone();
}

/** A scalloped garland along a straight line (rope segments + bulbs), as matrices. */
function garland(from: Vector3, to: Vector3, sag: number, span = 2.4) {
  const rope: Matrix4[] = [];
  const bulbs: Matrix4[][] = BULB_COLORS.map(() => []);
  const len = from.distanceTo(to);
  const n = Math.max(1, Math.round(len / span));
  const steps = n * 12;
  const pts: Vector3[] = [];
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const local = ((f * n) % 1 + 1) % 1;
    const p = from.clone().lerp(to, f);
    p.y -= sag * Math.sin(Math.PI * local);
    pts.push(p);
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!, b = pts[i + 1]!;
    const mid = a.clone().add(b).multiplyScalar(0.5);
    rope.push(boxMatrix(mid, [0.13, 0.13, a.distanceTo(b) + 0.03], b));
    if (i % 2 === 0) bulbs[(i / 2) % BULB_COLORS.length]!.push(boxMatrix(mid.clone().add(new Vector3(0, -0.1, 0)), [0.06, 0.09, 0.06]));
  }
  return { rope, bulbs };
}

function flagGeometry() {
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute([-0.24, 0, 0, 0.24, 0, 0, 0, -0.55, 0], 3));
  g.computeVertexNormals();
  return g;
}
const FLAG = flagGeometry();
const FLAG_COLORS = ["#c0392b", "#2f7a4a", "#e9b949", "#fbf7f0"];
let flagMats: MeshToonMaterial[] | null = null;
const getFlagMats = () => (flagMats ??= FLAG_COLORS.map((c) => new MeshToonMaterial({ color: c, side: DoubleSide, gradientMap: getToonGradient() })));

/** Everything decorative in the room shell, built once per layout. */
function useShell(w: number, d: number, c: Theme, hall: boolean, clearBack: boolean) {
  return useMemo(() => {
    const H = c.wallH;
    const panels: Matrix4[] = [];
    const posts: Matrix4[] = [];
    const caps: Matrix4[] = [];
    // Wall runs: back wall (along x) and the two side walls (along z), inner faces.
    const runs = [
      { from: new Vector3(-w / 2, 0, -d / 2), to: new Vector3(w / 2, 0, -d / 2), n: new Vector3(0, 0, 1) },
      { from: new Vector3(-w / 2, 0, -d / 2), to: new Vector3(-w / 2, 0, d / 2), n: new Vector3(1, 0, 0) },
      { from: new Vector3(w / 2, 0, -d / 2), to: new Vector3(w / 2, 0, d / 2), n: new Vector3(-1, 0, 0) },
    ];
    for (const r of runs) {
      const len = r.from.distanceTo(r.to);
      const dir = r.to.clone().sub(r.from).normalize();
      const along = (s: number, y: number, out: number) => r.from.clone().addScaledVector(dir, s).add(new Vector3(0, y, 0)).addScaledVector(r.n, out);
      const sz = (a: number, h: number, t: number): [number, number, number] => (Math.abs(dir.x) > 0.5 ? [a, h, t] : [t, h, a]);
      // Wainscot panels
      const np = Math.max(1, Math.round(len / 1.2));
      for (let i = 0; i < np; i++) panels.push(boxMatrix(along(((i + 0.5) * len) / np, 0.58, 0.045), sz(len / np - 0.22, 0.62, 0.02)));
      // Posts: none on the back wall when a big screen hangs there (they would stand in front of it)
      if (clearBack && r === runs[0]) continue;
      const nposts = Math.max(1, Math.round(len / (hall ? 5 : 4)));
      for (let i = 0; i <= nposts; i++) {
        const s = (i * len) / nposts;
        posts.push(boxMatrix(along(s, H / 2, 0.08), sz(0.34, H, 0.16)));
        caps.push(boxMatrix(along(s, WAINSCOT_H + 0.06, 0.1), sz(0.44, 0.12, 0.22)));
      }
    }
    // Garland along the top of the back and side walls, and along the low front wall.
    const y = c.garlandY;
    const inset = 0.22;
    const lines = [
      garland(new Vector3(-w / 2 + inset, y, -d / 2 + inset), new Vector3(w / 2 - inset, y, -d / 2 + inset), 0.35),
      garland(new Vector3(-w / 2 + inset, y, -d / 2 + inset), new Vector3(-w / 2 + inset, y, d / 2), 0.35),
      garland(new Vector3(w / 2 - inset, y, -d / 2 + inset), new Vector3(w / 2 - inset, y, d / 2), 0.35),
      garland(new Vector3(-w / 2, FRONT_H + 0.08, d / 2 + T / 2), new Vector3(w / 2, FRONT_H + 0.08, d / 2 + T / 2), 0.0, 3),
    ];
    const rope = lines.flatMap((l) => l.rope);
    const bulbs = BULB_COLORS.map((_, i) => lines.flatMap((l) => l.bulbs[i]!));

    // Hall: bunting across the room.
    const flags: Matrix4[][] = FLAG_COLORS.map(() => []);
    const strings: Matrix4[] = [];
    if (hall) {
      for (const z of [-3.5, 2.5, 8.5]) {
        const n = Math.round(w / 0.62);
        let prev: Vector3 | null = null;
        for (let i = 0; i <= n; i++) {
          const f = i / n;
          const p = new Vector3(-w / 2 + w * f, 7.2 - 1.3 * Math.sin(Math.PI * f), z);
          if (prev) strings.push(boxMatrix(prev.clone().add(p).multiplyScalar(0.5), [0.025, 0.025, prev.distanceTo(p) + 0.02], p));
          if (i > 0 && i < n) {
            tmp.position.copy(p);
            tmp.rotation.set(0, 0, 0);
            tmp.scale.set(1, 1, 1);
            tmp.updateMatrix();
            flags[i % FLAG_COLORS.length]!.push(tmp.matrix.clone());
          }
          prev = p;
        }
      }
    }
    return { panels, posts, caps, rope, bulbs, flags, strings };
  }, [w, d, c, hall, clearBack]);
}

/** An interior room: floor, walls (full-height colliders), decoration, door mat and name sign. */
export function Interior({ layout, hasScreen }: { layout: InteriorLayout; hasScreen?: boolean }) {
  const { origin, width: w, depth: d, theme, name } = layout;
  const c = THEME[theme];
  const WALL_H = c.wallH;
  const hall = theme === "hall";
  const mat = { x: layout.doorInside.x - origin.x, z: layout.doorInside.z - origin.z };
  const screenInMap = useMapStore((s) => !!s.map?.objects.some((o) => o.type === "screen" && o.parent === layout.buildingId));
  const shell = useShell(w, d, c, hall, hall || (hasScreen ?? screenInMap));

  const tex = useMemo(() => {
    const plank = c.floorKind === "checker" ? checkerTexture(c.floor) : plankTexture(c.floor);
    const paper = paperTexture(c.paper);
    return {
      // Planks repeat every 2 m; the checkerboard every 4 m (1 m squares: calm, not dizzy).
      floor: c.floorKind === "checker" ? tiled(plank, w / 4, d / 4) : tiled(plank, w / 2, d / 2),
      back: tiled(paper, w + 2 * T, WALL_H),
      side: tiled(paper, d, WALL_H),
    };
  }, [c, w, d, WALL_H]);

  const bulbMats = getBulbMaterials();
  const flagMats = getFlagMats();
  const carpetEnd = -d / 2 + 7.1; // stops at the stage front (the stage sits against the back wall)

  return (
    <group position={[origin.x, origin.y, origin.z]}>
      <RigidBody type="fixed" colliders={false}>
        {/* Floor */}
        <mesh position={[0, -0.1, 0]} receiveShadow>
          <boxGeometry args={[w, 0.2, d]} />
          <Toon color={c.floor[0]} map={tex.floor} />
        </mesh>
        <CuboidCollider args={[w / 2, 0.5, d / 2]} position={[0, -0.5, 0]} />
        {/* Back and side walls (wallpaper) */}
        <mesh position={[0, WALL_H / 2, -d / 2 - T / 2]} receiveShadow castShadow>
          <boxGeometry args={[w + 2 * T, WALL_H, T]} />
          <Toon color={c.paper.base} map={tex.back} />
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * (w / 2 + T / 2), WALL_H / 2, 0]} receiveShadow castShadow>
            <boxGeometry args={[T, WALL_H, d]} />
            <Toon color={c.paper.base} map={tex.side} />
          </mesh>
        ))}
        {/* Wainscoting, chair rail and skirting on the back and side walls */}
        <mesh position={[0, WAINSCOT_H / 2, -d / 2 + 0.02]} receiveShadow>
          <boxGeometry args={[w, WAINSCOT_H, 0.05]} />
          <Toon color={c.wainscot} />
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * (w / 2 - 0.02), WAINSCOT_H / 2, 0]} receiveShadow>
            <boxGeometry args={[0.05, WAINSCOT_H, d]} />
            <Toon color={c.wainscot} />
          </mesh>
        ))}
        <mesh position={[0, WAINSCOT_H, -d / 2 + 0.05]}>
          <boxGeometry args={[w, 0.08, 0.1]} />
          <Toon color={c.trim} />
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * (w / 2 - 0.05), WAINSCOT_H, 0]}>
            <boxGeometry args={[0.1, 0.08, d]} />
            <Toon color={c.trim} />
          </mesh>
        ))}
        {/* Crown moulding */}
        <mesh position={[0, WALL_H - 0.1, -d / 2 + 0.08]}>
          <boxGeometry args={[w, 0.2, 0.16]} />
          <Toon color={c.trim} />
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * (w / 2 - 0.08), WALL_H - 0.1, 0]}>
            <boxGeometry args={[0.16, 0.2, d]} />
            <Toon color={c.trim} />
          </mesh>
        ))}
        {/* Low front wall (cut away for the camera), wood with a cap */}
        <mesh position={[0, FRONT_H / 2, d / 2 + T / 2]} receiveShadow>
          <boxGeometry args={[w + 2 * T, FRONT_H, T]} />
          <Toon color={c.wainscot} />
        </mesh>
        <mesh position={[0, FRONT_H + 0.03, d / 2 + T / 2]}>
          <boxGeometry args={[w + 2 * T + 0.1, 0.06, T + 0.12]} />
          <Toon color={c.trim} />
        </mesh>
        {/* Wall colliders are full height on all four sides */}
        <CuboidCollider args={[w / 2 + T, WALL_H / 2, T / 2]} position={[0, WALL_H / 2, -d / 2 - T / 2]} />
        <CuboidCollider args={[w / 2 + T, WALL_H / 2, T / 2]} position={[0, WALL_H / 2, d / 2 + T / 2]} />
        <CuboidCollider args={[T / 2, WALL_H / 2, d / 2]} position={[-w / 2 - T / 2, WALL_H / 2, 0]} />
        <CuboidCollider args={[T / 2, WALL_H / 2, d / 2]} position={[w / 2 + T / 2, WALL_H / 2, 0]} />
      </RigidBody>

      {/* Instanced trim: wainscot panels, wooden posts, garland rope and bulbs, bunting */}
      <Instances geometry={UNIT_BOX} material={toon(c.panel)} matrices={shell.panels} />
      <Instances geometry={UNIT_BOX} material={toon(c.trim === "#c9a043" ? c.wainscot : c.trim)} matrices={shell.posts} castShadow />
      <Instances geometry={UNIT_BOX} material={toon(c.trim)} matrices={shell.caps} />
      <Instances geometry={UNIT_BOX} material={toon("#24483a")} matrices={shell.rope} />
      {shell.bulbs.map((m, i) => (
        <Instances key={i} geometry={UNIT_BOX} material={bulbMats[i]!} matrices={m} />
      ))}
      {shell.flags.map((m, i) => (
        <Instances key={i} geometry={FLAG} material={flagMats[i]!} matrices={m} />
      ))}
      <Instances geometry={UNIT_BOX} material={toon("#3b2a20")} matrices={shell.strings} />

      {/* Hall: red carpet up the aisle to the stage */}
      {hall && (
        <group position={[0, 0.012, (d / 2 + carpetEnd) / 2]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[2.5, d / 2 - carpetEnd]} />
            <meshToonMaterial color="#c9a043" gradientMap={getToonGradient()} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]} receiveShadow>
            <planeGeometry args={[2.2, d / 2 - carpetEnd]} />
            <meshToonMaterial color="#a8262e" gradientMap={getToonGradient()} />
          </mesh>
        </group>
      )}

      {/* Exit door mat */}
      <mesh position={[mat.x, 0.015, mat.z]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[2.0, 1.15]} />
        <meshBasicMaterial color="#e9b949" />
      </mesh>
      <mesh position={[mat.x, 0.02, mat.z]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1.8, 0.95]} />
        <meshBasicMaterial color="#2f5d46" />
      </mesh>
      <SpaceHtml position={[mat.x, 0.1, mat.z + 0.9]} center zIndexRange={[10, 0]} pointerEvents="none">
        <div className="map-label exit">{layout.parentId ? "⬇ Back to lobby" : "⬇ Exit"}</div>
      </SpaceHtml>
      <SpaceHtml position={[0, WALL_H + 0.4, -d / 2]} center zIndexRange={[10, 0]} pointerEvents="none">
        <div className="map-label sign">{name}</div>
      </SpaceHtml>
      <pointLight position={[0, Math.min(WALL_H, 5) - 0.3, 0]} intensity={hall ? 55 : 20} distance={Math.max(w, d) * 1.4} color={c.light} />
      {hall && (
        <>
          <pointLight position={[-w / 3, 4.5, d / 4]} intensity={26} distance={w * 0.8} color="#ffb877" />
          <pointLight position={[w / 3, 4.5, d / 4]} intensity={26} distance={w * 0.8} color="#ffb877" />
        </>
      )}
    </group>
  );
}
