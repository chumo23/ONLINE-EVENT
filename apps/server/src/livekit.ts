import { ROOM_NAME } from "@ves/shared";
import { AccessToken, TrackSource } from "livekit-server-sdk";

/** One LiveKit room for the whole map, named like the Colyseus room. */
export const LIVEKIT_ROOM = ROOM_NAME;

const apiKey = process.env.LIVEKIT_API_KEY ?? "devkey";
const apiSecret = process.env.LIVEKIT_API_SECRET ?? "secret";
/** Optional public LiveKit URL; without it clients go through their origin's /livekit proxy. */
export const livekitPublicUrl = process.env.LIVEKIT_PUBLIC_URL || undefined;

if (process.env.NODE_ENV === "production" && apiSecret === "secret") {
  console.warn("[livekit] LIVEKIT_API_SECRET is the dev default; set a real one in .env");
}

/**
 * Signs a LiveKit join token. The identity is the player's Colyseus sessionId, so
 * a client can only ever appear in LiveKit as the player it controls.
 */
export function createLiveKitToken(identity: string, name: string): Promise<string> {
  const token = new AccessToken(apiKey, apiSecret, { identity, name, ttl: "6h" });
  token.addGrant({
    room: LIVEKIT_ROOM,
    roomJoin: true,
    canSubscribe: true,
    canPublish: true,
    // Anyone may publish a screen, but other clients only subscribe to the podium speaker's.
    canPublishSources: [TrackSource.MICROPHONE, TrackSource.CAMERA, TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO],
    canPublishData: false,
    canUpdateOwnMetadata: false,
  });
  return token.toJwt();
}
