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
import { data } from "./data";

/** Admin settings (event info, distance falloff), cached in memory, stored in the Setting table. */
let current: PublicSettings = { event: DEFAULT_EVENT, proximity: defaultConfig.proximity };

/** Emits "changed" after an admin saves settings (EventRoom tells the players). */
export const settingsEvents = new EventEmitter();

export const getSettings = () => current;

export async function loadSettings() {
  const byKey = await data.settings.get(["event", "proximity"]);
  // Stored values are re-validated, so a bad row never breaks the game; it falls back to defaults.
  const event = sanitizeEventInfo(byKey.get("event")).value ?? DEFAULT_EVENT;
  const proximity = sanitizeProximity(byKey.get("proximity")).value ?? defaultConfig.proximity;
  current = { event, proximity };
}

async function save(key: string, value: EventInfo | ProximityConfig) {
  await data.settings.set(key, value);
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
