import {
  defaultConfig,
  distanceToSquare,
  islandHalfExtent,
  islandShape,
  seaDepthAt,
  shoreLoop,
  type IslandShape,
} from "@ves/shared";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import { useLayoutEffect, useMemo, useRef } from "react";
import {
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  InstancedMesh,
  Object3D,
  PlaneGeometry,
} from "three";
import { getToonGradient } from "./toon";

/** Deterministic pseudo-random so the ground looks the same on every load. */
function hash(x: number, z: number) {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/** Smooth value noise in [0, 1]. */
function noise(x: number, z: number) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz);
  const b = hash(ix + 1, iz);
  const c = hash(ix, iz + 1);
  const d = hash(ix + 1, iz + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Two octaves: blobby patches with ragged edges. */
const fbm = (x: number, z: number) => (noise(x, z) * 2 + noise(x * 2.7 + 31, z * 2.7 - 17)) / 3;

/**
 * Colour of one ground triangle at (x, z): snow in three shades (drifts) with patches of grass
 * peeking through, edges of the grass dusted with snow. Pure, so the editor and game match.
 */
export function groundColor(x: number, z: number, out: Color, cfg = defaultConfig.ground): Color {
  const p = cfg.patchSize;
  const g = fbm(x / p + 50, z / p - 20);
  const threshold = 1 - cfg.grass * 1.6; // fbm rarely reaches its extremes
  const jitter = (hash(x * 3.1, z * 1.7) - 0.5) * 0.04;
  if (cfg.grass > 0 && g > threshold) {
    const depth = (g - threshold) / (1 - threshold);
    // Ragged, snowy edge: near the threshold most triangles stay white.
    // Snow dusting: thick at the patch edge, a few flakes left in the middle.
    if (hash(x * 7.3, z * 5.1) > Math.min(0.75, depth * 1.8)) return out.set(cfg.snowColors[depth < 0.3 ? 1 : 0]).offsetHSL(0, 0, jitter);
    const shade = hash(x * 1.3 + 7, z * 2.1) + depth * 0.6;
    return out.set(cfg.grassColors[shade > 1.05 ? 2 : shade > 0.55 ? 1 : 0]).offsetHSL(0, 0, jitter);
  }
  const d = fbm(x / (p * 0.6) - 90, z / (p * 0.6) + 40);
  return out.set(cfg.snowColors[d < 0.33 ? 2 : d < 0.52 ? 1 : 0]).offsetHSL(0, 0, jitter);
}

/** Height of the water surface (m); land is at 0, the sea floor slopes down to SEABED_Y. */
const WATER_Y = -0.12;
const SEABED_Y = -1.4;
/** The beach starts sloping into the sea this far (m) before the waterline... */
const SLOPE_START = -1.5;
/** ...and reaches the sea floor this far past it. */
const SLOPE_END = 5;
/** Ground triangles entirely deeper than this past the waterline are skipped (flat sea floor plane instead). */
const DEEP = SLOPE_END + 1;

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Ground height at (x, z): flat with tiny bumps on land, sloping under the sea at the coast. */
function groundHeight(s: IslandShape, x: number, z: number): number {
  const bump = (hash(x, z) - 0.5) * 0.07; // stays below the road tiles (y = 0.05)
  const t = seaDepthAt(s, x, z);
  if (t <= SLOPE_START) return bump;
  return bump * (1 - smoothstep(SLOPE_START, 0, t)) + SEABED_Y * smoothstep(SLOPE_START, SLOPE_END, t);
}

const tmp = new Color();
const sand = defaultConfig.island.sandColors;

/**
 * Colour of a ground triangle outside the town square: a snow fringe, snowy sand with
 * patches of snow, darker wet sand at the waterline, then the sea floor.
 */
export function shoreColor(s: IslandShape, x: number, z: number, out: Color, cfg = defaultConfig): Color {
  const t = seaDepthAt(s, x, z);
  const jitter = (hash(x * 3.1, z * 1.7) - 0.5) * 0.04;
  if (t > 0.6) {
    // Under water: wet sand fading to the sea floor.
    return out.set(sand[2]).lerp(tmp.set(cfg.island.seabedColor), smoothstep(0.6, SLOPE_END, t)).offsetHSL(0, 0, jitter);
  }
  if (t > -0.6) return out.set(sand[2]).offsetHSL(0, 0, jitter - 0.03); // wet sand at the waterline
  const d = distanceToSquare(s, x, z);
  // Snow spills over from the town onto the first metres of the beach, raggedly.
  const fringe = 1.5 + fbm(x / 4 + 9, z / 4 - 3) * 3;
  if (d < fringe || fbm(x / 6 - 40, z / 6 + 12) > 0.68) return groundColor(x, z, out, cfg.ground);
  const shade = fbm(x / 5 + 70, z / 5 - 55);
  return out.set(sand[shade < 0.4 ? 0 : shade < 0.58 ? 1 : 2]).offsetHSL(0, 0, jitter);
}

/** The island's ground: the town square plus the beach, sloping down under the sea at the coast. */
function useIslandGeometry(s: IslandShape) {
  return useMemo(() => {
    const half = islandHalfExtent(s) + SLOPE_END + 2;
    const size = half * 2;
    const seg = Math.round(size * 1.2); // ~0.8 m cells: small enough for soft patch edges
    const g = new PlaneGeometry(size, size, seg, seg);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position!;
    for (let i = 0; i < pos.count; i++) pos.setY(i, groundHeight(s, pos.getX(i), pos.getZ(i)));
    // Non-indexed geometry gives each triangle its own normal and colour: faceted low-poly look.
    const faceted = g.toNonIndexed();
    g.dispose();
    const p = faceted.attributes.position!;
    // Drop triangles that lie entirely on the deep sea floor (a single big plane covers that).
    const keep: number[] = [];
    const colors: number[] = [];
    const c = new Color();
    for (let t = 0; t < p.count; t += 3) {
      const xs = [p.getX(t), p.getX(t + 1), p.getX(t + 2)];
      const zs = [p.getZ(t), p.getZ(t + 1), p.getZ(t + 2)];
      if (xs.every((x, k) => seaDepthAt(s, x, zs[k]!) > DEEP)) continue;
      const cx = (xs[0]! + xs[1]! + xs[2]!) / 3;
      const cz = (zs[0]! + zs[1]! + zs[2]!) / 3;
      if (distanceToSquare(s, cx, cz) === 0) groundColor(cx, cz, c);
      else shoreColor(s, cx, cz, c);
      for (let k = 0; k < 3; k++) {
        keep.push(xs[k]!, p.getY(t + k), zs[k]!);
        colors.push(c.r, c.g, c.b);
      }
    }
    faceted.dispose();
    const out = new BufferGeometry();
    out.setAttribute("position", new Float32BufferAttribute(keep, 3));
    out.setAttribute("color", new Float32BufferAttribute(colors, 3));
    out.computeVertexNormals();
    return out;
  }, [s]);
}

/** White foam band along the waterline (a flat strip between two loops around the island). */
function useFoamGeometry(s: IslandShape) {
  return useMemo(() => {
    const n = 360;
    const inner = shoreLoop(s, n, 0.25);
    const outer = shoreLoop(s, n, -0.7);
    const pos: number[] = [];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const a = inner[i]!, b = inner[j]!, c = outer[i]!, d = outer[j]!;
      pos.push(a.x, 0, a.z, c.x, 0, c.z, b.x, 0, b.z, b.x, 0, b.z, c.x, 0, c.z, d.x, 0, d.z);
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  }, [s]);
}

/** Flat ice floes drifting off the coast (one instanced mesh, deterministic placement). */
function IceFloes({ shape }: { shape: IslandShape }) {
  const ref = useRef<InstancedMesh>(null);
  const count = defaultConfig.island.iceFloes;
  const geometry = useMemo(() => new CylinderGeometry(1, 1, 0.22, 6), []);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const shore = shoreLoop(shape, 97, 0);
    const o = new Object3D();
    for (let i = 0; i < count; i++) {
      const p = shore[Math.floor(hash(i * 1.7, 3.3) * shore.length)]!;
      const len = Math.hypot(p.x, p.z) || 1;
      const out = 7 + hash(i * 2.9, 8.1) * 45; // metres off the coast
      const r = 0.8 + hash(i * 4.3, 1.9) * 2.6;
      o.position.set(p.x + (p.x / len) * out, WATER_Y + 0.04, p.z + (p.z / len) * out);
      o.rotation.set(0, hash(i, 5.5) * Math.PI, 0);
      o.scale.set(r, 1, r * (0.6 + hash(i * 6.1, 2.2) * 0.6));
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [shape, count]);
  return (
    <instancedMesh ref={ref} args={[geometry, undefined, count]} frustumCulled={false}>
      <meshToonMaterial color="#f2f8fd" gradientMap={getToonGradient()} />
    </instancedMesh>
  );
}

/**
 * The island: snowy town ground, a beach with a wavy coastline, then the sea. Invisible
 * walls follow the shore (the same shape the server clamps moves to, see island.ts), so
 * players stop at the water's edge instead of at a box wall.
 */
export function Ground({ halfSize }: { halfSize: number }) {
  const shape = useMemo(() => islandShape(halfSize), [halfSize]);
  const geometry = useIslandGeometry(shape);
  const foam = useFoamGeometry(shape);
  const extent = islandHalfExtent(shape);
  const walls = useMemo(() => {
    const n = Math.min(1024, Math.ceil((8 * extent) / 2.5));
    const loop = shoreLoop(shape, n);
    return loop.map((a, i) => {
      const b = loop[(i + 1) % n]!;
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      // Pushed 0.3 m outwards (half its thickness) so the inner face sits on the wall line.
      const cx = (a.x + b.x) / 2;
      const cz = (a.z + b.z) / 2;
      const r = Math.hypot(cx, cz) || 1;
      return {
        position: [cx + (cx / r) * 0.3, 2, cz + (cz / r) * 0.3] as [number, number, number],
        rotation: [0, -Math.atan2(b.z - a.z, b.x - a.x), 0] as [number, number, number],
        half: len / 2 + 0.2,
      };
    });
  }, [shape, extent]);

  return (
    <>
      <RigidBody type="fixed" colliders={false}>
        <mesh geometry={geometry} receiveShadow>
          <meshToonMaterial vertexColors gradientMap={getToonGradient()} />
        </mesh>
        {/* Floor (players never reach the sloping part: the shore walls stop them first) */}
        <CuboidCollider args={[extent + 2, 0.5, extent + 2]} position={[0, -0.5, 0]} />
        {/* Invisible walls along the shore */}
        {walls.map((w, i) => (
          <CuboidCollider key={i} args={[w.half, 2, 0.3]} position={w.position} rotation={w.rotation} />
        ))}
      </RigidBody>
      {/* Sea floor far out, so deep water looks deep */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, SEABED_Y - 0.02, 0]}>
        <planeGeometry args={[4000, 4000]} />
        <meshBasicMaterial color={defaultConfig.island.seabedColor} />
      </mesh>
      {/* Sea surface */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, WATER_Y, 0]} renderOrder={1}>
        <planeGeometry args={[4000, 4000]} />
        <meshToonMaterial
          color={defaultConfig.island.waterColor}
          transparent
          opacity={defaultConfig.island.waterOpacity}
          depthWrite={false}
          gradientMap={getToonGradient()}
        />
      </mesh>
      <mesh geometry={foam} position={[0, WATER_Y + 0.02, 0]} renderOrder={2}>
        <meshBasicMaterial color="#ffffff" transparent opacity={0.55} depthWrite={false} side={DoubleSide} />
      </mesh>
      <IceFloes shape={shape} />
    </>
  );
}
