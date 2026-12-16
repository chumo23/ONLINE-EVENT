import { SpaceHtml } from "./SpaceHtml";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import type { InteriorLayout, InteriorTheme } from "@ves/shared";
import { getToonGradient } from "../scene/toon";

const THEME: Record<InteriorTheme, { floor: string; wall: string; trim: string; wallH: number }> = {
  cafe: { floor: "#b98a5e", wall: "#f3e2c7", trim: "#7a4a2a", wallH: 3.2 },
  shop: { floor: "#d9c3a0", wall: "#f6dede", trim: "#b8332c", wallH: 3.2 },
  gallery: { floor: "#c9b79c", wall: "#eef1f5", trim: "#56677d", wallH: 3.2 },
  // Tall walls so the stage screen fits; red carpet floor.
  hall: { floor: "#8c2f33", wall: "#f2e6d0", trim: "#b8913f", wallH: 9.6 },
};

/** The front (+z) wall is drawn low so the top-down camera can see into the room. */
const FRONT_H = 0.7;
const T = 0.3; // wall thickness

function Toon({ color }: { color: string }) {
  return <meshToonMaterial color={color} gradientMap={getToonGradient()} />;
}

/** An interior room: floor, walls (full-height colliders), door mat and name sign. */
export function Interior({ layout }: { layout: InteriorLayout }) {
  const { origin, width: w, depth: d, theme, name } = layout;
  const c = THEME[theme];
  const WALL_H = c.wallH;
  const mat = { x: layout.doorInside.x - origin.x, z: layout.doorInside.z - origin.z };

  return (
    <group position={[origin.x, origin.y, origin.z]}>
      <RigidBody type="fixed" colliders={false}>
        {/* Floor */}
        <mesh position={[0, -0.1, 0]} receiveShadow>
          <boxGeometry args={[w, 0.2, d]} />
          <Toon color={c.floor} />
        </mesh>
        <CuboidCollider args={[w / 2, 0.5, d / 2]} position={[0, -0.5, 0]} />
        {/* Back and side walls */}
        <mesh position={[0, WALL_H / 2, -d / 2 - T / 2]} receiveShadow castShadow>
          <boxGeometry args={[w + 2 * T, WALL_H, T]} />
          <Toon color={c.wall} />
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * (w / 2 + T / 2), WALL_H / 2, 0]} receiveShadow castShadow>
            <boxGeometry args={[T, WALL_H, d]} />
            <Toon color={c.wall} />
          </mesh>
        ))}
        {/* Low front wall (cut away for the camera) */}
        <mesh position={[0, FRONT_H / 2, d / 2 + T / 2]} receiveShadow>
          <boxGeometry args={[w + 2 * T, FRONT_H, T]} />
          <Toon color={c.trim} />
        </mesh>
        {/* Skirting along the back wall */}
        <mesh position={[0, 0.15, -d / 2 + 0.02]}>
          <boxGeometry args={[w, 0.3, 0.06]} />
          <Toon color={c.trim} />
        </mesh>
        {/* Wall colliders are full height on all four sides */}
        <CuboidCollider args={[w / 2 + T, WALL_H / 2, T / 2]} position={[0, WALL_H / 2, -d / 2 - T / 2]} />
        <CuboidCollider args={[w / 2 + T, WALL_H / 2, T / 2]} position={[0, WALL_H / 2, d / 2 + T / 2]} />
        <CuboidCollider args={[T / 2, WALL_H / 2, d / 2]} position={[-w / 2 - T / 2, WALL_H / 2, 0]} />
        <CuboidCollider args={[T / 2, WALL_H / 2, d / 2]} position={[w / 2 + T / 2, WALL_H / 2, 0]} />
      </RigidBody>

      {/* Exit door mat */}
      <mesh position={[mat.x, 0.02, mat.z]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1.8, 1]} />
        <meshBasicMaterial color="#3f74c9" />
      </mesh>
      <SpaceHtml position={[mat.x, 0.1, mat.z + 0.9]} center zIndexRange={[10, 0]} pointerEvents="none">
        <div className="map-label exit">⬇ Exit</div>
      </SpaceHtml>
      <SpaceHtml position={[0, WALL_H + 0.4, -d / 2]} center zIndexRange={[10, 0]} pointerEvents="none">
        <div className="map-label sign">{name}</div>
      </SpaceHtml>
      <pointLight
        position={[0, Math.min(WALL_H, 5) - 0.3, 0]}
        intensity={theme === "hall" ? 60 : 18}
        distance={Math.max(w, d) * 1.4}
        color="#ffe2b8"
      />
    </group>
  );
}
