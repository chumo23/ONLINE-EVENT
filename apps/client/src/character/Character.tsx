import { useAnimations, useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import {
  HAIR_COLORS,
  OUTFIT_COLORS,
  SKIN_TONES,
  colorHex,
  type AnimationState,
  type Appearance,
  type CharacterVariant,
} from "@ves/shared";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { LoopOnce, type Group, type MeshStandardMaterial } from "three";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import {
  RIG_VARIANT,
  createRecolorMaterial,
  findSkinnedMesh,
  getBodyGeometry,
  getHeadGeometry,
  variantUrl,
} from "./characterAssets";

export interface CharacterProps {
  appearance: Appearance;
  animation: AnimationState;
  /** Shows skin/hair/outfit regions in debug colours (?debug=characters). */
  debugRoles?: boolean;
}

/** Kenney minis are ~0.8 m tall; scale them to roughly 1.3 m. */
export const CHARACTER_SCALE = 1.6;
/** Height of the top of the head (m), used to place the nameplate. */
export const CHARACTER_HEIGHT = 0.8 * CHARACTER_SCALE;

const BODY_SCALE: Record<string, [number, number, number]> = {
  slim: [0.86, 1.02, 0.86],
  regular: [1, 1, 1],
  sturdy: [1.16, 0.97, 1.16],
};

/** Animation clip in the Kenney model for each state. */
const CLIP: Record<AnimationState, string> = {
  idle: "idle",
  walk: "walk",
  run: "sprint",
  sit: "sit",
  wave: "interact-right",
  dance: "emote-yes",
  jump: "jump",
};
const FADE = 0.2;

export function Character({ appearance, animation, debugRoles = false }: CharacterProps) {
  const root = useRef<Group>(null);
  const rig = useGLTF(variantUrl(RIG_VARIANT));
  const bodySource = useGLTF(variantUrl(appearance.outfitStyle as CharacterVariant));
  const headSource = useGLTF(variantUrl(appearance.hair as CharacterVariant));

  // Each character instance gets its own skeleton (and material, for its own colours).
  const { scene, body, head, material } = useMemo(() => {
    const scene = cloneSkinned(rig.scene);
    const body = findSkinnedMesh(scene, "body-mesh");
    const head = findSkinnedMesh(scene, "head-mesh");
    const map = (body.material as MeshStandardMaterial).map!;
    const material = createRecolorMaterial(map);
    for (const m of [body, head]) {
      m.material = material;
      m.castShadow = true;
      m.frustumCulled = false; // skinned bounds don't follow the animation
    }
    return { scene, body, head, material };
  }, [rig.scene]);

  useEffect(() => () => material.dispose(), [material]);

  // Mix and match: all variants share the same skeleton, so swapping geometry is enough.
  useLayoutEffect(() => {
    body.geometry = getBodyGeometry(appearance.outfitStyle as CharacterVariant, bodySource.scene);
    head.geometry = getHeadGeometry(appearance.hair as CharacterVariant, headSource.scene);
  }, [body, head, appearance.outfitStyle, appearance.hair, bodySource.scene, headSource.scene]);

  useLayoutEffect(() => {
    const u = material.userData;
    if (debugRoles) {
      u.uSkin.value.set("#22c55e");
      u.uHair.value.set("#2563eb");
      u.uOutfit.value.set("#ff00cc");
    } else {
      u.uSkin.value.set(colorHex(SKIN_TONES, appearance.skin));
      u.uHair.value.set(colorHex(HAIR_COLORS, appearance.hairColor));
      u.uOutfit.value.set(colorHex(OUTFIT_COLORS, appearance.outfit));
    }
  }, [material, appearance.skin, appearance.hairColor, appearance.outfit, debugRoles]);

  const { actions } = useAnimations(rig.animations, root);

  useEffect(() => {
    const action = actions[CLIP[animation]];
    if (!action) return;
    if (animation === "sit" || animation === "jump") {
      action.setLoop(LoopOnce, 1);
      action.clampWhenFinished = true;
    }
    action.reset().fadeIn(FADE).play();
    return () => {
      action.fadeOut(FADE);
    };
  }, [actions, animation]);

  // The model has no dance / real jump clip: add a little body motion on top of the clip.
  const motion = useRef<Group>(null);
  const started = useRef(0);
  useEffect(() => void (started.current = performance.now()), [animation]);
  useFrame(() => {
    const g = motion.current;
    if (!g) return;
    const t = (performance.now() - started.current) / 1000;
    if (animation === "dance") {
      g.position.y = Math.abs(Math.sin(t * 6)) * 0.12;
      g.rotation.y = Math.sin(t * 3) * 0.6;
      g.rotation.z = Math.sin(t * 6) * 0.08;
    } else if (animation === "jump") {
      const k = Math.min(t / 0.7, 1);
      g.position.y = Math.sin(k * Math.PI) * 0.7;
      g.rotation.set(0, 0, 0);
    } else if (g.position.y !== 0 || g.rotation.y !== 0 || g.rotation.z !== 0) {
      g.position.y = 0;
      g.rotation.set(0, 0, 0);
    }
  });

  return (
    <group ref={motion}>
    <group ref={root} scale={CHARACTER_SCALE}>
      <group scale={BODY_SCALE[appearance.body] ?? BODY_SCALE.regular}>
        <primitive object={scene} />
      </group>
    </group>
    </group>
  );
}
