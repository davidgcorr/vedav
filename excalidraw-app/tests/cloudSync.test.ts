import {
  addDrawingItem,
  changeDrawingWorkspace,
  configureDrawingStorage,
  readDrawingWorkspace,
} from "../data/DrawingStorage";
import {
  cloudSceneFingerprint,
  drawingPaths,
  synchronizeDrawings,
} from "../cloud/sync";
import { CloudConflictError } from "../cloud/types";

import type { CloudAdapter, CloudEntry, SyncBaseline } from "../cloud/types";

const scene = (text: string) =>
  JSON.stringify({
    type: "excalidraw",
    version: 2,
    elements: [{ id: text, type: "text", text }],
    appState: {},
    files: {
      image: { dataURL: "data:image/png;base64,abc", lastRetrieved: 10 },
    },
  });
const validateScene = async (value: string) => {
  if (JSON.parse(value).type !== "excalidraw") {
    throw new Error("Invalid drawing");
  }
  return value;
};
const hash = async (text: string) => text;
const memoryCloud = () => {
  const files = new Map<string, CloudEntry & { content?: string }>();
  let revision = 0;
  const put = (path: string, content?: string) => {
    const existing = files.get(path);
    const entry = {
      id: existing?.id ?? `cloud-${++revision}`,
      path,
      kind: content === undefined ? ("folder" as const) : ("drawing" as const),
      version: String(++revision),
      content,
    };
    files.set(path, entry);
    return entry;
  };
  const adapter: CloudAdapter = {
    provider: "dropbox",
    accountId: "test-account",
    list: vi.fn(async () =>
      [...files.values()].map(({ content, ...entry }) => entry),
    ),
    read: vi.fn(async (entry) => files.get(entry.path)!.content!),
    mkdir: vi.fn(async (path) => files.get(path) ?? put(path)),
    write: vi.fn(async (path, content, previous) => {
      const existing = files.get(path);
      if (
        (previous && previous.version !== existing?.version) ||
        (!previous && existing)
      ) {
        throw new CloudConflictError("Concurrent edit");
      }
      return put(path, content);
    }),
    trash: vi.fn(async (entry) => {
      if (files.get(entry.path)?.version !== entry.version) {
        throw new CloudConflictError("Concurrent edit");
      }
      files.delete(entry.path);
    }),
  };
  return { files, put, adapter };
};
const run = (adapter: CloudAdapter, baseline: SyncBaseline = {}) =>
  synchronizeDrawings({ adapter, baseline, hash, validateScene });
const localFiles = async () => drawingPaths(await readDrawingWorkspace());

