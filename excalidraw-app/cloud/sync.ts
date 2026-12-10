import {
  addDrawingItem,
  changeDrawingWorkspace,
  readDrawingWorkspace,
} from "../data/DrawingStorage";

import {
  baseName,
  CloudConflictError,
  parentPath,
  validCloudPath,
} from "./types";

import type {
  DrawingWorkspace,
  StoredDrawingItem,
} from "../data/DrawingStorage";
import type { CloudAdapter, CloudEntry, SyncBaseline } from "./types";

export const cloudSceneFingerprint = (scene: string) => {
  const data = JSON.parse(scene);
  delete data.source;
  for (const file of Object.values(data.files ?? {})) {
    delete (file as Record<string, unknown>).lastRetrieved;
  }
  const ordered = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.map(ordered)
      : value && typeof value === "object"
      ? Object.fromEntries(
          Object.entries(value)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([key, child]) => [key, ordered(child)]),
        )
      : value;
  return JSON.stringify(ordered(data));
};
export const drawingPaths = (workspace: DrawingWorkspace) => {
  const byId = new Map(workspace.items.map((item) => [item.id, item]));
  const paths = new Map<string, StoredDrawingItem>();
  const pathOf = (
    item: StoredDrawingItem,
    seen = new Set<string>(),
  ): string => {
    if (seen.has(item.id)) {
      throw new Error("A drawing folder contains a cycle.");
    }
    seen.add(item.id);
    const parent = item.parentId ? byId.get(item.parentId) : undefined;
    return `${parent ? `${pathOf(parent, seen)}/` : ""}${item.name}`;
  };
  for (const item of workspace.items) {
    const path = pathOf(item);
    if (!validCloudPath(path) || paths.has(path)) {
      throw new Error(
        "Rename duplicate or invalid local folder paths before syncing.",
      );
    }
    paths.set(path, item);
  }
  return paths;
};

type LocalChange =
  | { type: "put"; path: string; scene: string; expected?: StoredDrawingItem }
  | { type: "remove"; path: string; expected: StoredDrawingItem }
  | { type: "fork"; path: string; to: string; expected: StoredDrawingItem };

