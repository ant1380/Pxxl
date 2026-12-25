const http = require("http");
const { WebSocket, WebSocketServer } = require("ws");

const server = http.createServer((req, res) => {
  if (!req.url.startsWith("/check/")) return res.end("ok");
  const [host, port] = req.url.slice(7).split(":");
  const s = require("tls").connect({ host, port: +port, servername: host });
  s.setTimeout(8000, () => s.destroy(new Error("timeout")));
  s.on("secureConnect", () => { res.end("outbound OK"); s.destroy(); });
  s.on("error", (e) => res.end("outbound FAIL: " + e.message));
});
server.on("upgrade", (req) => console.log("ws in:", req.url));
const wss = new WebSocketServer({ server });
wss.on("connection", (ws, req) => {
  const [, first, ...rest] = req.url.split("/");
  const target = decodeURIComponent(first || "");
  if (!/^[a-z0-9.-]+:\d+$/i.test(target) ||
      /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.)/i.test(target))
    return ws.close();

  const up = new WebSocket(`wss://${target}/${rest.join("/")}`);
  const queue = [];
  ws.on("message", (d, b) =>
    up.readyState === 1 ? up.send(d, { binary: b }) : queue.push([d, b]));
  up.on("open", () => queue.splice(0).forEach(([d, b]) => up.send(d, { binary: b })));
  up.on("message", (d, b) => ws.send(d, { binary: b }));
  up.on("error", (e) => console.log("upstream:", target, e.message));

  const timer = setInterval(() => {
    if (ws.readyState === 1) ws.ping();
    if (up.readyState === 1) up.ping();
  }, 25000);
  const end = () => { clearInterval(timer); ws.terminate(); up.terminate(); };
  ws.on("close", end); up.on("close", end);
  ws.on("error", end); up.on("error", end);
});

server.listen(process.env.PORT || 3000, "0.0.0.0");
