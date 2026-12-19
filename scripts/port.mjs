// Helpers for run.bat (batch files can't easily do this themselves).
//   node scripts/port.mjs check 4173          exit 0 if something listens on localhost:4173 (IPv4 or IPv6), else 1
//   node scripts/port.mjs wait 5432 30        wait up to 30 s for the port; exit 0 when it opens, 1 on timeout
//   node scripts/port.mjs open 4173 http://localhost:4173 300
//                                             wait up to 300 s for the port, then open the URL in the browser
import { exec } from "node:child_process";
import net from "node:net";

const [mode, portArg, ...rest] = process.argv.slice(2);
const port = Number(portArg);

const listens = (host) =>
  new Promise((resolve) => {
    const s = net.connect(port, host);
    s.once("connect", () => (s.destroy(), resolve(true)));
    s.once("error", () => resolve(false));
  });
// "localhost" can be IPv4 or IPv6 (vite preview listens on ::1 only), so try both.
const isOpen = async () => (await listens("127.0.0.1")) || (await listens("::1"));

async function waitFor(seconds) {
  const until = Date.now() + seconds * 1000;
  while (Date.now() < until) {
    if (await isOpen()) return true;
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

if (!port) {
  console.error("usage: node scripts/port.mjs check|wait|open <port> ...");
  process.exit(2);
}

if (mode === "check") process.exit((await isOpen()) ? 0 : 1);
if (mode === "wait") process.exit((await waitFor(Number(rest[0] ?? 30))) ? 0 : 1);
if (mode === "open") {
  const [url, seconds] = rest;
  if (await waitFor(Number(seconds ?? 300))) {
    const cmd = process.platform === "win32" ? `start "" "${url}"` : process.platform === "darwin" ? `open "${url}"` : `xdg-open "${url}"`;
    exec(cmd);
  }
  process.exit(0);
}
console.error(`unknown mode: ${mode}`);
process.exit(2);
