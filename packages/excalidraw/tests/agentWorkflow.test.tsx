import { newElementWith } from "@excalidraw/element";

import type { ExcalidrawArrowElement } from "@excalidraw/element/types";

import { Excalidraw } from "../index";
import { serializeAsJSON } from "../data/json";
import { restoreElements } from "../data/restore";
import {
  connectWorkflowNodes,
  defaultNode,
  exportWorkflow,
  getEdgeData,
  getNodeData,
  insertWorkflowNode,
  insertWorkflowTemplate,
  resolvedNodeData,
  updateWorkflowEdge,
  updateWorkflowNode,
} from "../components/AgentWorkflow/data";

import { act, fireEvent, render, screen, waitFor, within } from "./test-utils";
import { Keyboard } from "./helpers/ui";

const { h } = window;
const live = () => h.app.scene.getNonDeletedElements();
const select = (id: string) =>
  act(() =>
    h.app.api.updateScene({
      appState: { selectedElementIds: { [id]: true }, selectedGroupIds: {} },
    }),
  );

describe("Agent workflow building blocks", () => {
  it.each(["langgraph", "pi", "opencode"] as const)(
    "inserts an editable %s workflow with real bindings and one undo step",
    async (framework) => {
      await render(<Excalidraw handleKeyboardGlobally />);
      act(() => {
        insertWorkflowTemplate(h.app, framework);
      });
      const nodes = live().filter((element) => getNodeData(element));
      const arrows = live().filter(
        (element): element is typeof element & ExcalidrawArrowElement =>
          element.type === "arrow",
      );
      expect(nodes).toHaveLength(6);
      expect(arrows).toHaveLength(6);
      expect(
        nodes.every(
          (node) =>
            node.groupIds.length === 1 &&
            getNodeData(node)?.framework === framework,
        ),
      ).toBe(true);
      for (const arrow of arrows) {
        expect(
          nodes.some((node) => node.id === arrow.startBinding?.elementId),
        ).toBe(true);
        expect(
          nodes.some((node) => node.id === arrow.endBinding?.elementId),
        ).toBe(true);
        expect(getEdgeData(arrow, live())).not.toBeNull();
      }
      for (const node of nodes) {
        expect(
          live().some(
            (element) =>
              element.type === "line" &&
              element.groupIds.includes(node.groupIds[0]),
          ),
        ).toBe(true);
      }
      const json = serializeAsJSON(live(), h.state, {}, "local");
      const restored = restoreElements(JSON.parse(json).elements, null);
      const graph = exportWorkflow(restored, nodes[0].id);
      expect(graph.nodes).toHaveLength(6);
      expect(graph.edges).toHaveLength(6);
      Keyboard.undo();
      expect(live()).toHaveLength(0);
    },
  );

  it("keeps grouped symbols editable through the node settings", async () => {
    await render(<Excalidraw />);
    act(() => {
      insertWorkflowNode(h.app, "agent");
    });
    const node = live().find((element) => getNodeData(element))!;
    const group = live().filter((element) =>
      element.groupIds.includes(node.groupIds[0]),
    );
    act(() =>
      h.app.api.updateScene({
        appState: {
          selectedElementIds: Object.fromEntries(
            group.map((element) => [element.id, true]),
          ),
          selectedGroupIds: { [node.groupIds[0]]: true },
        },
      }),
    );
    expect(screen.getByTestId("agent-workflow-properties")).toBeVisible();
    const name = screen.getByRole("textbox", { name: "Name" });
    fireEvent.change(name, { target: { value: "Planner" } });
    fireEvent.blur(name);
    await waitFor(() =>
      expect(getNodeData(h.app.scene.getElement(node.id))?.name).toBe(
        "Planner",
      ),
    );
    expect(
      live().filter((element) => element.groupIds.includes(node.groupIds[0])),
    ).toHaveLength(group.length);
  });

  it("edits tuning reactively and keeps native geometry, labels and bindings", async () => {
    await render(<Excalidraw handleKeyboardGlobally />);
    act(() => {
      insertWorkflowTemplate(h.app, "langgraph");
    });
    const agent = live().find(
      (element) => getNodeData(element)?.kind === "agent",
    )!;
    select(agent.id);
    const panel = within(screen.getByTestId("agent-workflow-properties"));
    fireEvent.change(panel.getByRole("textbox", { name: "Name" }), {
      target: { value: "Planner" },
    });
    fireEvent.blur(panel.getByRole("textbox", { name: "Name" }));
    await waitFor(() =>
      expect(getNodeData(h.app.scene.getElement(agent.id))?.name).toBe(
        "Planner",
      ),
    );
    const temperature = panel.getByRole("spinbutton", { name: "Temperature" });
    fireEvent.focus(temperature);
    fireEvent.change(temperature, { target: { value: "0." } });
    expect(temperature).toHaveValue("0.");
    fireEvent.change(temperature, { target: { value: "0.75" } });
    fireEvent.blur(temperature);
    await waitFor(() =>
      expect(getNodeData(h.app.scene.getElement(agent.id))?.temperature).toBe(
        0.75,
      ),
    );
    const node = h.app.scene.getElement(agent.id)!;
    expect(node.x).toBe(agent.x);
    expect(node.width).toBe(agent.width);
    expect(
      live().some(
        (element) =>
          element.type === "text" &&
          element.containerId === agent.id &&
          element.originalText.startsWith("Planner\n"),
      ),
    ).toBe(true);
    expect(
      exportWorkflow(live(), agent.id).nodes.find(
        (node) => node.id === agent.id,
      )?.temperature,
    ).toBe(0.75);
    Keyboard.undo();
    await waitFor(() =>
      expect(getNodeData(h.app.scene.getElement(agent.id))?.temperature).toBe(
        0.3,
      ),
    );
  });

  it("connects independently inserted nodes without ghost shapes and supports inferred native edges", async () => {
    await render(<Excalidraw />);
    let source = "";
    let target = "";
    act(() => {
      source = insertWorkflowNode(h.app, "agent")[0].id;
    });
    act(() => {
      target = insertWorkflowNode(h.app, "tool")[0].id;
    });
    const nodes = live().filter((element) => getNodeData(element));
    expect(nodes).toHaveLength(2);
    act(() =>
      h.app.api.updateScene({
        elements: h.elements.map((element) =>
          element.id === target
            ? newElementWith(element, { x: element.x + 450 })
            : element,
        ),
      }),
    );
    let edge!: ExcalidrawArrowElement;
    act(() => {
      edge = connectWorkflowNodes(h.app, source, target, {
        version: 1,
        role: "edge",
        kind: "conditional",
        condition: "needs_tool",
      });
    });
    expect(live().filter((element) => getNodeData(element))).toHaveLength(2);
    expect(edge.startBinding?.elementId).toBe(source);
    expect(edge.endBinding?.elementId).toBe(target);
    expect(
      h.elements.some((element) => ["source", "target"].includes(element.id)),
    ).toBe(false);
    act(() =>
      h.app.api.updateScene({
        elements: h.elements.map((element) =>
          element.id === edge.id
            ? newElementWith(element, { customData: {} })
            : element,
        ),
      }),
    );
    expect(getEdgeData(h.app.scene.getElement(edge.id), live())?.kind).toBe(
      "next",
    );
    act(() => {
      updateWorkflowEdge(h.app, edge.id, {
        version: 1,
        role: "edge",
        kind: "retry",
        condition: "retry < 3",
      });
    });
    expect(exportWorkflow(live(), source).edges[0].condition).toBe("retry < 3");
  });

  it("validates before writes and respects locked/read-only nodes", async () => {
    await render(<Excalidraw />);
    act(() => {
      insertWorkflowNode(h.app, "agent");
    });
    const node = live().find((element) => getNodeData(element))!;
    expect(() =>
      updateWorkflowNode(h.app, node.id, {
        ...defaultNode("agent"),
        temperature: 7,
      }),
    ).toThrow();
    act(() =>
      h.app.api.updateScene({
        elements: h.elements.map((element) =>
          element.id === node.id
            ? newElementWith(element, { locked: true })
            : element,
        ),
      }),
    );
    expect(() =>
      updateWorkflowNode(h.app, node.id, {
        ...defaultNode("agent"),
        name: "Locked edit",
      }),
    ).toThrow("Unlock");
    expect(getNodeData(h.app.scene.getElement(node.id))?.name).toBe("Agent");
    act(() => h.app.api.updateScene({ appState: { viewModeEnabled: true } }));
    expect(() => insertWorkflowNode(h.app, "prompt")).toThrow("not editable");
  });

  it("exports only the connected workflow and follows native canvas label edits", async () => {
    await render(<Excalidraw />);
    act(() => {
      insertWorkflowTemplate(h.app, "pi");
    });
    const first = live().find(
      (element) => getNodeData(element)?.kind === "agent",
    )!;
    act(() => {
      insertWorkflowNode(h.app, "model");
    });
    const label = live().find(
      (element) => element.type === "text" && element.containerId === first.id,
    )!;
    act(() =>
      h.app.api.updateScene({
        elements: h.elements.map((element) =>
          element.id === label.id && element.type === "text"
            ? newElementWith(element, {
                text: "My Pi agent",
                originalText: "My Pi agent",
              })
            : element,
        ),
      }),
    );
    expect(resolvedNodeData(first, live())?.name).toBe("My Pi agent");
    const graph = exportWorkflow(live(), first.id);
    expect(graph.nodes).toHaveLength(6);
    expect(graph.nodes.find((node) => node.id === first.id)?.name).toBe(
      "My Pi agent",
    );
    expect(graph.nodes.some((node) => node.kind === "model")).toBe(false);
  });

  it("keeps Code minimal and exposes AI blocks in the library", async () => {
    await render(<Excalidraw />);
    fireEvent.click(screen.getByTestId("toolbar-code"));
    expect(screen.queryByRole("region", { name: "AI blocks" })).toBeNull();
    expect(screen.getByRole("button", { name: "Code block" })).toBeVisible();
    fireEvent.click(screen.getByTestId("toolbar-code"));
    act(() => h.app.api.toggleSidebar({ name: "default", tab: "library" }));
    const blocks = await screen.findByRole("region", { name: "AI blocks" });
    expect(blocks).toBeVisible();
    expect(within(blocks).getByRole("button", { name: "Agent" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "LangGraph workflow" }));
    expect(live().filter((element) => getNodeData(element))).toHaveLength(6);
    expect(screen.getByTestId("agent-workflow-summary")).toBeVisible();
    const cloud = screen.getByText("Cloud", { selector: "summary" });
    expect(screen.getByText("AI", { selector: "summary" })).toBeVisible();
    expect(
      screen.getByText("Programming", { selector: "summary" }),
    ).toBeVisible();
    expect(screen.getByText("Diagrams", { selector: "summary" })).toBeVisible();
    fireEvent.click(cloud);
    fireEvent.click(screen.getByRole("button", { name: "Database" }));
    await waitFor(() =>
      expect(
        live().some(
          (element) =>
            element.type === "text" &&
            element.originalText === "Database" &&
            element.containerId !== null,
        ),
      ).toBe(true),
    );
  });
});

