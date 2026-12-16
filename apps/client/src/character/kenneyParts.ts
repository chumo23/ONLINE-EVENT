import type { CharacterVariant } from "@ves/shared";

/**
 * Kenney Mini Characters colour their meshes from one 512x512 palette texture
 * (8 columns x 4 rows of colour cells, each a flat + gradient strip).
 * A cell is named c{column}r{row}, row 0 at the top of the image.
 *
 * These tables say which palette cells of each variant's meshes are skin, hair
 * and clothing, so those parts can be recoloured. They were derived from the
 * models' UVs and checked visually (?debug=characters).
 */

export interface HeadParts {
  skin: string;
  hair: string[];
}

export interface BodyParts {
  skin: string[];
  outfit: string[];
}

export const HEAD_PARTS: Record<CharacterVariant, HeadParts> = {
  "female-a": { skin: "c1r2", hair: ["c3r3"] },
  "female-b": { skin: "c2r2", hair: ["c0r2"] },
  "female-c": { skin: "c0r2", hair: ["c1r3"] },
  "female-d": { skin: "c2r2", hair: ["c0r2"] },
  "female-e": { skin: "c2r2", hair: ["c3r3"] },
  "female-f": { skin: "c2r2", hair: ["c1r2", "c0r2"] },
  "male-a": { skin: "c1r2", hair: ["c3r3"] },
  "male-b": { skin: "c2r2", hair: ["c0r2"] },
  "male-c": { skin: "c2r2", hair: ["c0r2"] },
  "male-d": { skin: "c2r2", hair: ["c0r2"] },
  "male-e": { skin: "c2r2", hair: ["c1r2"] },
  "male-f": { skin: "c0r2", hair: ["c3r3"] },
  "male-g": { skin: "c2r2", hair: ["c1r3"] },
};

export const BODY_PARTS: Record<CharacterVariant, BodyParts> = {
  "female-a": { skin: ["c1r2"], outfit: ["c2r1"] },
  "female-b": { skin: ["c2r2"], outfit: ["c0r3"] },
  "female-c": { skin: ["c0r2"], outfit: ["c0r1"] },
  "female-d": { skin: ["c2r2"], outfit: ["c1r3"] },
  "female-e": { skin: [], outfit: ["c7r3"] },
  "female-f": { skin: ["c2r2"], outfit: ["c3r3"] },
  "male-a": { skin: ["c1r2"], outfit: ["c4r2"] },
  "male-b": { skin: ["c2r2"], outfit: ["c7r2"] },
  "male-c": { skin: ["c2r2"], outfit: ["c0r1"] },
  "male-d": { skin: ["c2r2"], outfit: ["c3r3"] },
  "male-e": { skin: [], outfit: ["c7r3"] },
  "male-f": { skin: ["c0r2", "c2r2"], outfit: ["c4r2"] },
  "male-g": { skin: ["c2r2"], outfit: ["c2r3"] },
};

/**
 * The eyes share the dark palette cell with some hairstyles; they are told apart
 * by position: a flat patch on the front of the face (model space).
 */
export function isEyeTriangle(cx: number, cy: number, cz: number): boolean {
  return Math.abs(cx) < 0.1 && cy > 0.4 && cy < 0.515 && Math.abs(cz - 0.16) < 0.006;
}
