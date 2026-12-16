import { describe, expect, it } from "vitest";
import { getAudibility, OUTDOORS, toAudioParticipant, type AudioWorld } from "./audio";
import {
  RELEASE_DISTANCE,
  USE_DISTANCE,
  checkUse,
  getComponents,
  getOccupants,
  nearestComponent,
  podiumSpeaker,
  shouldRelease,
  usingValue,
  type UseRequest,
} from "./components";
import { defaultConfig } from "./config";
import { buildingAt, getInteriorLayouts, parseMapDocument, type MapDocument, type MapObject } from "./map";

const v = (x = 0, y = 0, z = 0) => ({ x, y, z });
const one = v(1, 1, 1);
const obj = (o: Partial<MapObject> & Pick<MapObject, "id" | "type" | "props">): MapObject =>
  ({ position: v(), rotation: v(), scale: one, ...o }) as MapObject;

/** A town with a hall (stage + podium + 4 seats + screen) and a café with its own podium. */
function hallMap(): MapDocument {
  return {
    version: 1,
    name: "Test",
    groundHalfSize: 60,
    objects: [
      obj({ id: "hall", type: "building", position: v(0, 0, -20), scale: v(6, 6, 6), props: { name: "礼堂", asset: "building-e", door: { x: 0, z: 3 }, interior: { width: 30, depth: 26, theme: "hall" } } }),
      obj({ id: "cafe", type: "building", position: v(30, 0, -20), scale: v(6, 6, 6), props: { name: "咖啡馆", asset: "building-a", door: { x: 0, z: 3 }, interior: { width: 12, depth: 10, theme: "cafe" } } }),
      obj({ id: "podium", type: "podium", parent: "hall", position: v(0, 1, -9), props: {} }),
      obj({ id: "screen", type: "screen", parent: "hall", position: v(0, 5, -12.8), props: { width: 10, height: 5.6 } }),
      obj({ id: "seat-1", type: "seat", parent: "hall", position: v(-2, 0, 2), rotation: v(0, Math.PI, 0), props: {} }),
      obj({ id: "seat-2", type: "seat", parent: "hall", position: v(2, 0, 2), rotation: v(0, Math.PI, 0), props: {} }),
      obj({ id: "seat-3", type: "seat", parent: "hall", position: v(-2, 0, 6), rotation: v(0, Math.PI, 0), props: {} }),
      obj({ id: "seat-4", type: "seat", parent: "hall", position: v(2, 0, 6), rotation: v(0, Math.PI, 0), props: {} }),
      obj({ id: "cafe-podium", type: "podium", parent: "cafe", position: v(0, 0, -3), props: {} }),
    ],
  };
}

const map = hallMap();
const layouts = getInteriorLayouts(map);
const components = getComponents(map, layouts);
const hall = layouts.get("hall")!;
const at = (x: number, z: number) => ({ x: hall.origin.x + x, z: hall.origin.z + z });

function req(sessionId: string, pos: { x: number; z: number }, usingComponent = ""): UseRequest {
  return { sessionId, position: pos, buildingId: buildingAt(layouts, pos.x, pos.z), usingComponent };
}

describe("map validation of podium / seat / screen", () => {
  it("accepts the hall map", () => {
    expect(parseMapDocument(map).errors).toEqual([]);
  });
  it("rejects a podium or screen outdoors", () => {
    const bad = { ...map, objects: [...map.objects, obj({ id: "p2", type: "podium", props: {} })] };
    expect(parseMapDocument(bad).map).toBeNull();
    const bad2 = { ...map, objects: [...map.objects, obj({ id: "s2", type: "screen", props: { width: 4, height: 3 } })] };
    expect(parseMapDocument(bad2).map).toBeNull();
  });
  it("rejects a screen with a bad size", () => {
    const bad = { ...map, objects: [...map.objects, obj({ id: "s2", type: "screen", parent: "hall", props: { width: 0, height: 3 } })] };
    expect(parseMapDocument(bad).map).toBeNull();
  });
  it("allows only one podium per building", () => {
    const bad = { ...map, objects: [...map.objects, obj({ id: "podium-2", type: "podium", parent: "hall", position: v(3, 0, -9), props: {} })] };
    expect(parseMapDocument(bad).errors.join()).toMatch(/only one podium/);
  });
  it("validates stage sizes", () => {
    const stage = (props: object) => ({ ...map, objects: [...map.objects, obj({ id: "stage", type: "stage", parent: "hall", props: props as never })] });
    expect(parseMapDocument(stage({ width: 20, depth: 7, height: 0.6 })).errors).toEqual([]);
    expect(parseMapDocument(stage({ width: 20, depth: 7, height: 5 })).map).toBeNull();
    expect(parseMapDocument(stage({ width: 20 })).map).toBeNull();
  });
  it("allows seats outdoors (park benches)", () => {
    const ok = { ...map, objects: [...map.objects, obj({ id: "bench", type: "seat", position: v(5, 0, 5), props: {} })] };
    expect(parseMapDocument(ok).errors).toEqual([]);
  });
});

