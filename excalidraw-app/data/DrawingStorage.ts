import { randomId } from "@excalidraw/common";
import { update, values } from "idb-keyval";

import type { UseStore } from "idb-keyval";

export type StoredDrawingItem = {
  id: string;
  parentId: string | null;
  name: string;
  kind: "folder" | "drawing";
  updatedAt: number;
  revision: number;
  // Portable .excalidraw JSON, including embedded image files.
  scene?: string;
};

export type DrawingWorkspace = {
  version: 1;
  items: StoredDrawingItem[];
};

let indexedDBFactory: IDBFactory;
let database: Promise<IDBDatabase> | undefined;

export const configureDrawingStorage = (factory: IDBFactory) => {
  if (indexedDBFactory !== factory) {
    if (database) {
      void database.then((db) => db.close()).catch(() => {});
    }
    database = undefined;
    indexedDBFactory = factory;
  }
};

const openDatabase = (): Promise<IDBDatabase> => {
  if (!database) {
    database = new Promise<IDBDatabase>((resolve, reject) => {
      if (!indexedDBFactory) {
        reject(new Error("Drawing storage has not been initialized."));
        return;
      }
      const open = (version?: number) => {
        const request = indexedDBFactory.open("vedav-drawings", version);
        request.onerror = () => reject(request.error);
        request.onblocked = () =>
          reject(
            new Error(
              "Close other VeDav tabs and reload to finish upgrading Storage.",
            ),
          );
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains("items")) {
            const items = db.createObjectStore("items");
            // Preserve files saved by the original single-workspace schema.
            if (db.objectStoreNames.contains("workspace")) {
              const legacy = request
                .transaction!.objectStore("workspace")
                .get("workspace");
              legacy.onsuccess = () => {
                for (const item of (
                  legacy.result as DrawingWorkspace | undefined
                )?.items ?? []) {
                  items.put(item, item.id);
                }
              };
            }
          }
        };
        request.onsuccess = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains("items")) {
            const nextVersion = db.version + 1;
            db.close();
            open(nextVersion);
            return;
          }
          db.onversionchange = () => {
            db.close();
            database = undefined;
          };
          resolve(db);
        };
      };
      open();
    }).catch((error) => {
      database = undefined;
      throw error;
    });
  }
  return database!;
};

const store: UseStore = async (mode, callback) => {
  const db = await openDatabase();
  return callback(db.transaction("items", mode).objectStore("items"));
};

export const DEFAULT_DRAWING_FOLDER_ID = "vedav-default-drawings";
export const ensureDefaultDrawingFolder = (
  workspace: DrawingWorkspace,
  name: string,
) => {
  const existing = workspace.items.find(
    (item) => item.id === DEFAULT_DRAWING_FOLDER_ID && item.kind === "folder",
  );
  if (existing) {
    return existing;
  }
  const folder = addDrawingItem(workspace, null, name);
  folder.id = DEFAULT_DRAWING_FOLDER_ID;
  return folder;
};

export const readDrawingWorkspace = async (): Promise<DrawingWorkspace> => ({
  version: 1,
  items: await values<StoredDrawingItem>(store),
});

// Folder operations commit atomically, writing only records that changed.
export const changeDrawingWorkspace = <T>(
  change: (workspace: DrawingWorkspace) => T,
): Promise<T> =>
  store(
    "readwrite",
    (objectStore) =>
      new Promise<T>((resolve, reject) => {
        const transaction = objectStore.transaction;
        let result: T;
        let failure: unknown;
        transaction.oncomplete = () => resolve(result);
        transaction.onerror = transaction.onabort = () =>
          reject(
            failure ??
              transaction.error ??
              new Error("Unable to save browser storage."),
          );
        const request = objectStore.getAll();
        request.onsuccess = () => {
          try {
            const previous = new Map(
              (request.result as StoredDrawingItem[]).map((item) => [
                item.id,
                item,
              ]),
            );
            const workspace: DrawingWorkspace = {
              version: 1,
              items: [...previous.values()].map((item) => ({ ...item })),
            };
            result = change(workspace);
            for (const item of workspace.items) {
              const old = previous.get(item.id);
              if (
                !old ||
                (Object.keys(item) as (keyof StoredDrawingItem)[]).some(
                  (key) => old[key] !== item[key],
                )
              ) {
                objectStore.put(item, item.id);
              }
              previous.delete(item.id);
            }
            for (const id of previous.keys()) {
              objectStore.delete(id);
            }
          } catch (error) {
            failure = error;
            transaction.abort();
          }
        };
      }),
  );

export const cleanDrawingName = (name: string) => {
  const cleaned = Array.from(name.trim(), (char) =>
    char === "/" || char === "\\" || char.charCodeAt(0) < 32 ? "_" : char,
  ).join("");
  if (!cleaned || cleaned === "." || cleaned === "..") {
    throw new Error("Choose a name for the file or folder.");
  }
  return cleaned;
};

const requireFolder = (workspace: DrawingWorkspace, id: string | null) => {
  if (
    id &&
    !workspace.items.some((item) => item.id === id && item.kind === "folder")
  ) {
    throw new Error("This folder no longer exists. Reopen Storage to refresh.");
  }
};

