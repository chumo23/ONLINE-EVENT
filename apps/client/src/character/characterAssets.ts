import { useGLTF } from "@react-three/drei";
import { CHARACTER_VARIANTS, type CharacterVariant } from "@ves/shared";
import {
  BufferAttribute,
  Color,
  MeshToonMaterial,
  type BufferGeometry,
  type Object3D,
  type SkinnedMesh,
  type Texture,
} from "three";
import { getToonGradient } from "../scene/toon";
import { BODY_PARTS, HEAD_PARTS, isEyeTriangle } from "./kenneyParts";

const BASE_URL = "/assets/characters/kenney-mini-characters";
export const variantUrl = (v: CharacterVariant) => `${BASE_URL}/character-${v}.glb`;

/** Any variant works as the shared skeleton + animation source; they are identical. */
export const RIG_VARIANT: CharacterVariant = "male-a";

export function preloadCharacters() {
  for (const v of CHARACTER_VARIANTS) useGLTF.preload(variantUrl(v));
}

export const Role = { keep: 0, skin: 1, hair: 2, outfit: 3 } as const;

export function findSkinnedMesh(root: Object3D, name: "body-mesh" | "head-mesh"): SkinnedMesh {
  let found: SkinnedMesh | undefined;
  root.traverse((o) => {
    if (!found && o.name === name && (o as SkinnedMesh).isSkinnedMesh) found = o as SkinnedMesh;
  });
  if (!found) throw new Error(`Character model is missing ${name}`);
  return found;
}

const cellOf = (u: number, v: number) => `c${Math.min(7, Math.floor(u * 8))}r${Math.min(3, Math.floor(v * 4))}`;

/** Adds a per-vertex `aRole` attribute (Role.*) based on which palette cell each triangle uses. */
function withRoles(source: BufferGeometry, roleOfTriangle: (cell: string, cx: number, cy: number, cz: number) => number) {
  const g = source.clone();
  const uv = g.getAttribute("uv");
  const pos = g.getAttribute("position");
  const roles = new Float32Array(pos.count);
  const index = g.getIndex();
  const triCount = (index ? index.count : pos.count) / 3;
  const vi = (i: number) => (index ? index.getX(i) : i);
  for (let t = 0; t < triCount; t++) {
    const a = vi(t * 3), b = vi(t * 3 + 1), c = vi(t * 3 + 2);
    const u = (uv.getX(a) + uv.getX(b) + uv.getX(c)) / 3;
    const v = (uv.getY(a) + uv.getY(b) + uv.getY(c)) / 3;
    const cx = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3;
    const cy = (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3;
    const cz = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3;
    const role = roleOfTriangle(cellOf(u, v), cx, cy, cz);
    roles[a] = roles[b] = roles[c] = role;
  }
  g.setAttribute("aRole", new BufferAttribute(roles, 1));
  return g;
}

const geometryCache = new Map<string, BufferGeometry>();

export function getHeadGeometry(variant: CharacterVariant, scene: Object3D): BufferGeometry {
  const key = `head:${variant}`;
  let g = geometryCache.get(key);
  if (!g) {
    const parts = HEAD_PARTS[variant];
    g = withRoles(findSkinnedMesh(scene, "head-mesh").geometry, (cell, cx, cy, cz) => {
      if (isEyeTriangle(cx, cy, cz)) return Role.keep;
      if (cell === parts.skin) return Role.skin;
      if (parts.hair.includes(cell)) return Role.hair;
      return Role.keep;
    });
    geometryCache.set(key, g);
  }
  return g;
}

export function getBodyGeometry(variant: CharacterVariant, scene: Object3D): BufferGeometry {
  const key = `body:${variant}`;
  let g = geometryCache.get(key);
  if (!g) {
    const parts = BODY_PARTS[variant];
    g = withRoles(findSkinnedMesh(scene, "body-mesh").geometry, (cell) => {
      if (parts.skin.includes(cell)) return Role.skin;
      if (parts.outfit.includes(cell)) return Role.outfit;
      return Role.keep;
    });
    geometryCache.set(key, g);
  }
  return g;
}

export interface RecolorMaterial extends MeshToonMaterial {
  userData: {
    uSkin: { value: Color };
    uHair: { value: Color };
    uOutfit: { value: Color };
  };
}

/**
 * Toon material that replaces the palette colour of skin/hair/outfit triangles with
 * the player's chosen colours, keeping the palette's light-to-dark gradient.
 */
export function createRecolorMaterial(map: Texture): RecolorMaterial {
  const m = new MeshToonMaterial({ map, gradientMap: getToonGradient() }) as RecolorMaterial;
  m.userData = {
    uSkin: { value: new Color() },
    uHair: { value: new Color() },
    uOutfit: { value: new Color() },
  };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, m.userData);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aRole;\nflat varying float vRole;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRole = aRole;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nflat varying float vRole;\nuniform vec3 uSkin;\nuniform vec3 uHair;\nuniform vec3 uOutfit;",
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
#ifdef USE_MAP
        if (vRole > 0.5) {
          // Flat (left) strip of the same palette cell = the cell's base colour.
          vec2 flatUv = vec2(floor(vMapUv.x * 8.0) / 8.0 + 1.0 / 32.0, vMapUv.y);
          vec3 base = texture2D(map, flatUv).rgb;
          const vec3 L = vec3(0.2126, 0.7152, 0.0722);
          float shade = clamp(dot(sampledDiffuseColor.rgb, L) / max(dot(base, L), 0.001), 0.0, 1.5);
          vec3 tint = vRole < 1.5 ? uSkin : (vRole < 2.5 ? uHair : uOutfit);
          diffuseColor.rgb = tint * shade;
        }
#endif`,
      );
  };
  m.customProgramCacheKey = () => "kenney-recolor-v1";
  return m;
}
