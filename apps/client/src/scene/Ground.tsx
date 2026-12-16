import { defaultConfig } from "@ves/shared";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import { useMemo } from "react";
import { Color, Float32BufferAttribute, PlaneGeometry } from "three";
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

/** Snowy outdoor ground of the map, with invisible walls at its edge. */
export function Ground({ halfSize: HALF }: { halfSize: number }) {
  const geometry = useMemo(() => {
    const size = HALF * 2;
    const seg = Math.round(HALF * 2.4); // ~0.8 m cells: small enough for soft patch edges
    const g = new PlaneGeometry(size, size, seg, seg);
    g.rotateX(-Math.PI / 2);
    // Small low-poly bumps; stays close to y=0 so the flat collider still matches.
    const pos = g.attributes.position!;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const edge = Math.abs(x) >= HALF - 0.01 || Math.abs(z) >= HALF - 0.01;
      // Bumps stay below the road tiles (y = 0.05).
      pos.setY(i, edge ? 0 : (hash(x, z) - 0.5) * 0.07);
    }
    // Non-indexed geometry gives each triangle its own normal and colour: faceted low-poly look.
    const faceted = g.toNonIndexed();
    g.dispose();
    faceted.computeVertexNormals();
    const p = faceted.attributes.position!;
    const colors = new Float32Array(p.count * 3);
    const c = new Color();
    for (let t = 0; t < p.count; t += 3) {
      const cx = (p.getX(t) + p.getX(t + 1) + p.getX(t + 2)) / 3;
      const cz = (p.getZ(t) + p.getZ(t + 1) + p.getZ(t + 2)) / 3;
      groundColor(cx, cz, c);
      for (let k = 0; k < 3; k++) c.toArray(colors, (t + k) * 3);
    }
    faceted.setAttribute("color", new Float32BufferAttribute(colors, 3));
    return faceted;
  }, [HALF]);

  const wall = 2;
  return (
    <RigidBody type="fixed" colliders={false}>
      <mesh geometry={geometry} receiveShadow>
        <meshToonMaterial vertexColors gradientMap={getToonGradient()} />
      </mesh>
      {/* Floor */}
      <CuboidCollider args={[HALF, 0.5, HALF]} position={[0, -0.5, 0]} />
      {/* Invisible boundary walls */}
      <CuboidCollider args={[HALF, wall, 0.5]} position={[0, wall, -HALF]} />
      <CuboidCollider args={[HALF, wall, 0.5]} position={[0, wall, HALF]} />
      <CuboidCollider args={[0.5, wall, HALF]} position={[-HALF, wall, 0]} />
      <CuboidCollider args={[0.5, wall, HALF]} position={[HALF, wall, 0]} />
    </RigidBody>
  );
}
