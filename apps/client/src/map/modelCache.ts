import { useGLTF } from "@react-three/drei";
import { ASSETS, type AssetId } from "@ves/shared";
import { Box3, Mesh, MeshToonMaterial, type Group, type Material, type MeshStandardMaterial } from "three";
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
export function usePreparedModel(id: AssetId): PreparedModel {
  const { scene } = useGLTF(assetUrl(id));
  let p = prepared.get(scene);
  if (!p) {
    const toonCache = new Map<Material, MeshToonMaterial>();
    scene.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.castShadow = true;
      o.receiveShadow = true;
      const convert = (m: Material) => {
        let t = toonCache.get(m);
        if (!t) {
          const src = m as MeshStandardMaterial;
          t = new MeshToonMaterial({ map: src.map ?? null, color: src.color, gradientMap: getToonGradient(), transparent: src.transparent, side: src.side });
          t.name = src.name;
          toonCache.set(m, t);
        }
        return t;
      };
      o.material = Array.isArray(o.material) ? o.material.map(convert) : convert(o.material);
    });
    p = { template: scene, bounds: new Box3().setFromObject(scene) };
    prepared.set(scene, p);
  }
  return p;
}

/** Start downloading every model the map uses (call once the map is known). */
export function preloadAssets(ids: Iterable<AssetId>) {
  for (const id of new Set(ids)) useGLTF.preload(assetUrl(id));
}
