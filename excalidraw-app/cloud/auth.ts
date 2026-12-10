import { CloudAuthError } from "./types";

import type { CloudSession } from "./types";

type OwnerWindow = Window & typeof globalThis;
type GoogleToken = {
  access_token?: string;
  expires_in?: number;
  error?: string;
};
type GoogleIdentity = {
  accounts: {
    oauth2: {
      initTokenClient: (config: {
        client_id: string;
        scope: string;
        callback: (token: GoogleToken) => void;
        error_callback: () => void;
      }) => { requestAccessToken: () => void };
      revoke: (token: string, callback: () => void) => void;
    };
  };
};
const googleIdentity = (ownerWindow: OwnerWindow) =>
  (ownerWindow as OwnerWindow & { google?: GoogleIdentity }).google;
const scriptLoads = new WeakMap<Document, Promise<void>>();
const loadGoogle = (ownerWindow: OwnerWindow) => {
  const doc = ownerWindow.document;
  if (googleIdentity(ownerWindow)) {
    return Promise.resolve();
  }
  let pending = scriptLoads.get(doc);
  if (!pending) {
    pending = new Promise<void>((resolve, reject) => {
      const script = doc.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        script.remove();
        scriptLoads.delete(doc);
        reject(
          new Error("Could not load Google sign-in. Check your connection."),
        );
      };
      doc.head.append(script);
    });
    scriptLoads.set(doc, pending);
  }
  return pending;
};

// Preload on panel mount so requestAccessToken stays directly in the click gesture.
export const prepareGoogleAuth = (ownerWindow: OwnerWindow) =>
  loadGoogle(ownerWindow);
export const authorizeGoogle = (
  ownerWindow: OwnerWindow,
  clientId: string,
): Promise<CloudSession> => {
  const google = googleIdentity(ownerWindow);
  if (!google) {
    void loadGoogle(ownerWindow).catch(() => {});
    throw new Error("Google sign-in is loading. Try again in a moment.");
  }
  return new Promise((resolve, reject) => {
    const timer = ownerWindow.setTimeout(
      () => reject(new CloudAuthError("Google sign-in timed out. Try again.")),
      120000,
    );
    const fail = () => {
      ownerWindow.clearTimeout(timer);
      reject(new CloudAuthError("Google Drive connection was cancelled."));
    };
    google.accounts.oauth2
      .initTokenClient({
        client_id: clientId,
        scope: "https://www.googleapis.com/auth/drive.file",
        callback: (data) => {
          ownerWindow.clearTimeout(timer);
          if (!data.access_token || data.error) {
            fail();
            return;
          }
          resolve({
            token: data.access_token,
            expiresAt: Date.now() + Number(data.expires_in ?? 3600) * 1000,
          });
        },
        error_callback: fail,
      })
      .requestAccessToken();
  });
};

const base64url = (ownerWindow: OwnerWindow, bytes: Uint8Array) =>
  ownerWindow
    .btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
export const authorizeDropbox = async (
  ownerWindow: OwnerWindow,
  appKey: string,
): Promise<CloudSession> => {
  const state = base64url(
    ownerWindow,
    ownerWindow.crypto.getRandomValues(new Uint8Array(32)),
  );
  const verifier = base64url(
    ownerWindow,
    ownerWindow.crypto.getRandomValues(new Uint8Array(48)),
  );
  const callback = new ownerWindow.URL(
    `${import.meta.env.BASE_URL}cloud-auth.html`,
    ownerWindow.location.origin,
  ).href;
  // Open before the first await: browsers otherwise block the OAuth popup.
  const popup = ownerWindow.open(
    "about:blank",
    "vedav-dropbox-auth",
    "popup,width=600,height=720",
  );
  if (!popup) {
    throw new CloudAuthError("Allow the sign-in popup to connect Dropbox.");
  }
  try {
    const challenge = base64url(
      ownerWindow,
      new Uint8Array(
        await ownerWindow.crypto.subtle.digest(
          "SHA-256",
          new ownerWindow.TextEncoder().encode(verifier),
        ),
      ),
    );
    const url = new ownerWindow.URL("https://www.dropbox.com/oauth2/authorize");
    url.search = new ownerWindow.URLSearchParams({
      client_id: appKey,
      response_type: "code",
      redirect_uri: callback,
      code_challenge: challenge,
      code_challenge_method: "S256",
      state,
      token_access_type: "online",
      scope:
        "account_info.read files.metadata.read files.content.read files.content.write",
    }).toString();
    const code = await new Promise<string>((resolve, reject) => {
      let complete = false;
      const finish = (value?: string) => {
        if (complete) {
          return;
        }
        complete = true;
        ownerWindow.removeEventListener("message", onMessage);
        ownerWindow.clearInterval(closedTimer);
        ownerWindow.clearTimeout(timeout);
        popup.close();
        value
          ? resolve(value)
          : reject(
              new CloudAuthError(
                "Dropbox connection was cancelled or timed out.",
              ),
            );
      };
      const onMessage = (event: MessageEvent) => {
        if (
          event.origin !== ownerWindow.location.origin ||
          event.source !== popup ||
          event.data?.type !== "vedav:dropbox-auth" ||
          event.data.state !== state
        ) {
          return;
        }
        finish(
          typeof event.data.code === "string" && !event.data.error
            ? event.data.code
            : undefined,
        );
      };
      ownerWindow.addEventListener("message", onMessage);
      const closedTimer = ownerWindow.setInterval(() => {
        if (popup.closed) {
          finish();
        }
      }, 500);
      const timeout = ownerWindow.setTimeout(() => finish(), 120000);
      popup.location.href = url.href;
    });
    const response = await ownerWindow.fetch(
      "https://api.dropboxapi.com/oauth2/token",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new ownerWindow.URLSearchParams({
          code,
          grant_type: "authorization_code",
          client_id: appKey,
          code_verifier: verifier,
          redirect_uri: callback,
        }).toString(),
      },
    );
    if (!response.ok) {
      throw new CloudAuthError(
        "Dropbox could not finish sign-in. Please reconnect.",
      );
    }
    const data = await response.json();
    if (typeof data.access_token !== "string") {
      throw new CloudAuthError("Dropbox did not return an access token.");
    }
    return {
      token: data.access_token,
      expiresAt: Date.now() + Number(data.expires_in ?? 14400) * 1000,
    };
  } catch (error) {
    popup.close();
    throw error;
  }
};
