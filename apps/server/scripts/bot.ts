/**
 * Test bots: join the event room and walk in circles, sending ~clientSendHz updates.
 * Lets one person check multiplayer sync and interpolation without a second device.
 *
 *   pnpm bot            # 1 bot against http://localhost:2567
 *   pnpm bot 5          # 5 bots
 *   BOT_URL=http://localhost:5173/colyseus pnpm bot   # through the Vite proxy
 */
import "../src/env";
import { Client } from "@colyseus/sdk";
import { signToken } from "../src/admin/auth";
import {
  CHARACTER_VARIANTS,
  HAIR_COLORS,
  MessageType,
  OUTFIT_COLORS,
  ROOM_NAME,
  SKIN_TONES,
  defaultConfig,
  type JoinOptions,
  type MoveMessage,
} from "@ves/shared";

const url = process.env.BOT_URL ?? "http://localhost:2567";
const count = Math.max(1, Math.min(50, Number(process.argv[2] ?? 1)));
const { clientSendHz } = defaultConfig.network;
const { walkSpeed } = defaultConfig.movement;

const pick = <T>(list: readonly T[], i: number) => list[i % list.length]!;

async function runBot(i: number) {
  const options: JoinOptions = {
    username: `Bot ${i + 1}`,
    appearance: {
      body: "regular",
      hair: pick(CHARACTER_VARIANTS, i * 5 + 2),
      outfitStyle: pick(CHARACTER_VARIANTS, i * 3 + 7),
      skin: pick(SKIN_TONES, i).id,
      hairColor: pick(HAIR_COLORS, i + 2).id,
      outfit: pick(OUTFIT_COLORS, i + 1).id,
    },
  };
  const client = new Client(url);
  // Rooms only accept logged-in players; bots sign a dev-only "bot:" token with JWT_SECRET (refused in production).
  client.auth.token = signToken(process.env.JWT_SECRET ?? "", `bot:${i + 1}`, 0);
  const room = await client.joinOrCreate(ROOM_NAME, options);
  console.log(`[bot ${i + 1}] joined as ${room.sessionId}`);

  // Walk a circle around the town square at walking speed.
  const radius = 3 + i * 1.2;
  const centerZ = 7; // south side of the town square, clear of the big tree
  const omega = walkSpeed / radius; // rad/s
  let angle = (i / count) * Math.PI * 2;
  let last = performance.now();
  // Windows timers tick in ~15.6 ms steps, so setInterval(50) really fires every ~62 ms.
  // Poll often and send on a fixed schedule instead, to average exactly clientSendHz.
  const period = 1000 / clientSendHz;
  let nextSend = last;

  const timer = setInterval(() => {
    const now = performance.now();
    if (now < nextSend) return;
    nextSend = Math.max(nextSend + period, now - period);
    angle += omega * ((now - last) / 1000);
    last = now;
    const msg: MoveMessage = {
      x: Math.cos(angle) * radius,
      y: 0,
      z: centerZ + Math.sin(angle) * radius,
      // Facing = direction of travel (tangent); Player uses atan2(dx, dz).
      rotY: Math.atan2(-Math.sin(angle), Math.cos(angle)),
      anim: "walk",
    };
    room.send(MessageType.move, msg);
  }, 5);

  room.onLeave(() => clearInterval(timer));
  return room;
}

const rooms = await Promise.all(Array.from({ length: count }, (_, i) => runBot(i)));
console.log(`${count} bot(s) walking. Ctrl+C to stop.`);

const stop = async () => {
  await Promise.all(rooms.map((r) => r.leave()));
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
