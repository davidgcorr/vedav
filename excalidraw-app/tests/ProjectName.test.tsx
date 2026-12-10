import { useRef } from "react";

import { Excalidraw } from "@excalidraw/excalidraw";
import { API } from "@excalidraw/excalidraw/tests/helpers/api";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@excalidraw/excalidraw/tests/test-utils";
import { serializeAsJSON } from "@excalidraw/excalidraw/data/json";

import { AppSidebar } from "../components/AppSidebar";
import { ProjectName } from "../components/ProjectName";
import {
  addDrawingItem,
  changeDrawingWorkspace,
  configureDrawingStorage,
  DEFAULT_DRAWING_FOLDER_ID,
  readDrawingWorkspace,
} from "../data/DrawingStorage";

import type { DrawingWorkspaceController } from "../components/useDrawingWorkspace";

const { h } = window;
const ProjectApp = () => {
  const storageRef = useRef<DrawingWorkspaceController | null>(null);
  return (
    <Excalidraw
      initialData={{
        elements: [API.createElement({ type: "rectangle", width: 120 })],
        appState: { name: "Original" },
      }}
      renderTopLeftUI={(_mobile, state) => (
        <ProjectName
          name={state.name || "Untitled"}
          disabled={state.isLoading}
          onRename={(name) => storageRef.current!.renameCurrent(name)}
        />
      )}
    >
      <AppSidebar storageRef={storageRef} />
    </Excalidraw>
  );
};
const storedDrawings = async () =>
  (await readDrawingWorkspace()).items.filter(
    (item) => item.kind === "drawing",
  );
const ready = async () => {
  await waitFor(async () => expect(await storedDrawings()).toHaveLength(1));
};

describe("project name", () => {
  beforeEach(async () => {
    configureDrawingStorage(document.defaultView!.indexedDB);
    document.defaultView!.sessionStorage.clear();
    await changeDrawingWorkspace((workspace) => {
      workspace.items = [];
    });
  });

  it("renames the existing stored drawing from the top-left field and keeps autosave attached", async () => {
    await render(<ProjectApp />);
    await ready();
    const original = (await storedDrawings())[0];
    const input = screen.getByRole("textbox", { name: "Project name" });
    expect(input.closest(".excalidraw-ui-top-left")).not.toBeNull();
    expect(input).toHaveValue("Original");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "Launch plan" } });
    fireEvent.blur(input);
    await waitFor(async () =>
      expect((await storedDrawings())[0].name).toBe("Launch plan.excalidraw"),
    );
    expect((await storedDrawings())[0].id).toBe(original.id);
    expect(h.state.name).toBe("Launch plan");
    act(() => {
      h.app.api.updateScene({ appState: { viewBackgroundColor: "#fedcba" } });
    });
    await waitFor(async () =>
      expect(
        JSON.parse((await storedDrawings())[0].scene!).appState
          .viewBackgroundColor,
      ).toBe("#fedcba"),
    );
    fireEvent.click(screen.getByRole("button", { name: "Storage" }));
    await screen.findByRole("button", { name: "Launch plan.excalidraw" });
    expect(await storedDrawings()).toHaveLength(1);
  });

  it("follows the opened drawing and resolves duplicate names without overwriting another file", async () => {
    await render(<ProjectApp />);
    await ready();
    await act(async () => {
      await changeDrawingWorkspace((workspace) =>
        addDrawingItem(
          workspace,
          DEFAULT_DRAWING_FOLDER_ID,
          "Other",
          serializeAsJSON(
            [API.createElement({ type: "ellipse" })],
            {},
            {},
            "local",
          ),
        ),
      );
      h.app.api.toggleSidebar({ name: "default", tab: "storage", force: true });
    });
    fireEvent.click(
      await screen.findByRole("button", { name: "Other.excalidraw" }),
    );
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "Project name" })).toHaveValue(
        "Other",
      ),
    );
    const input = screen.getByRole("textbox", { name: "Project name" });
    fireEvent.change(input, { target: { value: "Original" } });
    fireEvent.blur(input);
    await waitFor(() => expect(input).toHaveValue("Original (2)"));
    expect((await storedDrawings()).map((item) => item.name).sort()).toEqual([
      "Original (2).excalidraw",
      "Original.excalidraw",
    ]);
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.blur(input);
    expect(input).toHaveValue("Original (2)");
  });
});
