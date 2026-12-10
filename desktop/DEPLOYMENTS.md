# Deployments and standalone releases

Ordinary pushes to `main` or `master` deploy **only** GitHub Pages and **vedav.davidgc.com**. `master` is the current branch name. The web workflow shares one dependency installation and publishes both prepared artifacts in parallel. Their URL bases differ, so each site gets its own bundle. Outdated web runs are cancelled. Tests/type checks run on pull requests and can also be started manually.

Desktop installers, legacy sites, Docker, npm, Sentry and upstream performance reporting are manual. None is part of the production web workflow.

## Two commands

Use Node.js 22, Corepack/Yarn and the [GitHub CLI](https://cli.github.com/). Run `gh auth login` once. The scripts use `davidgcorr/vedav`; the selected commit and workflow changes must already be pushed to GitHub. They do not upload uncommitted local code.

### Standalone app

```sh
npm --prefix desktop version 0.1.24 --no-git-tag-version
# Commit the version files and your changes, then push the release commit.
corepack yarn desktop:release --dry-run
corepack yarn desktop:release
```

Choose a new version rather than reusing a released tag. The script requires a clean working tree and the release commit to match its `origin` upstream. It creates/pushes the version tag, dispatches all three native builds, and creates a **draft** GitHub release. Review the installers and publish the draft in GitHub when ready. Signing uses the existing desktop workflow secrets. The script never silently bumps a version or commits files.

To retry a failed build after its tag was pushed:

```sh
gh workflow run desktop-release.yml --repo davidgcorr/vedav --ref desktop-v0.1.24 -f create_release=true
```

For local installers without GitHub, keep using `corepack yarn desktop:dist` or `corepack yarn desktop:dist:cross`.

### Websites and optional deployments

```sh
corepack yarn deploy web --ref master
corepack yarn deploy legacy-site --ref master --project YOUR_OLD_PAGES_PROJECT
corepack yarn deploy docker-build --ref master
corepack yarn deploy docker-publish --ref master --image YOUR_DOCKER_USER/vedav:0.1.24
```

Add `--dry-run` to preview a command without contacting GitHub. `--ref` is required so the version being deployed is explicit; use `main` if that is your branch. `web` redeploys both production sites. A legacy deployment updates only the explicitly named existing Cloudflare project, using its `master` production branch. Docker publishing requires an explicit destination image instead of the upstream Excalidraw image.

These retained upstream integrations are also available explicitly:

```sh
corepack yarn deploy npm-next --ref YOUR_RELEASE_REF
corepack yarn deploy sentry --ref YOUR_RELEASE_REF
corepack yarn deploy stats --ref YOUR_RELEASE_REF
```

They require their respective npm, Sentry or Excalidraw stats credentials/configuration. The npm command invokes the existing Excalidraw package publisher; it is unrelated to standalone app installers. Stats posts results to the upstream Excalidraw admin service. Run these only if those integrations are configured and intended.

Watch dispatched runs with `gh run list --repo davidgcorr/vedav`, then `gh run watch RUN_ID --repo davidgcorr/vedav`.

## Website configuration

Cloudflare requires the existing `CLOUDFLARE_API_TOKEN` repository secret and `vedav` Pages project. GitHub Pages must use **GitHub Actions** as its source. Existing environment settings and the public cloud-sync IDs remain supported. See [Cloudflare setup](CLOUDFLARE.md) and [cloud sync setup](CLOUD-SYNC.md).

The optional legacy site uses the same Cloudflare account/token. Docker publishing uses `DOCKER_USERNAME` and `DOCKER_PASSWORD`. Optional jobs retain their existing credential requirements; no new secret is embedded in the scripts.
