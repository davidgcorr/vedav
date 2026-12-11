import { useCallback, useEffect, useRef, useState } from "react";

import { useApp } from "@excalidraw/excalidraw/components/App";
import { loadFromBlob } from "@excalidraw/excalidraw/data/blob";
import { serializeAsJSON } from "@excalidraw/excalidraw/data/json";
import { t } from "@excalidraw/excalidraw/i18n";

import {
  authorizeDropbox,
  authorizeGoogle,
  prepareGoogleAuth,
} from "../cloud/auth";
import { createGoogleDriveAdapter } from "../cloud/googleDrive";
import { createDropboxAdapter } from "../cloud/dropbox";
import { readSyncBaseline, saveSyncBaseline } from "../cloud/state";
import { synchronizeDrawings } from "../cloud/sync";
import { CloudAuthError } from "../cloud/types";

import type { CloudAdapter, CloudProvider, CloudSession } from "../cloud/types";
import type { DrawingWorkspaceController } from "./useDrawingWorkspace";

type Connection = { session: CloudSession; adapter: CloudAdapter };
type ProviderStatus = {
  state:
    | "disconnected"
    | "connecting"
    | "syncing"
    | "synced"
    | "pending"
    | "reconnect"
    | "error";
  error?: string;
  conflicts?: number;
};
const initialStatus: Record<CloudProvider, ProviderStatus> = {
  google: { state: "disconnected" },
  dropbox: { state: "disconnected" },
};
export const useCloudSync = (storage: DrawingWorkspaceController) => {
  const app = useApp();
  const storageRef = useRef(storage);
  storageRef.current = storage;
  const [statuses, setStatuses] = useState(initialStatus);
  const connections = useRef<Partial<Record<CloudProvider, Connection>>>({});
  const running = useRef<Partial<Record<CloudProvider, Promise<void>>>>({});
  const connecting = useRef(new Set<CloudProvider>());
  const generation = useRef({ google: 0, dropbox: 0 });
  const alive = useRef(true);
  const noticeTimers = useRef<Partial<Record<CloudProvider, number>>>({});
  const workspaceQueue = useRef<Promise<void>>(Promise.resolve());
  const update = useCallback(
    (provider: CloudProvider, status: ProviderStatus) => {
      if (alive.current) {
        app.ownerWindow.clearTimeout(noticeTimers.current[provider]);
        delete noticeTimers.current[provider];
        setStatuses((states) => ({ ...states, [provider]: status }));
        if (status.error || status.conflicts) {
          noticeTimers.current[provider] = app.ownerWindow.setTimeout(() => {
            delete noticeTimers.current[provider];
            if (alive.current) {
              setStatuses((states) =>
                states[provider] === status
                  ? {
                      ...states,
                      [provider]: {
                        ...status,
                        error: undefined,
                        conflicts: undefined,
                      },
                    }
                  : states,
              );
            }
          }, 8000);
        }
      }
    },
    [app],
  );
  const fetcher = useCallback(
    async (url: RequestInfo | URL, init?: RequestInit) => {
      const controller = new app.ownerWindow.AbortController();
      const timeout = app.ownerWindow.setTimeout(
        () => controller.abort(),
        45000,
      );
      try {
        return await app.ownerWindow.fetch(url, {
          ...init,
          signal: controller.signal,
        });
      } finally {
        app.ownerWindow.clearTimeout(timeout);
      }
    },
    [app],
  );

  const sync = useCallback(
    (provider: CloudProvider): Promise<void> => {
      if (running.current[provider]) {
        return running.current[provider]!;
      }
      const connection = connections.current[provider];
      if (!connection) {
        return Promise.resolve();
      }
      const runGeneration = generation.current[provider];
      const cancelled = () =>
        !alive.current || generation.current[provider] !== runGeneration;
      const operation = async () => {
        if (cancelled()) {
          return;
        }
        if (!app.ownerWindow.navigator.onLine) {
          update(provider, { state: "pending" });
          return;
        }
        if (Date.now() >= connection.session.expiresAt - 30000) {
          throw new CloudAuthError(t("cloud.reconnect"));
        }
        update(provider, { state: "syncing" });
        await storageRef.current.flush();
        const key = `${provider}:${connection.adapter.accountId}`;
        const baseline = await readSyncBaseline(app.ownerWindow.indexedDB, key);
        const result = await synchronizeDrawings({
          adapter: connection.adapter,
          baseline,
          cancelled,
          hash: async (text) => {
            const bytes = await app.ownerWindow.crypto.subtle.digest(
              "SHA-256",
              new app.ownerWindow.TextEncoder().encode(text),
            );
            return Array.from(new Uint8Array(bytes), (byte) =>
              byte.toString(16).padStart(2, "0"),
            ).join("");
          },
          validateScene: async (scene) => {
            const data = await loadFromBlob(
              new app.ownerWindow.Blob([scene]),
              null,
              null,
            );
            return serializeAsJSON(
              data.elements ?? [],
              data.appState ?? {},
              data.files ?? {},
              "local",
            );
          },
        });
        if (cancelled()) {
          return;
        }
        await saveSyncBaseline(app.ownerWindow.indexedDB, key, result.baseline);
        await storageRef.current.reconcileCloud();
        update(provider, { state: "synced", conflicts: result.conflicts });
      };
      const queued = workspaceQueue.current
        .catch(() => {})
        .then(async () => {
          if (app.ownerWindow.navigator.locks) {
            await app.ownerWindow.navigator.locks.request(
              "vedav-cloud-sync",
              operation,
            );
          } else {
            await operation();
          }
        });
      workspaceQueue.current = queued.catch(() => {});
      const task = queued
        .catch((error) => {
          if (cancelled()) {
            return;
          }
          if (error instanceof CloudAuthError) {
            delete connections.current[provider];
            update(provider, { state: "reconnect", error: error.message });
          } else {
            update(provider, {
              state: app.ownerWindow.navigator.onLine ? "error" : "pending",
              error: (error as Error).message,
            });
          }
        })
        .finally(() => {
          delete running.current[provider];
        });
      running.current[provider] = task;
      return task;
    },
    [app, update],
  );

  const connect = useCallback(
    async (provider: CloudProvider) => {
      if (connecting.current.has(provider)) {
        return;
      }
      if (
        connections.current[provider] &&
        Date.now() < connections.current[provider]!.session.expiresAt - 30000
      ) {
        await sync(provider);
        return;
      }
      const clientId =
        provider === "google"
          ? import.meta.env.VITE_APP_GOOGLE_DRIVE_CLIENT_ID
          : import.meta.env.VITE_APP_DROPBOX_APP_KEY;
      if (!clientId) {
        update(provider, {
          state: "error",
          error: t("cloud.notConfigured", {
            provider: provider === "google" ? "Google Drive" : "Dropbox",
          }),
        });
        return;
      }
      if (!["http:", "https:"].includes(app.ownerWindow.location.protocol)) {
        update(provider, { state: "error", error: t("cloud.browserOnly") });
        return;
      }
      const runGeneration = generation.current[provider];
      connecting.current.add(provider);
      update(provider, { state: "connecting" });
      try {
        // The OAuth request starts here, before awaiting local storage or network.
        const session = await (provider === "google"
          ? authorizeGoogle(app.ownerWindow, clientId)
          : authorizeDropbox(app.ownerWindow, clientId));
        const makeAdapter = () =>
          provider === "google"
            ? createGoogleDriveAdapter(session.token, app.ownerWindow, fetcher)
            : createDropboxAdapter(session.token, fetcher);
        const adapter = app.ownerWindow.navigator.locks
          ? await app.ownerWindow.navigator.locks.request(
              "vedav-cloud-sync",
              makeAdapter,
            )
          : await makeAdapter();
        if (!alive.current || runGeneration !== generation.current[provider]) {
          return;
        }
        connections.current[provider] = { session, adapter };
        await running.current[provider];
        await sync(provider);
      } catch (error) {
        if (alive.current && runGeneration === generation.current[provider]) {
          update(provider, { state: "error", error: (error as Error).message });
        }
      } finally {
        connecting.current.delete(provider);
      }
    },
    [app, fetcher, sync, update],
  );

  const disconnect = useCallback(
    (provider: CloudProvider) => {
      generation.current[provider]++;
      delete connections.current[provider];
      update(provider, { state: "disconnected" });
    },
    [update],
  );

  useEffect(() => {
    alive.current = true;
    const generations = generation.current;
    const tick = () => {
      void sync("google");
      void sync("dropbox");
    };
    const onVisible = () => {
      if (app.ownerDocument.visibilityState === "visible") {
        tick();
      }
    };
    const interval = app.ownerWindow.setInterval(tick, 30000);
    app.ownerWindow.addEventListener("online", tick);
    app.ownerWindow.addEventListener("focus", tick);
    app.ownerDocument.addEventListener("visibilitychange", onVisible);
    if (
      import.meta.env.VITE_APP_GOOGLE_DRIVE_CLIENT_ID &&
      ["http:", "https:"].includes(app.ownerWindow.location.protocol)
    ) {
      void prepareGoogleAuth(app.ownerWindow).catch(() => {});
    }
    return () => {
      alive.current = false;
      generations.google++;
      generations.dropbox++;
      connections.current = {};
      for (const timer of Object.values(noticeTimers.current)) {
        app.ownerWindow.clearTimeout(timer);
      }
      noticeTimers.current = {};
      app.ownerWindow.clearInterval(interval);
      app.ownerWindow.removeEventListener("online", tick);
      app.ownerWindow.removeEventListener("focus", tick);
      app.ownerDocument.removeEventListener("visibilitychange", onVisible);
    };
  }, [app, sync]);

  const workspaceVersion = storage.workspace.items
    .map((item) => `${item.id}:${item.parentId}:${item.name}:${item.revision}`)
    .sort()
    .join("|");
  useEffect(() => {
    if (!storage.ready) {
      return;
    }
    const timer = app.ownerWindow.setTimeout(() => {
      void sync("google");
      void sync("dropbox");
    }, 2000);
    return () => app.ownerWindow.clearTimeout(timer);
  }, [app, workspaceVersion, storage.ready, sync]);

  return {
    statuses,
    connect,
    disconnect,
    isConnected: (provider: CloudProvider) => !!connections.current[provider],
  };
};
export type CloudSyncController = ReturnType<typeof useCloudSync>;