describe("cloud folder synchronization", () => {
  beforeEach(async () => {
    configureDrawingStorage(document.defaultView!.indexedDB);
    await changeDrawingWorkspace((workspace) => {
      workspace.items = [];
    });
  });

  it("uploads a nested workspace and empty folders with complete embedded images", async () => {
    await changeDrawingWorkspace((workspace) => {
      const folder = addDrawingItem(workspace, null, "Course");
      const nested = addDrawingItem(workspace, folder.id, "Math");
      addDrawingItem(workspace, nested.id, "Attention", scene("first"));
      addDrawingItem(workspace, folder.id, "Empty");
    });
    const cloud = memoryCloud();
    const result = await run(cloud.adapter);
    expect(cloud.files.get("Course/Math/Attention.excalidraw")?.content).toBe(
      scene("first"),
    );
    expect(cloud.files.get("Course/Empty")?.kind).toBe("folder");
    expect(result.conflicts).toBe(0);
    const second = await run(cloud.adapter, result.baseline);
    expect(second.conflicts).toBe(0);
    expect(cloud.adapter.write).toHaveBeenCalledTimes(1);
  });

  it("downloads cloud folders and drawings into a fresh browser", async () => {
    const cloud = memoryCloud();
    cloud.put("Course");
    cloud.put("Course/one.excalidraw", scene("remote"));
    cloud.put("Empty");
    await run(cloud.adapter);
    expect((await localFiles()).get("Course/one.excalidraw")?.scene).toBe(
      scene("remote"),
    );
    expect((await localFiles()).get("Empty")?.kind).toBe("folder");
    expect(cloud.adapter.write).not.toHaveBeenCalled();
  });

  it("pushes local edits and pulls remote edits after the previous synchronization", async () => {
    await changeDrawingWorkspace((workspace) =>
      addDrawingItem(workspace, null, "one", scene("original")),
    );
    const cloud = memoryCloud();
    let result = await run(cloud.adapter);
    await changeDrawingWorkspace((workspace) => {
      workspace.items[0].scene = scene("local edit");
      workspace.items[0].revision++;
    });
    result = await run(cloud.adapter, result.baseline);
    expect(cloud.files.get("one.excalidraw")?.content).toBe(
      scene("local edit"),
    );
    cloud.put("one.excalidraw", scene("remote edit"));
    await run(cloud.adapter, result.baseline);
    expect((await localFiles()).get("one.excalidraw")?.scene).toBe(
      scene("remote edit"),
    );
  });

  it("preserves both edits as normal .excalidraw files when two devices change a drawing", async () => {
    await changeDrawingWorkspace((workspace) =>
      addDrawingItem(workspace, null, "one", scene("original")),
    );
    const cloud = memoryCloud();
    const base = (await run(cloud.adapter)).baseline;
    await changeDrawingWorkspace((workspace) => {
      workspace.items[0].scene = scene("local");
      workspace.items[0].revision++;
    });
    cloud.put("one.excalidraw", scene("remote"));
    const result = await run(cloud.adapter, base);
    expect(result.conflicts).toBe(1);
    const files = [...(await localFiles()).values()].filter(
      (item) => item.kind === "drawing",
    );
    expect(files.map((item) => item.scene).sort()).toEqual(
      [scene("local"), scene("remote")].sort(),
    );
    expect(cloud.files.get("one.excalidraw")?.content).toBe(scene("remote"));
    expect(
      [...cloud.files.values()].some(
        (entry) =>
          entry.path.includes("conflict") && entry.content === scene("local"),
      ),
    ).toBe(true);
    expect((await run(cloud.adapter, result.baseline)).conflicts).toBe(0);
  });

  it("treats a failed conditional upload as a conflict rather than overwriting", async () => {
    await changeDrawingWorkspace((workspace) =>
      addDrawingItem(workspace, null, "one", scene("original")),
    );
    const cloud = memoryCloud();
    const base = (await run(cloud.adapter)).baseline;
    await changeDrawingWorkspace((workspace) => {
      workspace.items[0].scene = scene("local");
    });
    const write = cloud.adapter.write;
    cloud.adapter.write = vi.fn(async (path, content, previous) => {
      if (previous) {
        cloud.put(path, scene("racing remote edit"));
        throw new CloudConflictError("Concurrent edit");
      }
      return write(path, content, previous);
    });
    expect((await run(cloud.adapter, base)).conflicts).toBe(1);
    expect(cloud.files.get("one.excalidraw")?.content).toBe(
      scene("racing remote edit"),
    );
    expect(
      [...(await localFiles()).values()].some(
        (item) => item.scene === scene("local"),
      ),
    ).toBe(true);
  });

  it("propagates drawing deletions and moves while preserving unrelated cloud edits", async () => {
    await changeDrawingWorkspace((workspace) =>
      addDrawingItem(workspace, null, "one", scene("original")),
    );
    const cloud = memoryCloud();
    let result = await run(cloud.adapter);
    await changeDrawingWorkspace((workspace) => {
      workspace.items[0].name = "renamed.excalidraw";
    });
    result = await run(cloud.adapter, result.baseline);
    expect(cloud.files.has("one.excalidraw")).toBe(false);
    expect(cloud.files.has("renamed.excalidraw")).toBe(true);
    cloud.files.delete("renamed.excalidraw");
    await run(cloud.adapter, result.baseline);
    expect((await localFiles()).size).toBe(0);
  });

  it("preserves a local edit made while a remote download is in flight", async () => {
    await changeDrawingWorkspace((workspace) =>
      addDrawingItem(workspace, null, "one", scene("original")),
    );
    const cloud = memoryCloud();
    const base = (await run(cloud.adapter)).baseline;
    cloud.put("one.excalidraw", scene("remote"));
    const read = cloud.adapter.read;
    cloud.adapter.read = vi.fn(async (entry) => {
      await changeDrawingWorkspace((workspace) => {
        workspace.items[0].scene = scene("typing during sync");
        workspace.items[0].revision++;
      });
      return read(entry);
    });
    await run(cloud.adapter, base);
    expect(
      [...(await localFiles()).values()].map((item) => item.scene).sort(),
    ).toEqual([scene("remote"), scene("typing during sync")].sort());
  });

  it("does not alter local data when cloud data is invalid or the connection fails", async () => {
    const cloud = memoryCloud();
    cloud.put("bad.excalidraw", "broken file");
    await expect(run(cloud.adapter)).rejects.toThrow();
    expect((await localFiles()).size).toBe(0);
    cloud.adapter.list = vi.fn(async () => {
      throw new Error("Offline");
    });
    await expect(run(cloud.adapter)).rejects.toThrow("Offline");
    expect((await localFiles()).size).toBe(0);
  });

  it("ignores source and image retrieval timestamps when comparing drawings", () => {
    const a = JSON.parse(scene("one"));
    const b = JSON.parse(scene("one"));
    a.source = "https://first.example";
    b.source = "https://second.example";
    b.files.image.lastRetrieved = 100;
    expect(cloudSceneFingerprint(JSON.stringify(a))).toBe(
      cloudSceneFingerprint(JSON.stringify(b)),
    );
  });
});
