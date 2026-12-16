import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const GAME_SERVER = "http://localhost:2567"; // Colyseus
const API_SERVER = "http://localhost:2568"; // Fastify REST
const LIVEKIT_SERVER = process.env.LIVEKIT_PROXY_TARGET ?? "http://localhost:7880"; // LiveKit signaling

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Allow cloudflared quick-tunnel hostnames (https://<random>.trycloudflare.com).
    allowedHosts: [".trycloudflare.com"],
    // Everything goes through this one origin, so a single tunnel is enough:
    proxy: {
      "/api": API_SERVER,
      "/uploads": API_SERVER, // bulletin files uploaded in /admin
      "/colyseus": {
        target: GAME_SERVER,
        ws: true,
        rewrite: (path) => path.replace(/^\/colyseus/, ""),
      },
      // LiveKit signaling (WebSocket + /rtc/validate). Media itself goes over WebRTC (UDP/TCP 7881-7882).
      "/livekit": {
        target: LIVEKIT_SERVER,
        ws: true,
        rewrite: (path) => path.replace(/^\/livekit/, ""),
      },
    },
  },
});
