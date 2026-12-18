import type { TeleportTarget } from "@ves/shared";

/** Icon for each place (teleport menu and minimap): the interior theme, or the plaza. */
export const PLACE_ICON: Record<TeleportTarget["kind"], string> = {
  plaza: "🎄",
  hall: "🎤",
  cafe: "☕",
  gallery: "🖼️",
  arcade: "🎲",
  shop: "🎁",
};
