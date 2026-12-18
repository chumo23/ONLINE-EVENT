import { useFrame } from "@react-three/fiber";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import type { StageObject, Vec3 } from "@ves/shared";
import { useLayoutEffect, useMemo, useRef } from "react";
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  type Group,
  type InstancedMesh,
  Object3D,
  Shape,
  type Points,
} from "three";
import { getGlowTexture } from "../scene/glowTexture";
import { getToonGradient } from "../scene/toon";
import { plankTexture, tiled } from "./Interior";

const RAMP_LEN = 2.4;
const RAMP_W = 1.8;
const RAMP_T = 0.12;
/** Extra slab length under the floor at the low end. */
const RAMP_EXT = 0.6;
/** Curtains, valance and spotlights only when the room is at least this tall (m). */
const CURTAIN_MIN_ROOM = 5;
const SPARKLES = 140;

const VELVET = "#9e1b27";
const VELVET_D = "#7a1420";
const GOLD = "#e2b84d";

function Toon({ color, side, emissive }: { color: string; side?: typeof DoubleSide; emissive?: string }) {
  return <meshToonMaterial color={color} gradientMap={getToonGradient()} side={side} emissive={emissive ?? "#000000"} emissiveIntensity={emissive ? 0.9 : 0} />;
}

/**
 * A pleated drape tied back at `tieY`: the free (inner) edge is pulled towards the outer
 * edge around the tie, like a theatre curtain. `dir` = +1 when the drape hangs on the left
 * (outer edge at x0, gathering towards +x).
 */
function drapeGeometry(width: number, height: number, tieY: number, dir: 1 | -1) {
  const U = 28;
  const V = 22;
  const pleats = Math.max(4, Math.round(width / 0.55));
  const pos: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= V; j++) {
    const y = (j / V) * height;
    // How far the drape reaches from the outer edge at this height (1 = full width).
    const t = (y - tieY) / (y > tieY ? height - tieY : tieY);
    const reach = y > tieY ? 0.35 + 0.65 * Math.pow(t, 0.8) : 0.35 + 0.3 * Math.pow(-t, 1.4);
    for (let i = 0; i <= U; i++) {
      const u = i / U;
      const x = dir * u * width * reach;
      const z = 0.13 * Math.sin(u * pleats * Math.PI * 2) * (0.6 + 0.4 * (1 - reach)) + 0.12 * u * (1 - reach);
      pos.push(x, y, z);
    }
  }
  for (let j = 0; j < V; j++)
    for (let i = 0; i < U; i++) {
      const a = j * (U + 1) + i;
      const b = a + U + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A five-pointed star shape (for the gold star over the stage). */
function starShape(r: number) {
  const s = new Shape();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    const p = [Math.cos(a) * rr, Math.sin(a) * rr] as const;
    if (i === 0) s.moveTo(p[0], p[1]);
    else s.lineTo(p[0], p[1]);
  }
  s.closePath();
  return s;
}

/** Scalloped swags hanging under the valance. */
function swagShape(w: number, drop: number) {
  const s = new Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.quadraticCurveTo(0, -drop * 2, -w / 2, 0);
  return s;
}

/** Footlights along the stage front, instanced. */
function Footlights({ w, h, d }: { w: number; h: number; d: number }) {
  const ref = useRef<InstancedMesh>(null);
  const n = Math.max(2, Math.floor(w / 1.1));
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new Object3D();
    for (let i = 0; i < n; i++) {
      o.position.set(-w / 2 + 0.55 + (i * (w - 1.1)) / (n - 1), h + 0.07, d / 2 - 0.16);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [n, w, h, d]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, n]}>
      <boxGeometry args={[0.3, 0.14, 0.18]} />
      <meshToonMaterial color="#ffe6a0" emissive="#ffcf6a" emissiveIntensity={1.3} gradientMap={getToonGradient()} />
    </instancedMesh>
  );
}

