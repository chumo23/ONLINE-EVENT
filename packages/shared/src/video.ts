/**
 * Which remote camera videos to receive and show when more people are in view than the
 * client should decode at once (performance.maxVisibleVideos). Pure, so it is unit-tested.
 */
export interface VideoCandidate {
  id: string;
  /** Distance to the listener (m). */
  distance: number;
  /** Always shown first (the podium speaker). */
  priority?: boolean;
}

/**
 * A video already shown keeps its place unless a newcomer is closer by more than this (m),
 * so boxes don't flicker when two people are about the same distance away.
 */
export const VIDEO_SWITCH_MARGIN = 1.5;

export function pickVisibleVideos(
  candidates: readonly VideoCandidate[],
  max: number,
  current: ReadonlySet<string> = new Set(),
  margin = VIDEO_SWITCH_MARGIN,
): Set<string> {
  if (max <= 0) return new Set();
  const score = (c: VideoCandidate) => (c.priority ? -Infinity : c.distance - (current.has(c.id) ? margin : 0));
  const sorted = [...candidates].sort((a, b) => score(a) - score(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return new Set(sorted.slice(0, max).map((c) => c.id));
}