describe("getComponents", () => {
  it("places components in their building, in world space", () => {
    const p = components.get("podium")!;
    expect(p.kind).toBe("podium");
    expect(p.buildingId).toBe("hall");
    expect(p.anchor).toEqual({ x: hall.origin.x, y: 1, z: hall.origin.z - 9 });
    expect(components.get("cafe-podium")!.buildingId).toBe("cafe");
  });
  it("puts the speaker behind the lectern, facing the audience, and the exit in front of it, all inside the hall", () => {
    const p = components.get("podium")!;
    expect(p.usePosition.z).toBeLessThan(p.anchor.z);
    expect(p.exitPosition.z).toBeGreaterThan(p.anchor.z);
    expect(p.useRotY).toBe(0);
    expect(buildingAt(layouts, p.usePosition.x, p.usePosition.z)).toBe("hall");
    expect(buildingAt(layouts, p.exitPosition.x, p.exitPosition.z)).toBe("hall");
  });
  it("seats the player on the seat, facing the seat's direction", () => {
    const s = components.get("seat-1")!;
    expect(s.usePosition).toEqual(s.anchor);
    expect(s.useRotY).toBe(Math.PI);
  });
});

describe("checkUse (one user at a time)", () => {
  const nearPodium = at(0, -7.5);
  it("lets a nearby player take a free podium", () => {
    expect(checkUse(components, new Map(), req("a", nearPodium), "podium")).toBe("ok");
  });
  it("rejects a podium someone else is using", () => {
    const occ = new Map([["podium", "b"]]);
    expect(checkUse(components, occ, req("a", nearPodium), "podium")).toBe("occupied");
  });
  it("rejects a seat someone else is using", () => {
    const occ = new Map([["seat-1", "b"]]);
    expect(checkUse(components, occ, req("a", at(-2, 3)), "seat-1")).toBe("occupied");
  });
  it("rejects a player who is too far", () => {
    expect(checkUse(components, new Map(), req("a", at(0, -9 + USE_DISTANCE + 0.5)), "podium")).toBe("too-far");
  });
  it("rejects using a component of another building (even at the same coordinates)", () => {
    const outside = { x: 0, z: -20 };
    expect(checkUse(components, new Map(), req("a", outside), "podium")).toBe("wrong-building");
  });
  it("rejects a player who is already using something", () => {
    expect(checkUse(components, new Map(), req("a", at(-2, 2.5), "podium:podium"), "seat-1")).toBe("busy");
  });
  it("rejects unknown ids", () => {
    expect(checkUse(components, new Map(), req("a", nearPodium), "nope")).toBe("unknown");
  });
});

describe("occupancy helpers", () => {
  const players: [string, { usingComponent: string }][] = [
    ["a", { usingComponent: "podium:podium" }],
    ["b", { usingComponent: "seat:seat-2" }],
    ["c", { usingComponent: "" }],
    ["d", { usingComponent: "garbage" }],
  ];
  it("maps component → user", () => {
    expect(getOccupants(players)).toEqual(new Map([["podium", "a"], ["seat-2", "b"]]));
  });
  it("finds the building's speaker", () => {
    const occ = getOccupants(players);
    expect(podiumSpeaker(components, occ, "hall")).toBe("a");
    expect(podiumSpeaker(components, occ, "cafe")).toBeNull();
    expect(podiumSpeaker(components, occ, OUTDOORS)).toBeNull();
  });
  it("usingValue formats the synced field", () => {
    expect(usingValue(components.get("seat-3")!)).toBe("seat:seat-3");
  });
  it("releases a user who moved away from their component", () => {
    const p = components.get("podium")!;
    expect(shouldRelease(components, "podium:podium", p.usePosition)).toBe(false);
    // A move sent from where the player stood when asking (within USE_DISTANCE) keeps them on.
    expect(shouldRelease(components, "podium:podium", { x: p.anchor.x, z: p.anchor.z + USE_DISTANCE })).toBe(false);
    expect(shouldRelease(components, "podium:podium", { x: p.anchor.x, z: p.anchor.z + RELEASE_DISTANCE + 0.1 })).toBe(true);
    // Leaving the podium puts you far enough away that you are released anyway.
    expect(shouldRelease(components, "podium:podium", p.exitPosition)).toBe(true);
    expect(shouldRelease(components, "seat:removed", { x: 0, z: 0 })).toBe(true);
    expect(shouldRelease(components, "", { x: 0, z: 0 })).toBe(false);
  });
  it("nearestComponent picks the closest one in the same building", () => {
    expect(nearestComponent(components, "hall", at(-1.5, 2.3))?.id).toBe("seat-1");
    expect(nearestComponent(components, "hall", at(0, 0))).toBeNull();
    expect(nearestComponent(components, OUTDOORS, { x: hall.origin.x, z: hall.origin.z - 9 })).toBeNull();
  });
});