/** Two spotlights high on the walls whose beams wander slowly over the stage. */
function Spotlights({ w, d, h, roomHeight }: { w: number; d: number; h: number; roomHeight: number }) {
  const lamps = useRef<(Group | null)[]>([]);
  const pools = useRef<(Group | null)[]>([]);
  const glow = getGlowTexture();
  const lampY = roomHeight - 1.6;
  const sides = [-1, 1] as const;
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    sides.forEach((s, i) => {
      const lamp = lamps.current[i];
      const pool = pools.current[i];
      if (!lamp || !pool) return;
      // Each beam drifts around its own half of the stage and crosses the middle now and then.
      const tx = s * (1.5 + 2.6 * Math.sin(t * 0.37 + i * 2.1)) - s * 1.2 * Math.sin(t * 0.21);
      const tz = 0.6 + 1.3 * Math.sin(t * 0.29 + i);
      pool.position.set(tx, h + 0.02, tz);
      lamp.lookAt(lamp.parent!.localToWorld(pool.position.clone()));
    });
  });
  const beamLen = Math.hypot(w / 2, lampY - h, d) * 1.02;
  return (
    <>
      {sides.map((s, i) => (
        <group key={s}>
          <group ref={(g) => void (lamps.current[i] = g)} position={[s * (w / 2 + 1.2), lampY, d / 2 + 2]}>
            {/* Housing (points along local +z after lookAt) */}
            <mesh position={[0, 0, -0.1]}>
              <cylinderGeometry args={[0.32, 0.24, 0.7, 12]} />
              <Toon color="#2a2a33" />
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.22]}>
              <circleGeometry args={[0.3, 16]} />
              <meshBasicMaterial color="#fff1c9" />
            </mesh>
            {/* Beam: an open cone from the lens to the floor */}
            <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, beamLen / 2]}>
              <cylinderGeometry args={[0.28, 1.5, beamLen, 24, 1, true]} />
              <meshBasicMaterial color="#ffe3a8" transparent opacity={0.08} blending={AdditiveBlending} depthWrite={false} side={DoubleSide} />
            </mesh>
          </group>
          <group ref={(g) => void (pools.current[i] = g)}>
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[3.6, 3.6]} />
              <meshBasicMaterial map={glow} color="#ffd88a" transparent opacity={0.55} blending={AdditiveBlending} depthWrite={false} />
            </mesh>
          </group>
        </group>
      ))}
    </>
  );
}

/** Gold sparkles drifting down in front of the curtains. */
/** `clear`: half-width of the middle kept free (the screen hangs there). */
function Sparkles({ w, d, h, top, clear }: { w: number; d: number; h: number; top: number; clear: number }) {
  const ref = useRef<Points>(null);
  const { geo, seeds } = useMemo(() => {
    const seeds = Array.from({ length: SPARKLES }, (_, i) => ({ x: (i % 2 ? 1 : -1) * (clear + Math.random() * (w / 2 - clear)), z: -d / 2 + 0.6 + Math.random() * (d - 0.8), phase: Math.random(), speed: 0.25 + Math.random() * 0.25, wob: i * 1.3 }));
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(new Float32Array(SPARKLES * 3), 3));
    return { geo, seeds };
  }, [w, d, clear]);
  useFrame(({ clock }) => {
    const p = ref.current;
    if (!p) return;
    const a = p.geometry.getAttribute("position") as BufferAttribute;
    const t = clock.elapsedTime;
    const span = top - h;
    seeds.forEach((s, i) => {
      const f = (s.phase + t * s.speed * 0.1) % 1;
      a.setXYZ(i, s.x + 0.3 * Math.sin(t * 0.8 + s.wob), top - f * span, s.z + 0.2 * Math.cos(t * 0.6 + s.wob));
    });
    a.needsUpdate = true;
  });
  return (
    <points ref={ref} geometry={geo} frustumCulled={false}>
      <pointsMaterial map={getGlowTexture()} color="#ffd970" size={0.22} transparent opacity={0.9} blending={AdditiveBlending} depthWrite={false} />
    </points>
  );
}

