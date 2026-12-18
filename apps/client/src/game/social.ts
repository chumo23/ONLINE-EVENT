import {
  EMOTES,
  MessageType,
  defaultConfig,
  type EmojiMessage,
  type EmojiShownMessage,
  type Emoji,
  type EmoteAnimation,
} from "@ves/shared";
import { SELF, overheads } from "../av/overhead";
import { getSessionId, sendToServer } from "../net/roomRef";
import { localPlayer } from "./playerRef";

/**
 * HUD actions and emoji. Actions ride on the normal `anim` field of the move message,
 * so they need no extra traffic; emoji are one tiny rate-limited message each.
 * Both write straight to the scene / DOM, never to React state.
 */

/** Plays an action on our character (others see it through the synced `anim`). */
export function playEmote(anim: EmoteAnimation) {
  const info = EMOTES.find((e) => e.anim === anim);
  if (!info || localPlayer.usingComponent.startsWith("seat:")) return;
  localPlayer.sitting = false;
  localPlayer.emote = { anim, until: Date.now() + info.durationMs };
}

let nextEmojiAt = 0;

/** Asks the server to show an emoji above our head; it echoes it back to everyone. */
export function sendEmoji(emoji: Emoji) {
  const now = Date.now();
  if (now < nextEmojiAt) return;
  nextEmojiAt = now + defaultConfig.movement.emojiCooldownMs;
  const msg: EmojiMessage = { emoji };
  sendToServer(MessageType.emoji, msg);
}

const hideTimers = new Map<string, ReturnType<typeof setTimeout>>();

export function onEmojiShown(msg: EmojiShownMessage) {
  const key = msg.id === getSessionId() ? SELF : msg.id;
  // No nameplate mounted (far away / other space): nothing to show.
  const el = overheads.get(key)?.emoji;
  if (!el) return;
  el.textContent = msg.emoji;
  // Restart the pop animation even when the same emoji is sent twice.
  el.classList.remove("show");
  void el.offsetWidth;
  el.classList.add("show");
  clearTimeout(hideTimers.get(key));
  hideTimers.set(
    key,
    setTimeout(() => {
      el.classList.remove("show");
      hideTimers.delete(key);
    }, defaultConfig.movement.emojiShowMs),
  );
}
