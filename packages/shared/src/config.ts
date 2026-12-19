/**
 * Tunable values shared by client and server.
 * Admin will be able to edit some of these later (stage 7), so keep them here
 * instead of hard-coding them in components.
 */

export interface ProximityConfig {
  /** Within this distance (m): volume 100%, video opacity 100%. */
  fullVolumeDistance: number;
  /** At and beyond this distance (m): volume 0, video opacity 0. Linear falloff in between. */
  silentDistance: number;
  /** Beyond this distance (m): unsubscribe the remote audio/video tracks. */
  unsubscribeDistance: number;
}

export interface MovementConfig {
  /** Walking speed (m/s). */
  walkSpeed: number;
  /** Running speed with Shift (m/s). */
  runSpeed: number;
  /** How fast the character turns to face its movement direction (higher = snappier). */
  turnSmoothing: number;
  /** Minimum time between two teleports of the same player (ms), enforced by the server. */
  teleportCooldownMs: number;
  /** Minimum time between two emoji of the same player (ms), enforced by the server. */
  emojiCooldownMs: number;
  /** How long an emoji bubble stays above the head (ms). */
  emojiShowMs: number;
  /**
   * If a client reports a spot this far (m) from where the server has it (moves too fast,
   * a missed door jump, past the shore), the server snaps the client back to its own position.
   */
  desyncDistance: number;
}

export interface CameraConfig {
  /** Camera position relative to the player (top-down third person). */
  offset: { x: number; y: number; z: number };
  /** How fast the camera catches up (higher = snappier). */
  followSmoothing: number;
  fov: number;
}

export interface NetworkConfig {
  /** How often the client sends its own position to the server (per second). */
  clientSendHz: number;
  /**
   * How often the server broadcasts state patches (per second). Keep it above
   * clientSendHz so every client update goes out in its own patch; otherwise two
   * updates can land in one patch and remote players get fewer, uneven updates.
   */
  serverPatchHz: number;
  /**
   * Remote players are drawn this far in the past (ms) so there are always two
   * snapshots to interpolate between. ~2 update intervals hides network jitter.
   */
  interpolationDelayMs: number;
  /** If updates stop arriving, keep moving along the last velocity for at most this long (ms). */
  maxExtrapolationMs: number;
  /** A jump larger than this (m) between snapshots is a teleport: snap instead of sliding. */
  teleportDistance: number;
  maxPlayersPerRoom: number;
}

export interface QualityConfig {
  /** Device pixel ratio cap. */
  dpr: number;
  shadows: boolean;
  /** Shadow map resolution (px). */
  shadowMapSize: number;
  /** Fraction of snowflakes drawn (0–1). */
  snow: number;
}

export interface PerformanceConfig {
  /**
   * Map models used at least this many times in one space are drawn with GPU instancing
   * (one draw call per mesh part per cell) instead of one object each.
   */
  instanceMinCount: number;
  /** Instanced models are grouped into square cells of this size (m), so each cell can be culled. */
  cellSize: number;
  /** Cells farther than this from the player (m) are hidden (the fog hides them anyway). */
  hideDistance: number;
  /** Cells farther than this (m) stop casting shadows (outside the sun's shadow area). */
  shadowDistance: number;
  /** Remote characters farther than this (m) are not drawn at all. */
  playerHideDistance: number;
  /** Remote players' nameplates (DOM) are only mounted within this distance (m). */
  nameplateDistance: number;
  /** At most this many remote camera videos are received/shown at the same time (closest first). */
  maxVisibleVideos: number;
  /** Podium screen sharing: capture size/frame rate (slides want detail, not motion). */
  screenShare: { width: number; height: number; frameRate: number };
  quality: Record<"high" | "medium" | "low", QualityConfig>;
}

/** Look of the outdoor ground (procedural colours, no textures). */
export interface GroundConfig {
  /** Size (m) of grass / drift patches; bigger = fewer, larger patches. */
  patchSize: number;
  /** 0–1: how much grass peeks through the snow (0 = pure snow). */
  grass: number;
  /** Snow colours, from bright to drift shadow. */
  snowColors: [string, string, string];
  /** Grass colours, light to dark. */
  grassColors: [string, string, string];
}