export const synchronizeDrawings = async ({
  adapter,
  baseline,
  hash,
  validateScene,
  cancelled = () => false,
}: {
  adapter: CloudAdapter;
  baseline: SyncBaseline;
  hash: (text: string) => Promise<string>;
  validateScene: (scene: string) => Promise<string>;
  cancelled?: () => boolean;
}) => {
  const check = () => {
    if (cancelled()) {
      throw new Error("Cloud sync was disconnected.");
    }
  };
  const local = drawingPaths(await readDrawingWorkspace());
  const remote = new Map(
    (await adapter.list()).map((entry) => [entry.path, entry]),
  );
  check();
  const next: SyncBaseline = Object.create(null);
  const changes: LocalChange[] = [];
  const createFolders = new Set<string>();
  let conflicts = 0;
  const digest = (scene: string) => hash(cloudSceneFingerprint(scene));
  const remember = (entry: CloudEntry, contentHash: string) => {
    next[entry.path] = {
      hash: contentHash,
      remoteId: entry.id,
      version: entry.version,
      kind: entry.kind,
    };
  };
  const read = async (entry: CloudEntry) => {
    const raw = await adapter.read(entry);
    check();
    return validateScene(raw);
  };
  const conflictCopy = async (
    path: string,
    item: StoredDrawingItem,
    remoteEntry: CloudEntry,
  ) => {
    // Never replace an uncertain cloud revision: publish the local edit under a
    // new name, retain the cloud version, and make both available locally.
    const current = (await adapter.list()).find(
      (entry) => entry.path === path && entry.kind === "drawing",
    );
    if (!current) {
      throw new CloudConflictError(
        "The cloud file moved during sync. Sync again.",
      );
    }
    remoteEntry = current;
    const remoteScene = await read(remoteEntry);
    const stem = path.replace(/\.excalidraw$/i, "");
    let target: string;
    do {
      target = `${stem} (conflict ${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 8)}).excalidraw`;
    } while (local.has(target) || remote.has(target));
    check();
    const uploaded = await adapter.write(target, item.scene!);
    remember(uploaded, await digest(item.scene!));
    remember(remoteEntry, await digest(remoteScene));
    changes.push(
      { type: "fork", path, to: target, expected: item },
      { type: "put", path, scene: remoteScene },
    );
    conflicts++;
  };
  const paths = [...new Set([...local.keys(), ...remote.keys()])].sort(
    (a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b),
  );
  for (const path of paths) {
    check();
    const item = local.get(path);
    const entry = remote.get(path);
    const base = Object.prototype.hasOwnProperty.call(baseline, path)
      ? baseline[path]
      : undefined;
    if (item?.kind === "folder" || entry?.kind === "folder") {
      if (item && entry && item.kind !== entry.kind) {
        throw new Error(
          `A file and folder share the path “${path}”. Rename one and sync again.`,
        );
      }
      if (item && !entry) {
        // Missing remote folders are recreated only if local files need them.
        if (!base) {
          remember(await adapter.mkdir(path), "folder");
        }
      } else if (entry) {
        remember(entry, "folder");
        if (!item && !base) {
          createFolders.add(path);
        }
      }
      continue;
    }
    if (item && !entry) {
      const localHash = await digest(item.scene!);
      if (base && localHash === base.hash) {
        changes.push({ type: "remove", path, expected: item });
      } else {
        try {
          remember(await adapter.write(path, item.scene!), localHash);
        } catch (error) {
          if (!(error instanceof CloudConflictError)) {
            throw error;
          }
          const appeared = (await adapter.list()).find(
            (candidate) => candidate.path === path,
          );
          if (!appeared) {
            throw error;
          }
          await conflictCopy(path, item, appeared);
        }
      }
      continue;
    }
    if (!item && entry) {
      if (
        base &&
        entry.id === base.remoteId &&
        entry.version === base.version
      ) {
        try {
          await adapter.trash(entry);
        } catch (error) {
          if (!(error instanceof CloudConflictError)) {
            throw error;
          }
          // A concurrent edit wins over a pending deletion.
          const current = (await adapter.list()).find(
            (candidate) => candidate.path === path,
          );
          if (current) {
            const scene = await read(current);
            changes.push({ type: "put", path, scene });
            remember(current, await digest(scene));
            conflicts++;
          }
        }
      } else {
        const scene = await read(entry);
        changes.push({ type: "put", path, scene });
        remember(entry, await digest(scene));
      }
      continue;
    }
    if (!item || !entry) {
      continue;
    }
    const localHash = await digest(item.scene!);
    const remoteUnchanged =
      !!base && entry.id === base.remoteId && entry.version === base.version;
    const remoteScene = remoteUnchanged ? undefined : await read(entry);
    const remoteHash = remoteUnchanged ? base.hash : await digest(remoteScene!);
    if (localHash === remoteHash) {
      remember(entry, localHash);
    } else if (base && localHash === base.hash) {
      const scene = remoteScene ?? (await read(entry));
      changes.push({ type: "put", path, scene, expected: item });
      remember(entry, await digest(scene));
    } else if (base && remoteHash === base.hash) {
      try {
        remember(await adapter.write(path, item.scene!, entry), localHash);
      } catch (error) {
        if (!(error instanceof CloudConflictError)) {
          throw error;
        }
        await conflictCopy(path, item, entry);
      }
    } else {
      await conflictCopy(path, item, entry);
    }
  }
  check();
  await changeDrawingWorkspace((workspace) => {
    check();
    const folder = (path: string): string | null => {
      if (!path) {
        return null;
      }
      const existing = drawingPaths(workspace).get(path);
      if (existing?.kind === "folder") {
        return existing.id;
      }
      return addDrawingItem(workspace, folder(parentPath(path)), baseName(path))
        .id;
    };
    for (const path of createFolders) {
      folder(path);
    }
    for (const change of changes) {
      const current =
        change.type === "put"
          ? change.expected &&
            workspace.items.find((item) => item.id === change.expected!.id)
          : workspace.items.find((item) => item.id === change.expected.id);
      if (change.type === "fork") {
        if (
          current &&
          drawingPaths(workspace).get(change.path)?.id === current.id
        ) {
          current.name = baseName(change.to);
          current.parentId = folder(parentPath(change.to));
        }
      } else if (change.type === "remove") {
        if (
          current &&
          current.scene === change.expected.scene &&
          current.name === change.expected.name &&
          current.parentId === change.expected.parentId
        ) {
          workspace.items = workspace.items.filter(
            (item) => item.id !== current.id,
          );
        }
      } else if (
        current &&
        change.expected &&
        current.scene === change.expected.scene &&
        current.name === change.expected.name &&
        current.parentId === change.expected.parentId
      ) {
        current.scene = change.scene;
        current.revision++;
        current.updatedAt = Date.now();
      } else {
        const existing = drawingPaths(workspace).get(change.path);
        if (existing?.scene !== change.scene) {
          addDrawingItem(
            workspace,
            folder(parentPath(change.path)),
            baseName(change.path),
            change.scene,
          );
        }
      }
    }
    // Reflect remote folder removals only once their unchanged files are gone.
    for (const [path, item] of [...local].reverse()) {
      if (
        item.kind === "folder" &&
        Object.prototype.hasOwnProperty.call(baseline, path) &&
        !remote.has(path) &&
        !workspace.items.some((child) => child.parentId === item.id)
      ) {
        workspace.items = workspace.items.filter(
          (candidate) => candidate.id !== item.id,
        );
      }
    }
  });
  return { baseline: next, conflicts };
};
