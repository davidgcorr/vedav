import { reconcileElements, restoreElements } from "@excalidraw/excalidraw";
import { toBrandedType } from "@excalidraw/common";
import {
  encryptData,
  decryptData,
} from "@excalidraw/excalidraw/data/encryption";
import { decompressData } from "@excalidraw/excalidraw/data/encode";

import type { RemoteExcalidrawElement } from "@excalidraw/excalidraw/data/reconcile";
import type {
  AppState,
  BinaryFileData,
  BinaryFileMetadata,
  DataURL,
} from "@excalidraw/excalidraw/types";
import type { FileId } from "@excalidraw/element/types";

import { getSyncableElements } from "../data";
import { markCollabSceneSaved } from "../data/firebase";

import { roomCapability } from "./CloudflareSocket";

import type { SyncableExcalidrawElement } from "../data";
import type Portal from "./Portal";
import type { Socket } from "socket.io-client";

export const cloudflareCollaborationURL = import.meta.env
  .VITE_APP_COLLAB_WORKER_URL as string | undefined;
export const workerRequest = async (
  roomId: string,
  roomKey: string,
  path: string,
  ownerWindow: Window & typeof globalThis,
  init: RequestInit = {},
) => {
  const response = await ownerWindow.fetch(
    `${cloudflareCollaborationURL!.replace(/\/$/, "")}/rooms/${roomId}/${path}`,
    {
      ...init,
      headers: {
        ...init.headers,
        Authorization: `Bearer ${await roomCapability(roomKey, ownerWindow)}`,
      },
      signal: ownerWindow.AbortSignal.timeout(20000),
    },
  );
  return response;
};
const unpackScene = async (response: Response, key: string) => {
  const bytes = await response.arrayBuffer();
  const plaintext = await decryptData(
    new Uint8Array(bytes.slice(0, 12)),
    bytes.slice(12),
    key,
  );
  return getSyncableElements(
    restoreElements(JSON.parse(new TextDecoder().decode(plaintext)), null, {
      deleteInvisibleElements: true,
    }),
  );
};
export const loadWorkerScene = async (
  roomId: string,
  key: string,
  socket: Socket | null,
  ownerWindow: Window & typeof globalThis,
) => {
  const response = await workerRequest(roomId, key, "scene", ownerWindow);
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`Shared drawing could not be loaded (${response.status})`);
  }
  const elements = await unpackScene(response, key);
  if (socket) {
    markCollabSceneSaved(socket, elements);
  }
  return elements;
};
export const saveWorkerScene = async (
  portal: Portal,
  elements: readonly SyncableExcalidrawElement[],
  state: AppState,
  ownerWindow: Window & typeof globalThis,
) => {
  const { roomId, roomKey, socket } = portal;
  if (!roomId || !roomKey || !socket) {
    return null;
  }
  for (let retry = 0; retry < 4; retry++) {
    const previous = await workerRequest(roomId, roomKey, "scene", ownerWindow);
    if (!previous.ok && previous.status !== 404) {
      throw new Error(`Shared drawing could not be read (${previous.status})`);
    }
    const merged = previous.ok
      ? getSyncableElements(
          reconcileElements(
            elements,
            toBrandedType<readonly RemoteExcalidrawElement[]>(
              await unpackScene(previous, roomKey),
            ),
            state,
          ),
        )
      : elements;
    const { encryptedBuffer, iv } = await encryptData(
      roomKey,
      JSON.stringify(merged),
    );
    const bytes = new Uint8Array(iv.length + encryptedBuffer.byteLength);
    bytes.set(iv);
    bytes.set(new Uint8Array(encryptedBuffer), iv.length);
    const saved = await workerRequest(roomId, roomKey, "scene", ownerWindow, {
      method: "PUT",
      body: bytes,
      headers: { "If-Match": previous.headers.get("ETag") ?? "0" },
    });
    if (saved.status === 409) {
      continue;
    }
    if (!saved.ok) {
      throw new Error(`Shared drawing could not be saved (${saved.status})`);
    }
    markCollabSceneSaved(socket, merged);
    return merged;
  }
  throw new Error("The shared drawing changed while saving. Please try again.");
};
export const saveWorkerFiles = async (
  roomId: string,
  key: string,
  files: { id: FileId; buffer: Uint8Array }[],
  ownerWindow: Window & typeof globalThis,
) => {
  const savedFiles: FileId[] = [];
  const erroredFiles: FileId[] = [];
  await Promise.all(
    files.map(async (file) => {
      try {
        const response = await workerRequest(
          roomId,
          key,
          `files/${file.id}`,
          ownerWindow,
          { method: "PUT", body: new Uint8Array(file.buffer) },
        );
        if (!response.ok) {
          throw new Error("Upload failed");
        }
        savedFiles.push(file.id);
      } catch {
        erroredFiles.push(file.id);
      }
    }),
  );
  return { savedFiles, erroredFiles };
};
export const loadWorkerFiles = async (
  roomId: string,
  key: string,
  ids: readonly FileId[],
  ownerWindow: Window & typeof globalThis,
) => {
  const loadedFiles: BinaryFileData[] = [];
  const erroredFiles = new Map<FileId, true>();
  await Promise.all(
    [...new Set(ids)].map(async (id) => {
      try {
        const response = await workerRequest(
          roomId,
          key,
          `files/${id}`,
          ownerWindow,
        );
        if (!response.ok) {
          throw new Error("Download failed");
        }
        const { data, metadata } = await decompressData<BinaryFileMetadata>(
          new Uint8Array(await response.arrayBuffer()),
          { decryptionKey: key },
        );
        loadedFiles.push({
          id,
          dataURL: new TextDecoder().decode(data) as DataURL,
          mimeType: metadata.mimeType,
          created: metadata.created ?? Date.now(),
          lastRetrieved: Date.now(),
        });
      } catch {
        erroredFiles.set(id, true);
      }
    }),
  );
  return { loadedFiles, erroredFiles };
};
