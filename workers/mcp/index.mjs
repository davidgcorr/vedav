import {
  allowed,
  bearer,
  cors,
  hash,
  json,
  protocolSecret,
  readBytes,
} from "../shared/http.mjs";
import { tools, validateArguments } from "./tools.mjs";
import {
  capabilities,
  guide,
  instructions,
  manifest,
  serverInfo,
  supportedVersions,
} from "./documentation.mjs";
const documentationResource = {
  uri: "vedav://docs/mcp",
  name: "VeDav MCP guide",
  description: "Setup, every tool schema, examples, limits and privacy.",
  mimeType: "text/markdown",
};
const discovery = () => ({
  resultType: "complete",
  supportedVersions,
  capabilities,
  _meta: { "io.modelcontextprotocol/serverInfo": serverInfo },
  instructions,
  ttlMs: 300000,
  cacheScope: "public",
});
const TTL = 12 * 60 * 60 * 1000;
const rpcError = (id, code, message, status = 200) =>
  json({ jsonrpc: "2.0", id: id ?? null, error: { code, message } }, status);
export class McpConnection {
  constructor(ctx) {
    this.ctx = ctx;
    this.pending = new Map();
    ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair("ping", "pong"),
    );
  }
  async fetch(request) {
    const path = new URL(request.url).pathname;
    let pair = await this.ctx.storage.get("pair");
    if (path === "/pair" && request.method === "POST") {
      if (pair && pair.expires > Date.now()) {
        return json({ error: "Connection already exists" }, 409);
      }
      let body;
      try {
        body = JSON.parse(
          new TextDecoder().decode(await readBytes(request, 1024)),
        );
      } catch {
        return json({ error: "Invalid pairing request" }, 400);
      }
      if (!/^[a-f0-9]{64}$/.test(body.bridgeSecret ?? "")) {
        return json({ error: "Invalid bridge capability" }, 400);
      }
      pair = {
        bridgeHash: await hash(body.bridgeSecret),
        expires: Date.now() + TTL,
      };
      await this.ctx.storage.put("pair", pair);
      await this.ctx.storage.setAlarm(pair.expires);
      return json({ expiresAt: pair.expires }, 201);
    }
    if (!pair || pair.expires <= Date.now()) {
      return json({ error: "Connection expired. Reconnect in VeDav." }, 401);
    }
    if (
      path === "/bridge" &&
      request.headers.get("Upgrade")?.toLowerCase() === "websocket"
    ) {
      const secret = protocolSecret(request);
      if (!secret || (await hash(secret)) !== pair.bridgeHash) {
        return json({ error: "Invalid browser capability" }, 401);
      }
      for (const previous of this.ctx.getWebSockets()) {
        previous.close(1000, "Browser replaced");
      }
      const sockets = new WebSocketPair();
      this.ctx.acceptWebSocket(sockets[1]);
      sockets[1].serializeAttachment({ role: "browser" });
      sockets[1].send(
        JSON.stringify({ type: "ready", expiresAt: pair.expires }),
      );
      return new Response(null, {
        status: 101,
        webSocket: sockets[0],
        headers: { "Sec-WebSocket-Protocol": "vedav-mcp" },
      });
    }
    if (path === "/disconnect" && request.method === "DELETE") {
      await this.alarm();
      return json({ disconnected: true });
    }
    if (path !== "/mcp") {
      return json({ error: "Not found" }, 404);
    }
    if (request.method !== "POST") {
      return new Response(null, { status: 405, headers: { Allow: "POST" } });
    }
    let message;
    try {
      message = JSON.parse(
        new TextDecoder().decode(await readBytes(request, 1024 * 1024)),
      );
    } catch {
      return rpcError(null, -32700, "Invalid JSON-RPC request", 400);
    }
    if (
      !message ||
      message.jsonrpc !== "2.0" ||
      typeof message.method !== "string" ||
      Array.isArray(message)
    ) {
      return rpcError(message?.id, -32600, "Invalid JSON-RPC request", 400);
    }
    const id = message.id;
    if (id === undefined) {
      return new Response(null, { status: 202 });
    }
    let result;
    switch (message.method) {
      case "server/discover":
        result = discovery();
        break;
      case "resources/list":
        result = { resources: [documentationResource] };
        break;
      case "resources/read":
        if (message.params?.uri !== documentationResource.uri)
          return rpcError(id, -32602, "Unknown resource");
        result = {
          contents: [
            {
              uri: documentationResource.uri,
              mimeType: "text/markdown",
              text: guide(),
            },
          ],
        };
        break;
      case "initialize":
        result = {
          protocolVersion: supportedVersions.includes(
            message.params?.protocolVersion,
          )
            ? message.params.protocolVersion
            : "2025-11-25",
          capabilities,
          serverInfo,
          instructions,
        };
        break;
      case "ping":
        result = {};
        break;
      case "tools/list":
        result = { tools };
        break;
      case "tools/call": {
        const name = message.params?.name;
        if (!tools.some((tool) => tool.name === name)) {
          return rpcError(id, -32602, "Unknown tool");
        }
        const args = message.params.arguments ?? {};
        if (!args || typeof args !== "object" || Array.isArray(args)) {
          return rpcError(id, -32602, "Arguments must be an object");
        }
        try {
          validateArguments(name, args);
        } catch (error) {
          return rpcError(id, -32602, error.message);
        }
        const browser = this.ctx
          .getWebSockets()
          .find((socket) => socket.readyState === 1);
        if (!browser) {
          result = {
            isError: true,
            content: [
              {
                type: "text",
                text: "Open the connected VeDav drawing and reconnect MCP.",
              },
            ],
          };
          break;
        }
        if (this.pending.size >= 8) {
          return rpcError(id, -32000, "Too many concurrent operations");
        }
        const commandId = crypto.randomUUID();
        const reply = await new Promise((resolve) => {
          const timer = setTimeout(() => {
            this.pending.delete(commandId);
            resolve({
              error: "The drawing did not respond. Keep its browser tab open.",
            });
          }, 15000);
          this.pending.set(commandId, (value) => {
            clearTimeout(timer);
            resolve(value);
          });
          try {
            browser.send(
              JSON.stringify({
                type: "command",
                id: commandId,
                name,
                arguments: args,
              }),
            );
          } catch {
            this.pending.get(commandId)({ error: "Drawing disconnected" });
            this.pending.delete(commandId);
          }
        });
        result = {
          ...(reply.error
            ? { isError: true }
            : reply.result &&
              typeof reply.result === "object" &&
              !Array.isArray(reply.result)
            ? { structuredContent: reply.result }
            : {}),
          content: [
            { type: "text", text: reply.error ?? JSON.stringify(reply.result) },
          ],
        };
        break;
      }
      default:
        return rpcError(id, -32601, "Method not found");
    }
    return json({ jsonrpc: "2.0", id, result });
  }
  webSocketMessage(socket, message) {
    if (typeof message !== "string" || message.length > 4 * 1024 * 1024) {
      socket.close(1009, "Response too large");
      return;
    }
    try {
      const reply = JSON.parse(message);
      const resolve = this.pending.get(reply.id);
      if (resolve) {
        this.pending.delete(reply.id);
        resolve(reply);
      }
    } catch {
      /* ignore malformed replies */
    }
  }
  webSocketClose(socket, code) {
    try {
      socket.close(code === 1000 ? 1000 : 1001);
    } catch {
      /* closed */
    }
    this.failPending();
  }
  webSocketError(socket) {
    try {
      socket.close(1011);
    } catch {
      /* closed */
    }
    this.failPending();
  }
  failPending() {
    for (const resolve of this.pending.values()) {
      resolve({ error: "Drawing disconnected" });
    }
    this.pending.clear();
  }
  async alarm() {
    for (const socket of this.ctx.getWebSockets()) {
      socket.close(1000, "Connection expired or revoked");
    }
    this.failPending();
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
      return cors(json({ service: "vedav-mcp", status: "ok" }), request);
    }
    if (
      ["/", "/.well-known/mcp.json", "/mcp-tools.json", "/llms.txt"].includes(
        url.pathname,
      ) &&
      request.method === "GET"
    ) {
      const response =
        url.pathname === "/llms.txt"
          ? new Response(guide(), {
              headers: {
                "Content-Type": "text/plain; charset=utf-8",
                "Cache-Control": "public, max-age=300",
              },
            })
          : json(
              url.pathname === "/mcp-tools.json" ? { tools } : manifest,
              200,
              { "Cache-Control": "public, max-age=300" },
            );
      return cors(response, request);
    }
    const bridge = url.pathname.match(/^\/bridge\/([a-f0-9]{64})$/);
    const token = bearer(request);
    if (!bridge && !token) {
      // Discovery reveals only server metadata, never a drawing or its token.
      if (url.pathname === "/mcp" && request.method === "POST") {
        try {
          const message = JSON.parse(
            new TextDecoder().decode(await readBytes(request, 1024 * 1024)),
          );
          if (
            message?.jsonrpc === "2.0" &&
            message.method === "server/discover" &&
            (typeof message.id === "string" || typeof message.id === "number")
          ) {
            return cors(
              json({ jsonrpc: "2.0", id: message.id, result: discovery() }),
              request,
            );
          }
        } catch {
          /* Other requests still require authentication. */
        }
      }
      return cors(
        json(
          { error: "Connect a drawing in VeDav and provide its Bearer token." },
          401,
          {
            "WWW-Authenticate": 'Bearer realm="VeDav drawing"',
            Link: '<https://vedav.davidgc.com/mcp.html>; rel="help", <https://vedav.davidgc.com/.well-known/mcp.json>; rel="service-desc"',
          },
        ),
        request,
      );
    }
    if (!["/pair", "/mcp", "/disconnect"].includes(url.pathname) && !bridge) {
      return cors(json({ error: "Not found" }, 404), request);
    }
    const id = bridge ? bridge[1] : await hash(token);
    const stub = env.CONNECTIONS.get(env.CONNECTIONS.idFromName(id));
    if (bridge) {
      url.pathname = "/bridge";
    }
    return cors(await stub.fetch(new Request(url, request)), request);
  },
};
