import { defaultConfig, type AmbienceConfig } from "./config";
import type { InteriorTheme } from "./map";

export interface AmbienceMix {
  music: number;
  fire: number;
}

/**
 * How loud the background music and the fire crackle are, by where the player is.
 * `theme` is the theme of the building they are in (null outdoors). Muted → silence.
 * The hall keeps the music off so talks are never drowned out.
 */
export function ambienceMix(theme: InteriorTheme | null, muted: boolean, cfg: AmbienceConfig = defaultConfig.ambience): AmbienceMix {
  if (muted) return { music: 0, fire: 0 };
  if (theme === null) return { music: cfg.outdoorsMusic, fire: cfg.outdoorsFire };
  if (theme === "hall") return { music: cfg.hallMusic, fire: cfg.hallFire };
  return { music: cfg.roomMusic, fire: cfg.roomFire };
}
