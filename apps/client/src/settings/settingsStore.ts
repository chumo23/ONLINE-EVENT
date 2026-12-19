import { DEFAULT_EVENT, defaultConfig, type EventInfo, type ProximityConfig, type PublicSettings } from "@ves/shared";
import { create } from "zustand";
import { serverUrl } from "../net/server";

/**
 * Admin-editable settings (event info, distance falloff), from GET /api/settings.
 * Refetched when the server says they changed, so the audio rules pick up new
 * distances immediately (ProximityAV reads `proximity` every frame).
 */
interface SettingsState {
  event: EventInfo;
  proximity: ProximityConfig;
}

export const useSettingsStore = create<SettingsState>()(() => ({
  event: DEFAULT_EVENT,
  proximity: defaultConfig.proximity,
}));

export async function loadSettings() {
  try {
    const res = await fetch(serverUrl("/api/settings"), { cache: "no-cache" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const s = (await res.json()) as PublicSettings;
    useSettingsStore.setState({ event: s.event, proximity: s.proximity });
  } catch (err) {
    console.warn("[settings] using defaults:", err); // the game still works with the built-in values
  }
}

/** "Thu, Dec 24, 7:00 PM" in the viewer's time zone, or "" when not set. */
export function formatEventTime(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}
