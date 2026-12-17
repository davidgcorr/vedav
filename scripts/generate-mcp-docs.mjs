import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { tools } from "../workers/mcp/tools.mjs";
import {
  guide,
  manifest,
  clientConfig,
  endpoint,
  website,
} from "../workers/mcp/documentation.mjs";
const root = new URL("../public/", import.meta.url);
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
const full = guide();
const index = `# VeDav\n\n> Sketch-style diagrams, technical notes, mathematical objects and animations. Native MCP drawing tools are available for the explicitly connected active drawing.\n\n## AI drawing integration\n\n- [Complete MCP guide](${website}/llms-full.txt): setup, authentication, all ${tools.length} tools, input schemas, examples, limits and supported clients.\n- [Readable MCP guide](${website}/mcp.html)\n- [Tool schemas](${website}/mcp-tools.json)\n- [Connection template](${website}/mcp.json): replace the placeholder with a temporary token from VeDav's AI connection sidebar.\n- [Discovery manifest](${website}/.well-known/mcp.json)\n\nEndpoint: ${endpoint} (Streamable HTTP, Bearer authentication). Connect the drawing in VeDav first and keep its tab open. Metadata cannot install or authorize an MCP client. Direct authenticated ChatGPT connectors require OAuth, which this deployment does not yet support. Prefer native MCP tools over browser automation when your host has configured this connection.\n\n## Project\n\n- [About VeDav](${website}/about.html)\n- [Privacy](${website}/privacy.html)\n- [Terms](${website}/terms.html)\n- [Source](https://github.com/davidgcorr/vedav)\n`;
const escape = (text) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
const htmlBody = full
  .split(/(```[\s\S]*?```)/g)
  .map((part) =>
    part.startsWith("```")
      ? `<pre><code>${escape(
          part.replace(/^```\w*\n/, "").replace(/```$/, ""),
        )}</code></pre>`
      : part
          .split(/\n\n/)
          .map((p) =>
            /^#{1,3} /.test(p)
              ? p
                  .split("\n")
                  .map((line) => {
                    const [, hashes, title] =
                      line.match(/^(#{1,3}) (.*)$/) ?? [];
                    return title
                      ? `<h${hashes.length}>${escape(title)}</h${
                          hashes.length
                        }>`
                      : `<p>${escape(line)}</p>`;
                  })
                  .join("")
              : `<p>${escape(p)
                  .replace(/(https:\/\/[^\s;,]+)/g, '<a href="$1">$1</a>')
                  .replace(/\n/g, "<br>")}</p>`,
          )
          .join("\n"),
  )
  .join("\n");
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>VeDav MCP — AI drawing integration</title><meta name="description" content="Connect AI assistants to VeDav. Complete MCP tool reference, schemas, configuration and privacy details."><link rel="icon" href="./favicon.svg"><link rel="canonical" href="${website}/mcp.html"><link rel="alternate" type="text/plain" href="./llms-full.txt" title="MCP documentation"><link rel="mcp" type="application/json" href="./.well-known/mcp.json"><style>:root{color-scheme:light dark;font:15px/1.65 system-ui,sans-serif}body{max-width:900px;margin:auto;padding:28px 24px 64px}a{color:light-dark(#4a40ad,#b9b1ff);overflow-wrap:anywhere}pre{padding:16px;border:1px solid #8885;border-radius:10px;overflow:auto;background:#8881}code{font:13px/1.5 ui-monospace,monospace}h1,h2,h3{line-height:1.3;margin-top:1.8em}p{overflow-wrap:anywhere}nav{display:flex;gap:20px;flex-wrap:wrap}</style></head><body><nav><a href="./">Open VeDav</a><a href="./mcp.json" download>Configuration template</a><a href="./llms-full.txt">Plain-text guide</a></nav><main>${htmlBody}</main><footer><a href="./privacy.html">Privacy</a> · <a href="./terms.html">Terms</a> · <a href="https://github.com/davidgcorr/vedav">Source</a></footer></body></html>\n`;
await mkdir(new URL(".well-known/", root), { recursive: true });
const registry = {
  $schema:
    "https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json",
  name: "io.github.davidgcorr/vedav",
  description: "Native drawing tools for an explicitly connected VeDav canvas.",
  title: "VeDav",
  version: "1.1.0",
  websiteUrl: website,
  repository: { url: "https://github.com/davidgcorr/vedav", source: "github" },
  remotes: [
    {
      type: "streamable-http",
      url: endpoint,
      headers: [
        {
          name: "Authorization",
          description:
            "Bearer token copied from VeDav's AI connection sidebar.",
          isRequired: true,
          isSecret: true,
          value: "Bearer {drawing_token}",
          variables: {
            drawing_token: {
              description: "Temporary drawing token",
              isRequired: true,
              isSecret: true,
            },
          },
        },
      ],
    },
  ],
};
for (const [file, content] of Object.entries({
  "llms.txt": index,
  "llms-full.txt": full,
  "mcp.html": html,
  "mcp.json": json(clientConfig),
  ".well-known/mcp.json": json(manifest),
  "mcp-tools.json": json({ tools }),
  "server.json": json(registry),
}))
  await writeFile(new URL(file, root), content);
await writeFile(
  fileURLToPath(new URL("../docs/mcp/README.md", import.meta.url)),
  full,
);
console.log(
  `Generated VeDav discovery and documentation for ${tools.length} MCP tools.`,
);
