import { SpaceHtml } from "./SpaceHtml";
import type { InteriorLayout } from "@ves/shared";

/** Glowing door mat and name sign in front of an enterable building (outdoors). */
export function BuildingDoor({ layout, rotationY }: { layout: InteriorLayout; rotationY: number }) {
  const { doorOutside: p, name } = layout;
  return (
    <group position={[p.x, 0, p.z]} rotation={[0, rotationY, 0]}>
      <mesh position={[0, 0.07, 0.1]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1.6, 1.1]} />
        <meshBasicMaterial color="#ffcf6b" transparent opacity={0.85} />
      </mesh>
      <SpaceHtml position={[0, 0.2, 1.1]} center zIndexRange={[10, 0]} pointerEvents="none">
        <div className="map-label door">🚪 {name}</div>
      </SpaceHtml>
    </group>
  );
}