/**
 * The map is an island: the whole ground square is land, with a beach around it whose
 * coastline wobbles, then sea. Players stop at the water's edge (see island.ts).
 */
/** Lighting for one kind of space (outdoors at dusk, or inside a building). */
export interface LightingConfig {
  /** Sky gradient (outdoors only): zenith, middle band, horizon glow. */
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  /** Background / fog colour; fog fades from `fogNear` to `fogFar` metres. */
  fog: string;
  fogNear: number;
  fogFar: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  /** Directional light (low sun / afterglow); `sunOffset` is relative to the player. */
  sunColor: string;
  sunIntensity: number;
  sunOffset: { x: number; y: number; z: number };
}

export interface AtmosphereConfig {
  outdoors: LightingConfig;
  indoors: LightingConfig;
  /** Chimney smoke: puffs per chimney, seconds per puff, rise height (m). */
  smokePuffs: number;
  smokeSeconds: number;
  smokeRise: number;
}

/** Background music and fire crackle (generated in the browser, see client audio/ambience.ts). */
export interface AmbienceConfig {
  /** Volumes 0-1 for each place. The hall mutes the music so speeches stay clear. */
  outdoorsMusic: number;
  outdoorsFire: number;
  roomMusic: number;
  roomFire: number;
  hallMusic: number;
  hallFire: number;
  /** Seconds to fade between places. */
  fadeSeconds: number;
  /** Music tempo (beats per minute). */
  bpm: number;
}

/** HUD minimap. */
export interface MinimapConfig {
  /** Share of the island's width the small minimap shows (centred on the player), 0–1. */
  viewFraction: number;
}

export interface IslandConfig {
  /** Average beach width beyond the ground square (m). */
  beach: number;
  /** How far the coastline wobbles in and out around `beach` (m). Must stay below `beach`. */
  wobble: number;
  /** Players stop this far (m) before the waterline. */
  wallInset: number;
  /** Beach colours (snowy sand), bright to dark. */
  sandColors: [string, string, string];
  /** Sea floor colour seen through the water. */
  seabedColor: string;
  /** Sea surface colour and opacity (0–1). */
  waterColor: string;
  waterOpacity: number;
  /** Floating ice floes around the island. */
  iceFloes: number;
}

/** Party games in game rooms (`minigames.ts`); all times in seconds. */
export interface MiniGameConfig {
  drawGuess: {
    /** Numbered drawing boxes (and items the host reads out). */
    items: number;
    /** Whole drawing phase. */
    drawSeconds: number;
    /** Time to answer one "What was item No. N?" question. */
    answerSeconds: number;
  };
  twoTruths: {
    prepareSeconds: number;
    voteSeconds: number;
    /** Points for spotting the lie. */
    pointsCorrect: number;
    /** Points to the storyteller per player fooled. */
    pointsPerFooled: number;
  };
  wouldYouRather: {
    /** Time to pick an option. */
    voteSeconds: number;
    /** Questions in a fresh set: light ones first, then deeper ones. */
    funQuestions: number;
    deepQuestions: number;
  };
  /** "Connect the Clues": team mystery game at the Game House tables. */
  connectClues: {
    /** Investigation time the host can pick (minutes). */
    minutesMin: number;
    minutesMax: number;
    minutesDefault: number;
    /** Time to agree on the final answer. */
    concludeSeconds: number;
    /** Players needed at a table to start (the cases are written for 4–6). */
    minPlayers: number;
    /** A seat this close (m) to a game table belongs to that table's team. */
    tableRadius: number;
    points: { suspect: number; motive: number; perKeyEvidence: number; perWrongEvidence: number; perHint: number };
  };
  storyRelay: {
    turnSecondsMin: number;
    turnSecondsMax: number;
    turnSecondsDefault: number;
  };
}

export interface GameConfig {
  minigames: MiniGameConfig;
  ground: GroundConfig;
  island: IslandConfig;
  minimap: MinimapConfig;
  atmosphere: AtmosphereConfig;
  ambience: AmbienceConfig;
  performance: PerformanceConfig;
  proximity: ProximityConfig;
  network: NetworkConfig;
  movement: MovementConfig;
  camera: CameraConfig;
}

