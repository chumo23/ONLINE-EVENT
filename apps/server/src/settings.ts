import { EventEmitter } from "node:events";
import {
  DEFAULT_EVENT,
  defaultConfig,
  sanitizeEventInfo,
  sanitizeProximity,
  type EventInfo,
  type ProximityConfig,
  type PublicSettings,
} from "@ves/shared";
import { db } from "./db";

/** Admin settings (event info, distance falloff), cached in memory, stored in the Setting table. */
let current: PublicSettings = { event: DEFAULT_EVENT, proximity: defaultConfig.proximity };

/** Emits "changed" after an admin saves settings (EventRoom tells the players). */
export const settingsEvents = new EventEmitter();

export const getSettings = () => current;

export async function loadSettings() {
  const rows = await db.setting.findMany({ where: { key: { in: ["event", "proximity"] } } });
  const byKey = new Map(rows.map((r) => [r.key, r.value]));
  // Stored values are re-validated, so a bad row never breaks the game; it falls back to defaults.
  const event = sanitizeEventInfo(byKey.get("event")).value ?? DEFAULT_EVENT;
  const proximity = sanitizeProximity(byKey.get("proximity")).value ?? defaultConfig.proximity;
  current = { event, proximity };
}

async function save(key: string, value: EventInfo | ProximityConfig) {
  const json = value as unknown as object;
  await db.setting.upsert({ where: { key }, create: { key, value: json }, update: { value: json } });
}

export async function setEvent(event: EventInfo) {
  await save("event", event);
  current = { ...current, event };
  settingsEvents.emit("changed");
}

export async function setProximity(proximity: ProximityConfig) {
  await save("proximity", proximity);
  current = { ...current, proximity };
  settingsEvents.emit("changed");
}
