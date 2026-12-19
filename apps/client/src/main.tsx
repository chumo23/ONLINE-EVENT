import { defaultConfig } from "@ves/shared";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";

const root = createRoot(document.getElementById("root")!);

if (location.pathname.replace(/\/+$/, "") === "/admin") {
  // /admin: the back office (login, map editor, settings). Its own chunk, loaded on demand.
  void import("./admin/AdminApp").then(({ AdminApp }) =>
    root.render(
      <StrictMode>
        <AdminApp />
      </StrictMode>,
    ),
  );
} else {
  void startGame();
}

async function startGame() {
  const [{ App }, { preloadCharacters }, { loadMap }, { loadSettings }, { CharacterDebug }] = await Promise.all([
    import("./App"),
    import("./character/characterAssets"),
    import("./map/mapStore"),
    import("./settings/settingsStore"),
    import("./debug/CharacterDebug"),
  ]);
  preloadCharacters();
  void loadMap(); // fetch the map while the player is on the character creator
  void loadSettings();

  // Dev-only: tweak tunables live from the console (e.g. __config.camera.offset.y = 40).
  if (import.meta.env.DEV) (window as unknown as { __config: unknown }).__config = defaultConfig;

  const debug = import.meta.env.DEV ? new URLSearchParams(location.search).get("debug") : null;
  if (debug === "minigames") {
    // Dev-only preview of the party game panels with pretend players.
    const { MiniGameDebug } = await import("./debug/MiniGameDebug");
    root.render(<StrictMode><MiniGameDebug /></StrictMode>);
    return;
  }
  root.render(<StrictMode>{debug === "characters" ? <CharacterDebug /> : <App />}</StrictMode>);
}
