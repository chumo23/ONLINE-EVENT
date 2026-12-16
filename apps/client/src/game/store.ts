import {
  defaultAppearance,
  normalizeUsername,
  sanitizeAppearance,
  validateUsername,
  type Appearance,
} from "@ves/shared";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export type GamePhase = "create" | "play";

interface Profile {
  username: string;
  appearance: Appearance;
}

interface GameState extends Profile {
  phase: GamePhase;
  /** Saves the profile (persisted to localStorage) and enters the world. */
  enterWorld: (profile: Profile) => void;
  /** Back to the character creator (keeps the saved profile as the starting point). */
  openCreator: () => void;
}

export const PROFILE_STORAGE_KEY = "ves.profile";

export const useGameStore = create<GameState>()(
  persist(
    (set) => ({
      phase: "create",
      username: "",
      appearance: defaultAppearance,
      enterWorld: ({ username, appearance }) =>
        set({
          username: normalizeUsername(username),
          appearance: sanitizeAppearance(appearance),
          phase: "play",
        }),
      openCreator: () => set({ phase: "create" }),
    }),
    {
      name: PROFILE_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      // Only the profile is saved; every visit starts on the creator, pre-filled.
      partialize: (s) => ({ username: s.username, appearance: s.appearance }),
      // localStorage is user-editable: never trust it.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<Profile>;
        const username = typeof p.username === "string" ? normalizeUsername(p.username) : "";
        return {
          ...current,
          username: validateUsername(username) === null ? username : "",
          appearance: sanitizeAppearance(p.appearance),
        };
      },
    },
  ),
);
