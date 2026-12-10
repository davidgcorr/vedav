import { useEffect, useRef, useState } from "react";

import { useApp } from "@excalidraw/excalidraw/components/App";
import { Button } from "@excalidraw/excalidraw/components/Button";
import {
  LoadIcon,
  PlusIcon,
  save as saveIcon,
  downloadIcon,
  file as drawingFileIcon,
} from "@excalidraw/excalidraw/components/icons";
import { loadFromBlob } from "@excalidraw/excalidraw/data/blob";
import { serializeAsJSON } from "@excalidraw/excalidraw/data/json";
import { t } from "@excalidraw/excalidraw/i18n";

import {
  addDrawingItem,
  changeDrawingWorkspace,
  drawingArchiveEntries,
  drawingDescendants,
  importDrawingFiles,
  moveDrawingItems,
  readDrawingWorkspace,
  renameDrawingItem,
} from "../data/DrawingStorage";

import "./DrawingStoragePanel.scss";

import { CloudSyncButtons } from "./CloudSyncButtons";

import type { CloudSyncController } from "./useCloudSync";
import type { DrawingWorkspaceController } from "./useDrawingWorkspace";

const importFilesIcon = (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M12 16V3m-4 4 4-4 4 4M4 13v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6" />
  </svg>
);
const newFolderIcon = (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M20 11V8a2 2 0 0 0-2-2h-7L9 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h8m6-6v8m-4-4h8" />
  </svg>
);
const importFolderIcon = (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M20 11V8a2 2 0 0 0-2-2h-7L9 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h8m6 2V12m-4 4 4-4 4 4" />
  </svg>
);

