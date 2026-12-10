// Dispatch optional deployments without adding work to ordinary web pushes.
const { spawnSync } = require("node:child_process");
const path = require("node:path");

const workflows = {
  web: "cloudflare-deploy.yml",
  "legacy-site": "legacy-site.yml",
  "docker-build": "build-docker.yml",
  "docker-publish": "publish-docker.yml",
  "npm-next": "autorelease-excalidraw.yml",
  sentry: "sentry-production.yml",
  stats: "stats.yml",
};
const args = process.argv.slice(2);
const target = args.shift();
const dryRun = args.includes("--dry-run");
const readOption = (name) => {
  const index = args.indexOf(name);
  if (index < 0) {
    return undefined;
  }
  const value = args[index + 1];
  if (!value || value.startsWith("--")) {
    throw new Error(`${name} requires a value`);
  }
  args.splice(index, 2);
  return value;
};
const ref = readOption("--ref");
const project = readOption("--project");
const image = readOption("--image");
if (!workflows[target] || args.some((arg) => arg !== "--dry-run")) {
  console.error(
    "Usage: yarn deploy <web|legacy-site|docker-build|docker-publish|npm-next|sentry|stats> --ref <pushed branch/tag> [--project <legacy-pages-project>] [--image <docker-user/image:tag>] [--dry-run]",
  );
  process.exit(1);
}
if (!ref || ref.startsWith("-")) {
  throw new Error("Specify --ref with the pushed commit's branch or tag");
}
if (target === "web" && !["main", "master"].includes(ref)) {
  throw new Error("Production web deployments require main or master");
}
if (target === "legacy-site" && !/^[a-z0-9][a-z0-9-]*$/.test(project || "")) {
  throw new Error("legacy-site requires --project <Cloudflare Pages project>");
}
if (target === "docker-publish" && (!image || !image.includes(":"))) {
  throw new Error(
    "docker-publish requires --image <your-docker-user/image:tag>",
  );
}
const command = [
  "workflow",
  "run",
  workflows[target],
  "--repo",
  "davidgcorr/vedav",
  "--ref",
  ref,
];
if (target === "legacy-site") {
  command.push("-f", `project=${project}`);
}
if (target === "docker-publish") {
  command.push("-f", `image=${image}`);
}
if (dryRun) {
  console.log(JSON.stringify({ command: "gh", args: command }));
} else {
  const result = spawnSync("gh", command, {
    cwd: path.resolve(__dirname, ".."),
    stdio: "inherit",
  });
  if (result.error) {
    throw result.error;
  }
  process.exit(result.status ?? 1);
}
