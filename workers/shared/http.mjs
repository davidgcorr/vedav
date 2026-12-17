export const json = (value, status = 200, headers = {}) =>
  new Response(JSON.stringify(value), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
      ...headers,
    },
  });
export const hash = async (value) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
    ),
    (byte) => byte.toString(16).padStart(2, "0"),
  ).join("");
export const allowed = (request, env) => {
  const origin = request.headers.get("Origin");
  return !origin || (env.ALLOWED_ORIGINS ?? "").split(",").includes(origin);
};
export const cors = (response, request) => {
  // WebSocket upgrade responses cannot be reconstructed without their socket.
  if (response.status === 101) {
    return response;
  }
  const headers = new Headers(response.headers);
  const origin = request.headers.get("Origin");
  if (origin) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Vary", "Origin");
  }
  headers.set(
    "Access-Control-Allow-Headers",
    "Authorization, Content-Type, MCP-Protocol-Version, MCP-Session-Id, If-Match",
  );
  headers.set("Access-Control-Expose-Headers", "ETag");
  headers.set(
    "Access-Control-Allow-Methods",
    "GET, POST, PUT, DELETE, OPTIONS",
  );
  return new Response(response.body, { status: response.status, headers });
};
export const protocolSecret = (request) =>
  request.headers.get("Sec-WebSocket-Protocol")?.split(",")[1]?.trim();
export const bearer = (request) =>
  request.headers
    .get("Authorization")
    ?.match(/^Bearer ([A-Za-z0-9_-]{32,128})$/)?.[1];
export const readBytes = async (request, limit) => {
  if (Number(request.headers.get("Content-Length")) > limit) {
    throw new Error("Request too large");
  }
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > limit) {
    throw new Error("Request too large");
  }
  return bytes;
};