/** A raised stage platform with a ramp at each side. Front faces the object's +z. */
export function Stage({ stage, position, roomHeight = 0 }: { stage: StageObject; position: Vec3; roomHeight?: number }) {
  const { width: w, depth: d, height: h } = stage.props;
  const slope = Math.atan2(h, RAMP_LEN);
  const rampLen = Math.hypot(h, RAMP_LEN);
  const grand = roomHeight >= CURTAIN_MIN_ROOM;
  const curtainTop = roomHeight - 0.25;
  const drapeW = Math.min(4.6, w * 0.22);
  const valanceH = 0.85;
  const swags = Math.max(3, Math.round(w / 3.6));

  const geo = useMemo(() => {
    if (!grand) return null;
    const H = curtainTop - h;
    return {
      left: drapeGeometry(drapeW, H, H * 0.3, 1),
      right: drapeGeometry(drapeW, H, H * 0.3, -1),
      star: starShape(0.75),
      swag: swagShape(w / swags, 0.28),
    };
  }, [grand, curtainTop, h, drapeW, w, swags]);

  const floorTex = useMemo(() => tiled(plankTexture(["#a8743f", "#93622f"]), w / 2, d / 2), [w, d]);

  return (
    <group position={[position.x, position.y, position.z]} rotation={[0, stage.rotation.y, 0]}>
      <RigidBody type="fixed" colliders={false}>
        {/* Platform: plank top, velvet apron */}
        <mesh position={[0, h / 2, 0]} receiveShadow castShadow>
          <boxGeometry args={[w, h, d]} />
          <Toon color={VELVET_D} />
        </mesh>
        <mesh position={[0, h + 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[w, d]} />
          <meshToonMaterial map={floorTex} gradientMap={getToonGradient()} />
        </mesh>
        <mesh position={[0, h / 2, d / 2 + 0.02]}>
          <boxGeometry args={[w, h - 0.1, 0.02]} />
          <Toon color={VELVET} />
        </mesh>
        {/* Gold trim along the front edge and the bottom */}
        <mesh position={[0, h - 0.04, d / 2 + 0.03]}>
          <boxGeometry args={[w + 0.06, 0.08, 0.06]} />
          <Toon color={GOLD} />
        </mesh>
        <mesh position={[0, 0.04, d / 2 + 0.03]}>
          <boxGeometry args={[w + 0.06, 0.08, 0.06]} />
          <Toon color={GOLD} />
        </mesh>
        <CuboidCollider args={[w / 2, h / 2, d / 2]} position={[0, h / 2, 0]} />
        {/* Ramps on both sides, near the front, going up towards the centre */}
        {/* The top surface runs from the stage edge (height h) down to the floor RAMP_LEN
            further out; the slab is extended past its low end (under the floor) so the
            player's box never meets a lip. */}
        {[-1, 1].map((s) => (
          <group
            key={s}
            position={[
              s * (w / 2 + RAMP_LEN / 2 + (RAMP_EXT / 2) * Math.cos(slope)),
              h / 2 - RAMP_T / 2 / Math.cos(slope) - (RAMP_EXT / 2) * Math.sin(slope),
              d / 2 - RAMP_W / 2 - 0.3,
            ]}
            rotation={[0, 0, -s * slope]}
          >
            <mesh receiveShadow castShadow>
              <boxGeometry args={[rampLen + RAMP_EXT, RAMP_T, RAMP_W]} />
              <Toon color="#7c4a2d" />
            </mesh>
            <mesh position={[0, RAMP_T / 2 + 0.003, 0]}>
              <boxGeometry args={[rampLen + RAMP_EXT, 0.006, RAMP_W - 0.5]} />
              <Toon color={VELVET} />
            </mesh>
            <CuboidCollider args={[(rampLen + RAMP_EXT) / 2, RAMP_T / 2, RAMP_W / 2]} />
          </group>
        ))}
      </RigidBody>

      <Footlights w={w} h={h} d={d} />

      {grand && geo && (
        <group>
          {/* Back drop: dark velvet behind everything, then two tied-back drapes */}
          <mesh position={[0, (h + curtainTop) / 2, -d / 2 + 0.05]}>
            <planeGeometry args={[w, curtainTop - h]} />
            <Toon color="#4a0d16" />
          </mesh>
          <mesh geometry={geo.left} position={[-w / 2, h, -d / 2 + 0.3]} castShadow>
            <Toon color={VELVET} side={DoubleSide} />
          </mesh>
          <mesh geometry={geo.right} position={[w / 2, h, -d / 2 + 0.3]} castShadow>
            <Toon color={VELVET} side={DoubleSide} />
          </mesh>
          {/* Gold tie-back ropes */}
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * (w / 2 - drapeW * 0.33), h + (curtainTop - h) * 0.3, -d / 2 + 0.5]} rotation={[0, 0, s * 0.3]}>
              <torusGeometry args={[0.28, 0.07, 6, 14]} />
              <Toon color={GOLD} />
            </mesh>
          ))}
          {/* Valance with swags, gold fringe and a glowing star */}
          <mesh position={[0, curtainTop - valanceH / 2, -d / 2 + 0.55]}>
            <boxGeometry args={[w + 0.4, valanceH, 0.25]} />
            <Toon color={VELVET} />
          </mesh>
          <mesh position={[0, curtainTop - valanceH - 0.03, -d / 2 + 0.69]}>
            <boxGeometry args={[w + 0.4, 0.09, 0.05]} />
            <Toon color={GOLD} />
          </mesh>
          <mesh position={[0, curtainTop - 0.08, -d / 2 + 0.69]}>
            <boxGeometry args={[w + 0.4, 0.09, 0.05]} />
            <Toon color={GOLD} />
          </mesh>
          {Array.from({ length: swags }, (_, i) => {
            const x = -w / 2 + (w / swags) * (i + 0.5);
            return (
              <group key={i} position={[x, curtainTop - valanceH, -d / 2 + 0.7]}>
                <mesh>
                  <shapeGeometry args={[geo.swag]} />
                  <Toon color={VELVET_D} side={DoubleSide} />
                </mesh>
                <mesh position={[-w / swags / 2, -0.05, 0.03]}>
                  <sphereGeometry args={[0.13, 10, 8]} />
                  <Toon color={GOLD} />
                </mesh>
              </group>
            );
          })}
          <mesh position={[0, curtainTop - valanceH / 2, -d / 2 + 0.72]}>
            <extrudeGeometry args={[geo.star, { depth: 0.12, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 1 }]} />
            <Toon color="#ffd75e" emissive="#ffbf2e" />
          </mesh>
          <Spotlights w={w} d={d} h={h} roomHeight={roomHeight} />
          <Sparkles w={w} d={d} h={h} top={curtainTop - valanceH} clear={w * 0.29} />
        </group>
      )}
    </group>
  );
}
