import { CuboidCollider, RigidBody } from "@react-three/rapier";
import type { StageObject, Vec3 } from "@ves/shared";
import { getToonGradient } from "../scene/toon";

const RAMP_LEN = 2.4;
const RAMP_W = 1.8;
const RAMP_T = 0.12;
/** Extra slab length under the floor at the low end. */
const RAMP_EXT = 0.6;

function Toon({ color }: { color: string }) {
  return <meshToonMaterial color={color} gradientMap={getToonGradient()} />;
}

/** A raised stage platform with a ramp at each side. Front faces the object's +z. */
export function Stage({ stage, position }: { stage: StageObject; position: Vec3 }) {
  const { width: w, depth: d, height: h } = stage.props;
  const slope = Math.atan2(h, RAMP_LEN);
  const rampLen = Math.hypot(h, RAMP_LEN);
  return (
    <group position={[position.x, position.y, position.z]} rotation={[0, stage.rotation.y, 0]}>
      <RigidBody type="fixed" colliders={false}>
        {/* Platform */}
        <mesh position={[0, h / 2, 0]} receiveShadow castShadow>
          <boxGeometry args={[w, h, d]} />
          <Toon color="#6b3f26" />
        </mesh>
        {/* Gold trim along the front edge */}
        <mesh position={[0, h - 0.04, d / 2 + 0.01]}>
          <boxGeometry args={[w, 0.08, 0.04]} />
          <Toon color="#e2b84d" />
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
            <CuboidCollider args={[(rampLen + RAMP_EXT) / 2, RAMP_T / 2, RAMP_W / 2]} />
          </group>
        ))}
      </RigidBody>
    </group>
  );
}
