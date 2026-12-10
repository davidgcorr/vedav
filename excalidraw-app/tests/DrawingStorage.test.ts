import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

import {
  addDrawingItem,
  configureDrawingStorage,
  changeDrawingWorkspace,
  drawingArchiveEntries,
  drawingDescendants,
  importDrawingFiles,
  moveDrawingItems,
  readDrawingWorkspace,
  renameDrawingItem,
  saveStoredDrawing,
} from "../data/DrawingStorage";

const newFactory = () =>
  new (document.defaultView!.indexedDB.constructor as { new (): IDBFactory })();

describe("drawing workspace persistence", () => {
  beforeEach(async () => {
    configureDrawingStorage(newFactory());
    await changeDrawingWorkspace((workspace) => {
      workspace.items = [];
    });
  });

  it("upgrades the legacy workspace schema without deleting drawings or images", async () => {
    const factory = newFactory();
    const scene = JSON.stringify({
      files: { image: { dataURL: "data:image/png;base64,abc" } },
    });
    await new Promise<void>((resolve, reject) => {
      const request = factory.open("vedav-drawings", 1);
      request.onupgradeneeded = () => {
        const legacyStore = request.result.createObjectStore("workspace");
        legacyStore.put(
          {
            version: 1,
            items: [
              {
                id: "legacy",
                parentId: null,
                name: "legacy.excalidraw",
                kind: "drawing",
                scene,
                revision: 1,
                updatedAt: 1,
              },
            ],
          },
          "workspace",
        );
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
    });
    configureDrawingStorage(factory);
    expect((await readDrawingWorkspace()).items).toMatchObject([
      { id: "legacy", scene },
    ]);
    await saveStoredDrawing("legacy", "updated", 1);
    expect((await readDrawingWorkspace()).items[0]).toMatchObject({
      scene: "updated",
      revision: 2,
    });
  });

  it("persists nested folders and complete drawings, keeping image files in downloads", async () => {
    const scene = JSON.stringify({
      type: "excalidraw",
      elements: [{ id: "image", fileId: "asset" }],
      files: { asset: { dataURL: "data:image/png;base64,abc" } },
    });
    await changeDrawingWorkspace((workspace) => {
      importDrawingFiles(workspace, null, [
        { path: "Project/Diagrams/one.excalidraw", scene },
        { path: "Project/two.excalidraw", scene },
      ]);
    });
    const workspace = await readDrawingWorkspace();
    expect(workspace.items).toHaveLength(4);
    const project = workspace.items.find((item) => item.name === "Project")!;
    const entries = drawingArchiveEntries(workspace, [project.id]);
    const zip = zipSync(
      Object.fromEntries(
        Object.entries(entries).map(([path, content]) => [
          path,
          strToU8(content, true),
        ]),
      ),
    );
    const restored = unzipSync(zip);
    expect(Object.keys(restored).sort()).toEqual([
      "Project/",
      "Project/Diagrams/",
      "Project/Diagrams/one.excalidraw",
      "Project/two.excalidraw",
    ]);
    expect(
      JSON.parse(strFromU8(restored["Project/Diagrams/one.excalidraw"])).files
        .asset.dataURL,
    ).toContain("base64,abc");
  });

  it("keeps duplicate imports independent and never overwrites an existing drawing", async () => {
    await changeDrawingWorkspace((workspace) => {
      importDrawingFiles(workspace, null, [
        { path: "Folder/a.excalidraw", scene: "first" },
      ]);
      importDrawingFiles(workspace, null, [
        { path: "Folder/a.excalidraw", scene: "second" },
      ]);
      addDrawingItem(workspace, null, "copy.excalidraw", "one");
      addDrawingItem(workspace, null, "copy.excalidraw", "two");
    });
    const workspace = await readDrawingWorkspace();
    expect(workspace.items.map((item) => item.name).sort()).toEqual([
      "Folder",
      "Folder (2)",
      "a.excalidraw",
      "a.excalidraw",
      "copy (2).excalidraw",
      "copy.excalidraw",
    ]);
    expect(
      workspace.items
        .filter((item) => item.kind === "drawing")
        .map((item) => item.scene)
        .sort(),
    ).toEqual(["first", "one", "second", "two"]);
  });

  it("serializes concurrent writes and rejects stale edits without losing either version", async () => {
    const item = await changeDrawingWorkspace((workspace) =>
      addDrawingItem(workspace, null, "drawing", "original"),
    );
    const results = await Promise.allSettled([
      saveStoredDrawing(item.id, "first tab", 1),
      saveStoredDrawing(item.id, "second tab", 1),
    ]);
    expect(results.map((result) => result.status)).toEqual([
      "fulfilled",
      "rejected",
    ]);
    const stored = (await readDrawingWorkspace()).items[0];
    expect(stored.scene).toBe("first tab");
    expect(stored.revision).toBe(2);
    await expect(
      saveStoredDrawing(item.id, "first tab", 1),
    ).resolves.toMatchObject({ revision: 2 });
  });

  it("moves and renames files, rejects folder cycles, and deletes whole subtrees", async () => {
    const ids = await changeDrawingWorkspace((workspace) => {
      const parent = addDrawingItem(workspace, null, "parent");
      const child = addDrawingItem(workspace, parent.id, "child");
      const file = addDrawingItem(workspace, child.id, "a", "scene");
      const destination = addDrawingItem(workspace, null, "destination");
      renameDrawingItem(workspace, file.id, "renamed");
      return { parent, child, file, destination };
    });
    await expect(
      changeDrawingWorkspace((workspace) =>
        moveDrawingItems(workspace, [ids.parent.id], ids.child.id),
      ),
    ).rejects.toThrow("inside itself");
    await changeDrawingWorkspace((workspace) =>
      moveDrawingItems(workspace, [ids.child.id], ids.destination.id),
    );
    expect(
      (await readDrawingWorkspace()).items.find(
        (item) => item.id === ids.file.id,
      )?.name,
    ).toBe("renamed.excalidraw");
    await changeDrawingWorkspace((workspace) => {
      const removed = drawingDescendants(workspace, [ids.destination.id]);
      workspace.items = workspace.items.filter((item) => !removed.has(item.id));
    });
    expect(
      (await readDrawingWorkspace()).items.map((item) => item.name),
    ).toEqual(["parent"]);
  });

  it("rolls back a failed batch import and keeps empty folders in archives", async () => {
    await changeDrawingWorkspace((workspace) =>
      addDrawingItem(workspace, null, "empty"),
    );
    await expect(
      changeDrawingWorkspace((workspace) =>
        importDrawingFiles(workspace, null, [
          { path: "good.excalidraw", scene: "good" },
          { path: "../bad.excalidraw", scene: "bad" },
        ]),
      ),
    ).rejects.toThrow();
    const workspace = await readDrawingWorkspace();
    expect(workspace.items).toHaveLength(1);
    expect(drawingArchiveEntries(workspace, [workspace.items[0].id])).toEqual({
      "empty/": "",
    });
  });
});
