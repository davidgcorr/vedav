import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
const collab = process.env.COLLAB_TEST_URL ?? "http://127.0.0.1:8787";
const mcp = process.env.MCP_TEST_URL ?? "http://127.0.0.1:8788";
const secret = () => randomBytes(32).toString("hex");
const sha = (value) => createHash("sha256").update(value).digest("hex");
class Client {
  constructor(url, protocols) {
    this.ws = new WebSocket(url.replace(/^http/, "ws"), protocols);
    this.packets = [];
    this.waiters = [];
    this.ws.addEventListener("message", (event) => {
      const packet = JSON.parse(event.data);
      this.packets.push(packet);
      for (const waiter of [...this.waiters]) {
        waiter();
      }
    });
  }
  wait(predicate) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((fn) => fn !== check);
        reject(new Error("WebSocket response timed out"));
      }, 5000);
      const check = () => {
        const index = this.packets.findIndex(predicate);
        if (index >= 0) {
          const packet = this.packets.splice(index, 1)[0];
          clearTimeout(timer);
          this.waiters = this.waiters.filter((fn) => fn !== check);
          resolve(packet);
        }
      };
      this.waiters.push(check);
      check();
    });
  }
  event(name) {
    return this.wait((p) => p.event === name);
  }
  send(event, ...args) {
    this.ws.send(JSON.stringify({ event, args }));
  }
  close() {
    this.ws.close();
  }
}

test("collaboration: capability isolation, native sockets, binary storage and scene concurrency", async () => {
  assert.equal((await fetch(`${collab}/health`)).status, 200);
  assert.equal(
    (
      await fetch(`${collab}/health`, {
        headers: { Origin: "https://untrusted.invalid" },
      })
    ).status,
    403,
  );
  const room = randomBytes(10).toString("hex"),
    capability = secret();
  const headers = { Authorization: `Bearer ${capability}` };
  const a = new Client(`${collab}/rooms/${room}/socket`, [
    "vedav-collab",
    capability,
  ]);
  const b = new Client(`${collab}/rooms/${room}/socket`, [
    "vedav-collab",
    capability,
  ]);
  try {
    const first = await a.event("init-room");
    a.send("join-room", room);
    await a.event("first-in-room");
    await b.event("init-room");
    b.send("join-room", room);
    await a.event("new-user");
    const membership = await b.wait(
      (p) => p.event === "room-user-change" && p.args[0].length === 2,
    );
    assert.ok(membership.args[0].includes(first.args[0]));
    const ciphertext = { $binary: randomBytes(128).toString("base64") },
      iv = { $binary: randomBytes(12).toString("base64") };
    a.send("server-broadcast", room, ciphertext, iv);
    assert.deepEqual((await b.event("client-broadcast")).args, [
      ciphertext,
      iv,
    ]);
    assert.equal(
      (
        await fetch(`${collab}/rooms/${room}/scene`, {
          headers: { Authorization: `Bearer ${secret()}` },
        })
      ).status,
      403,
    );
    const payload = randomBytes(300000);
    const put = await fetch(`${collab}/rooms/${room}/scene`, {
      method: "PUT",
      headers: { ...headers, "If-Match": "0" },
      body: payload,
    });
    assert.equal(put.status, 200);
    const saved = await fetch(`${collab}/rooms/${room}/scene`, { headers });
    assert.equal(saved.headers.get("ETag"), "1");
    assert.deepEqual(Buffer.from(await saved.arrayBuffer()), payload);
    assert.equal(
      (
        await fetch(`${collab}/rooms/${room}/scene`, {
          method: "PUT",
          headers: { ...headers, "If-Match": "0" },
          body: payload,
        })
      ).status,
      409,
    );
    const file = randomBytes(200000);
    assert.equal(
      (
        await fetch(`${collab}/rooms/${room}/files/test-image`, {
          method: "PUT",
          headers,
          body: file,
        })
      ).status,
      200,
    );
    assert.deepEqual(
      Buffer.from(
        await (
          await fetch(`${collab}/rooms/${room}/files/test-image`, { headers })
        ).arrayBuffer(),
      ),
      file,
    );
    const c = new Client(
      `${collab}/rooms/${randomBytes(10).toString("hex")}/socket`,
      ["vedav-collab", secret()],
    );
    try {
      await c.event("init-room");
      c.send("join-room", "another");
      await c.event("first-in-room");
      assert.equal(
        c.packets.some((p) => p.event === "client-broadcast"),
        false,
      );
    } finally {
      c.close();
    }
  } finally {
    a.close();
    b.close();
  }
});

