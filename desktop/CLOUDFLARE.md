# Deploy VeDav to Cloudflare Pages

Production URL: **https://vedav.davidgc.com**. Repository: [davidgcorr/vedav](https://github.com/davidgcorr/vedav).

## First deployment

Use Node.js 22.12 or newer. From the repository root:

```sh
corepack yarn install --frozen-lockfile
npx --yes wrangler@4.157.0 login
npx --yes wrangler@4.157.0 pages project create vedav --production-branch=master --force
corepack yarn cloudflare:deploy
```

If the Pages project already exists, skip its creation. Wrangler asks you to select an account when more than one is available. `wrangler.toml` defines the project name and build output. The build bundles fonts locally and disables analytics and Sentry.

## Production address

The `vedav` Pages project provides **https://vedav.pages.dev** automatically. No custom-domain DNS setup is needed for this address.

The production custom domain is **https://vedav.davidgc.com**, attached to the `vedav` Pages project. In the `davidgc.com` DNS zone, the proxied `vedav` CNAME points to `vedav.pages.dev`. Manage it under **Workers & Pages → vedav → Custom domains**.

## Update from this checkout

```sh
corepack yarn cloudflare:deploy
```

This rebuilds the editor and uploads it as a production deployment on the `master` branch. No API token belongs in the repository. Wrangler stores browser-login credentials outside the checkout.

## Deploy automatically from GitHub

[Deploy VeDav websites](https://github.com/davidgcorr/vedav/actions/workflows/cloudflare-deploy.yml) runs on pushes to `main` or `master`. Dependencies install once, then separate root and GitHub Pages bundles are built. The prepared artifacts deploy to Cloudflare and GitHub Pages in parallel. New pushes cancel obsolete runs. Full tests and type checks run separately on pull requests; the deployment does not repeat them.

The existing Cloudflare project's production branch remains `master`, including uploads triggered from `main`. No repository branch rename is required. Project creation is a one-time setup step, rather than a request on every deployment. One-time authentication setup:

1. In [Cloudflare API Tokens](https://dash.cloudflare.com/profile/api-tokens), create a custom token named `VeDav GitHub deployment` with **Account → Cloudflare Pages → Edit**, restricted to the account containing the `vedav` project. DNS permissions are unnecessary for the `vedav.pages.dev` address.
2. In [GitHub Actions repository secrets](https://github.com/davidgcorr/vedav/settings/secrets/actions), add `CLOUDFLARE_API_TOKEN` with that token as its value. Keep it out of source files, logs and chat.
3. Push to `main`/`master` or run `corepack yarn deploy web --ref master`. Watch the workflow for the deployed commit and production link.

The workflow already identifies the existing Cloudflare account. It uses the GitHub `production` environment and does not deploy pull requests or feature branches. Desktop installers keep their separate release workflow. No Cloudflare/GitHub Git integration is needed for this Direct Upload project.

The web build uses the root of its subdomain. Metadata, social previews, sitemap and installed PWA links point to `https://vedav.davidgc.com`. Online collaboration and other remote services retain their configured backend endpoints; hosting this static editor does not provision those services.

Other Cloudflare projects are never updated by ordinary pushes. Use `corepack yarn deploy legacy-site --ref master --project YOUR_PROJECT` explicitly. See [manual deployments](DEPLOYMENTS.md).
