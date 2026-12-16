import { BoxGeometry, Matrix4, MeshToonMaterial } from "three";
import { getToonGradient } from "../scene/toon";
import type { InstancePart } from "./instancing";

/**
 * The audience seat (theatre chair) as shared parts, so every seat in a hall is drawn with
 * a few instanced draw calls. Cushion, back rest (behind the sitter, local −z) and base.
 */
let parts: InstancePart[] | null = null;

export function getSeatParts(): InstancePart[] {
  if (parts) return parts;
  const toon = (color: string) => new MeshToonMaterial({ color, gradientMap: getToonGradient() });
  const at = (x: number, y: number, z: number) => new Matrix4().makeTranslation(x, y, z);
  parts = [
    { geometry: new BoxGeometry(0.8, 0.16, 0.7), material: toon("#c4323a"), matrix: at(0, 0.22, 0), castShadow: true },
    { geometry: new BoxGeometry(0.8, 0.75, 0.12), material: toon("#a3262e"), matrix: at(0, 0.55, -0.38), castShadow: true },
    { geometry: new BoxGeometry(0.7, 0.14, 0.55), material: toon("#3b2a20"), matrix: at(0, 0.07, 0), castShadow: false },
  ];
  return parts;
}
