import type { AssetId } from "./assets";
import type { MapDocument, NpcCharacter, NpcObject } from "./map";

/**
 * NPCs are purely local: every client animates them from the clock and shows the chat
 * only to the player who pressed E. Nothing about them goes over the network.
 */
export interface NpcLook {
  /** Models this character can have (outfits / coats). The first is the default. */
  variants: { asset: AssetId; label: string }[];
  scale: number;
  icon: string;
  label: string;
  /** Wanders around its spot (the cat); others stand and turn to face you. */
  wanders: boolean;
  defaultName: string;
  defaultLines: string[];
}

export const NPC_LOOKS: Record<NpcCharacter, NpcLook> = {
  noot: {
    variants: [{ asset: "noot", label: "Noot Noot" }],
    scale: 2.2,
    icon: "🐧",
    label: "Noot Noot (mascot)",
    wanders: false,
    defaultName: "Noot Noot",
    defaultLines: ["Noot noot! Welcome!", "Hello World! So happy you came.", "The ceremony is in the Christmas Hall. Walk through the door to go in!"],
  },
  santa: {
    variants: [{ asset: "npc-santa", label: "Santa" }],
    scale: 1.9,
    icon: "🎅",
    label: "Santa",
    wanders: false,
    defaultName: "Santa",
    defaultLines: ["Ho ho ho! Merry Christmas!", "Have you been nice this year? I think so.", "The reindeer are resting in the meadow to the west."],
  },
  gingerbread: {
    variants: [
      { asset: "gingerbread-man", label: "Gingerbread man" },
      { asset: "gingerbread-woman", label: "Gingerbread woman" },
    ],
    scale: 4.2,
    icon: "🍪",
    label: "Gingerbread",
    wanders: false,
    defaultName: "Ginger",
    defaultLines: ["Welcome to Snow Town! I'm your guide.", "Use the Go to button on the right to jump anywhere.", "Walk up to people to talk with your voice."],
  },
  snowman: {
    variants: [
      { asset: "npc-snowman-tophat", label: "Top hat, red scarf" },
      { asset: "npc-snowman-beanie", label: "Green beanie" },
      { asset: "npc-snowman-earmuffs", label: "Earmuffs and glasses" },
      { asset: "npc-snowman-professor", label: "Professor (glasses, top hat)" },
      { asset: "npc-snowman-twigs", label: "Twig hair" },
    ],
    scale: 1.9,
    icon: "⛄",
    label: "Snowman",
    wanders: false,
    defaultName: "Frosty",
    defaultLines: ["Brr... isn't it lovely?", "I've stood here all winter. Best view in town."],
  },
  cat: {
    variants: [
      { asset: "npc-cat-orange", label: "Ginger" },
      { asset: "npc-cat-grey", label: "Grey" },
      { asset: "npc-cat-black", label: "Black" },
      { asset: "npc-cat-white", label: "White" },
      { asset: "npc-cat-tabby", label: "Tabby" },
      { asset: "npc-cat-siamese", label: "Siamese" },
      { asset: "npc-cat-calico", label: "Calico" },
    ],
    scale: 1.6,
    icon: "🐱",
    label: "Cat",
    wanders: true,
    defaultName: "Biscuit",
    defaultLines: ["Mrrow?", "*purrs and rubs against your leg*", "*blinks slowly at you*"],
  },
};

/** How close (m) the player must be to talk to an NPC. */
export const NPC_TALK_DISTANCE = 2.8;
/** Within this distance an NPC turns to look at the player. */
export const NPC_LOOK_DISTANCE = 6;

/** Model ids a character can wear. */
export const npcLookIds = (c: NpcCharacter): string[] => NPC_LOOKS[c].variants.map((v) => v.asset);

/** Model for this NPC: its chosen `look`, otherwise picked by a stable hash of the id. */
export function npcAsset(npc: NpcObject): AssetId {
  const { variants } = NPC_LOOKS[npc.props.character];
  const chosen = variants.find((v) => v.asset === npc.props.look);
  if (chosen) return chosen.asset;
  let h = 0;
  for (const c of npc.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return variants[h % variants.length]!.asset;
}

/**
 * Where a wandering NPC is at time `t` (seconds), as an offset from its spot: it pads along a
 * slow loop, stopping now and then. Deterministic, so every client sees roughly the same.
 */
export function npcWander(t: number, seed: number, radius = 1.6): { x: number; z: number; moving: boolean } {
  const cycle = 14; // seconds: ~8 s walking, ~6 s sitting
  const phase = (t + seed * 7.3) % cycle;
  const walkT = Math.min(phase, 8) / 8; // 0..1 while walking, then holds
  const lap = Math.floor((t + seed * 7.3) / cycle);
  const a = (lap + walkT) * Math.PI * 0.9 + seed;
  return { x: Math.cos(a) * radius, z: Math.sin(a) * radius * 0.7, moving: phase < 8 };
}

/** Every catalog model the map draws (decorations, buildings, NPCs): preload these together. */
export function mapModelAssets(map: MapDocument): AssetId[] {
  const out = new Set<AssetId>();
  for (const o of map.objects) {
    if (o.type === "model" || o.type === "building") out.add(o.props.asset);
    else if (o.type === "npc") out.add(npcAsset(o));
  }
  return [...out];
}

/** Next line index after `current` (wraps); -1 means "not talking yet". */
export const nextNpcLine = (current: number, count: number) => (count <= 0 ? -1 : (current + 1) % count);
