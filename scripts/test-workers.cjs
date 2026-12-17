const { spawn } = require("node:child_process");
const path = require("node:path");
const children = [];
let logs = "";
const root = path.resolve(__dirname, "..");
const run = async () => {
  for (const [service, port] of [
    ["collaboration", 8797],
    ["mcp", 8798],
  ]) {
    const child = spawn(
      process.platform === "win32" ? "npx.cmd" : "npx",
      [
        "--yes",
        "wrangler@4.169.0",
        "dev",
        "--config",
        `workers/${service}/wrangler.toml`,
        "--port",
        String(port),
        "--ip",
        "127.0.0.1",
        "--persist-to",
        `.wrangler/worker-tests/${service}`,
      ],
      {
        cwd: root,
        detached: process.platform !== "win32",
        env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    children.push(child);
    child.stdout.on("data", (data) => {
      logs = (logs + data).slice(-20000);
    });
    child.stderr.on("data", (data) => {
      logs = (logs + data).slice(-20000);
    });
    const deadline = Date.now() + 45000;
    while (true) {
      try {
        if ((await fetch(`http://127.0.0.1:${port}/health`)).ok) {
          break;
        }
      } catch {
        /* runtime is starting */
      }
      if (Date.now() > deadline || child.exitCode !== null) {
        throw new Error(`Worker failed to start:\n${logs}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
  const child = spawn(
    process.execPath,
    ["--test", "workers/services.test.mjs"],
    {
      cwd: root,
      stdio: "inherit",
      env: {
        ...process.env,
        COLLAB_TEST_URL: "http://127.0.0.1:8797",
        MCP_TEST_URL: "http://127.0.0.1:8798",
      },
    },
  );
  const code = await new Promise((resolve) => child.on("exit", resolve));
  process.exitCode = code ?? 1;
};
run()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() =>
    children.forEach((child) => {
      try {
        if (process.platform !== "win32" && child.pid) {
          process.kill(-child.pid, "SIGTERM");
        } else {
          child.kill("SIGTERM");
        }
      } catch {
        /* process already exited */
      }
    }),
  );
