// Standalone Worker deployments stay separate from ordinary website CD.
const { spawnSync } = require("node:child_process");
const target = process.argv[2];
const services = target === "all" ? ["collaboration", "mcp"] : [target];
if (!services.every((service) => ["collaboration", "mcp"].includes(service))) {
  throw new Error(
    "Usage: node scripts/workers.cjs <all|collaboration|mcp> [--dry-run]",
  );
}
for (const service of services) {
  const args = [
    "--yes",
    "wrangler@4.169.0",
    "deploy",
    "--config",
    `workers/${service}/wrangler.toml`,
  ];
  if (process.argv.includes("--dry-run")) {
    args.push("--dry-run");
  }
  const result = spawnSync(
    process.platform === "win32" ? "npx.cmd" : "npx",
    args,
    {
      stdio: "inherit",
      env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
    },
  );
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}
