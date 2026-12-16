import type { Vec3 } from "@ves/shared";
import { Euler, Group, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3, type BufferGeometry, type Material } from "three";

/** One mesh of a model, with its transform relative to the model's root. */
export interface InstancePart {
  geometry: BufferGeometry;
  material: Material | Material[];
  matrix: Matrix4;
  castShadow: boolean;
}

/** Where one copy of a model goes. */
export interface InstanceTransform {
  position: Vec3;
  rotationY: number;
  scale: Vec3;
}

/** Splits a loaded model into its meshes (shared geometry/materials, not copied). */
export function partsOfModel(root: Group): InstancePart[] {
  root.updateMatrixWorld(true);
  const toRoot = new Matrix4().copy(root.matrixWorld).invert();
  const parts: InstancePart[] = [];
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    parts.push({
      geometry: o.geometry,
      material: o.material,
      matrix: new Matrix4().multiplyMatrices(toRoot, o.matrixWorld),
      castShadow: o.castShadow,
    });
  });
  return parts;
}

const cellKey = (x: number, z: number, size: number) => `${Math.floor(x / size)},${Math.floor(z / size)}`;

/** Groups transforms into square cells (so far-away cells can be culled / hidden). */
export function bucketByCell<T extends { position: Vec3 }>(items: T[], cellSize: number): Map<string, T[]> {
  const cells = new Map<string, T[]>();
  for (const it of items) {
    const k = cellKey(it.position.x, it.position.z, cellSize);
    let list = cells.get(k);
    if (!list) cells.set(k, (list = []));
    list.push(it);
  }
  return cells;
}

const _m = new Matrix4();
const _q = new Quaternion();
const _e = new Euler();
const _p = new Vector3();
const _s = new Vector3();

/**
 * One InstancedMesh per part for all `items`. Returned in a Group whose userData.center is
 * the items' centre (for distance LOD). Geometry and materials stay shared with the source.
 */
export function buildInstancedGroup(parts: InstancePart[], items: InstanceTransform[]): Group {
  const group = new Group();
  const center = new Vector3();
  for (const it of items) center.add(_p.set(it.position.x, it.position.y, it.position.z));
  center.divideScalar(Math.max(1, items.length));
  group.userData.center = center;

  for (const part of parts) {
    const mesh = new InstancedMesh(part.geometry, part.material, items.length);
    items.forEach((it, i) => {
      _q.setFromEuler(_e.set(0, it.rotationY, 0));
      _m.compose(_p.set(it.position.x, it.position.y, it.position.z), _q, _s.set(it.scale.x, it.scale.y, it.scale.z));
      mesh.setMatrixAt(i, _m.multiply(part.matrix));
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere(); // covers every instance → the whole cell is frustum-culled at once
    mesh.castShadow = part.castShadow;
    mesh.receiveShadow = true;
    mesh.userData.castsShadow = part.castShadow;
    group.add(mesh);
  }
  return group;
}

/** Frees the per-instance buffers only (geometry and materials belong to the shared model). */
export function disposeInstancedGroup(group: Group) {
  for (const c of group.children) if (c instanceof InstancedMesh) c.dispose();
}
