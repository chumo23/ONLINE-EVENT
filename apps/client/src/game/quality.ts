import { defaultConfig } from "@ves/shared";
import { create } from "zustand";

/**
 * Rendering quality, lowered automatically when the frame rate drops (drei
 * PerformanceMonitor in App) and raised again when there is headroom.
 * Only changes a few times per session, so components can subscribe normally.
 */
export type QualityLevel = "high" | "medium" | "low";

export const QUALITY_LEVELS: QualityLevel[] = ["low", "medium", "high"];

/** Phones, tablets and touch-only laptops: start one step lower. */
export const isTouchDevice = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;

const forced = new URLSearchParams(location.search).get("quality") as QualityLevel | null;

export const useQualityStore = create<{ level: QualityLevel; locked: boolean }>()(() => ({
  level: forced && QUALITY_LEVELS.includes(forced) ? forced : isTouchDevice ? "medium" : "high",
  locked: !!forced && QUALITY_LEVELS.includes(forced),
}));

export function stepQuality(dir: 1 | -1) {
  const s = useQualityStore.getState();
  if (s.locked) return;
  const i = QUALITY_LEVELS.indexOf(s.level) + dir;
  const next = QUALITY_LEVELS[Math.max(0, Math.min(QUALITY_LEVELS.length - 1, i))]!;
  if (next !== s.level) useQualityStore.setState({ level: next });
}

/** Per-level settings (values from the shared config). */
export const qualitySettings = (level: QualityLevel) => defaultConfig.performance.quality[level];
