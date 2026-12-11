import { useCallback, useEffect, useRef, useState } from "react";

import { getCommonBounds } from "@excalidraw/element/bounds";
import { t } from "@excalidraw/excalidraw/i18n";
import { CaptureUpdateAction } from "@excalidraw/element";
import { useUIAppState } from "@excalidraw/excalidraw/context/ui-appState";
import { useApp } from "@excalidraw/excalidraw/components/App";
import { loadFromBlob } from "@excalidraw/excalidraw/data/blob";
import { serializeAsJSON } from "@excalidraw/excalidraw/data/json";

import {
  addDrawingItem,
  configureDrawingStorage,
  DEFAULT_DRAWING_FOLDER_ID,
  ensureDefaultDrawingFolder,
  changeDrawingWorkspace,
  readDrawingWorkspace,
  saveStoredDrawing,
  renameDrawingItem,
} from "../data/DrawingStorage";

import type {
  DrawingWorkspace,
  StoredDrawingItem,
} from "../data/DrawingStorage";

const titleOf = (item: StoredDrawingItem) =>
  item.name.replace(/\.excalidraw$/i, "");

// Reloading can normalize file timestamps and export preferences without editing
// the drawing. Match document revisions so that this does not create duplicates.
const sameDrawingContent = (left: string | undefined, right: string) => {
  const fingerprint = (source: string) => {
    const data = JSON.parse(source);
    return JSON.stringify({
      elements: data.elements.map(
        (element: { id: string; version: number; versionNonce: number }) => [
          element.id,
          element.version,
          element.versionNonce,
        ],
      ),
      background: data.appState?.viewBackgroundColor,
      gridSize: data.appState?.gridSize,
      measurementScale: data.appState?.measurementScale ?? 1,
      files: Object.entries(data.files ?? {})
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([id, file]) => [id, (file as { dataURL: string }).dataURL]),
    });
  };
  try {
    return !!left && fingerprint(left) === fingerprint(right);
  } catch {
    return false;
  }
};

