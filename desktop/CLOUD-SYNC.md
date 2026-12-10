# Customer-owned cloud sync

Storage has one Google Drive button and one Dropbox button. The first click opens the provider's consent screen and synchronizes every local Storage folder to a dedicated **VeDav** cloud folder. Later clicks synchronize immediately. While connected, local changes trigger synchronization after two seconds, with a remote check every thirty seconds and on focus/reconnection. The × next to a connected provider disconnects that browser session.

This is browser-only synchronization. Drawings, including embedded images, travel directly between the browser and the customer's cloud account. VeDav does not operate a drawing-storage server. Tokens stay in memory and are not written to IndexedDB, localStorage, scene files, logs, or the OAuth callback URL. The browser asks the customer to reconnect after tokens expire or the app is reloaded. Pending local edits remain in IndexedDB when offline.

## Configure public application identifiers

The owner of a VeDav installation registers each OAuth app once. Customers only click Connect; they do not supply developer credentials.

Put these **public identifiers** in the repository-root `.env.local` for local builds:

```dotenv
VITE_APP_GOOGLE_DRIVE_CLIENT_ID=your-public-client-id.apps.googleusercontent.com
VITE_APP_DROPBOX_APP_KEY=your-public-dropbox-app-key
```

Restart the development server after changing environment settings. The values are embedded at build time. Never set or bundle a Google client secret, Dropbox app secret, access token, service-account key, or refresh token.

For GitHub deployments, add repository **Actions variables** with these exact names. Both the Cloudflare and GitHub Pages workflows pass the variables into the web build. Public IDs are appropriate for variables; they are not secrets. A manually run build inherits these environment variables or reads `.env.local`.

## Google Drive

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create/select a project.
2. Enable **Google Drive API**.
3. Configure the OAuth consent screen / Google Auth Platform branding, audience and contact details. Set the application privacy policy URL to `https://vedav.davidgc.com/privacy.html` after deploying the page. Set the application terms of service URL to `https://vedav.davidgc.com/terms.html`. During testing, add the Google accounts that will test the integration. Publish the app for external customers when ready and complete any checks Google requests.
4. Create an OAuth client with application type **Web application**.
5. Add the exact **Authorized JavaScript origins** you serve VeDav from. Origins include the scheme and port, but no path:
   - `https://vedav.davidgc.com`
   - `https://davidgcorr.github.io`
   - `http://localhost:3000`
   - `http://127.0.0.1:5189` if using that preview port
6. Copy the **client ID** into `VITE_APP_GOOGLE_DRIVE_CLIENT_ID`. The client secret is unused.

The app requests only `https://www.googleapis.com/auth/drive.file`, not unrestricted Drive access. It creates a visible VeDav folder marked with an application property, then uses ordinary folders and `.excalidraw` files beneath it. Unrelated Drive files are outside the sync root. No Google API key or Google Picker configuration is required.

