// A stand-in, on this machine, for the live connection two phones pair over (Supabase Realtime). It
// speaks the protocol its documentation describes (version 2.0.0, broadcast with acknowledgements:
// https://supabase.com/docs/guides/realtime/protocol), so the app's own client runs unchanged and
// nothing is sent anywhere. It can do to a phone what a net at the edge of a field does (cut it off,
// keep it cut off, answer late), what a phone does to itself when it sleeps (a connection that looks
// open and is dead), and what the server does (close the channel, lose a message).
//
//   const live = await standIn();
//   const first = await phone(app, live, "first");   // the app, as the first phone opens it: first.url
//   live.offline("first", true); live.dead("first", true); live.close("first"); live.lose = (from, m) => …
//
// Each phone gets the app from an address of its own, so two phones can be two tabs, two browsers or
// two different engines, and never share storage. The only thing changed on the way is the live
// server's address, inside the app's scripts.

import { createHash } from "node:crypto";
import { createServer, request } from "node:http";

const LIVE = "https://uwhgahpsivwkvxmbchmk.supabase.co";
const [TEXT, BINARY, CLOSE, PING, PONG] = [1, 2, 8, 9, 10];
const PUSH = 3, SENT = 4; // the protocol's two binary messages: one phone's to the server, the server's to the others

const listen = (server) => new Promise((r) => server.listen(0, () => r(server.address().port)));

/** One WebSocket frame from the server (never masked, never split). */
function frame(kind, data) {
  const body = Buffer.isBuffer(data) ? data : Buffer.from(data);
  const n = body.length;
  const head = Buffer.alloc(n < 126 ? 2 : n < 65536 ? 4 : 10);
  head[0] = 0x80 | kind;
  if (n < 126) head[1] = n;
  else if (n < 65536) {
    head.writeUInt16BE(n, 2);
    head[1] = 126;
  } else {
    head.writeBigUInt64BE(BigInt(n), 2);
    head[1] = 127;
  }
  return Buffer.concat([head, body]);
}

/** Puts a browser's bytes back together into messages (it masks every frame and may split one). */
function reader(hear) {
  let bytes = Buffer.alloc(0), parts = [], kind = 0;
  return (chunk) => {
    bytes = Buffer.concat([bytes, chunk]);
    while (bytes.length >= 2) {
      let n = bytes[1] & 127, at = 2;
      if (n === 126) at = 4;
      if (n === 127) at = 10;
      if (bytes.length < at + 4) return;
      if (at === 4) n = bytes.readUInt16BE(2);
      if (at === 10) n = Number(bytes.readBigUInt64BE(2));
      if (bytes.length < at + 4 + n) return;
      const [mask, data] = [bytes.subarray(at, at + 4), Buffer.from(bytes.subarray(at + 4, at + 4 + n))];
      const op = bytes[0] & 15, last = bytes[0] & 0x80;
      for (let i = 0; i < n; i++) data[i] ^= mask[i & 3];
      bytes = bytes.subarray(at + 4 + n);
      if (op >= CLOSE) {
        hear(op, data);
        continue;
      }
      if (op) kind = op;
      parts.push(data);
      if (!last) continue;
      hear(kind, Buffer.concat(parts));
      parts = [];
    }
  };
}