export const useDrawingWorkspace = () => {
  const app = useApp();
  configureDrawingStorage(app.ownerWindow.indexedDB);
  const { openSidebar } = useUIAppState();
  const [workspace, setWorkspace] = useState<DrawingWorkspace>({
    version: 1,
    items: [],
  });
  const [ready, setReady] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [status, setStatus] = useState<"saved" | "saving" | "unsaved">("saved");
  const [error, setError] = useState("");
  const active = useRef<StoredDrawingItem | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const pending = useRef<Promise<unknown>>(Promise.resolve());
  const loadingScene = useRef(false);
  const recovery = useRef(true);
  const snapshot = useRef<DrawingWorkspace | null>(null);
  const remember = useCallback(
    (item: StoredDrawingItem | null) => {
      try {
        if (item) {
          app.ownerWindow.sessionStorage.setItem(
            "vedav-active-drawing",
            JSON.stringify({ id: item.id, revision: item.revision }),
          );
        } else {
          app.ownerWindow.sessionStorage.removeItem("vedav-active-drawing");
        }
      } catch {
        /* IndexedDB saving still works if session storage is disabled. */
      }
    },
    [app],
  );
  const assertAssetsReady = useCallback(() => {
    const files = app.api.getFiles();
    if (
      app.scene
        .getNonDeletedElements()
        .some(
          (element) =>
            element.type === "image" &&
            element.fileId &&
            !files[element.fileId],
        )
    ) {
      throw new Error(
        "Some images are still loading or unavailable. Wait for them before saving or switching drawings.",
      );
    }
  }, [app]);
  const serialize = useCallback(
    () =>
      serializeAsJSON(
        app.scene.getNonDeletedElements(),
        app.state,
        app.api.getFiles(),
        "local",
      ),
    [app],
  );
  const refresh = useCallback(async () => {
    const data = await readDrawingWorkspace();
    snapshot.current = data;
    setWorkspace(data);
    return data;
  }, []);

  const reportError = useCallback((error: unknown) => {
    setStatus("unsaved");
    setError(error instanceof Error ? error.message : String(error));
  }, []);

  const recover = useCallback(
    (workspace: DrawingWorkspace) => {
      if (
        !recovery.current ||
        active.current ||
        app.state.isLoading ||
        !app.state.name ||
        app.props.isCollaborating
      ) {
        return;
      }
      let hint: { id: string; revision: number } | null = null;
      try {
        hint = JSON.parse(
          app.ownerWindow.sessionStorage.getItem("vedav-active-drawing") ??
            "null",
        );
      } catch {
        /* Optional session hint. */
      }
      const item = workspace.items.find(
        (item) =>
          item.kind === "drawing" &&
          titleOf(item) === app.state.name &&
          (hint ? item.id === hint.id : item.scene === serialize()),
      );
      if (
        item &&
        (!hint ||
          hint.revision === item.revision ||
          sameDrawingContent(item.scene, serialize()))
      ) {
        active.current = item;
        setActiveId(item.id);
        recovery.current = false;
        remember(item);
      }
    },
    [app, remember, serialize],
  );

  const flush = useCallback(async () => {
    app.ownerWindow.clearTimeout(timer.current);
    timer.current = undefined;
    const item = active.current;
    if (item) {
      assertAssetsReady();
    }
    const scene = serialize();
    const task = pending.current
      .catch(() => {})
      .then(async () => {
        if (!item || active.current?.id !== item.id) {
          return;
        }
        if (scene === active.current.scene) {
          setStatus("saved");
          return;
        }
        setStatus("saving");
        const saved = await saveStoredDrawing(
          item.id,
          scene,
          active.current.revision,
        );
        active.current = saved;
        remember(saved);
        setStatus("saved");
        setError("");
        setWorkspace((workspace) => ({
          ...workspace,
          items: workspace.items.map((item) =>
            item.id === saved.id ? saved : item,
          ),
        }));
      });
    pending.current = task;
    await task;
  }, [app, serialize, assertAssetsReady, remember]);

  const initializeCurrent = useCallback(async () => {
    const task = pending.current
      .catch(() => {})
      .then(async () => {
        if (
          app.state.isLoading ||
          app.props.isCollaborating ||
          active.current
        ) {
          return;
        }
        if (snapshot.current) {
          recover(snapshot.current);
        }
        if (active.current) {
          return;
        }
        assertAssetsReady();
        const scene = serialize();
        let hint: { id: string; revision: number } | null = null;
        try {
          hint = JSON.parse(
            app.ownerWindow.sessionStorage.getItem("vedav-active-drawing") ??
              "null",
          );
        } catch {
          /* Optional recovery hint. */
        }

        const item = await changeDrawingWorkspace((workspace) => {
          const folder = ensureDefaultDrawingFolder(
            workspace,
            t("storage.defaultFolder"),
          );
          const remembered =
            hint &&
            workspace.items.find(
              (item) =>
                item.id === hint!.id &&
                item.kind === "drawing" &&
                titleOf(item) === app.state.name &&
                item.revision === hint!.revision,
            );
          return (
            (remembered ||
              workspace.items.find(
                (item) =>
                  item.kind === "drawing" &&
                  sameDrawingContent(item.scene, scene) &&
                  (!app.state.name || titleOf(item) === app.state.name),
              )) ??
            addDrawingItem(
              workspace,
              folder.id,
              app.state.name || app.props.name || t("labels.untitled"),
              scene,
            )
          );
        });
        active.current = item;
        recovery.current = false;
        remember(item);
        setActiveId(item.id);
        app.setAppState({ name: titleOf(item) });
        setStatus("saved");
        setError("");
        await refresh();
        setReady(true);
      });
    pending.current = task;
    await task;
    if (active.current) {
      await flush();
    }
  }, [app, assertAssetsReady, serialize, remember, refresh, recover, flush]);

  useEffect(() => {
    let disposed = false;
    void refresh()
      .then(async (workspace) => {
        if (disposed) {
          return;
        }
        await changeDrawingWorkspace((workspace) =>
          ensureDefaultDrawingFolder(workspace, t("storage.defaultFolder")),
        );
        recover(workspace);
        await initializeCurrent();
        await refresh();
        setReady(true);
      })
      .catch(reportError);
    const onFocus = () => {
      void refresh().catch(reportError);
    };
    app.ownerWindow.addEventListener("focus", onFocus);
    return () => {
      disposed = true;
      app.ownerWindow.removeEventListener("focus", onFocus);
    };
  }, [app, refresh, recover, reportError, initializeCurrent]);

  useEffect(() => {
    if (openSidebar?.name === "default" && !openSidebar.tab) {
      app.setAppState({ openSidebar: { name: "default", tab: "storage" } });
    }
    if (openSidebar?.name === "default" && openSidebar.tab === "storage") {
      void refresh().catch(reportError);
    }
  }, [app, openSidebar?.name, openSidebar?.tab, refresh, reportError]);

  useEffect(() => {
    const unsubscribe = app.api.onChange(() => {
      if (loadingScene.current) {
        return;
      }
      if (!active.current && snapshot.current) {
        recover(snapshot.current);
      }
      if (!active.current) {
        void initializeCurrent().catch(reportError);
        return;
      }
      // Loading an unrelated disk file must never overwrite a stored drawing.
      if (
        app.props.isCollaborating ||
        app.state.name !== titleOf(active.current)
      ) {
        active.current = null;
        recovery.current = false;
        remember(null);
        setActiveId(null);
        app.ownerWindow.clearTimeout(timer.current);
        if (!app.props.isCollaborating) {
          void initializeCurrent().catch(reportError);
        }
        return;
      }
      if (serialize() === active.current.scene) {
        return;
      }
      setStatus("saving");
      app.ownerWindow.clearTimeout(timer.current);
      timer.current = app.ownerWindow.setTimeout(() => {
        void flush().catch(reportError);
      }, 400);
    });
    const onPageHide = () => {
      void flush().catch(reportError);
    };
    const onVisibilityChange = () => {
      if (app.ownerDocument.visibilityState === "hidden") {
        onPageHide();
      }
    };
    app.ownerWindow.addEventListener("pagehide", onPageHide);
    app.ownerDocument.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      unsubscribe();
      app.ownerWindow.clearTimeout(timer.current);
      app.ownerWindow.removeEventListener("pagehide", onPageHide);
      app.ownerDocument.removeEventListener(
        "visibilitychange",
        onVisibilityChange,
      );
      void flush().catch(reportError);
    };
  }, [
    app,
    flush,
    reportError,
    serialize,
    recover,
    remember,
    initializeCurrent,
  ]);

  const saveCopy = async (parentId: string | null, name: string) => {
    await pending.current.catch(() => {});
    assertAssetsReady();
    const scene = serialize();
    const item = await changeDrawingWorkspace((workspace) =>
      addDrawingItem(workspace, parentId, name, scene),
    );
    active.current = item;
    recovery.current = false;
    remember(item);
    setActiveId(item.id);
    app.setAppState({ name: titleOf(item), fileHandle: null });
    setStatus("saved");
    setError("");
    await refresh();
  };

  const keepCurrent = async () => {
    await flush();
    if (!active.current && app.scene.getNonDeletedElements().length) {
      await saveCopy(null, app.api.getName());
    }
  };

  const openDrawing = async (id: string) => {
    const workspace = await readDrawingWorkspace();
    const item = workspace.items.find(
      (item) => item.id === id && item.kind === "drawing",
    );
    if (!item?.scene) {
      throw new Error("This drawing no longer exists.");
    }
    if (active.current?.id === id) {
      await flush();
      return;
    }
    const data = await loadFromBlob(new Blob([item.scene]), null, null);
    await keepCurrent();
    loadingScene.current = true;
    try {
      active.current = item;
      recovery.current = false;
      remember(item);
      setActiveId(item.id);
      app.api.addFiles(Object.values(data.files ?? {}));
      app.api.updateScene({
        elements: data.elements ?? [],
        appState: {
          name: titleOf(item),
          fileHandle: null,
          viewBackgroundColor: data.appState?.viewBackgroundColor,
          gridSize: data.appState?.gridSize,
          gridStep: data.appState?.gridStep,
          measurementScale: data.appState?.measurementScale ?? 1,
          selectedElementIds: {},
          selectedGroupIds: {},
        },
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
      app.api.history.clear();
      if (data.elements?.length) {
        app.api.setViewport({
          target: getCommonBounds(data.elements),
          fit: "scale-down",
        });
      }
      // Restoring older files may normalize element properties.
      active.current = { ...item, scene: serialize() };
      setStatus("saved");
      setError("");
      await refresh();
    } finally {
      loadingScene.current = false;
    }
  };

  const reconcileCloud = async () => {
    const workspace = await readDrawingWorkspace();
    const previous = active.current;
    const updated = workspace.items.find((item) => item.id === previous?.id);
    if (!previous) {
      await refresh();
      return;
    }
    if (!updated || serialize() !== previous.scene) {
      // A user can keep editing while network requests are in flight. Preserve
      // that live canvas before adopting any incoming cloud revision/deletion.
      if (!updated || updated.scene !== previous.scene) {
        await changeDrawingWorkspace((workspace) =>
          ensureDefaultDrawingFolder(workspace, t("storage.defaultFolder")),
        );
        await saveCopy(
          previous.parentId &&
            workspace.items.some((item) => item.id === previous.parentId)
            ? previous.parentId
            : DEFAULT_DRAWING_FOLDER_ID,
          `${titleOf(previous)} (local conflict)`,
        );
      }
      await refresh();
      return;
    }
    if (updated.scene === previous.scene) {
      active.current = {
        ...previous,
        name: updated.name,
        parentId: updated.parentId,
        revision: updated.revision,
      };
      app.setAppState({ name: titleOf(updated) });
      remember(active.current);
      await refresh();
      return;
    }
    const data = await loadFromBlob(new Blob([updated.scene!]), null, null);
    // Check once more after async parsing before replacing the visible canvas.
    if (active.current?.id !== previous.id) {
      await refresh();
      return;
    }
    if (serialize() !== previous.scene) {
      await changeDrawingWorkspace((workspace) =>
        ensureDefaultDrawingFolder(workspace, t("storage.defaultFolder")),
      );
      await saveCopy(
        DEFAULT_DRAWING_FOLDER_ID,
        `${titleOf(previous)} (local conflict)`,
      );
      await refresh();
      return;
    }
    loadingScene.current = true;
    try {
      active.current = updated;
      remember(updated);
      app.api.addFiles(Object.values(data.files ?? {}));
      app.api.updateScene({
        elements: data.elements ?? [],
        appState: {
          name: titleOf(updated),
          fileHandle: null,
          viewBackgroundColor: data.appState?.viewBackgroundColor,
          gridSize: data.appState?.gridSize,
          gridStep: data.appState?.gridStep,
          measurementScale: data.appState?.measurementScale ?? 1,
          selectedElementIds: {},
          selectedGroupIds: {},
        },
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
      app.api.history.clear();
      await refresh();
    } finally {
      loadingScene.current = false;
    }
  };

  const renameCurrent = async (name: string) => {
    await initializeCurrent();
    await flush();
    const task = pending.current
      .catch(() => {})
      .then(async () => {
        const item = active.current;
        if (!item) {
          throw new Error(
            "The drawing is still loading. Try renaming it again.",
          );
        }
        setStatus("saving");
        const renamed = await changeDrawingWorkspace((workspace) => {
          renameDrawingItem(workspace, item.id, name);
          return workspace.items.find((candidate) => candidate.id === item.id)!;
        });
        if (active.current?.id === item.id) {
          active.current = { ...active.current, name: renamed.name };
          remember(active.current);
          app.setAppState({ name: titleOf(renamed), fileHandle: null });
        }
        await refresh();
        setStatus("saved");
        setError("");
        return titleOf(renamed);
      });
    pending.current = task;
    try {
      return await task;
    } catch (error) {
      reportError(error);
      throw error;
    }
  };

  return {
    workspace,
    defaultFolderId: DEFAULT_DRAWING_FOLDER_ID,
    initialFolderId:
      workspace.items.find((item) => item.id === activeId)?.parentId ??
      DEFAULT_DRAWING_FOLDER_ID,
    ready,
    activeId,
    status,
    error,
    setError,
    reportError,
    refresh,
    flush,
    saveCopy,
    openDrawing,
    renameCurrent,
    reconcileCloud,
    detach: () => {
      active.current = null;
      recovery.current = false;
      remember(null);
      setActiveId(null);
    },
    renameActive: (item: StoredDrawingItem) => {
      if (active.current?.id === item.id) {
        active.current = { ...active.current, name: item.name };
        app.setAppState({ name: titleOf(item) });
      }
    },
  };
};

export type DrawingWorkspaceController = ReturnType<typeof useDrawingWorkspace>;
