import { Html } from "@react-three/drei";
import type { ComponentProps } from "react";
import { useInSpace } from "../game/space";

/** drei <Html> that is only mounted while the player is in the same space (outdoors / a building). */
export function SpaceHtml(props: ComponentProps<typeof Html>) {
  return useInSpace() ? <Html {...props} /> : null;
}