const availableName = (
  workspace: DrawingWorkspace,
  parentId: string | null,
  requested: string,
  exceptId?: string,
) => {
  const name = cleanDrawingName(requested);
  const extension = name.endsWith(".excalidraw") ? ".excalidraw" : "";
  const base = extension ? name.slice(0, -extension.length) : name;
  let candidate = name;
  let count = 2;
  const occupied = new Set(
    workspace.items
      .filter((item) => item.parentId === parentId && item.id !== exceptId)
      .map((item) => item.name.toLowerCase()),
  );
  while (occupied.has(candidate.toLowerCase())) {
    candidate = `${base} (${count++})${extension}`;
  }
  return candidate;
};

export const addDrawingItem = (
  workspace: DrawingWorkspace,
  parentId: string | null,
  name: string,
  scene?: string,
) => {
  requireFolder(workspace, parentId);
  name = cleanDrawingName(name);
  const item: StoredDrawingItem = {
    id: randomId(),
    parentId,
    name: availableName(
      workspace,
      parentId,
      scene === undefined
        ? name
        : `${name.replace(/\.excalidraw(?:\.json)?$/i, "")}.excalidraw`,
    ),
    kind: scene === undefined ? "folder" : "drawing",
    updatedAt: Date.now(),
    revision: 1,
    ...(scene === undefined ? {} : { scene }),
  };
  workspace.items.push(item);
  return item;
};

// Autosaving reads and writes one record regardless of the library's size.
export const saveStoredDrawing = async (
  id: string,
  scene: string,
  revision: number,
) => {
  let saved: StoredDrawingItem;
  await update<StoredDrawingItem>(
    id,
    (item) => {
      if (!item || item.kind !== "drawing") {
        throw new Error(
          "This drawing was removed. Save a copy to keep your changes.",
        );
      }
      if (item.scene !== scene) {
        if (item.revision !== revision) {
          throw new Error(
            "This drawing changed in another tab. Save a copy to keep both versions.",
          );
        }
        item.scene = scene;
        item.updatedAt = Date.now();
        item.revision++;
      }
      saved = item;
      return item;
    },
    store,
  );
  return saved!;
};

export const drawingDescendants = (
  workspace: DrawingWorkspace,
  ids: readonly string[],
) => {
  const included = new Set(ids);
  let changed = true;
  while (changed) {
    changed = false;
    for (const item of workspace.items) {
      if (
        item.parentId &&
        included.has(item.parentId) &&
        !included.has(item.id)
      ) {
        included.add(item.id);
        changed = true;
      }
    }
  }
  return included;
};

export const moveDrawingItems = (
  workspace: DrawingWorkspace,
  ids: readonly string[],
  parentId: string | null,
) => {
  requireFolder(workspace, parentId);
  if (parentId && drawingDescendants(workspace, ids).has(parentId)) {
    throw new Error("A folder cannot be moved inside itself.");
  }
  for (const item of workspace.items.filter((item) => ids.includes(item.id))) {
    item.name = availableName(workspace, parentId, item.name, item.id);
    item.parentId = parentId;
  }
};

export const renameDrawingItem = (
  workspace: DrawingWorkspace,
  id: string,
  name: string,
) => {
  const item = workspace.items.find((item) => item.id === id);
  if (!item) {
    throw new Error("This item no longer exists.");
  }
  name = cleanDrawingName(name);
  item.name = availableName(
    workspace,
    item.parentId,
    item.kind === "drawing"
      ? `${name.replace(/\.excalidraw(?:\.json)?$/i, "")}.excalidraw`
      : name,
    id,
  );
};

export const importDrawingFiles = (
  workspace: DrawingWorkspace,
  parentId: string | null,
  files: { path: string; scene: string }[],
) => {
  requireFolder(workspace, parentId);
  const folders = new Map<string, string>();
  for (const file of files) {
    const parts = file.path.split("/").map(cleanDrawingName);
    const name = parts.pop()!;
    let parent = parentId;
    let path = "";
    for (const part of parts) {
      path += `/${part}`;
      let folderId = folders.get(path);
      if (!folderId) {
        folderId = addDrawingItem(workspace, parent, part).id;
        folders.set(path, folderId);
      }
      parent = folderId;
    }
    addDrawingItem(workspace, parent, name, file.scene);
  }
};

export const drawingArchiveEntries = (
  workspace: DrawingWorkspace,
  ids: readonly string[],
) => {
  const included = drawingDescendants(workspace, ids);
  const entries: Record<string, string> = {};
  const pathOf = (item: StoredDrawingItem): string => {
    const parent = workspace.items.find(
      (parent) => parent.id === item.parentId && included.has(parent.id),
    );
    return `${parent ? `${pathOf(parent)}/` : ""}${item.name}`;
  };
  for (const item of workspace.items.filter((item) => included.has(item.id))) {
    entries[pathOf(item) + (item.kind === "folder" ? "/" : "")] =
      item.scene ?? "";
  }
  return entries;
};