/**
 * End-to-end hall scenario: players placed with the real component poses, run through
 * toAudioParticipant → getAudibility exactly as the client does.
 */
describe("hall audio scenario (via getAudibility)", () => {
  const world: AudioWorld = { proximity: defaultConfig.proximity };
  const P = components.get("podium")!;
  const S1 = components.get("seat-1")!;
  const S4 = components.get("seat-4")!;
  const player = (pos: { x: number; z: number }, usingComponent = "") => ({
    x: pos.x,
    y: 0,
    z: pos.z,
    buildingId: buildingAt(layouts, pos.x, pos.z),
    usingComponent,
  });
  const speaker = player(P.usePosition, "podium:podium");
  const seated1 = player(S1.usePosition, "seat:seat-1");
  const seated4 = player(S4.usePosition, "seat:seat-4");
  const standingFront = player(at(0, -5)); // standing near the stage
  const standingBack = player(at(10, 11)); // far corner of the hall, ~22 m from the podium
  const outside = player({ x: 0, z: -15 }); // on the street in front of the hall
  const cafeGuest = player({ x: layouts.get("cafe")!.origin.x, z: layouts.get("cafe")!.origin.z });
  const hear = (listener: ReturnType<typeof player>, talker: ReturnType<typeof player>) =>
    getAudibility(toAudioParticipant(listener), toAudioParticipant(talker), world);

  it("everyone in the hall hears and sees the podium at 100%, regardless of distance", () => {
    for (const l of [seated1, seated4, standingFront, standingBack]) {
      expect(hear(l, speaker)).toEqual({ volume: 1, videoOpacity: 1, subscribed: true });
    }
    // standingBack is beyond the normal unsubscribe distance — the podium still reaches them.
    const d = Math.hypot(standingBack.x - speaker.x, standingBack.z - speaker.z);
    expect(d).toBeGreaterThan(defaultConfig.proximity.unsubscribeDistance);
  });
  it("the podium does not leak outside the building or into another building", () => {
    expect(hear(outside, speaker).subscribed).toBe(false);
    expect(hear(cafeGuest, speaker).subscribed).toBe(false);
  });
  it("seated audience hear only the podium: not their neighbours, not people standing next to them", () => {
    expect(hear(seated1, seated4).volume).toBe(0);
    const standingNextToSeat = player({ x: S1.usePosition.x + 0.5, z: S1.usePosition.z });
    expect(hear(seated1, standingNextToSeat)).toEqual({ volume: 0, videoOpacity: 0, subscribed: false });
  });
  it("nobody hears a seated audience member, even right next to them", () => {
    const standingNextToSeat = player({ x: S1.usePosition.x + 0.5, z: S1.usePosition.z });
    expect(hear(standingNextToSeat, seated1).subscribed).toBe(false);
    expect(hear(speaker, seated1).subscribed).toBe(false);
  });
  it("the speaker hears people standing nearby with normal falloff (Q&A), but not the seated audience", () => {
    const asker = player({ x: P.usePosition.x + 1, z: P.usePosition.z + 1 });
    expect(hear(speaker, asker).volume).toBe(1);
    expect(hear(speaker, standingBack).subscribed).toBe(false);
  });
  it("standing players in the hall talk to each other with distance falloff", () => {
    const a = player(at(5, 0));
    const b = player(at(5, 1.5));
    expect(hear(a, b).volume).toBe(1);
    expect(hear(standingFront, standingBack).subscribed).toBe(false);
  });
  it("once the speaker leaves the podium they are a normal player again", () => {
    const leftPodium = player(P.exitPosition);
    expect(hear(standingBack, leftPodium).subscribed).toBe(false);
    expect(hear(seated1, leftPodium).volume).toBe(0);
  });
  it("a podium in another building only broadcasts there", () => {
    const cafeSpeaker = player(components.get("cafe-podium")!.usePosition, "podium:cafe-podium");
    expect(hear(cafeGuest, cafeSpeaker).volume).toBe(1);
    expect(hear(seated1, cafeSpeaker).volume).toBe(0);
    expect(hear(standingFront, cafeSpeaker).volume).toBe(0);
  });
});
