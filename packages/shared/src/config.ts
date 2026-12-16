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

export interface GameConfig {
  ground: GroundConfig;
  performance: PerformanceConfig;
  proximity: ProximityConfig;
  network: NetworkConfig;
  movement: MovementConfig;
  camera: CameraConfig;
}

export const defaultConfig: GameConfig = {
  ground: {
    patchSize: 11,
    grass: 0.18,
    snowColors: ["#f7fafe", "#ebf2fa", "#d9e5f2"],
    grassColors: ["#cfe3bd", "#b6d49e", "#9cc286"],
  },
  performance: {
    instanceMinCount: 3,
    cellSize: 24,
    hideDistance: 80,
    shadowDistance: 40,
    playerHideDistance: 45,
    nameplateDistance: 28,
    maxVisibleVideos: 6,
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
  },
  camera: {
    offset: { x: 0, y: 9, z: 8.5 },
    followSmoothing: 5,
    fov: 45,
  },
};
