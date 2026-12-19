import { describe, expect, it } from "vitest";
import {
  OUTDOORS,
  distance,
  formatUsingComponent,
  getAudibility,
  parseUsingComponent,
  proximityGain,
  toAudioParticipant,
  type AudioParticipant,
  type AudioWorld,
  type ComponentKind,
} from "./audio";
import { defaultConfig } from "./config";

const world: AudioWorld = { proximity: defaultConfig.proximity }; // 2 / 15 / 18

const HALL = "hall";
const CAFE = "cafe";

function at(x: number, opts: { building?: string; component?: ComponentKind | null; y?: number; z?: number } = {}): AudioParticipant {
  return {
    position: { x, y: opts.y ?? 0, z: opts.z ?? 0 },
    buildingId: opts.building ?? OUTDOORS,
    component: opts.component ?? null,
  };
}

const full = { volume: 1, videoOpacity: 1, subscribed: true };
const silent = { volume: 0, videoOpacity: 0, subscribed: false };

describe("distance falloff (rule 5)", () => {
  const origin = at(0);

  it("is 100% at 0 m and up to fullVolumeDistance", () => {
    expect(getAudibility(origin, at(0), world)).toEqual(full);
    expect(getAudibility(origin, at(1.5), world)).toEqual(full);
    expect(getAudibility(origin, at(2), world)).toEqual(full);
  });

  it("falls off linearly between 2 m and 15 m", () => {
    const mid = getAudibility(origin, at(8.5), world); // halfway
    expect(mid.volume).toBeCloseTo(0.5, 6);
    expect(mid.videoOpacity).toBeCloseTo(0.5, 6);
    expect(mid.subscribed).toBe(true);

    expect(getAudibility(origin, at(2 + 13 * 0.25), world).volume).toBeCloseTo(0.75, 6);
    expect(getAudibility(origin, at(2 + 13 * 0.9), world).volume).toBeCloseTo(0.1, 6);
  });

  it("decreases monotonically with distance", () => {
    let prev = Infinity;
    for (let d = 0; d <= 20; d += 0.25) {
      const v = getAudibility(origin, at(d), world).volume;
      expect(v).toBeLessThanOrEqual(prev);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
      prev = v;
    }
  });

  it("video opacity always matches volume under falloff", () => {
    for (const d of [0, 3, 7.7, 12, 14.9, 16]) {
      const r = getAudibility(origin, at(d), world);
      expect(r.videoOpacity).toBe(r.volume);
    }
  });

  it("is silent but still subscribed between 15 m and 18 m (ready to fade back in)", () => {
    expect(getAudibility(origin, at(15), world)).toEqual({ volume: 0, videoOpacity: 0, subscribed: true });
    expect(getAudibility(origin, at(17), world)).toEqual({ volume: 0, videoOpacity: 0, subscribed: true });
    expect(getAudibility(origin, at(18), world)).toEqual({ volume: 0, videoOpacity: 0, subscribed: true });
  });

  it("unsubscribes beyond 18 m", () => {
    expect(getAudibility(origin, at(18.01), world)).toEqual(silent);
    expect(getAudibility(origin, at(100), world)).toEqual(silent);
  });

  it("measures distance in 3D, not just along one axis", () => {
    // 3-4-5 triangle on the ground plane, plus height.
    expect(getAudibility(origin, at(3, { z: 4 }), world).volume).toBeCloseTo((15 - 5) / 13, 6);
    expect(getAudibility(origin, at(0, { y: 8.5 }), world).volume).toBeCloseTo(0.5, 6);
  });

  it("is symmetric between two plain players", () => {
    const a = at(1, { z: 2 });
    const b = at(7, { z: -3 });
    expect(getAudibility(a, b, world)).toEqual(getAudibility(b, a, world));
  });

  it("applies the same falloff inside a building", () => {
    expect(getAudibility(at(0, { building: HALL }), at(8.5, { building: HALL }), world).volume).toBeCloseTo(0.5, 6);
  });

  it("uses the values from the config", () => {
    const tight: AudioWorld = { proximity: { fullVolumeDistance: 1, silentDistance: 5, unsubscribeDistance: 6 } };
    expect(getAudibility(origin, at(1), tight).volume).toBe(1);
    expect(getAudibility(origin, at(3), tight).volume).toBeCloseTo(0.5, 6);
    expect(getAudibility(origin, at(5.5), tight)).toEqual({ volume: 0, videoOpacity: 0, subscribed: true });
    expect(getAudibility(origin, at(7), tight)).toEqual(silent);
  });

  it("never returns NaN for broken positions", () => {
    expect(getAudibility(origin, at(Number.NaN), world)).toEqual(silent);
    expect(getAudibility(at(Number.POSITIVE_INFINITY), origin, world)).toEqual(silent);
  });
});

