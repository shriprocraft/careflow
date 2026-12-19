import "dotenv/config";
import { createServer } from "node:http";
import { isIP } from "node:net";
import next from "next";
import { WebSocketServer, WebSocket } from "ws";
import { Client } from "pg";
import { configOrigin, cookieName, identify } from "../src/server/auth";
import { db } from "../src/server/db";

const dev = process.argv.includes("--dev");

const port = Number(process.env.PORT || 3000);
const hostname = process.env.BIND_HOST || "127.0.0.1";
if (!dev && !process.env.APP_ORIGIN) throw Error("Set APP_ORIGIN for production.");
const origin = configOrigin();
if (!process.env.DATABASE_URL) throw Error("Set DATABASE_URL.");
if (
  process.env.LOCAL_DEMO === "yes" &&
  (!origin.startsWith("http://127.0.0.1:") || hostname !== "127.0.0.1")
)
  throw Error("Demo must stay on loopback.");
const app = next({ dev, hostname, port, webpack: true });
await app.prepare();
const handle = app.getRequestHandler();
const server = createServer((req, res) => {
  const forwarded = String(req.headers["x-real-ip"] || "");
  req.headers["x-careflow-ip"] =
    process.env.TRUST_PROXY === "yes" && isIP(forwarded)
      ? forwarded
      : req.socket.remoteAddress || "loopback";
  if (req.url === "/healthz") {
    db.$queryRaw`SELECT 1`.then(
      () => res.writeHead(200).end("ok"),
      () => res.writeHead(503).end("unavailable"),
    );
    return;
  }
  void handle(req, res);
});
const live = new WebSocketServer({ noServer: true, maxPayload: 512, perMessageDeflate: false });
const sockets = new Map<WebSocket, { id: string; admin: boolean; token: string; alive: boolean }>();
server.on("upgrade", async (req, socket, head) => {
  if (req.url !== "/live") {
    if (dev && req.url?.startsWith("/_next/")) return;
    socket.destroy();
    return;
  }
  socket.on("error", () => socket.destroy());
  if (req.headers.origin !== origin) {
    socket.destroy();
    return;
  }
  const token = req.headers.cookie
    ?.split(/;\s*/)
    .find((k) => k.startsWith(cookieName() + "="))
    ?.split("=")[1];
  if (!token) {
    socket.destroy();
    return;
  }
  try {
    const a = await identify(db, token);
    live.handleUpgrade(req, socket, head, (ws) => {
      const state = { id: a.id, admin: a.role === "SUPER_ADMIN", token, alive: true };
      sockets.set(ws, state);
      ws.on("close", () => sockets.delete(ws));
      ws.on("error", () => ws.terminate());
      ws.on("message", () => ws.close(1008));
      ws.on("pong", () => {
        state.alive = true;
      });
      ws.send("refresh");
    });
  } catch {
    socket.destroy();
  }
});
const heartbeat = setInterval(() => {
  for (const [ws, user] of sockets) {
    if (!user.alive) {
      ws.terminate();
      continue;
    }
    user.alive = false;
    if (ws.readyState === WebSocket.OPEN) ws.ping();
    identify(db, user.token).catch(() => ws.close(4001));
  }
}, 30000);

let stopping = false;
let listener: Client | undefined;
async function listen() {
  if (stopping) return;
  const pg = (listener = new Client({
    connectionString: process.env.LISTEN_URL || process.env.DATABASE_URL,
    keepAlive: true,
    connectionTimeoutMillis: 5000,
  }));
  let failed = false;
  function retry() {
    if (failed || stopping) return;
    failed = true;
    void pg.end().catch(() => {});
    setTimeout(listen, 3000);
  }
  pg.on("error", retry);
  pg.on("end", retry);
  pg.on("notification", (event) => {
    for (const [ws, user] of sockets)
      if (
        ws.readyState === WebSocket.OPEN &&
        (user.id === event.payload || (user.admin && event.payload === "admins"))
      )
        ws.send("refresh");
  });
  try {
    await pg.connect();
    await pg.query("LISTEN careflow");
    for (const ws of sockets.keys()) if (ws.readyState === WebSocket.OPEN) ws.send("refresh");
  } catch {
    retry();
  }
}
await listen();
server.listen(port, hostname, () => console.log("Careflow ready at " + origin));
async function shutdown() {
  stopping = true;
  clearInterval(heartbeat);
  for (const ws of sockets.keys()) ws.terminate();
  server.close();
  server.closeAllConnections();
  await Promise.allSettled([listener?.end(), db.$disconnect(), app.close()]);
  process.exit(0);
}
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
