import type { InteriorLayout } from "@ves/shared";
import { useRemoteStore } from "../net/remoteStore";
import { SpaceHtml } from "./SpaceHtml";

const FRAME = "#6b3f24";
const PANEL = "#8c5a35";
const GOLD = "#e8b64c";

/**
 * A door in a lobby's back wall leading to a room: wooden frame, glowing mat, and a sign with
 * the room's name and how many people are inside (and the capacity, when it has one).
 */
export function RoomDoor({ room, lobby }: { room: InteriorLayout; lobby: InteriorLayout }) {
  const count = useRemoteStore((s) => Object.values(s.players).filter((p) => p.buildingId === room.buildingId).length);
  const x = room.doorOutside.x;
  const z = room.doorOutside.z;
  const wallZ = lobby.origin.z - lobby.depth / 2 + 0.16; // inner face of the back wall
  const full = room.capacity !== undefined && count >= room.capacity;
  return (
    <group>
      {/* Door against the wall */}
      <group position={[x, 0, wallZ]}>
        <mesh position={[0, 1.25, 0.02]}>
          <boxGeometry args={[1.7, 2.5, 0.06]} />
          <meshToonMaterial color={PANEL} />
        </mesh>
        {[-0.92, 0.92].map((dx) => (
          <mesh key={dx} position={[dx, 1.32, 0.06]}>
            <boxGeometry args={[0.16, 2.64, 0.14]} />
            <meshToonMaterial color={FRAME} />
          </mesh>
        ))}
        <mesh position={[0, 2.66, 0.06]}>
          <boxGeometry args={[2.0, 0.18, 0.14]} />
          <meshToonMaterial color={FRAME} />
        </mesh>
        <mesh position={[0.55, 1.2, 0.08]}>
          <sphereGeometry args={[0.06, 10, 8]} />
          <meshToonMaterial color={GOLD} emissive={GOLD} emissiveIntensity={0.4} />
        </mesh>
        {/* Wreath */}
        <mesh position={[0, 1.95, 0.08]}>
          <torusGeometry args={[0.22, 0.07, 8, 18]} />
          <meshToonMaterial color="#2f7a46" />
        </mesh>
      </group>
      {/* Mat: step on it to go in */}
      <mesh position={[x, 0.03, z]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1.6, 1.1]} />
        <meshBasicMaterial color={full ? "#e2574c" : "#ffcf6b"} transparent opacity={0.85} />
      </mesh>
      <SpaceHtml position={[x, 3.3, wallZ + 0.2]} center zIndexRange={[10, 0]} pointerEvents="none">
        <div className={`map-label room-door${full ? " full" : ""}`}>
          <span>🚪 {room.name}</span>
          <span className="room-count">
            {count}
            {room.capacity !== undefined ? ` / ${room.capacity}` : ""} inside{full ? " · Full" : ""}
          </span>
        </div>
      </SpaceHtml>
    </group>
  );
}
