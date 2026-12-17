import { Excalidraw } from "@excalidraw/excalidraw";
import { serializeAsJSON } from "@excalidraw/excalidraw/data/json";
import { API } from "@excalidraw/excalidraw/tests/helpers/api";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@excalidraw/excalidraw/tests/test-utils";

import { AppSidebar } from "../components/AppSidebar";
import {
  changeDrawingWorkspace,
  configureDrawingStorage,
  DEFAULT_DRAWING_FOLDER_ID,
  readDrawingWorkspace,
} from "../data/DrawingStorage";

const { h } = window;
const showStorage = async () => {
  await act(async () => {
    h.app.api.toggleSidebar({ name: "default", tab: "storage", force: true });
  });
  await waitFor(() =>
    expect(screen.getByRole("region", { name: "Storage" })).toHaveAttribute(
      "aria-busy",
      "false",
    ),
  );
};
const drawing = async (name?: string) =>
  (await readDrawingWorkspace()).items.find(
    (item) =>
      item.kind === "drawing" && (!name || item.name === `${name}.excalidraw`),
  )!;

describe("Storage sidebar", () => {
  beforeEach(async () => {
    configureDrawingStorage(document.defaultView!.indexedDB);
    document.defaultView!.sessionStorage.clear();
    await changeDrawingWorkspace((workspace) => {
      workspace.items = [];
    });
  });

  it("opens Storage first, creates a default folder with the current canvas, and uses an icon toolbar", async () => {
    await render(
      <Excalidraw
        initialData={{
          elements: [API.createElement({ type: "rectangle", width: 120 })],
        }}
      >
        <AppSidebar />
      </Excalidraw>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Storage" }));
    await showStorage();
    expect(screen.getAllByRole("tab")[0]).toHaveAccessibleName("Storage");
    expect(screen.getAllByRole("tab")[0]).toHaveAttribute(
      "aria-selected",
      "true",
    );
    const items = (await readDrawingWorkspace()).items;
    expect(
      items.find((item) => item.id === DEFAULT_DRAWING_FOLDER_ID)?.name,
    ).toBe("Drawings");
    expect(items.find((item) => item.kind === "drawing")?.parentId).toBe(
      DEFAULT_DRAWING_FOLDER_ID,
    );
    expect(JSON.parse((await drawing()).scene!).elements[0].width).toBe(120);
    for (const name of [
      "New drawing",
      "New folder",
      "Save current canvas",
      "Import files",
      "Import folder",
    ]) {
      const button = screen.getByRole("button", { name });
      expect(button.textContent).toBe("");
      expect(button.querySelector("svg")).not.toBeNull();
    }
    expect(screen.queryByText(/Drawings and images stay/)).toBeNull();
  });

  it("keeps one Storage sidebar with Storage first when switching to the phone layout", async () => {
    let formFactor: "desktop" | "phone" = "desktop";
    await render(
      <Excalidraw UIOptions={{ getFormFactor: () => formFactor }}>
        <AppSidebar />
      </Excalidraw>,
    );
    await showStorage();
    act(() => {
      formFactor = "phone";
      h.app.refreshEditorInterface();
    });
    await waitFor(() => expect(h.app.editorInterface.formFactor).toBe("phone"));
    expect(document.querySelectorAll(".sidebar")).toHaveLength(1);
    expect(screen.getAllByRole("tab")[0]).toHaveAccessibleName("Storage");
    expect(screen.getByRole("region", { name: "Storage" })).toBeVisible();
  });

  it("keeps the Storage trigger available on phones with custom top-right controls", async () => {
    await render(
      <Excalidraw
        UIOptions={{ getFormFactor: () => "phone" }}
        renderTopRightUI={() => <button>Custom action</button>}
      >
        <AppSidebar />
      </Excalidraw>,
    );
    expect(screen.getByRole("button", { name: "Custom action" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Storage" }));
    await showStorage();
    expect(screen.getByRole("region", { name: "Storage" })).toBeVisible();
  });

  it("autosaves without a Save click, while closed and after restoring the current drawing", async () => {
    const { unmount } = await render(
      <Excalidraw
        initialData={{ elements: [API.createElement({ type: "rectangle" })] }}
      >
        <AppSidebar />
      </Excalidraw>,
    );
    await showStorage();
    await act(async () => {
      h.app.api.toggleSidebar({ name: null });
    });
    act(() => {
      h.app.api.updateScene({ appState: { viewBackgroundColor: "#fedcba" } });
    });
    await waitFor(async () =>
      expect(
        JSON.parse((await drawing()).scene!).appState.viewBackgroundColor,
      ).toBe("#fedcba"),
    );
    const saved = await drawing();
    const restored = JSON.parse(saved.scene!);
    unmount();
    // An unload commit may finish after the old page could update its session
    // hint; normalized export settings must not make a duplicate on reload.
    await changeDrawingWorkspace((workspace) => {
      const item = workspace.items.find((item) => item.id === saved.id)!;
      const normalized = JSON.parse(item.scene!);
      normalized.appState.exportScale = 2;
      delete normalized.appState.measurementScale;
      item.scene = JSON.stringify(normalized);
      item.revision++;
    });
    await render(
      <Excalidraw
        initialData={{
          elements: restored.elements,
          appState: {
            ...restored.appState,
            name: saved.name.replace(/\.excalidraw$/, ""),
          },
        }}
      >
        <AppSidebar />
      </Excalidraw>,
    );
    await showStorage();
    await waitFor(() =>
      expect(
        within(screen.getByRole("region", { name: "Storage" })).getByRole(
          "status",
          { name: "Saved" },
        ),
      ).toHaveAccessibleName("Saved"),
    );
    act(() => {
      h.app.api.updateScene({ appState: { viewBackgroundColor: "#abcdef" } });
    });
    await waitFor(async () =>
      expect(
        JSON.parse((await drawing()).scene!).appState.viewBackgroundColor,
      ).toBe("#abcdef"),
    );
    expect(
      (await readDrawingWorkspace()).items.filter(
        (item) => item.kind === "drawing",
      ),
    ).toHaveLength(1);
  });

  it("autosaves the measurement scale and restores it when reopening a drawing", async () => {
    await render(
      <Excalidraw initialData={{ appState: { name: "Measured" } }}>
        <AppSidebar />
      </Excalidraw>,
    );
    await showStorage();
    act(() => h.app.api.updateScene({ appState: { measurementScale: 2.5 } }));
    await waitFor(async () =>
      expect(
        JSON.parse((await drawing("Measured")).scene!).appState
          .measurementScale,
      ).toBe(2.5),
    );
    fireEvent.click(screen.getByRole("button", { name: "New drawing" }));
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "Other" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Other.excalidraw" }),
      ).toHaveAttribute("aria-current", "page"),
    );
    act(() => h.app.api.updateScene({ appState: { measurementScale: 7 } }));
    fireEvent.click(
      screen.getByRole("button", { name: "Measured.excalidraw" }),
    );
    await waitFor(() => expect(h.state.measurementScale).toBe(2.5));
  });

  it("creates a blank drawing while preserving the previous one and automatically stores unrelated disk loads", async () => {
    await render(
      <Excalidraw
        initialData={{
          elements: [API.createElement({ type: "rectangle", width: 90 })],
          appState: { name: "Original" },
        }}
      >
        <AppSidebar />
      </Excalidraw>,
    );
    await showStorage();
    fireEvent.click(screen.getByRole("button", { name: "New drawing" }));
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "Blank" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(h.elements).toHaveLength(0));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Blank.excalidraw" }),
      ).toHaveAttribute("aria-current", "page"),
    );
    expect(
      JSON.parse((await drawing("Original")).scene!).elements[0].width,
    ).toBe(90);
    act(() => {
      h.app.api.updateScene({
        elements: [API.createElement({ type: "ellipse" })],
        appState: { name: "Disk file" },
      });
    });
    await waitFor(async () => expect(await drawing("Disk file")).toBeDefined());
    expect(JSON.parse((await drawing("Blank")).scene!).elements).toHaveLength(
      0,
    );
    expect(
      JSON.parse((await drawing("Disk file")).scene!).elements[0].type,
    ).toBe("ellipse");
  });

  it("imports nested folders and opens files without flattening their paths", async () => {
    await render(
      <Excalidraw>
        <AppSidebar />
      </Excalidraw>,
    );
    await showStorage();
    const file = new File(
      [
        serializeAsJSON(
          [API.createElement({ type: "diamond" })],
          {},
          {},
          "local",
        ),
      ],
      "one.excalidraw",
    );
    Object.defineProperty(file, "webkitRelativePath", {
      value: "Projects/Nested/one.excalidraw",
    });
    fireEvent.change(screen.getByLabelText("Choose folder"), {
      target: { files: [file] },
    });
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Projects" }),
      ).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Projects" }));
    fireEvent.click(screen.getByRole("button", { name: "Nested" }));
    expect(
      within(screen.getByRole("navigation", { name: "Folder path" })).getByRole(
        "button",
        { name: "Drawings" },
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "one.excalidraw" }));
    await waitFor(() => expect(h.elements[0]?.type).toBe("diamond"));
  });

  it("validates every imported drawing before adding any files", async () => {
    await render(
      <Excalidraw>
        <AppSidebar />
      </Excalidraw>,
    );
    await showStorage();
    const before = (await readDrawingWorkspace()).items.length;
    const valid = new File(
      [serializeAsJSON([], {}, {}, "local")],
      "good.excalidraw",
    );
    const invalid = new File(["broken file"], "bad.excalidraw");
    fireEvent.change(screen.getByLabelText("Choose files"), {
      target: { files: [valid, invalid] },
    });
    await screen.findByRole("alert");
    expect((await readDrawingWorkspace()).items).toHaveLength(before);
  });
});
