import { schema, t, type SchemaType } from "@colyseus/schema";

/** Mirrors `Appearance` from @ves/shared. */
export const AppearanceState = schema(
  {
    body: t.string(),
    hair: t.string(),
    outfitStyle: t.string(),
    skin: t.string(),
    hairColor: t.string(),
    outfit: t.string(),
  },
  "AppearanceState",
);
export type AppearanceState = SchemaType<typeof AppearanceState>;

/** Mirrors `NetPlayer` from @ves/shared. */
export const PlayerState = schema(
  {
    username: t.string(),
    appearance: AppearanceState,
    x: t.float32(),
    y: t.float32(),
    z: t.float32(),
    rotY: t.float32(),
    anim: t.string(),
    buildingId: t.string(),
    usingComponent: t.string(),
  },
  "PlayerState",
);
export type PlayerState = SchemaType<typeof PlayerState>;

export const EventRoomState = schema(
  {
    /** Keyed by Colyseus sessionId. */
    players: t.map(PlayerState),
  },
  "EventRoomState",
);
export type EventRoomState = SchemaType<typeof EventRoomState>;