describe("buildings (rule 4)", () => {
  it("indoor and outdoor players cannot hear each other, even standing next to each other", () => {
    expect(getAudibility(at(0, { building: HALL }), at(0.5), world)).toEqual(silent);
    expect(getAudibility(at(0.5), at(0, { building: HALL }), world)).toEqual(silent);
  });

  it("players in two different buildings cannot hear each other", () => {
    expect(getAudibility(at(0, { building: HALL }), at(1, { building: CAFE }), world)).toEqual(silent);
  });

  it("players in the same building hear each other normally", () => {
    expect(getAudibility(at(0, { building: HALL }), at(1, { building: HALL }), world)).toEqual(full);
  });
});

describe("podium (rule 1)", () => {
  const podium = (x: number, building = HALL) => at(x, { building, component: "podium" });

  it("is heard at 100% by everyone in the same building, regardless of distance", () => {
    expect(getAudibility(at(0, { building: HALL }), podium(5), world)).toEqual(full);
    expect(getAudibility(at(0, { building: HALL }), podium(40), world)).toEqual(full);
    expect(getAudibility(at(0, { building: HALL }), podium(500), world)).toEqual(full);
  });

  it("is heard by seated listeners in the same building (beats rule 2)", () => {
    expect(getAudibility(at(0, { building: HALL, component: "seat" }), podium(30), world)).toEqual(full);
  });

  it("is not heard outside the building", () => {
    expect(getAudibility(at(0), podium(1), world)).toEqual(silent);
  });

  it("is not heard in another building", () => {
    expect(getAudibility(at(0, { building: CAFE }), podium(1), world)).toEqual(silent);
  });

  it("does not stop a seated listener in another building from being isolated", () => {
    expect(getAudibility(at(0, { building: CAFE, component: "seat" }), podium(1), world)).toEqual(silent);
  });

  it("the speaker on the podium hears the audience with normal falloff", () => {
    const speaker = podium(0);
    expect(getAudibility(speaker, at(1, { building: HALL }), world)).toEqual(full);
    expect(getAudibility(speaker, at(8.5, { building: HALL }), world).volume).toBeCloseTo(0.5, 6);
    expect(getAudibility(speaker, at(30, { building: HALL }), world)).toEqual(silent);
  });

  it("the speaker on the podium cannot hear seated people (rule 3)", () => {
    expect(getAudibility(podium(0), at(1, { building: HALL, component: "seat" }), world)).toEqual(silent);
  });
});

describe("seats (rules 2 and 3)", () => {
  const seated = (x: number, building = HALL) => at(x, { building, component: "seat" });

  it("a seated listener hears nobody except the podium", () => {
    expect(getAudibility(seated(0), at(0.5, { building: HALL }), world)).toEqual(silent);
    expect(getAudibility(seated(0), at(1, { building: HALL }), world)).toEqual(silent);
  });

  it("a seated listener does not hear the neighbouring seat", () => {
    expect(getAudibility(seated(0), seated(0.6), world)).toEqual(silent);
  });

  it("nobody hears a seated speaker, even right next to them", () => {
    expect(getAudibility(at(0.3, { building: HALL }), seated(0), world)).toEqual(silent);
  });

  it("seats work the same outdoors (e.g. a bench made into a seat component)", () => {
    expect(getAudibility(seated(0, OUTDOORS), at(1), world)).toEqual(silent);
    expect(getAudibility(at(1), seated(0, OUTDOORS), world)).toEqual(silent);
  });
});

