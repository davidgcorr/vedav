# VeDav Cloudflare services

Two independent Workers use SQLite-backed Durable Objects and the hibernating WebSocket API. They work with Cloudflare's Workers Free plan; its usage limits still apply. No paid plan upgrade, R2 bucket, Firebase project, or AI API key is required.

## Collaboration

- URL: `https://vedav-collab.davidgc.com`
- Native WebSockets relay the existing encrypted scene, cursor, presence, and follow messages. This is not a Socket.IO endpoint.
- Browsers encrypt scene snapshots and images before uploading. The server receives a separate room capability derived from the encryption key; it never receives the encryption key itself.
- Encrypted snapshots use conditional writes and client-side reconciliation to avoid replacing concurrent edits. Images are stored in chunks in the room's SQLite storage.
- Rooms hold up to 24 participants, 2 MiB per encrypted scene, 5 MiB per encrypted file and 32 MiB total. A room lease expires after 24 hours; active connections/uploads can renew an older lease. These temporary rooms are not a replacement for saving drawings locally or to your own Drive/Dropbox account.

Set `VITE_APP_COLLAB_WORKER_URL` in the website build to use this transport. If unset, the legacy Socket.IO/Firebase configuration remains available for existing installations.

## MCP: connect only the active drawing

- Endpoint: `https://vedav-mcp.davidgc.com/mcp`
- In VeDav, open the right sidebar → **AI connection (MCP)** → **Connect this drawing**.
- Copy the displayed client configuration into an MCP client supporting Streamable HTTP and Bearer authentication. This initial version uses explicit connection capabilities, not OAuth; clients that require OAuth-only connectors need an OAuth integration before they can connect.
- Keep the drawing tab open. Changing drawings, disconnecting, closing/reloading the tab, or the 12-hour expiry ends access. The server never accesses saved folders, Drive, Dropbox, or other tabs. Drawing reads and edits pass through the paired browser; commands and scene contents are not persisted by the MCP Worker.
- Full integration guide, all schemas, client configurations and examples: [MCP guide](../docs/mcp/README.md), published at https://vedav.davidgc.com/mcp.html. Regenerate public metadata with `node scripts/generate-mcp-docs.mjs` after changing schemas. Website deployments do this automatically.
- Tools: `create_loop`, `create_vector`, `create_matrix`, `get_scene`, `get_selection`, `create_elements`, `update_elements`, `delete_elements`, `zoom_to_fit`, `create_latex`, `create_code`. Writes respect locked elements and view mode and use the editor's undo history. Native element coordinates are scene units; angles are radians.
- The user explicitly permits sharing this drawing with their chosen AI client. MCP content passes through the Worker in plaintext inside TLS so that tools can operate; this differs from the end-to-end-encrypted collaboration relay.

Pairing tokens are random, held only in browser memory, never placed in the MCP URL, and revocable. Browser bridge authentication uses a separate capability, so possession of the AI's token cannot replace the paired browser. The service validates Origin headers and limits payload sizes and concurrent requests.

## Develop and test

From the repository root, run these in separate terminals:

```sh
corepack yarn workers:dev:collab
corepack yarn workers:dev:mcp
corepack yarn start
```

The development environment points to ports 8787/8788. Automated service tests start isolated local Workers on 8797/8798:

```sh
corepack yarn workers:test
```

Tests cover room isolation, presence, encrypted binary relay/storage, conditional scene writes, MCP discovery, browser pairing, tool dispatch, and token revocation. The browser command handler has additional Vitest tests in `excalidraw-app/tests/mcp.test.tsx`.

## Deploy separately

```sh
npx wrangler@4.169.0 login
corepack yarn workers:deploy
```

Or deploy one service: `node scripts/workers.cjs collaboration` / `node scripts/workers.cjs mcp`. `--dry-run` validates the bundle without publishing. Configurations bind custom domains in the existing `davidgc.com` zone. The Cloudflare account must permit Workers scripts, Durable Objects, and custom-domain routes; a Pages-only API token is insufficient.

The **Deploy VeDav Workers** GitHub workflow is manual. Ordinary pushes continue to deploy only the websites. Worker source changes require a separate deployment. Website builds use `.env.production` endpoints; override the two `VITE_APP_*_WORKER_URL` variables for another installation.

Free-tier details: https://developers.cloudflare.com/durable-objects/platform/pricing/ and https://developers.cloudflare.com/workers/platform/limits/. Hibernating idle sockets avoid continuous execution, but messages, requests, storage, and alarms consume the included allowances. Free service can stop when its quotas are exhausted; no automatic paid upgrade is configured here.
