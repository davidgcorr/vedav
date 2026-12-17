import {
  allowed,
  bearer,
  cors,
  hash,
  json,
  protocolSecret,
  readBytes,
} from "../shared/http.mjs";
const TTL = 24 * 60 * 60 * 1000;
const CHUNK = 64 * 1024;
const MAX_ROOM_BYTES = 32 * 1024 * 1024;
const send = (socket, event, ...args) => {
  try {
    socket.send(JSON.stringify({ event, args }));
  } catch {
    /* disconnected peer */
  }
};

export class CollaborationRoom {
  constructor(ctx) {
    this.ctx = ctx;
    ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair("ping", "pong"),
    );
  }
  async fetch(request) {
    const path = new URL(request.url).pathname;
    const upgrade =
      request.headers.get("Upgrade")?.toLowerCase() === "websocket";
    const secret = upgrade ? protocolSecret(request) : bearer(request);
    if (!secret || !/^[a-f0-9]{64}$/.test(secret)) {
      return json({ error: "Room authorization required" }, 401);
    }
    let auth = await this.ctx.storage.get("auth");
    if (auth && auth.expires < Date.now()) {
      await this.alarm();
      auth = null;
    }
    const digest = await hash(secret);
    if (!auth && (upgrade || request.method === "PUT")) {
      auth = { digest, expires: Date.now() + TTL };
      await this.ctx.storage.put("auth", auth);
      await this.ctx.storage.setAlarm(auth.expires);
    }
    if (!auth) {
      return json({ error: "Room not found" }, 404);
    }
    if (auth.digest !== digest) {
      return json({ error: "Unknown room or incorrect room capability" }, 403);
    }
    if (
      (upgrade || request.method === "PUT") &&
      auth.expires - Date.now() < TTL / 2
    ) {
      auth.expires = Date.now() + TTL;
      await this.ctx.storage.put("auth", auth);
      await this.ctx.storage.setAlarm(auth.expires);
    }
    if (upgrade && path === "/socket") {
      if (this.ctx.getWebSockets().length >= 24) {
        return json({ error: "Room is full" }, 429);
      }
      const pair = new WebSocketPair();
      const id = crypto.randomUUID();
      pair[1].serializeAttachment({ id, joined: false, following: null });
      this.ctx.acceptWebSocket(pair[1]);
      send(pair[1], "init-room", id);
      return new Response(null, {
        status: 101,
        webSocket: pair[0],
        headers: { "Sec-WebSocket-Protocol": "vedav-collab" },
      });
    }
    const key =
      path === "/scene"
        ? "scene"
        : /^\/files\/[a-zA-Z0-9_-]{1,128}$/.test(path)
        ? path.slice(1)
        : null;
    if (!key) {
      return json({ error: "Not found" }, 404);
    }
    if (request.method === "GET") {
      const meta = await this.ctx.storage.get(`meta:${key}`);
      if (!meta) {
        return json({ error: "Not found" }, 404);
      }
      const chunks = await this.ctx.storage.get(
        Array.from({ length: meta.count }, (_, i) => `${key}:${i}`),
      );
      const bytes = new Uint8Array(meta.size);
      for (let i = 0; i < meta.count; i++) {
        bytes.set(new Uint8Array(chunks.get(`${key}:${i}`)), i * CHUNK);
      }
      return new Response(bytes, {
        headers: {
          "content-type": "application/octet-stream",
          "cache-control": "no-store",
          etag: String(meta.revision ?? 0),
        },
      });
    }
    if (request.method === "PUT") {
      let bytes;
      try {
        bytes = await readBytes(
          request,
          key === "scene" ? 2 * 1024 * 1024 : 5 * 1024 * 1024,
        );
      } catch {
        return json({ error: "Encrypted object too large" }, 413);
      }
      const count = Math.ceil(bytes.byteLength / CHUNK);
      const result = await this.ctx.storage.transaction(async (txn) => {
        const previous = await txn.get(`meta:${key}`);
        if (
          key === "scene" &&
          request.headers.get("If-Match") !== String(previous?.revision ?? 0)
        ) {
          return "conflict";
        }
        const total = (await txn.get("total")) ?? 0;
        const size = total - (previous?.size ?? 0) + bytes.byteLength;
        if (size > MAX_ROOM_BYTES) {
          return false;
        }
        const entries = {};
        for (let i = 0; i < count; i++) {
          entries[`${key}:${i}`] = bytes.slice(i * CHUNK, (i + 1) * CHUNK);
        }
        entries[`meta:${key}`] = {
          size: bytes.byteLength,
          count,
          revision: (previous?.revision ?? 0) + 1,
        };
        entries.total = size;
        await txn.put(entries);
        for (let i = count; i < (previous?.count ?? 0); i++) {
          await txn.delete(`${key}:${i}`);
        }
        return true;
      });
      return result === "conflict"
        ? json({ error: "Scene changed" }, 409)
        : result
        ? json({ saved: true })
        : json({ error: "Room storage limit reached" }, 413);
    }
    return json({ error: "Method not allowed" }, 405);
  }
  peers() {
    return this.ctx
      .getWebSockets()
      .filter((s) => s.deserializeAttachment()?.joined);
  }
  membership() {
    const peers = this.peers();
    const ids = peers.map((s) => s.deserializeAttachment().id);
    for (const peer of peers) {
      send(peer, "room-user-change", ids);
      const id = peer.deserializeAttachment().id;
      send(
        peer,
        "user-follow-room-change",
        peers
          .filter((s) => s.deserializeAttachment().following === id)
          .map((s) => s.deserializeAttachment().id),
      );
    }
  }
  webSocketMessage(socket, message) {
    if (typeof message !== "string" || message.length > 3 * 1024 * 1024) {
      socket.close(1009, "Message too large");
      return;
    }
    let packet;
    try {
      packet = JSON.parse(message);
    } catch {
      return;
    }
    const data = socket.deserializeAttachment();
    if (!data || !Array.isArray(packet.args)) {
      return;
    }
    if (packet.event === "join-room" && !data.joined) {
      const peers = this.peers();
      socket.serializeAttachment({ ...data, joined: true });
      if (!peers.length) {
        send(socket, "first-in-room");
      }
      for (const peer of peers) {
        send(peer, "new-user", data.id);
      }
      this.membership();
    } else if (
      data.joined &&
      ["server-broadcast", "server-volatile-broadcast"].includes(packet.event)
    ) {
      const [target, encrypted, iv] = packet.args;
      for (const peer of this.peers()) {
        if (peer === socket) {
          continue;
        }
        if (
          typeof target === "string" &&
          target.startsWith("follow@") &&
          peer.deserializeAttachment().following !== data.id
        ) {
          continue;
        }
        send(peer, "client-broadcast", encrypted, iv);
      }
    } else if (data.joined && packet.event === "user-follow") {
      const change = packet.args[0];
      const target = change?.userToFollow?.socketId;
      socket.serializeAttachment({
        ...data,
        following:
          change?.action === "FOLLOW" &&
          this.peers().some((s) => s.deserializeAttachment().id === target)
            ? target
            : null,
      });
      this.membership();
    }
  }
  webSocketClose(socket, code) {
    socket.serializeAttachment({
      ...socket.deserializeAttachment(),
      joined: false,
    });
    try {
      socket.close(code === 1000 ? 1000 : 1001);
    } catch {
      /* already closed */
    }
    this.membership();
  }
  webSocketError(socket) {
    socket.serializeAttachment({
      ...socket.deserializeAttachment(),
      joined: false,
    });
    try {
      socket.close(1011, "Connection error");
    } catch {
      /* already closed */
    }
    this.membership();
  }
  async alarm() {
    for (const peer of this.ctx.getWebSockets()) {
      try {
        peer.close(1000, "Room expired");
      } catch {
        /* disconnected */
      }
    }
    await this.ctx.storage.deleteAll();
  }
}
export default {
  async fetch(request, env) {
    if (!allowed(request, env)) {
      return json({ error: "Origin not allowed" }, 403);
    }
    if (request.method === "OPTIONS") {
      return cors(new Response(null, { status: 204 }), request);
    }
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      return cors(json({ service: "vedav-collab", status: "ok" }), request);
    }
    const match = url.pathname.match(
      /^\/rooms\/([a-f0-9]{20})\/(socket|scene|files\/[a-zA-Z0-9_-]{1,128})$/,
    );
    if (!match) {
      return cors(json({ error: "Not found" }, 404), request);
    }
    const stub = env.ROOMS.get(env.ROOMS.idFromName(match[1]));
    url.pathname = `/${match[2]}`;
    return cors(await stub.fetch(new Request(url, request)), request);
  },
};
