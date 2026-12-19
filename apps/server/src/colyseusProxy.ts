import { createServer, request, type IncomingMessage, type RequestListener, type Server, type ServerResponse } from "node:http";
import { connect } from "node:net";
import type { Duplex } from "node:stream";

/**
 * Makes the API port also answer /colyseus/* (matchmaking over HTTP and the room WebSocket) by
 * passing it to the Colyseus port on this machine, with the /colyseus prefix removed. That is
 * what the Vite proxy does locally; doing it here too means a host with one public port
 * (Railway, Render, ...) can run the whole server, and the browser reaches it at
 * https://<server>/colyseus.
 */
const PREFIX = "/colyseus";

const isColyseus = (url: string | undefined) => !!url && (url === PREFIX || url.startsWith(`${PREFIX}/`) || url.startsWith(`${PREFIX}?`));
const strip = (url: string) => url.slice(PREFIX.length) || "/";

function proxyHttp(gamePort: number, req: IncomingMessage, res: ServerResponse) {
  const upstream = request({ host: "127.0.0.1", port: gamePort, method: req.method, path: strip(req.url!), headers: req.headers }, (r) => {
    res.writeHead(r.statusCode ?? 502, r.headers);
    r.pipe(res);
  });
  upstream.on("error", () => {
    if (!res.headersSent) res.writeHead(502, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "game server unavailable" }));
  });
  req.pipe(upstream);
}

function proxyUpgrade(gamePort: number, req: IncomingMessage, socket: Duplex, head: Buffer) {
  const upstream = connect(gamePort, "127.0.0.1", () => {
    let raw = `${req.method} ${strip(req.url!)} HTTP/${req.httpVersion}\r\n`;
    for (let i = 0; i < req.rawHeaders.length; i += 2) raw += `${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}\r\n`;
    upstream.write(`${raw}\r\n`);
    if (head.length) upstream.write(head);
    socket.pipe(upstream).pipe(socket);
  });
  const close = () => {
    socket.destroy();
    upstream.destroy();
  };
  upstream.on("error", close);
  socket.on("error", close);
  upstream.on("close", () => socket.destroy());
  socket.on("close", () => upstream.destroy());
}

/** Fastify `serverFactory`: /colyseus goes to the game port, everything else to Fastify. */
export const colyseusAwareServer =
  (gamePort: number) =>
  (handler: RequestListener): Server => {
    const server = createServer((req, res) => (isColyseus(req.url) ? proxyHttp(gamePort, req, res) : handler(req, res)));
    server.on("upgrade", (req: IncomingMessage, socket: Duplex, head: Buffer) => {
      if (isColyseus(req.url)) proxyUpgrade(gamePort, req, socket, head);
      else socket.destroy();
    });
    return server;
  };