References: [Google browser token model](https://developers.google.com/identity/oauth2/web/guides/use-token-model), [Drive scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth).

## Dropbox

1. Open the [Dropbox App Console](https://www.dropbox.com/developers/apps) and create an app using **Scoped access** and **App folder** access.
2. Enable and submit these permissions:
   - `account_info.read`
   - `files.metadata.read`
   - `files.metadata.write`
   - `files.content.read`
   - `files.content.write`
3. Allow public clients / PKCE in the OAuth settings.
4. Register the exact redirect URLs for each site you use:
   - `https://vedav.davidgc.com/cloud-auth.html`
   - `https://davidgcorr.github.io/vedav/cloud-auth.html`
   - `http://localhost:3000/cloud-auth.html`
   - `http://127.0.0.1:5189/cloud-auth.html` if using that preview port
5. Copy the **App key** into `VITE_APP_DROPBOX_APP_KEY`. The app secret is unused.
6. Follow Dropbox's production-access process before offering the connection beyond your development users.

Files appear beneath the app's Dropbox app folder, in a VeDav subfolder. OAuth uses a fresh PKCE verifier and state, verifies the popup source and callback origin, and requests short-lived access without refresh tokens.

The static `cloud-auth.html` and `cloud-auth.js` files must remain available at those URLs. The callback page sends the authorization code only to its same-origin opener and removes it from the address bar. It does not initialize the editor or load drawing data.

Reference: [Dropbox OAuth](https://docs.dropboxapi.com/dropbox-api/docs/oauth).

## Conflict and deletion behavior

- Synchronization is a two-way merge, not a simultaneous collaborative editor.
- Per-account baselines store content hashes and provider revisions, never tokens.
- An edit on just one side propagates to the other. If both sides changed, the local edit is saved under a conflict filename and the remote version remains available under its original name. Both copies are retained locally and remotely.
- Downloads are validated as Excalidraw scenes before local changes are committed. Edits made while a download is in flight are preserved as another local copy.
- Deleting an unchanged drawing on one side propagates that deletion. Dropbox uses its revision precondition; Google Drive uses a conditional move to trash. A remote edit takes precedence over a stale deletion.
- Updates are conditional. If Google Drive does not expose a usable ETag, the app preserves a conflict copy rather than performing an unchecked overwrite.
- Empty cloud directories are retained rather than recursively deleting folders that another device could be modifying. Their drawing deletions still synchronize.
- Duplicate sibling names are allowed by Google Drive but cannot map unambiguously to local file paths. Sync asks the customer to resolve duplicate names instead of silently choosing a file.

For a manual check, connect a test account, sync a nested folder with images, edit a cloud drawing in a second browser, and sync again. Then make different edits offline on both sides and confirm both conflict copies survive. Also check cancellation, expired authorization, disconnect, renames, and offline reconnection.

The packaged Electron app currently blocks embedded OAuth popups and uses a custom origin that Google's web OAuth clients do not accept. Use the website for these cloud connections; desktop cloud authentication needs a separate native OAuth integration. Local desktop storage and exports remain available.

## Google OAuth homepage and domain verification

Use these URLs in **Google Auth Platform → Branding** after publishing the pages:

- Application home page: `https://vedav.davidgc.com/about.html`
- Application privacy policy: `https://vedav.davidgc.com/privacy.html`
- Application terms of service: `https://vedav.davidgc.com/terms.html`
- Authorized domain: `davidgc.com` (no scheme, path, or subdomain).

The information page is plain HTML, accessible without login or JavaScript. It explains the editor, optional Drive access, data use, responsible-use restrictions, and how to contact the maintainer. The editor remains at `/`. The page is also available on GitHub Pages at `/vedav/about.html`; submit the custom-domain version for Google review.

Domain registration or a Cloudflare custom-domain connection does not by itself prove ownership to Google. In [Google Search Console](https://search.google.com/search-console), use the same Google account that owns/manages the OAuth project and add a **Domain** property for `davidgc.com`. Copy the generated TXT record into **Cloudflare → davidgc.com → DNS → Records**, with type TXT and name `@`. Use exactly the value Search Console gives you (`google-site-verification=…`), then click Verify in Search Console. Keep the TXT record after verification. Verifying the root domain also covers `vedav.davidgc.com`.

If Google requested a 24-hour wait, wait at least 24 hours after successful ownership verification before resubmitting. Ensure all three URLs load without authentication or a Cloudflare Access/bot challenge in a fresh browser session. Updating the home-page field does not change Authorized JavaScript origins: they remain origin-only URLs, such as `https://vedav.davidgc.com`.

In your reply to the verification reviewer, describe the actual behavior: VeDav is a diagram editor; Drive access is limited to synchronization of drawing files using `drive.file`. The integration is not an AI image-generation service. The public home page explains this and links to the privacy policy and terms, which prohibit non-consensual intimate imagery, including AI-generated non-consensual intimate imagery. Do not claim ownership has been verified or pages published until those steps have actually completed.

References: [Google app homepage requirements](https://support.google.com/cloud/answer/13807376), [Search Console ownership verification](https://support.google.com/webmasters/answer/9008080).