it("flushes the latest prompt before copying only its connected workflow JSON", async () => {
  await render(<Excalidraw />);
  act(() => {
    insertWorkflowTemplate(h.app, "pi");
  });
  const prompt = live().find(
    (element) => getNodeData(element)?.kind === "prompt",
  )!;
  select(prompt.id);
  const navigator = h.app.ownerWindow.navigator;
  const previous = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  try {
    const panel = within(screen.getByTestId("agent-workflow-properties"));
    fireEvent.change(panel.getByRole("textbox", { name: "Instructions" }), {
      target: { value: "Review changes and report failing tests." },
    });
    fireEvent.click(panel.getByRole("button", { name: "Copy workflow JSON" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const copied = JSON.parse(writeText.mock.calls[0][0]);
    expect(copied.format).toBe("vedav.agent-workflow");
    expect(copied.nodes).toHaveLength(6);
    expect(
      copied.nodes.find((node: { id: string }) => node.id === prompt.id)
        .instructions,
    ).toBe("Review changes and report failing tests.");
  } finally {
    if (previous) {
      Object.defineProperty(navigator, "clipboard", previous);
    } else {
      Reflect.deleteProperty(navigator, "clipboard");
    }
  }
});

it("creates a missing edge label and edits model token limits through the sidebar", async () => {
  await render(<Excalidraw handleKeyboardGlobally />);
  let source = "";
  let target = "";
  act(() => {
    source = insertWorkflowNode(h.app, "model")[0].id;
  });
  act(() => {
    target = insertWorkflowNode(h.app, "tool")[0].id;
  });
  act(() =>
    h.app.api.updateScene({
      elements: h.elements.map((element) =>
        element.id === target
          ? newElementWith(element, { x: element.x + 450 })
          : element,
      ),
    }),
  );
  let edge!: ExcalidrawArrowElement;
  act(() => {
    edge = connectWorkflowNodes(h.app, source, target, {
      version: 1,
      role: "edge",
      kind: "next",
      condition: "",
    });
  });
  select(edge.id);
  const panel = within(screen.getByTestId("agent-workflow-properties"));
  fireEvent.change(panel.getByRole("textbox", { name: "Condition / label" }), {
    target: { value: "ready" },
  });
  fireEvent.blur(panel.getByRole("textbox", { name: "Condition / label" }));
  await waitFor(() =>
    expect(
      live().some(
        (element) =>
          element.type === "text" &&
          element.containerId === edge.id &&
          element.originalText === "ready",
      ),
    ).toBe(true),
  );
  expect(exportWorkflow(live(), source).edges[0].condition).toBe("ready");
  select(source);
  const tokens = screen.getByRole("spinbutton", { name: "Max tokens" });
  fireEvent.change(tokens, { target: { value: "8192" } });
  fireEvent.blur(tokens);
  await waitFor(() =>
    expect(getNodeData(h.app.scene.getElement(source))?.maxTokens).toBe(8192),
  );
  const temperature = screen.getByRole("spinbutton", { name: "Temperature" });
  fireEvent.keyDown(temperature, { key: "ArrowUp" });
  await waitFor(() =>
    expect(getNodeData(h.app.scene.getElement(source))?.temperature).toBe(0.4),
  );
});
