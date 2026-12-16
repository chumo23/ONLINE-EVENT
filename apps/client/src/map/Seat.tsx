import type { SeatObject, Vec3 } from "@ves/shared";
import { getToonGradient } from "../scene/toon";

function Toon({ color }: { color: string }) {
  return <meshToonMaterial color={color} gradientMap={getToonGradient()} />;
}

/** An audience seat (theatre chair). No collider, so rows stay easy to walk through. */
export function Seat({ seat, position }: { seat: SeatObject; position: Vec3 }) {
  return (
    <group position={[position.x, position.y, position.z]} rotation={[0, seat.rotation.y, 0]}>
      {/* Cushion */}
      <mesh position={[0, 0.22, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.8, 0.16, 0.7]} />
        <Toon color="#c4323a" />
      </mesh>
      {/* Back rest (behind the sitter, local −z) */}
      <mesh position={[0, 0.55, -0.38]} castShadow>
        <boxGeometry args={[0.8, 0.75, 0.12]} />
        <Toon color="#a3262e" />
      </mesh>
      {/* Base */}
      <mesh position={[0, 0.07, 0]}>
        <boxGeometry args={[0.7, 0.14, 0.55]} />
        <Toon color="#3b2a20" />
      </mesh>
    </group>
  );
}
