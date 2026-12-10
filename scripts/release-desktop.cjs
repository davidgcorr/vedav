// Tag an already committed/pushed version and dispatch the standalone app build.
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const { version } = require("../desktop/package.json");
const lock = require("../desktop/package-lock.json");
const root = path.resolve(__dirname, "..");
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
if (args.some((arg) => arg !== "--dry-run")) {
  throw new Error("Usage: yarn desktop:release [--dry-run]");
}
if (!/^\d+\.\d+\.\d+$/.test(version)) {
  throw new Error("desktop/package.json needs a stable x.y.z version");
}
if (lock.version !== version || lock.packages?.[""]?.version !== version) {
  throw new Error("Update desktop/package.json and its lockfile together");
}
const tag = `desktop-v${version}`;
const run = (command, commandArgs, capture = false) => {
  const result = spawnSync(command, commandArgs, {
    cwd: root,
    encoding: "utf8",
    stdio: capture ? "pipe" : "inherit",
  });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(`${command} failed. Check its output before retrying.`);
  }
  return result.stdout?.trim();
};
const commands = [
  ["git", ["tag", tag]],
  ["git", ["push", "origin", `refs/tags/${tag}`]],
  [
    "gh",
    [
      "workflow",
      "run",
      "desktop-release.yml",
      "--repo",
      "davidgcorr/vedav",
      "--ref",
      tag,
      "-f",
      "create_release=true",
    ],
  ],
];
if (dryRun) {
  console.log(JSON.stringify({ version, commands }, null, 2));
  process.exit(0);
}
run("gh", ["auth", "status"]);
if (run("git", ["status", "--porcelain"], true)) {
  throw new Error("Commit your changes and push the release commit first");
}
const upstream = run("git", ["rev-parse", "--abbrev-ref", "@{upstream}"], true);
if (!upstream.startsWith("origin/")) {
  throw new Error("The release branch must track the origin repository");
}
const origin = run("git", ["remote", "get-url", "--push", "origin"], true);
if (
  !/^(?:https:\/\/github\.com\/|git@github\.com:)davidgcorr\/vedav(?:\.git)?$/.test(
    origin,
  )
) {
  throw new Error("origin must point to davidgcorr/vedav");
}
run("git", ["fetch", "origin", "--tags"]);
if (
  run("git", ["rev-parse", "HEAD"], true) !==
  run("git", ["rev-parse", upstream], true)
) {
  throw new Error("Push your release commit and synchronize the branch first");
}
const exists = spawnSync("git", ["rev-parse", "--verify", `refs/tags/${tag}`], {
  cwd: root,
  stdio: "ignore",
});
if (exists.status === 0) {
  throw new Error(
    `Tag ${tag} already exists. To retry: gh workflow run desktop-release.yml --repo davidgcorr/vedav --ref ${tag} -f create_release=true`,
  );
}
for (const [command, commandArgs] of commands) {
  run(command, commandArgs);
}
console.log(
  `Started ${tag}. Actions will create a draft release with all three platforms.`,
);