test("MCP: authenticated pairing, protocol discovery, commands and immediate revocation", async () => {
  assert.equal((await fetch(`${mcp}/mcp`, { method: "POST" })).status, 401);
  const token = secret(),
    bridgeSecret = secret();
  const headers = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
  const pair = () =>
    fetch(`${mcp}/pair`, {
      method: "POST",
      headers,
      body: JSON.stringify({ bridgeSecret }),
    });
  assert.equal((await pair()).status, 201);
  assert.equal((await pair()).status, 409);
  const rpc = (method, params = {}) =>
    fetch(`${mcp}/mcp`, {
      method: "POST",
      headers,
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
  assert.equal(
    (await (await rpc("initialize", { protocolVersion: "2025-11-25" })).json())
      .result.serverInfo.name,
    "VeDav",
  );
  const listed = (await (await rpc("tools/list")).json()).result.tools;
  assert.equal(listed.length, 11);
  assert.ok(listed.some((tool) => tool.name === "create_matrix"));
  const resources = (await (await rpc("resources/list")).json()).result
    .resources;
  const guide = (
    await (await rpc("resources/read", { uri: resources[0].uri })).json()
  ).result.contents[0].text;
  assert.ok(guide.includes("create_vector"));
  assert.equal(
    (
      await (
        await rpc("tools/call", {
          name: "create_loop",
          arguments: { count: 500 },
        })
      ).json()
    ).error.code,
    -32602,
  );
  assert.equal(
    (await (await rpc("tools/call", { name: "get_scene" })).json()).result
      .isError,
    true,
  );
  const browser = new Client(`${mcp}/bridge/${sha(token)}`, [
    "vedav-mcp",
    bridgeSecret,
  ]);
  try {
    await browser.wait((p) => p.type === "ready");
    const pending = rpc("tools/call", {
      name: "create_elements",
      arguments: { elements: [{ type: "rectangle", x: 10, y: 20 }] },
    });
    const command = await browser.wait((p) => p.type === "command");
    assert.equal(command.name, "create_elements");
    browser.ws.send(
      JSON.stringify({
        id: command.id,
        result: { elements: [{ id: "created", type: "rectangle" }] },
      }),
    );
    assert.equal(
      JSON.parse((await (await pending).json()).result.content[0].text)
        .elements[0].id,
      "created",
    );
    assert.equal(
      (await fetch(`${mcp}/disconnect`, { method: "DELETE", headers })).status,
      200,
    );
    assert.equal((await rpc("tools/list")).status, 401);
  } finally {
    browser.close();
  }
});

test("MCP: public discovery never exposes drawing access", async () => {
  const manifest = await (await fetch(`${mcp}/.well-known/mcp.json`)).json();
  assert.equal(manifest.name, "VeDav");
  assert.equal(manifest.authentication.type, "bearer");
  const tools = await (await fetch(`${mcp}/mcp-tools.json`)).json();
  assert.equal(tools.tools.length, 11);
  assert.ok(
    (await (await fetch(`${mcp}/llms.txt`)).text()).includes(
      "Complete tool reference",
    ),
  );
  const rpc = (method) =>
    fetch(`${mcp}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method }),
    });
  const discovery = await (await rpc("server/discover")).json();
  assert.equal(
    discovery.result._meta["io.modelcontextprotocol/serverInfo"].name,
    "VeDav",
  );
  assert.ok(!discovery.result.supportedVersions.includes("2026-07-28"));
  for (const method of [
    "tools/list",
    "tools/call",
    "resources/read",
    "get_scene",
  ])
    assert.equal((await rpc(method)).status, 401);
});
