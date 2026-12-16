import { CuboidCollider, RigidBody } from "@react-three/rapier";
import { ASSETS, type AssetId, type ColliderKind, type Vec3 } from "@ves/shared";
import { useMemo } from "react";
import { AdditiveBlending, CanvasTexture, Vector3 } from "three";
import { usePreparedModel } from "./modelCache";

let glowTexture: CanvasTexture | null = null;
export function getGlowTexture() {
  if (!glowTexture) {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const ctx = c.getContext("2d")!;
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.25, "rgba(255,255,255,0.55)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    glowTexture = new CanvasTexture(c);
  }
  return glowTexture;
}

interface Props {
  asset: AssetId;
  position: Vec3;
  rotationY: number;
  scale: Vec3;
  collider?: ColliderKind;
  /** false: collider only; the visual is drawn by InstancedModels. */
  visual?: boolean;
}

/** A catalog model placed in the world, with the collider its catalog entry asks for. */
export function MapModel({ asset, position, rotationY, scale, collider, visual = true }: Props) {
  const { template, bounds } = usePreparedModel(asset);
  const object = useMemo(() => (visual ? template.clone(true) : null), [template, visual]);
  const info = ASSETS[asset];
  const kind = collider ?? info.collider;

  const col = useMemo(() => {
    if (kind === "none") return null;
    const size = bounds.getSize(new Vector3()).multiply(scale);
    const centre = bounds.getCenter(new Vector3()).multiply(scale);
    if (kind === "box") return { half: [size.x / 2, size.y / 2, size.z / 2] as const, at: [centre.x, centre.y, centre.z] as const };
    // "trunk": a post at the base, thicker for big trees.
    const r = Math.max(0.3, 0.15 * Math.min(size.x, size.z));
    const h = Math.min(size.y, 3);
    return { half: [r, h / 2, r] as const, at: [centre.x, h / 2, centre.z] as const };
  }, [bounds, kind, scale]);

  const glow = visual ? info.glow : undefined;
  return (
    <RigidBody type="fixed" colliders={false} position={[position.x, position.y, position.z]} rotation={[0, rotationY, 0]}>
      {object && <primitive object={object} scale={[scale.x, scale.y, scale.z]} />}
      {col && <CuboidCollider args={[...col.half]} position={[...col.at]} />}
      {glow && (
        <sprite position={[0, glow.y * scale.y, (glow.z ?? 0) * scale.z]} scale={glow.size * scale.y}>
          <spriteMaterial map={getGlowTexture()} color={glow.color} blending={AdditiveBlending} depthWrite={false} transparent opacity={0.85} />
        </sprite>
      )}
    </RigidBody>
  );
}
