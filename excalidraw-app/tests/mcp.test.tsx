import { Excalidraw } from "@excalidraw/excalidraw";
import { act, render } from "@excalidraw/excalidraw/tests/test-utils";
import { Keyboard } from "@excalidraw/excalidraw/tests/helpers/ui";
import { newElementWith } from "@excalidraw/element";

import { runMcpCommand } from "../mcp/commands";
const { h } = window;

describe("explicit MCP drawing operations", () => {
  it("creates editable shapes and bound text, then supports native undo", async () => {
    await render(<Excalidraw handleKeyboardGlobally />);
    await act(async () => {
      await runMcpCommand(h.app, "create_elements", {
        elements: [
          {
            type: "rectangle",
            x: 10,
            y: 20,
            width: 180,
            height: 80,
            label: { text: "Connected drawing" },
          },
        ],
      });
    });
    const container = h.elements.find(
      (element) => element.type === "rectangle",
    )!;
    const label = h.elements.find((element) => element.type === "text");
    expect(label?.containerId).toBe(container.id);
    await act(async () => {
      await runMcpCommand(h.app, "update_elements", {
        updates: [
          { id: container.id, changes: { x: 300, backgroundColor: "#b2f2bb" } },
        ],
      });
    });
    expect(h.elements.find((element) => element.id === container.id)?.x).toBe(
      300,
    );
    Keyboard.undo();
    expect(h.elements.find((element) => element.id === container.id)?.x).toBe(
      10,
    );
    Keyboard.undo();
    expect(h.app.scene.getNonDeletedElements()).toHaveLength(0);
  });
  it("validates every edit before modifying the scene and respects locks", async () => {
    await render(<Excalidraw />);
    await act(async () => {
      await runMcpCommand(h.app, "create_elements", {
        elements: [
          { type: "rectangle", x: 10, y: 20, width: 100, height: 100 },
          { type: "ellipse", x: 200, y: 20, width: 100, height: 100 },
        ],
      });
    });
    const [first, second] = h.elements;
    act(() =>
      h.app.api.updateScene({
        elements: h.elements.map((element) =>
          element.id === second.id
            ? newElementWith(element, { locked: true })
            : element,
        ),
      }),
    );
    await expect(
      runMcpCommand(h.app, "update_elements", {
        updates: [
          { id: first.id, changes: { x: 400 } },
          { id: second.id, changes: { x: 500 } },
        ],
      }),
    ).rejects.toThrow("locked");
    expect(h.elements[0].x).toBe(10);
    await expect(
      runMcpCommand(h.app, "delete_elements", { ids: [second.id] }),
    ).rejects.toThrow("locked");
    await expect(
      runMcpCommand(h.app, "create_elements", {
        elements: [{ type: "rectangle", width: -1 }],
      }),
    ).rejects.toThrow();
    await expect(
      runMcpCommand(h.app, "update_elements", {
        updates: [
          { id: first.id, changes: { customData: { executable: true } } },
        ],
      }),
    ).rejects.toThrow("Invalid argument");
  });
  it("rejects revoked connections and view-mode writes, while keeping reads scoped to this scene", async () => {
    await render(<Excalidraw />);
    await expect(
      runMcpCommand(h.app, "create_code", { source: "print(1)" }, () => false),
    ).rejects.toThrow("no longer connected");
    expect(h.elements).toHaveLength(0);
    act(() => h.app.api.updateScene({ appState: { viewModeEnabled: true } }));
    await expect(
      runMcpCommand(h.app, "create_elements", {
        elements: [{ type: "rectangle" }],
      }),
    ).rejects.toThrow("Finish editing");
    const scene = await runMcpCommand(h.app, "get_scene", {});
    expect(scene).toMatchObject({ elements: [] });
    expect(scene).not.toHaveProperty("files");
    expect(scene).not.toHaveProperty("folders");
  });
  it("creates native loops, vectors and matrices, with validation and undo", async () => {
    await render(<Excalidraw handleKeyboardGlobally />);
    await act(async () => {
      await runMcpCommand(h.app, "create_loop", { count: 6, shape: "ellipse" });
    });
    expect(
      h.elements.filter((element) => element.customData?.loop?.role === "node"),
    ).toHaveLength(6);
    Keyboard.undo();
    expect(h.app.scene.getNonDeletedElements()).toHaveLength(0);
    await act(async () => {
      await runMcpCommand(h.app, "create_vector", {
        values: ["0.151", "-0.369"],
        indices: true,
      });
    });
    expect(
      h.elements.some(
        (element) => element.type === "text" && element.text === "-0.369",
      ),
    ).toBe(true);
    Keyboard.undo();
    expect(h.app.scene.getNonDeletedElements()).toHaveLength(0);
    await act(async () => {
      await runMcpCommand(h.app, "create_matrix", {
        rows: 2,
        columns: 3,
        cellFill: "x",
      });
    });
    expect(
      h.app.scene
        .getNonDeletedElements()
        .filter((element) => element.type === "rectangle"),
    ).toHaveLength(6);
    Keyboard.undo();
    expect(h.app.scene.getNonDeletedElements()).toHaveLength(0);
    await expect(
      runMcpCommand(h.app, "create_loop", { count: 41 }),
    ).rejects.toThrow("Invalid argument");
    await expect(
      runMcpCommand(h.app, "create_vector", { values: [0.151] }),
    ).rejects.toThrow("Invalid argument");
    await expect(
      runMcpCommand(h.app, "create_matrix", { rows: 100, columns: 100 }),
    ).rejects.toThrow("400");
    expect(h.app.scene.getNonDeletedElements()).toHaveLength(0);
  });
  it("binds arrows using batch aliases and returns remapped IDs", async () => {
    await render(<Excalidraw />);
    await act(async () => {
      await runMcpCommand(h.app, "create_elements", {
        elements: [
          {
            id: "start",
            type: "rectangle",
            x: 0,
            y: 0,
            width: 180,
            height: 80,
            label: { text: "Start" },
          },
          {
            id: "finish",
            type: "rectangle",
            x: 320,
            y: 0,
            width: 180,
            height: 80,
            label: { text: "Finish" },
          },
          {
            type: "arrow",
            x: 180,
            y: 40,
            width: 140,
            height: 0,
            start: { id: "start" },
            end: { id: "finish" },
          },
        ],
      });
    });
    const nodes = h.elements.filter((element) => element.type === "rectangle");
    const arrow = h.elements.find((element) => element.type === "arrow");
    expect(arrow?.type === "arrow" && arrow.startBinding?.elementId).toBe(
      nodes[0].id,
    );
    expect(arrow?.type === "arrow" && arrow.endBinding?.elementId).toBe(
      nodes[1].id,
    );
    expect(nodes[0].id).not.toBe("start");
  });
});
