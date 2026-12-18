import { useGLTF } from "@react-three/drei";
import { ASSETS, type AssetId, type AssetInfo } from "@ves/shared";
import {
  AdditiveBlending,
  Box3,
  BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  MeshToonMaterial,
  type Group,
  type Material,
  type MeshStandardMaterial,
} from "three";
import { getGlowTexture } from "../scene/glowTexture";
import { registerFlicker, registerTwinkle } from "../scene/twinkle";
import { getToonGradient } from "../scene/toon";

export const assetUrl = (id: AssetId) => `/assets/${ASSETS[id].file}`;

export interface PreparedModel {
  /** Shared template: clone it, don't add it to the scene directly. */
  template: Group;
  /** Bounding box at scale 1. */
  bounds: Box3;
}

const prepared = new WeakMap<Group, PreparedModel>();

/**
 * Loads a catalog model and converts its materials to toon shading once, so the
 * Kenney kits match the characters' look. Clones share geometry and materials.
 */
const GROUND_ASSETS = (Object.keys(ASSETS) as AssetId[]).filter((a) => (ASSETS[a] as AssetInfo).group === "ground");

export function usePreparedModel(id: AssetId): PreparedModel {
  const { scene } = useGLTF(assetUrl(id));
  let p = prepared.get(scene);
  if (!p) {
    const toonCache = new Map<Material, MeshToonMaterial>();
    scene.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      // Soft pool of warm light on the snow (generated cabins): additive, unlit, no shadows.
      if (!Array.isArray(o.material) && o.material.name === "glow-pool") {
        o.castShadow = false;
        o.receiveShadow = false;
        addPlanarUv(o);
        const src = o.material as MeshStandardMaterial;
        o.material = new MeshBasicMaterial({
          map: getGlowTexture(),
          color: src.color,
          transparent: true,
          opacity: 0.55,
          blending: AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        });
        o.renderOrder = 1;
        return;
      }
      o.castShadow = true;
      o.receiveShadow = true;
      const convert = (m: Material) => {
        let t = toonCache.get(m);
        if (!t) {
          const src = m as MeshStandardMaterial;
          t = new MeshToonMaterial({ map: src.map ?? null, color: src.color, gradientMap: getToonGradient(), transparent: src.transparent, side: src.side });
          t.name = src.name;
          // Self-lit parts (windows, lamps, eave bulbs) keep glowing at dusk.
          if (src.emissive && (src.emissive.r > 0 || src.emissive.g > 0 || src.emissive.b > 0)) {
            t.emissive.copy(src.emissive);
            t.emissiveIntensity = src.name.startsWith("twinkle-") ? 1.4 : 1.1;
            if (src.name.startsWith("twinkle-")) registerTwinkle(t, src.name.startsWith("twinkle-a") ? 0 : 1);
            if (src.name.startsWith("fire-")) {
              t.emissiveIntensity = 1.6;
              registerFlicker(t);
            }
          }
          toonCache.set(m, t);
        }
        return t;
      };
      o.material = Array.isArray(o.material) ? o.material.map(convert) : convert(o.material);
    });
    // Flat ground pieces (paths, lawns, snow patches) all sit at the same height, so where two
    // kinds overlap they flicker (z-fighting). Lift each kind by its own tiny step.
    const info = ASSETS[id] as AssetInfo;
    if (info.group === "ground") {
      const rank = GROUND_ASSETS.indexOf(id);
      const lift = (0.0006 * ((rank % 10) + 1)) / Math.max(0.5, info.defaultScale / 6);
      const done = new Set<unknown>();
      scene.traverse((o) => {
        if (o instanceof Mesh && !done.has(o.geometry)) {
          done.add(o.geometry);
          o.geometry.translate(0, lift, 0);
        }
      });
    }
    // Bounds (used for the collider) leave out the flat light pool in front of cabin doors:
    // it reaches far onto the snow and would wall off the door mat.
    const bounds = new Box3();
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      if (o instanceof Mesh && !(o.material instanceof MeshBasicMaterial && o.material.blending === AdditiveBlending)) bounds.expandByObject(o, true);
    });
    p = { template: scene, bounds: bounds.isEmpty() ? new Box3().setFromObject(scene) : bounds };
    prepared.set(scene, p);
  }
  return p;
}

/** UVs from the XZ bounding box, so a flat quad can show a radial texture. */
function addPlanarUv(mesh: Mesh) {
  const g = mesh.geometry;
  if (g.getAttribute("uv")) return;
  g.computeBoundingBox();
  const b = g.boundingBox!;
  const pos = g.getAttribute("position");
  const uv = new Float32Array(pos.count * 2);
  const sx = b.max.x - b.min.x || 1;
  const sz = b.max.z - b.min.z || 1;
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = (pos.getX(i) - b.min.x) / sx;
    uv[i * 2 + 1] = (pos.getZ(i) - b.min.z) / sz;
  }
  g.setAttribute("uv", new BufferAttribute(uv, 2));
}

/** Start downloading every model the map uses (call once the map is known). */
export function preloadAssets(ids: Iterable<AssetId>) {
  for (const id of new Set(ids)) useGLTF.preload(assetUrl(id));
}
