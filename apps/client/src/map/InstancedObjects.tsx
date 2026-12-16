import { useFrame } from "@react-three/fiber";
import { ASSETS, defaultConfig, type AssetId, type Vec3 } from "@ves/shared";
import { useEffect, useMemo, useRef } from "react";
import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, PointsMaterial, type Group, type Object3D } from "three";
import { localPlayer } from "../game/playerRef";
import { getGlowTexture } from "./MapModel";
import { usePreparedModel } from "./modelCache";
import { bucketByCell, buildInstancedGroup, disposeInstancedGroup, partsOfModel, type InstancePart, type InstanceTransform } from "./instancing";
import { getSeatParts } from "./seatParts";

const perf = defaultConfig.performance;
/** Sprite world size → PointsMaterial size (size attenuation divides by tan(fov/2)). */
const POINT_SCALE = 1 / Math.tan(((defaultConfig.camera.fov / 2) * Math.PI) / 180);

/**
 * All cells of one kind of object, as a scene graph group. Each cell is one InstancedMesh
 * per mesh part; cells are hidden / stop casting shadows by distance (see useCellLod).
 */
function useInstancedCells(parts: InstancePart[], items: InstanceTransform[]) {
  const root = useMemo(() => {
    const cells = bucketByCell(items, perf.cellSize);
    const groups = [...cells.values()].map((list) => buildInstancedGroup(parts, list));
    return groups;
  }, [parts, items]);
  useEffect(() => () => root.forEach(disposeInstancedGroup), [root]);
  return root;
}

/** Distance LOD per cell: hide beyond hideDistance, no shadows beyond shadowDistance. */
function useCellLod(cells: Group[]) {
  useFrame(() => {
    const p = localPlayer.position;
    for (const g of cells) {
      const c = g.userData.center as Vec3;
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      const visible = d < perf.hideDistance;
      if (g.visible !== visible) g.visible = visible;
      const shadows = d < perf.shadowDistance;
      if (g.userData.shadows !== shadows) {
        g.userData.shadows = shadows;
        for (const m of g.children) m.castShadow = shadows && !!m.userData.castsShadow;
      }
    }
  });
}

function Cells({ cells }: { cells: Object3D[] }) {
  return (
    <>
      {cells.map((g) => (
        <primitive key={g.uuid} object={g} />
      ))}
    </>
  );
}

/** Glow halos of lamps/lanterns: one Points draw call per asset and scale, instead of a sprite each. */
function Glows({ asset, items }: { asset: AssetId; items: InstanceTransform[] }) {
  const glow = ASSETS[asset].glow!;
  const points = useMemo(() => {
    const bySize = new Map<number, InstanceTransform[]>();
    for (const it of items) {
      const k = Math.round(it.scale.y * 100) / 100;
      if (!bySize.has(k)) bySize.set(k, []);
      bySize.get(k)!.push(it);
    }
    return [...bySize.entries()].map(([sy, list]) => {
      const arr = new Float32Array(list.length * 3);
      list.forEach((it, i) => {
        // Same offset as MapModel's sprite: (0, y, z) in the model's rotated frame.
        const lz = (glow.z ?? 0) * it.scale.z;
        arr[i * 3] = it.position.x + Math.sin(it.rotationY) * lz;
        arr[i * 3 + 1] = it.position.y + glow.y * it.scale.y;
        arr[i * 3 + 2] = it.position.z + Math.cos(it.rotationY) * lz;
      });
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new BufferAttribute(arr, 3));
      const material = new PointsMaterial({
        map: getGlowTexture(),
        color: glow.color,
        size: glow.size * sy * POINT_SCALE,
        sizeAttenuation: true,
        blending: AdditiveBlending,
        depthWrite: false,
        transparent: true,
        opacity: 0.85,
      });
      return new Points(geometry, material);
    });
  }, [glow, items]);
  useEffect(
    () => () =>
      points.forEach((p) => {
        p.geometry.dispose();
        (p.material as PointsMaterial).dispose();
      }),
    [points],
  );
  return <Cells cells={points} />;
}

function InstancedAsset({ asset, items }: { asset: AssetId; items: InstanceTransform[] }) {
  const { template } = usePreparedModel(asset);
  const parts = useMemo(() => partsOfModel(template), [template]);
  const cells = useInstancedCells(parts, items);
  useCellLod(cells);
  return (
    <>
      <Cells cells={cells} />
      {ASSETS[asset].glow && <Glows asset={asset} items={items} />}
    </>
  );
}

export function InstancedSeats({ items }: { items: InstanceTransform[] }) {
  const cells = useInstancedCells(getSeatParts(), items);
  useCellLod(cells);
  return <Cells cells={cells} />;
}

/** Instanced visuals for the repeated models of one space (world positions). */
export function InstancedModels({ byAsset }: { byAsset: Map<AssetId, InstanceTransform[]> }) {
  return (
    <>
      {[...byAsset.entries()].map(([asset, items]) => (
        <InstancedAsset key={asset} asset={asset} items={items} />
      ))}
    </>
  );
}
