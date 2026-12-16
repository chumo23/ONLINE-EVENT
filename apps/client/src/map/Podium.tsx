import { SpaceHtml } from "./SpaceHtml";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import type { PodiumObject, Vec3 } from "@ves/shared";
import { getToonGradient } from "../scene/toon";

function Toon({ color }: { color: string }) {
  return <meshToonMaterial color={color} gradientMap={getToonGradient()} />;
}

/** The lectern. The speaker stands behind it (−z locally) facing +z. */
export function Podium({ podium, position }: { podium: PodiumObject; position: Vec3 }) {
  return (
    <group position={[position.x, position.y, position.z]} rotation={[0, podium.rotation.y, 0]}>
      <RigidBody type="fixed" colliders={false}>
        <mesh position={[0, 0.31, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.9, 0.62, 0.45]} />
          <Toon color="#7a1f24" />
        </mesh>
        {/* Slanted top (kept low: the characters are only ~1.3 m tall) */}
        <mesh position={[0, 0.66, -0.02]} rotation={[-0.35, 0, 0]} castShadow>
          <boxGeometry args={[1.05, 0.07, 0.56]} />
          <Toon color="#5a3a22" />
        </mesh>
        {/* Gold star on the front */}
        <mesh position={[0, 0.36, 0.235]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.14, 0.14, 0.03, 5]} />
          <Toon color="#f2c64b" />
        </mesh>
        {/* Microphone */}
        <mesh position={[0.3, 0.82, -0.1]} rotation={[-0.4, 0, 0]}>
          <cylinderGeometry args={[0.015, 0.015, 0.32]} />
          <Toon color="#333" />
        </mesh>
        <mesh position={[0.3, 0.97, -0.04]}>
          <sphereGeometry args={[0.045]} />
          <Toon color="#222" />
        </mesh>
        <CuboidCollider args={[0.45, 0.35, 0.23]} position={[0, 0.35, 0]} />
      </RigidBody>
      <SpaceHtml position={[0, 0.05, 0.9]} center zIndexRange={[10, 0]} pointerEvents="none">
        <div className="map-label podium">🎤 Podium</div>
      </SpaceHtml>
    </group>
  );
}