export async function standIn() {
  const sockets = new Set(); // { phone, raw, topics: Map(topic → { ref, ack, self }) }
  const cut = new Set(); // phones with no connection at all
  const asleep = new Set(); // phones whose connection looks open and carries nothing
  /** Every message a phone sent, as the app wrote it, and when. */
  const log = [];

  const live = {
    log,
    /** Milliseconds each message takes to the server, and again to the other phone. */
    lag: 0,
    /** Say true for a message to be lost on its way to the others: (from, message, to) => boolean. */
    lose: () => false,
    /** Messages counted as the service counts them: each one sent, and each one delivered. */
    counted: 0,
    offline(name, yes) {
      cut[yes ? "add" : "delete"](name);
      if (yes) for (const s of sockets) if (s.phone === name) s.raw.destroy();
    },
    dead(name, yes) {
      asleep[yes ? "add" : "delete"](name);
      // Awake again: the old connection was dropped somewhere on the way, and nobody told the phone.
      if (!yes) for (const s of sockets) if (s.phone === name) s.gone = true;
    },
    /** The server closes the channel (too many messages, a restart): the app's client doesn't rejoin by itself. */
    close(name) {
      for (const s of sockets)
        if (s.phone === name)
          for (const [topic, m] of s.topics) {
            tell(s, [m.ref, null, topic, "system", { extension: "system", status: "error", message: "Server requested disconnect", channel: topic }]);
            tell(s, [m.ref, m.ref, topic, "phx_close", {}]);
            s.topics.delete(topic);
          }
    },
    connected: (name) => [...sockets].some((s) => s.phone === name && s.topics.size && !s.gone),
    stop: () => new Promise((r) => (sockets.forEach((s) => s.raw.destroy()), server.close(r))),
  };

  const later = (fn) => (live.lag ? setTimeout(fn, live.lag) : fn());
  const awake = (s) => !s.gone && !asleep.has(s.phone) && !s.raw.destroyed;
  const tell = (s, message) => later(() => awake(s) && s.raw.write(frame(TEXT, JSON.stringify(message))));
  const answer = (s, joinRef, ref, topic, status = "ok", response = {}) => tell(s, [joinRef, ref, topic, "phx_reply", { status, response }]);

  /** To every other phone on the topic (and back to the sender, if it asked for that). */
  function deliver(from, topic, event, body) {
    let said = null;
    try {
      said = JSON.parse(body.toString("utf8"));
    } catch {
      /* not the app's */
    }
    log.push({ phone: from?.phone, at: Date.now(), bytes: body.length, t: said?.t, message: said });
    live.counted++;
    for (const s of sockets) {
      const m = s.topics.get(topic);
      if (!m || (s === from && !m.self) || live.lose(from?.phone, said, s.phone)) continue;
      live.counted++;
      const [t, e] = [Buffer.from(topic), Buffer.from(event)];
      const out = Buffer.concat([Buffer.from([SENT, t.length, e.length, 0, 1]), t, e, body]);
      later(() => awake(s) && s.raw.write(frame(BINARY, out)));
    }
  }

  function hear(s, op, data) {
    if (op === CLOSE) return s.raw.end(frame(CLOSE, data.subarray(0, 2)));
    if (op === PING) return s.raw.write(frame(PONG, data));
    if (op === PONG || !awake(s)) return;
    if (op === BINARY) {
      if (data[0] !== PUSH) return;
      const sizes = [...data.subarray(1, 6)];
      let at = 7;
      const [joinRef, ref, topic, event] = sizes.map((n) => data.toString("utf8", at, (at += n)));
      const m = s.topics.get(topic);
      if (!m) return answer(s, joinRef, ref, topic, "error", { reason: "unmatched topic" });
      const body = data.subarray(at);
      if (body.length > 256_000) return m.ack && answer(s, joinRef, ref, topic, "error", { error: "payload_size_exceeded" });
      deliver(s, topic, event, body);
      return m.ack && answer(s, joinRef, ref, topic);
    }
    const [joinRef, ref, topic, event, payload] = JSON.parse(data.toString("utf8"));
    if (event === "heartbeat") return answer(s, null, ref, "phoenix");
    if (event === "phx_join") {
      const { broadcast = {} } = payload.config ?? {};
      s.topics.set(topic, { ref: joinRef, ack: !!broadcast.ack, self: !!broadcast.self });
      return answer(s, joinRef, ref, topic, "ok", { postgres_changes: [] });
    }
    if (event === "phx_leave") {
      s.topics.delete(topic);
      answer(s, joinRef, ref, topic);
      return tell(s, [joinRef, joinRef, topic, "phx_close", {}]);
    }
  }

  const server = createServer((req, res) => {
    const [, name, ...rest] = new URL(req.url, "http://x").pathname.split("/");
    const path = `/${rest.join("/")}`;
    const open = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "content-type": "application/json" };
    if (cut.has(name)) return req.socket.destroy();
    if (req.method === "OPTIONS") return res.writeHead(204, open).end();
    // A message sent over plain HTTP, as the client does when its channel isn't open.
    if (path === "/realtime/v1/api/broadcast") {
      const parts = [];
      return req.on("data", (d) => parts.push(d)).on("end", () => {
        for (const m of JSON.parse(Buffer.concat(parts)).messages) later(() => deliver({ phone: name, overHttp: true }, `realtime:${m.topic}`, m.event, Buffer.from(JSON.stringify(m.payload))));
        res.writeHead(202, open).end();
      });
    }
    // The account's server isn't part of this: signed out, and nothing in it.
    res.writeHead(path.startsWith("/auth/") ? 401 : 200, open).end(path.startsWith("/auth/") ? "{}" : "[]");
  });
  server.on("upgrade", (req, raw) => {
    const [, name, ...rest] = new URL(req.url, "http://x").pathname.split("/");
    if (cut.has(name) || rest.join("/") !== "realtime/v1/websocket") return raw.destroy();
    const accept = createHash("sha1").update(`${req.headers["sec-websocket-key"]}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
    raw.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    raw.setNoDelay(true);
    const s = { phone: name, raw, topics: new Map(), gone: false };
    sockets.add(s);
    const read = reader((op, data) => later(() => hear(s, op, data)));
    raw.on("data", read).on("close", () => sockets.delete(s)).on("error", () => raw.destroy());
  });
  const port = await listen(server);
  live.at = (name) => `http://localhost:${port}/${name}`;
  return live;
}

/** The app, as one phone opens it: everything as the app's own server sends it, with the live server's address changed for the stand-in's. */
export async function phone(app, live, name) {
  const server = createServer((req, res) => {
    const to = new URL(req.url, app);
    const up = request(to, { method: req.method, headers: { ...req.headers, host: to.host, "accept-encoding": "identity" } }, (r) => {
      if (!/javascript|text\/html/.test(r.headers["content-type"] ?? "")) return res.writeHead(r.statusCode, r.headers), r.pipe(res);
      const parts = [];
      r.on("data", (d) => parts.push(d)).on("end", () => {
        const headers = { ...r.headers };
        delete headers["content-length"];
        res.writeHead(r.statusCode, headers).end(Buffer.concat(parts).toString("utf8").replaceAll(LIVE, live.at(name)));
      });
    });
    up.on("error", () => res.writeHead(502).end());
    req.pipe(up);
  });
  return { url: `http://localhost:${await listen(server)}`, stop: () => new Promise((r) => (server.closeAllConnections(), server.close(r))) };
}
