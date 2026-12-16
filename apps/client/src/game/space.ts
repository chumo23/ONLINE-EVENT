import { createContext, useContext } from "react";
import { create } from "zustand";

/**
 * The space the local player is in ("" = outdoors, else a building id). Updated only when
 * it changes, so components can subscribe cheaply. Used to hide DOM labels (drei <Html>
 * ignores the 3D group's `visible`) and remote players that are in another space.
 */
export const useSpaceStore = create<{ space: string }>()(() => ({ space: "" }));

export function syncSpace(buildingId: string) {
  if (useSpaceStore.getState().space !== buildingId) useSpaceStore.setState({ space: buildingId });
}

/** Which space a subtree of the map belongs to (set by MapView). */
export const SpaceContext = createContext("");

/** true when the local player is in the space this component belongs to. */
export function useInSpace() {
  const mine = useContext(SpaceContext);
  return useSpaceStore((s) => s.space === mine);
}