describe("rule priority", () => {
  it("podium beats seated listener, seated listener beats distance", () => {
    const listener = at(0, { building: HALL, component: "seat" });
    expect(getAudibility(listener, at(50, { building: HALL, component: "podium" }), world)).toEqual(full);
    expect(getAudibility(listener, at(1, { building: HALL }), world)).toEqual(silent);
  });

  it("building check beats distance", () => {
    expect(getAudibility(at(0, { building: HALL }), at(0), world)).toEqual(silent);
  });

  it("returns a fresh object each time (callers may mutate it)", () => {
    const a = getAudibility(at(0), at(0), world);
    a.volume = 0;
    expect(getAudibility(at(0), at(0), world).volume).toBe(1);
  });
});

describe("helpers", () => {
  it("proximityGain clamps and handles a misconfigured range", () => {
    const p = defaultConfig.proximity;
    expect(proximityGain(-1, p)).toBe(0);
    expect(proximityGain(Number.NaN, p)).toBe(0);
    expect(proximityGain(0, p)).toBe(1);
    expect(proximityGain(15, p)).toBe(0);
    const broken = { fullVolumeDistance: 5, silentDistance: 5, unsubscribeDistance: 6 };
    expect(proximityGain(5, broken)).toBe(1);
    expect(proximityGain(5.01, broken)).toBe(0);
  });

  it("distance is Euclidean", () => {
    expect(distance({ x: 0, y: 0, z: 0 }, { x: 2, y: 3, z: 6 })).toBe(7);
  });

  it("formats and parses usingComponent", () => {
    expect(formatUsingComponent("seat", "hall-r3-7")).toBe("seat:hall-r3-7");
    expect(parseUsingComponent("seat:hall-r3-7")).toEqual({ kind: "seat", id: "hall-r3-7" });
    expect(parseUsingComponent("podium:p1")).toEqual({ kind: "podium", id: "p1" });
    expect(parseUsingComponent("podium:a:b")).toEqual({ kind: "podium", id: "a:b" });
    for (const bad of ["", "seat", "seat:", ":x", "board:b1", "SEAT:x"]) expect(parseUsingComponent(bad)).toBeNull();
  });

  it("toAudioParticipant maps a synced player", () => {
    expect(toAudioParticipant({ x: 1, y: 2, z: 3, buildingId: HALL, usingComponent: "podium:p1" })).toEqual({
      position: { x: 1, y: 2, z: 3 },
      buildingId: HALL,
      component: "podium",
    });
    expect(toAudioParticipant({ x: 0, y: 0, z: 0, buildingId: "", usingComponent: "" }).component).toBeNull();
  });

  it("default config keeps the unsubscribe radius beyond the silent radius", () => {
    const p = defaultConfig.proximity;
    expect(p.fullVolumeDistance).toBeLessThan(p.silentDistance);
    expect(p.silentDistance).toBeLessThanOrEqual(p.unsubscribeDistance);
  });
});

describe("game table team (rule 2)", () => {
  const seated = (x: number, table: string | null) => ({ ...at(x, { building: HALL, component: "seat" }), table });
  it("people at the same table hear each other at 100%", () => {
    expect(getAudibility(seated(0, "t1"), seated(1.5, "t1"), world)).toEqual(full);
  });
  it("other tables and ordinary seats stay silent", () => {
    expect(getAudibility(seated(0, "t1"), seated(1.5, "t2"), world)).toEqual(silent);
    expect(getAudibility(seated(0, null), seated(1.5, null), world)).toEqual(silent);
    expect(getAudibility(at(1, { building: HALL }), seated(0, "t1"), world)).toEqual(silent);
    expect(getAudibility(seated(0, "t1"), at(1, { building: HALL }), world)).toEqual(silent);
  });
  it("a podium speaker still reaches a seated team", () => {
    expect(getAudibility(seated(0, "t1"), at(10, { building: HALL, component: "podium" }), world)).toEqual(full);
  });
});