export const defaultConfig: GameConfig = {
  minigames: {
    drawGuess: { items: 20, drawSeconds: 60, answerSeconds: 10 },
    twoTruths: { prepareSeconds: 90, voteSeconds: 30, pointsCorrect: 100, pointsPerFooled: 50 },
    storyRelay: { turnSecondsMin: 15, turnSecondsMax: 30, turnSecondsDefault: 25 },
    wouldYouRather: { voteSeconds: 15, funQuestions: 4, deepQuestions: 8 },
    connectClues: {
      minutesMin: 5,
      minutesMax: 10,
      minutesDefault: 8,
      concludeSeconds: 180,
      minPlayers: 2,
      tableRadius: 2.4,
      points: { suspect: 40, motive: 30, perKeyEvidence: 5, perWrongEvidence: 5, perHint: 5 },
    },
  },
  ground: {
    patchSize: 11,
    grass: 0.18,
    snowColors: ["#f7fafe", "#ebf2fa", "#d9e5f2"],
    grassColors: ["#cfe3bd", "#b6d49e", "#9cc286"],
  },
  minimap: { viewFraction: 0.6 },
  ambience: {
    outdoorsMusic: 0.32,
    outdoorsFire: 0,
    roomMusic: 0.16,
    roomFire: 0.1,
    hallMusic: 0,
    hallFire: 0.025,
    fadeSeconds: 1.5,
    bpm: 92,
  },
  atmosphere: {
    // Blue hour: the sun has just set, the sky still glows at the horizon, lamps are on.
    outdoors: {
      skyTop: "#1c2a57",
      skyMid: "#5f5b97",
      skyHorizon: "#f2a37c",
      fog: "#7d7aa8",
      fogNear: 38,
      fogFar: 100,
      hemiSky: "#a7b4f2",
      hemiGround: "#434a78",
      hemiIntensity: 0.98,
      sunColor: "#ffb08a",
      sunIntensity: 0.85,
      sunOffset: { x: -26, y: 16, z: 10 },
    },
    // Inside: warm, like lamplight and a fireplace.
    indoors: {
      skyTop: "#2a1c16",
      skyMid: "#2a1c16",
      skyHorizon: "#2a1c16",
      fog: "#2a1c16",
      fogNear: 200,
      fogFar: 400,
      hemiSky: "#ffe6c4",
      hemiGround: "#7a5643",
      hemiIntensity: 1.25,
      sunColor: "#ffd7a3",
      sunIntensity: 1.2,
      sunOffset: { x: 10, y: 24, z: 14 },
    },
    smokePuffs: 7,
    smokeSeconds: 6,
    smokeRise: 7,
  },
  island: {
    beach: 10,
    wobble: 3.5,
    wallInset: 0.4,
    sandColors: ["#efe6d2", "#e3d5b8", "#d4c29f"],
    seabedColor: "#7fa3b8",
    waterColor: "#4f8fbf",
    waterOpacity: 0.82,
    iceFloes: 48,
  },
  performance: {
    instanceMinCount: 3,
    cellSize: 24,
    hideDistance: 80,
    shadowDistance: 40,
    playerHideDistance: 45,
    nameplateDistance: 28,
    maxVisibleVideos: 6,
    screenShare: { width: 1920, height: 1080, frameRate: 15 },
    quality: {
      high: { dpr: 2, shadows: true, shadowMapSize: 2048, snow: 1 },
      medium: { dpr: 1.25, shadows: true, shadowMapSize: 1024, snow: 0.6 },
      low: { dpr: 0.85, shadows: false, shadowMapSize: 512, snow: 0.3 },
    },
  },
  proximity: {
    fullVolumeDistance: 2,
    silentDistance: 15,
    unsubscribeDistance: 18,
  },
  network: {
    clientSendHz: 20,
    serverPatchHz: 30,
    interpolationDelayMs: 150,
    maxExtrapolationMs: 250,
    teleportDistance: 6,
    maxPlayersPerRoom: 100,
  },
  movement: {
    walkSpeed: 4,
    runSpeed: 8,
    turnSmoothing: 12,
    teleportCooldownMs: 3000,
    emojiCooldownMs: 1200,
    emojiShowMs: 3000,
    desyncDistance: 5,
  },
  camera: {
    offset: { x: 0, y: 9, z: 8.5 },
    followSmoothing: 5,
    fov: 45,
  },
};
