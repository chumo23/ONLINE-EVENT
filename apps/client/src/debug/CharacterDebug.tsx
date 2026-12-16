import { OrbitControls, useGLTF } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { CHARACTER_VARIANTS, defaultAppearance, type AnimationState, type CharacterVariant } from "@ves/shared";
import { Suspense, useMemo, useState } from "react";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { Character } from "../character/Character";
import { variantUrl } from "../character/characterAssets";

/**
 * Dev-only page (?debug=characters): every Kenney variant in a 7x2 grid, either in
 * original colours or with skin / hair / outfit regions in green / blue / magenta.
 */
export function CharacterDebug() {
  const [animation, setAnimation] = useState<AnimationState>("idle");
  const [mode, setMode] = useState<"roles" | "original">("roles");
  return (
    <>
      <Canvas camera={{ position: [0, 2.2, 7.5], fov: 40 }}>
        <color attach="background" args={["#d9e8f3"]} />
        <hemisphereLight args={["#ffffff", "#9fb3c8", 1.4]} />
        <directionalLight position={[3, 6, 5]} intensity={1.5} />
        <OrbitControls target={[0, 0.9, 0]} />
        <Suspense fallback={null}>
          {CHARACTER_VARIANTS.map((v, i) => {
            const col = i % 7;
            const row = Math.floor(i / 7);
            const pos: [number, number, number] = [(col - 3) * 1.15, row === 0 ? 1.45 : -0.15, 0];
            const look = { ...defaultAppearance, hair: v, outfitStyle: v };
            return (
              <group key={v} position={pos}>
                {mode === "roles" ? (
                  <Character appearance={look} animation={animation} debugRoles />
                ) : (
                  <OriginalColors variant={v} />
                )}
              </group>
            );
          })}
        </Suspense>
      </Canvas>
      <div style={{ position: "fixed", top: 12, left: 12, display: "flex", gap: 8 }}>
        {(["idle", "walk", "run", "sit"] as const).map((a) => (
          <button key={a} className={a === animation ? "chip active" : "chip"} onClick={() => setAnimation(a)}>
            {a}
          </button>
        ))}
        <button className="chip" onClick={() => setMode(mode === "roles" ? "original" : "roles")}>
          {mode === "roles" ? "show original" : "show roles"}
        </button>
      </div>
    </>
  );
}

function OriginalColors({ variant }: { variant: CharacterVariant }) {
  const gltf = useGLTF(variantUrl(variant));
  const scene = useMemo(() => clone(gltf.scene), [gltf.scene]);
  return <primitive object={scene} scale={1.6} />;
}
