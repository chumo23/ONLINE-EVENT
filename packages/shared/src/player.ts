/**
 * Player identity, appearance and animation rules shared by client and server.
 * The server (stage 3) validates the same data the client sends.
 */

// ---------- Username ----------

export const USERNAME_MIN_LENGTH = 1;
export const USERNAME_MAX_LENGTH = 16;

export type UsernameError = "empty" | "tooLong" | "invalidChars";

/** Trims and collapses inner whitespace. */
export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

/** Returns null when valid. Length counts user-perceived characters (CJK and emoji = 1). */
export function validateUsername(raw: string): UsernameError | null {
  const name = normalizeUsername(raw);
  const length = Array.from(name).length;
  if (length < USERNAME_MIN_LENGTH) return "empty";
  if (length > USERNAME_MAX_LENGTH) return "tooLong";
  // No control characters or angle brackets (names are shown in HTML nameplates).
  if (/[\p{Cc}<>]/u.test(name)) return "invalidChars";
  return null;
}

// ---------- Appearance ----------

export interface ColorOption {
  id: string;
  /** CSS hex colour, used by the 3D materials and the UI swatches. */
  hex: string;
}

export const SKIN_TONES: readonly ColorOption[] = [
  { id: "porcelain", hex: "#f6d7c3" },
  { id: "light", hex: "#eebb99" },
  { id: "tan", hex: "#d49a6a" },
  { id: "olive", hex: "#b07c4f" },
  { id: "brown", hex: "#8a5534" },
  { id: "deep", hex: "#5c3720" },
];

export const HAIR_COLORS: readonly ColorOption[] = [
  { id: "black", hex: "#2a2320" },
  { id: "brown", hex: "#6b4228" },
  { id: "blonde", hex: "#e3bd6a" },
  { id: "ginger", hex: "#c8622c" },
  { id: "silver", hex: "#c9ccd3" },
  { id: "pink", hex: "#e889b3" },
];

export const OUTFIT_COLORS: readonly ColorOption[] = [
  { id: "red", hex: "#d6453d" },
  { id: "green", hex: "#2f8a55" },
  { id: "blue", hex: "#3f74c9" },
  { id: "purple", hex: "#7b55c2" },
  { id: "yellow", hex: "#e8b631" },
  { id: "white", hex: "#eef1f5" },
  { id: "charcoal", hex: "#3b4250" },
  { id: "teal", hex: "#2aa3a0" },
];

export interface Appearance {
  /** Body build: scales the model (see BODY_TYPES). */
  body: string;
  /** Hairstyle: which model's head mesh is used (see HAIR_STYLES). */
  hair: string;
  /** Clothing style: which model's body mesh is used (see OUTFIT_STYLES). */
  outfitStyle: string;
  skin: string;
  hairColor: string;
  outfit: string;
}

export interface NamedOption {
  id: string;
  /** Label shown in the UI (Chinese). */
  label: string;
}

export const BODY_TYPES: readonly NamedOption[] = [
  { id: "regular", label: "Regular" },
  { id: "slim", label: "Slim" },
  { id: "sturdy", label: "Sturdy" },
];

/**
 * Kenney "Mini Characters" (CC0) variants. All share one skeleton, so any head
 * (hairstyle) can be combined with any body (clothing style).
 */
export const CHARACTER_VARIANTS = [
  "female-a", "female-b", "female-c", "female-d", "female-e", "female-f",
  "male-a", "male-b", "male-c", "male-d", "male-e", "male-f", "male-g",
] as const;
export type CharacterVariant = (typeof CHARACTER_VARIANTS)[number];

export const HAIR_STYLES: readonly NamedOption[] = CHARACTER_VARIANTS.map((id, i) => ({
  id,
  label: `Hair ${i + 1}`,
}));

export const OUTFIT_STYLES: readonly NamedOption[] = CHARACTER_VARIANTS.map((id, i) => ({
  id,
  label: `Outfit ${i + 1}`,
}));

export const defaultAppearance: Appearance = {
  body: BODY_TYPES[0]!.id,
  hair: HAIR_STYLES[0]!.id,
  outfitStyle: OUTFIT_STYLES[0]!.id,
  skin: SKIN_TONES[1]!.id,
  hairColor: HAIR_COLORS[1]!.id,
  outfit: OUTFIT_COLORS[0]!.id,
};

const has = (list: readonly { id: string }[], id: unknown): id is string =>
  typeof id === "string" && list.some((o) => o.id === id);

/**
 * Coerces untrusted data (localStorage, network) into a valid Appearance:
 * unknown or missing fields fall back to the default.
 */
export function sanitizeAppearance(input: unknown): Appearance {
  const a = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  return {
    body: has(BODY_TYPES, a.body) ? a.body : defaultAppearance.body,
    hair: has(HAIR_STYLES, a.hair) ? a.hair : defaultAppearance.hair,
    outfitStyle: has(OUTFIT_STYLES, a.outfitStyle) ? a.outfitStyle : defaultAppearance.outfitStyle,
    skin: has(SKIN_TONES, a.skin) ? a.skin : defaultAppearance.skin,
    hairColor: has(HAIR_COLORS, a.hairColor) ? a.hairColor : defaultAppearance.hairColor,
    outfit: has(OUTFIT_COLORS, a.outfit) ? a.outfit : defaultAppearance.outfit,
  };
}

export function colorHex(list: readonly ColorOption[], id: string): string {
  return (list.find((o) => o.id === id) ?? list[0]!).hex;
}

// ---------- Animation ----------

/** Movement states plus the one-off actions from the HUD (see EMOTES). */
export type AnimationState = "idle" | "walk" | "run" | "sit" | "wave" | "dance" | "jump";

export type EmoteAnimation = "wave" | "dance" | "jump";

export interface EmoteInfo {
  anim: EmoteAnimation;
  label: string;
  icon: string;
  /** How long the action plays before going back to idle (ms). */
  durationMs: number;
}

/**
 * HUD actions. They travel as the player's normal `anim` value (already sent whenever it
 * changes), so showing them to everyone costs no extra network messages.
 */
export const EMOTES: readonly EmoteInfo[] = [
  { anim: "wave", label: "Hi", icon: "👋", durationMs: 2400 },
  { anim: "dance", label: "Dance", icon: "💃", durationMs: 4000 },
  { anim: "jump", label: "Jump", icon: "⬆️", durationMs: 1100 },
];

export const isEmoteAnimation = (a: string): a is EmoteAnimation => EMOTES.some((e) => e.anim === a);

/**
 * Animation to show: sitting and moving win; otherwise a running action (until `emoteUntil`),
 * otherwise the usual idle / walk / run.
 */
export function pickAnimation(
  speed: number,
  sitting: boolean,
  walkSpeed: number,
  emote: { anim: EmoteAnimation; until: number } | null,
  now: number,
): AnimationState {
  const base = getAnimationState(speed, sitting, walkSpeed);
  if (base !== "idle" || !emote || now >= emote.until) return base;
  return emote.anim;
}

/** Picks the animation from what the character is doing. Sitting wins over movement. */
export function getAnimationState(speed: number, sitting: boolean, walkSpeed: number): AnimationState {
  if (sitting) return "sit";
  if (speed < 0.1) return "idle";
  return speed > walkSpeed * 1.2 ? "run" : "walk";
}