export const DrawingStoragePanel = ({
  storage,
  cloud,
}: {
  storage: DrawingWorkspaceController;
  cloud: CloudSyncController;
}) => {
  const app = useApp();
  const { workspace } = storage;
  const [folderId, setFolderId] = useState<string | null>(
    storage.initialFolderId,
  );
  const initialNavigation = useRef(false);
  useEffect(() => {
    if (!initialNavigation.current && storage.ready) {
      setFolderId(storage.initialFolderId);
      initialNavigation.current = true;
    }
  }, [storage.ready, storage.initialFolderId]);
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState<
    "folder" | "save" | "new" | "rename" | "move" | "delete" | null
  >(null);
  const [name, setName] = useState("");
  const [destination, setDestination] = useState("");
  const filesInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    storage.setError("");
    try {
      await action();
    } catch (error) {
      storage.reportError(error);
    } finally {
      setBusy(false);
    }
  };
  const navigate = (id: string | null) => {
    setFolderId(id);
    setSelected([]);
    setSearch("");
    setEditor(null);
  };
  const ancestors = [];
  let ancestor = workspace.items.find((item) => item.id === folderId);
  while (ancestor) {
    ancestors.unshift(ancestor);
    const parentId = ancestor.parentId;
    ancestor = workspace.items.find((item) => item.id === parentId);
  }
  const items = workspace.items
    .filter(
      (item) =>
        item.parentId === folderId &&
        item.name.toLowerCase().includes(search.toLowerCase()),
    )
    .sort((a, b) =>
      a.kind === b.kind
        ? a.name.localeCompare(b.name, undefined, { numeric: true })
        : a.kind === "folder"
        ? -1
        : 1,
    );
  const excludedDestinations = drawingDescendants(workspace, selected);
  const folderPath = (id: string): string => {
    const item = workspace.items.find((item) => item.id === id)!;
    return `${item.parentId ? `${folderPath(item.parentId)}/` : ""}${
      item.name
    }`;
  };
  const download = async (ids: string[]) => {
    await storage.flush();
    const current = await readDrawingWorkspace();
    const item =
      ids.length === 1
        ? current.items.find((item) => item.id === ids[0])
        : null;
    let blob: Blob;
    let filename: string;
    if (item?.kind === "drawing") {
      blob = new Blob([item.scene!], {
        type: "application/vnd.excalidraw+json",
      });
      filename = item.name.endsWith(".excalidraw")
        ? item.name
        : `${item.name}.excalidraw`;
    } else {
      const { zip, strToU8 } = await import("fflate");
      const entries = Object.fromEntries(
        Object.entries(drawingArchiveEntries(current, ids)).map(
          ([path, scene]) => [path, new Uint8Array(strToU8(scene))],
        ),
      );
      const bytes = await new Promise<Uint8Array>((resolve, reject) =>
        zip(entries, (error, data) => (error ? reject(error) : resolve(data))),
      );
      blob = new Blob([new Uint8Array(bytes)], { type: "application/zip" });
      filename = `${item?.name ?? "drawings"}.zip`;
    }
    const url = app.ownerWindow.URL.createObjectURL(blob);
    const link = app.ownerDocument.createElement("a");
    link.href = url;
    link.download = filename;
    app.ownerDocument.body.append(link);
    link.click();
    link.remove();
    app.ownerWindow.setTimeout(
      () => app.ownerWindow.URL.revokeObjectURL(url),
      10000,
    );
  };
  const importFiles = async (files: File[]) => {
    const drawings = files.filter((file) =>
      /\.excalidraw(?:\.json)?$/i.test(file.name),
    );
    if (!drawings.length) {
      throw new Error(t("storage.noDrawings"));
    }
    // Validate the entire import before writing anything, keeping embedded assets.
    const imported: { path: string; scene: string }[] = [];
    for (const file of drawings) {
      const data = await loadFromBlob(file, null, null);
      imported.push({
        path: file.webkitRelativePath || file.name,
        scene: serializeAsJSON(
          data.elements ?? [],
          data.appState ?? {},
          data.files ?? {},
          "local",
        ),
      });
    }
    await changeDrawingWorkspace((workspace) =>
      importDrawingFiles(workspace, folderId, imported),
    );
    await storage.refresh();
  };
  const startEditor = (kind: typeof editor) => {
    setEditor(kind);
    setName(
      kind === "rename"
        ? workspace.items.find((item) => item.id === selected[0])?.name ?? ""
        : kind === "save"
        ? app.api.getName()
        : "",
    );
  };
  const submitEditor = async () => {
    if (editor === "save") {
      await storage.saveCopy(folderId, name);
    } else if (editor === "new") {
      if (app.props.isCollaborating) {
        throw new Error(t("storage.leaveCollaboration"));
      }
      const item = await changeDrawingWorkspace((workspace) =>
        addDrawingItem(
          workspace,
          folderId,
          name,
          serializeAsJSON([], {}, {}, "local"),
        ),
      );
      await storage.openDrawing(item.id);
    } else {
      await storage.flush();
      await changeDrawingWorkspace((workspace) => {
        if (editor === "folder") {
          addDrawingItem(workspace, folderId, name);
        }
        if (editor === "rename") {
          renameDrawingItem(workspace, selected[0], name);
        }
        if (editor === "move") {
          moveDrawingItems(workspace, selected, destination || null);
        }
        if (editor === "delete") {
          const removed = drawingDescendants(workspace, selected);
          workspace.items = workspace.items.filter(
            (item) => !removed.has(item.id),
          );
        }
      });
      const current = await storage.refresh();
      if (editor === "rename") {
        const item = current.items.find((item) => item.id === selected[0]);
        if (item) {
          storage.renameActive(item);
        }
      }
      if (
        editor === "delete" &&
        storage.activeId &&
        !current.items.some((item) => item.id === storage.activeId)
      ) {
        storage.detach();
      }
    }
    setEditor(null);
    setSelected([]);
  };
  return (
    <section
      className="drawing-storage"
      aria-label={t("storage.title")}
      aria-busy={busy || !storage.ready}
    >
      <header className="drawing-storage__header">
        <h2>{t("storage.title")}</h2>
        <span
          className={`drawing-storage__status drawing-storage__status--${storage.status}`}
          role="status"
          aria-label={t(`storage.${storage.status}`)}
          title={t(`storage.${storage.status}`)}
        />
        <fieldset
          disabled={busy || !storage.ready}
          className="drawing-storage__icon-toolbar"
        >
          <Button
            aria-label={t("storage.newDrawing")}
            title={t("storage.newDrawing")}
            onSelect={() => startEditor("new")}
          >
            {PlusIcon}
          </Button>
          <Button
            aria-label={t("storage.newFolder")}
            title={t("storage.newFolder")}
            onSelect={() => startEditor("folder")}
          >
            {newFolderIcon}
          </Button>
          <Button
            aria-label={t("storage.saveCopy")}
            title={t("storage.saveCopy")}
            onSelect={() => startEditor("save")}
          >
            {saveIcon}
          </Button>
          <Button
            aria-label={t("storage.importFiles")}
            title={t("storage.importFiles")}
            onSelect={() => filesInput.current?.click()}
          >
            {importFilesIcon}
          </Button>
          <Button
            aria-label={t("storage.importFolder")}
            title={t("storage.importFolder")}
            onSelect={() => folderInput.current?.click()}
          >
            {importFolderIcon}
          </Button>
        </fieldset>
      </header>
      <CloudSyncButtons cloud={cloud} disabled={busy || !storage.ready} />
      <fieldset
        disabled={busy || !storage.ready}
        className="drawing-storage__controls"
      >
        <input
          hidden
          ref={filesInput}
          type="file"
          multiple
          accept=".excalidraw,.excalidraw.json"
          aria-label={t("storage.chooseFiles")}
          onChange={(event) => {
            const files = Array.from(event.currentTarget.files ?? []);
            event.currentTarget.value = "";
            if (files.length) {
              void run(() => importFiles(files));
            }
          }}
        />
        <input
          hidden
          ref={(node) => {
            folderInput.current = node;
            node?.setAttribute("webkitdirectory", "");
          }}
          type="file"
          multiple
          aria-label={t("storage.chooseFolder")}
          onChange={(event) => {
            const files = Array.from(event.currentTarget.files ?? []);
            event.currentTarget.value = "";
            if (files.length) {
              void run(() => importFiles(files));
            }
          }}
        />
        <nav
          className="drawing-storage__breadcrumbs"
          aria-label={t("storage.path")}
        >
          <button type="button" onClick={() => navigate(null)}>
            {t("storage.allFiles")}
          </button>
          {ancestors.map((item) => (
            <span key={item.id}>
              {" "}
              /{" "}
              <button type="button" onClick={() => navigate(item.id)}>
                {item.name}
              </button>
            </span>
          ))}
        </nav>
        <input
          type="search"
          value={search}
          placeholder={t("storage.search")}
          aria-label={t("storage.search")}
          onChange={(event) => setSearch(event.currentTarget.value)}
        />
        <div className="drawing-storage__selection">
          <label>
            <input
              type="checkbox"
              aria-label={t("storage.selectAll")}
              checked={
                items.length > 0 &&
                items.every((item) => selected.includes(item.id))
              }
              onChange={(event) =>
                setSelected(
                  event.currentTarget.checked
                    ? items.map((item) => item.id)
                    : [],
                )
              }
            />
          </label>
          <button
            type="button"
            title={t("storage.downloadFolder")}
            aria-label={t("storage.downloadFolder")}
            onClick={() => {
              void run(() =>
                download(
                  folderId
                    ? [folderId]
                    : workspace.items
                        .filter((item) => !item.parentId)
                        .map((item) => item.id),
                ),
              );
            }}
            disabled={!workspace.items.length}
          >
            {downloadIcon}
          </button>
        </div>
        {selected.length > 0 && (
          <div className="drawing-storage__actions">
            <Button
              onSelect={() => {
                void run(() => download(selected));
              }}
            >
              {t("storage.download")}
            </Button>
            <Button
              onSelect={() => startEditor("rename")}
              disabled={selected.length !== 1}
            >
              {t("storage.rename")}
            </Button>
            <Button
              onSelect={() => {
                setDestination(folderId ?? "");
                startEditor("move");
              }}
            >
              {t("storage.move")}
            </Button>
            <Button onSelect={() => startEditor("delete")}>
              {t("storage.delete")}
            </Button>
          </div>
        )}
        {editor && (
          <form
            className="drawing-storage__editor"
            onSubmit={(event) => {
              event.preventDefault();
              void run(submitEditor);
            }}
          >
            {editor === "delete" ? (
              <p>{t("storage.deleteConfirm", { count: selected.length })}</p>
            ) : editor === "move" ? (
              <label>
                {t("storage.destination")}
                <select
                  aria-label={t("storage.destination")}
                  value={destination}
                  onChange={(event) =>
                    setDestination(event.currentTarget.value)
                  }
                >
                  <option value="">{t("storage.allFiles")}</option>
                  {workspace.items
                    .filter(
                      (item) =>
                        item.kind === "folder" &&
                        !excludedDestinations.has(item.id),
                    )
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        {folderPath(item.id)}
                      </option>
                    ))}
                </select>
              </label>
            ) : (
              <label>
                {t("storage.name")}
                <input
                  autoFocus
                  required
                  value={name}
                  onChange={(event) => setName(event.currentTarget.value)}
                />
              </label>
            )}
            <div className="drawing-storage__toolbar">
              <Button type="submit" onSelect={() => {}}>
                {t(editor === "delete" ? "storage.delete" : "storage.save")}
              </Button>
              <Button onSelect={() => setEditor(null)}>
                {t("storage.cancel")}
              </Button>
            </div>
          </form>
        )}
        <ul className="drawing-storage__files" aria-label={t("storage.files")}>
          {items.map((item) => (
            <li
              key={item.id}
              className={item.id === storage.activeId ? "is-active" : ""}
            >
              <input
                type="checkbox"
                aria-label={t("storage.selectItem", { name: item.name })}
                checked={selected.includes(item.id)}
                onChange={(event) =>
                  setSelected(
                    event.currentTarget.checked
                      ? [...selected, item.id]
                      : selected.filter((id) => id !== item.id),
                  )
                }
              />
              <button
                type="button"
                aria-current={item.id === storage.activeId ? "page" : undefined}
                onClick={() => {
                  if (item.kind === "folder") {
                    navigate(item.id);
                  } else {
                    void run(async () => {
                      if (app.props.isCollaborating) {
                        throw new Error(t("storage.leaveCollaboration"));
                      }
                      await storage.openDrawing(item.id);
                    });
                  }
                }}
              >
                {item.kind === "folder" ? LoadIcon : drawingFileIcon}
                <span>
                  <strong>{item.name}</strong>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {!items.length && (
          <p className="drawing-storage__empty">
            {t(search ? "storage.noResults" : "storage.empty")}
          </p>
        )}
      </fieldset>
      {storage.error && (
        <p role="alert" className="drawing-storage__error">
          {storage.error}
        </p>
      )}
    </section>
  );
};
