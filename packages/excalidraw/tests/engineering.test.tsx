import { runInNewContext } from "node:vm";

import ts from "typescript";
import { newElementWith } from "@excalidraw/element";

import { Excalidraw } from "../index";
import { serializeAsJSON } from "../data/json";
import { restoreAppState, restoreElements } from "../data/restore";
import {
  arrangeProject,
  blockKinds,
  defaultProject,
  newBlock,
  validateProject,
} from "../components/Engineering/model";
import {
  compileProject,
  parseSource,
} from "../components/Engineering/compiler";
import {
  applyProject,
  engineeringData,
  insertProject,
  readProject,
} from "../components/Engineering/scene";

import { act, fireEvent, render, screen, waitFor, within } from "./test-utils";
import { Keyboard } from "./helpers/ui";

import type { EngineeringProject } from "../components/Engineering/model";

const { h } = window;
const completeProject = (runtime: EngineeringProject["runtime"]) => {
  const project = defaultProject(runtime);
  for (const kind of blockKinds) {
    project.blocks.push(newBlock(project, kind));
  }
  const model = project.blocks.find((block) => block.kind === "model")!;
  model.values.provider = "test-provider";
  model.values.model = "test-model";
  return project;
};
const loadGenerated = (source: string) => {
  const { outputText, diagnostics } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
    reportDiagnostics: true,
  });
  expect(
    diagnostics?.filter(
      (diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error,
    ),
  ).toEqual([]);
  const module = { exports: {} as { default?: unknown } };
  runInNewContext(outputText, {
    require: () => ({ Plugin: { define: (value: unknown) => value } }),
    module,
    exports: module.exports,
    console,
  });
  return module.exports.default;
};

describe("Engineering source and runtime adapters", () => {
  it.each(["pi", "opencode"] as const)(
    "round-trips supported %s source and emits native settings, skills and MCPs",
    (runtime) => {
      const project = completeProject(runtime);
      const files = compileProject(project);
      expect(parseSource(files["engineering.agent.json"])).toEqual(project);
      const source = Object.entries(files).find(([name]) =>
        name.endsWith(".ts"),
      )![1];
      expect(parseSource(source)).toEqual(project);
      expect(
        parseSource(
          source.replace(
            `"name": "${project.name}"`,
            '"name": "Edited in code"',
          ),
        ).name,
      ).toBe("Edited in code");
      expect(() =>
        parseSource(source.replace("function denied", "function changed")),
      ).toThrow("Implementation edits");
      const skill = Object.entries(files).find(([name]) =>
        name.endsWith("SKILL.md"),
      );
      expect(skill?.[1]).toContain("Review the changes");
      const settings = JSON.parse(
        files[runtime === "pi" ? ".pi/settings.json" : "opencode.json"],
      );
      if (runtime === "pi") {
        expect(settings).toMatchObject({
          defaultProvider: "test-provider",
          defaultModel: "test-model",
          compaction: { enabled: true, keepRecentTokens: 20000 },
        });
        expect(JSON.parse(files[".pi/mcp.json"]).mcpServers.docs.url).toBe(
          "https://example.com/mcp",
        );
      } else {
        expect(settings).toMatchObject({
          model: "test-provider/test-model",
          compaction: { auto: true, keep: { tokens: 20000 } },
          mcp: { servers: { docs: { type: "remote" } } },
        });
      }
    },
  );
  it("rejects unsafe file names, duplicate singletons and invalid settings", () => {
    const project = completeProject("pi");
    const skill = project.blocks.find((block) => block.kind === "skill")!;
    skill.values.name = "../../escape";
    expect(() => compileProject(project)).toThrow("lowercase");
    const invalid = completeProject("pi");
    invalid.blocks.push(newBlock(invalid, "model"));
    expect(() => validateProject(invalid)).toThrow("one model");
    const unknown = { ...defaultProject("pi"), unsupported: true };
    expect(() => validateProject(unknown)).toThrow("supported");
  });
  it("runs generated Pi hooks: deny precedence, bounded results and context instructions", () => {
    const project = completeProject("pi");
    const allow = newBlock(project, "callRule");
    allow.values.effect = "allow";
    allow.values.contains = "";
    project.blocks.unshift(allow);
    const hook = loadGenerated(
      compileProject(project)[".pi/extensions/engineering.ts"],
    ) as (api: { on: (name: string, handler: Function) => void }) => void;
    const handlers = new Map<string, Function>();
    hook({ on: (name, handler) => handlers.set(name, handler) });
    expect(
      handlers.get("tool_call")!({
        toolName: "bash",
        input: { command: "rm -rf build" },
      }),
    ).toMatchObject({ block: true });
    expect(
      handlers.get("tool_call")!({
        toolName: "read",
        input: { path: "README.md" },
      }),
    ).toMatchObject({
      block: true,
      reason: expect.stringContaining("allowlist"),
    });
    expect(
      handlers.get("tool_call")!({
        toolName: "bash",
        input: { command: "git status" },
      }),
    ).toBeUndefined();
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      const output = handlers.get("tool_result")!({
        toolName: "read",
        isError: false,
        content: [{ type: "text", text: "x".repeat(20000) }],
      });
      expect(output.content[0].text.length).toBeLessThanOrEqual(16000);
      expect(output.content[0].text).toContain("Truncated");
      expect(
        handlers.get("tool_result")!({
          toolName: "read",
          isError: false,
          content: [{ type: "text", text: "Small result" }],
          structuredContent: { kept: true },
        }),
      ).toBeUndefined();
      expect(
        handlers.get("before_agent_start")!({ systemPrompt: "Base" })
          .systemPrompt,
      ).toContain("Check tool results");
    } finally {
      log.mockRestore();
    }
  });
  it("runs generated OpenCode V2 hooks and preserves structured tool results", async () => {
    const project = completeProject("opencode");
    project.blocks.find(
      (block) => block.kind === "monitor",
    )!.values.logResults = false;
    const plugin = loadGenerated(
      compileProject(project)[".opencode/plugins/engineering/index.ts"],
    ) as { setup: (ctx: unknown) => Promise<void> };
    const session = new Map<string, Function>();
    const tool = new Map<string, Function>();
    await plugin.setup({
      session: {
        hook: async (name: string, handler: Function) =>
          session.set(name, handler),
      },
      tool: {
        hook: async (name: string, handler: Function) =>
          tool.set(name, handler),
      },
    });
    expect(() =>
      tool.get("execute.before")!({
        tool: "shell",
        input: { command: "rm -rf dist" },
      }),
    ).toThrow("Blocked");
    const event = {
      status: "completed",
      result: { content: "x".repeat(20000), metadata: { kept: true } },
    };
    tool.get("execute.after")!(event);
    expect(event.result.content.length).toBeLessThanOrEqual(16000);
    expect(event.result.metadata).toEqual({ kept: true });
    const context = { system: [] };
    session.get("context")!(context);
    expect(context.system).toHaveLength(1);
  });
});

describe("Engineering canvas", () => {
  beforeEach(async () => {
    await render(<Excalidraw handleKeyboardGlobally />);
  });
  it("creates four native stages with a real bound loop, survives save/restore and undoes in one step", () => {
    const project = completeProject("pi");
    act(() => {
      insertProject(h.app, project);
    });
    const elements = h.app.scene.getNonDeletedElements();
    const stages = elements.filter(
      (element) => engineeringData(element)?.role === "stage",
    );
    const arrows = elements.filter(
      (element) => engineeringData(element)?.role === "edge",
    );
    expect(stages).toHaveLength(4);
    expect(arrows).toHaveLength(4);
    for (const edge of arrows) {
      expect(edge.type).toBe("arrow");
      if (edge.type === "arrow") {
        expect(
          stages.some((node) => node.id === edge.startBinding?.elementId),
        ).toBe(true);
        expect(
          stages.some((node) => node.id === edge.endBinding?.elementId),
        ).toBe(true);
      }
    }
    expect(readProject(elements, project.id).blocks).toHaveLength(7);
    const saved = JSON.parse(serializeAsJSON(elements, h.state, {}, "local"));
    expect(restoreAppState(saved.appState, null).engineeringMode).toBe(true);
    expect(
      readProject(restoreElements(saved.elements, null), project.id).blocks,
    ).toHaveLength(7);
    Keyboard.undo();
    expect(h.app.scene.getNonDeletedElements()).toHaveLength(0);
  });
  it("preserves moved nodes and other loops when applying a source change, and respects locks", () => {
    const first = defaultProject("pi");
    const second = defaultProject("opencode");
    act(() => {
      insertProject(h.app, first);
      insertProject(h.app, second);
    });
    const original = h.app.scene
      .getNonDeletedElements()
      .find(
        (element) =>
          engineeringData(element)?.projectId === first.id &&
          engineeringData(element)?.role === "stage",
      )!;
    act(() =>
      h.app.api.updateScene({
        elements: h.elements.map((element) =>
          element.id === original.id
            ? newElementWith(element, { x: element.x + 100 })
            : element,
        ),
      }),
    );
    const project = readProject(h.app.scene.getNonDeletedElements(), first.id);
    expect(project.stages[0].x).toBe(original.x + 100);
    act(() => {
      applyProject(h.app, { ...project, name: "Updated" }, first.id);
    });
    expect(
      readProject(h.app.scene.getNonDeletedElements(), first.id).name,
    ).toBe("Updated");
    expect(
      readProject(h.app.scene.getNonDeletedElements(), second.id).name,
    ).toBe(second.name);
    act(() =>
      h.app.api.updateScene({
        elements: h.elements.map((element) =>
          element.id === original.id
            ? newElementWith(element, { locked: true })
            : element,
        ),
      }),
    );
    expect(() => applyProject(h.app, project, first.id)).toThrow("Unlock");
  });
  it("arranges an existing loop with curved bound connections without changing policies or project identity", () => {
    const project = completeProject("pi");
    const arranged = arrangeProject(project);
    expect(arranged.id).toBe(project.id);
    expect(
      arranged.blocks.map(({ id, kind, values }) => ({ id, kind, values })),
    ).toEqual(
      project.blocks.map(({ id, kind, values }) => ({ id, kind, values })),
    );
    act(() => {
      insertProject(h.app, arranged);
    });
    const elements = h.app.scene.getNonDeletedElements();
    const edges = elements.filter(
      (element) => engineeringData(element)?.role === "edge",
    );
    expect(edges).toHaveLength(4);
    for (const edge of edges) {
      expect(edge.type).toBe("arrow");
      if (edge.type === "arrow") {
        expect(edge.roundness).not.toBeNull();
        expect(edge.points.length).toBeGreaterThan(2);
        expect(edge.startBinding).not.toBeNull();
        expect(edge.endBinding).not.toBeNull();
        const last = edge.points.at(-1)!;
        expect(
          edge.points.some(([x, y]) => Math.abs(x * last[1] - y * last[0]) > 1),
        ).toBe(true);
      }
    }
    expect(readProject(elements, project.id).blocks).toHaveLength(
      project.blocks.length,
    );
  });

  it("focuses stages through the interactive loop and filters policies to the selected step", async () => {
    const project = completeProject("opencode");
    act(() => {
      insertProject(h.app, project);
    });
    const navigator = within(
      await screen.findByRole("group", { name: "Interactive agent loop" }),
    );
    fireEvent.click(
      navigator.getByRole("button", { name: "Focus Tool execution" }),
    );
    expect(
      navigator.getByRole("button", { name: "Focus Tool execution" }),
    ).toHaveAttribute("aria-pressed", "true");
    const options = within(
      screen.getByRole("combobox", { name: "Add a block…" }),
    ).getAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual([
      "Add a block…",
      "Execution rule",
    ]);
    const selected = h.app.scene
      .getSelectedElements(h.state)
      .find((element) => engineeringData(element)?.role === "stage");
    expect(engineeringData(selected)?.stage).toBe("execution");
    fireEvent.click(
      navigator.getByRole("button", { name: "Focus Context generation" }),
    );
    expect(
      within(screen.getByRole("combobox", { name: "Add a block…" })).getByRole(
        "option",
        { name: "Skill" },
      ),
    ).toBeInTheDocument();
  });

  it("preserves source drafts across files and applies supported edits to the existing loop", async () => {
    const project = defaultProject("opencode");
    act(() => {
      insertProject(h.app, project);
      h.app.setAppState({
        openSidebar: { name: "default", tab: "engineering" },
      });
    });
    fireEvent.click(
      await screen.findByRole("button", { name: "Code & configuration" }),
    );
    const editor = screen.getByRole("textbox", {
      name: "Code & configuration",
    });
    const plan = JSON.parse((editor as HTMLTextAreaElement).value);
    plan.name = "Source edited agent";
    const source = JSON.stringify(plan, null, 2);
    fireEvent.change(editor, { target: { value: source } });
    const file = screen.getByRole("combobox", { name: "File" });
    fireEvent.change(file, { target: { value: "opencode.json" } });
    fireEvent.change(file, { target: { value: "engineering.agent.json" } });
    expect(editor).toHaveValue(source);
    fireEvent.click(
      screen.getByRole("button", { name: "Apply source to graph" }),
    );
    await waitFor(() =>
      expect(
        readProject(h.app.scene.getNonDeletedElements(), project.id).name,
      ).toBe("Source edited agent"),
    );
    expect(
      h.app.scene
        .getNonDeletedElements()
        .filter((element) => engineeringData(element)?.project),
    ).toHaveLength(1);
    const elements = h.app.scene.getNonDeletedElements();
    const ids = new Set(elements.map((element) => element.id));
    expect(
      elements.every(
        (element) =>
          element.boundElements?.every((binding) => ids.has(binding.id)) ??
          true,
      ),
    ).toBe(true);
  });

  it("refuses invalid loop rewiring and derives block deletion from the graph", () => {
    const project = completeProject("pi");
    act(() => {
      insertProject(h.app, project);
    });
    const block = h.app.scene
      .getNonDeletedElements()
      .find((element) => engineeringData(element)?.role === "block")!;
    act(() =>
      h.app.api.updateScene({
        elements: h.elements.map((element) =>
          element.id === block.id
            ? newElementWith(element, { isDeleted: true })
            : element,
        ),
      }),
    );
    expect(
      readProject(h.app.scene.getNonDeletedElements(), project.id).blocks,
    ).toHaveLength(6);
    const edge = h.app.scene
      .getNonDeletedElements()
      .find((element) => engineeringData(element)?.role === "edge")!;
    act(() =>
      h.app.api.updateScene({
        elements: h.elements.map((element) =>
          element.id === edge.id
            ? newElementWith(element, { isDeleted: true })
            : element,
        ),
      }),
    );
    expect(() =>
      readProject(h.app.scene.getNonDeletedElements(), project.id),
    ).toThrow("connections");
  });
  it("toggles the engineering subbar, creates a Pi loop and edits a graphical compaction block", async () => {
    expect(
      screen.queryByRole("toolbar", { name: "Agent engineering tools" }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("switch", { name: "Engineering mode" }));
    const bar = within(
      screen.getByRole("toolbar", { name: "Agent engineering tools" }),
    );
    fireEvent.click(bar.getByRole("button", { name: "Pi" }));
    expect(await screen.findByTestId("engineering-panel")).toBeVisible();
    const addCompaction = bar.getByRole("button", { name: "Add Compaction" });
    fireEvent.pointerDown(addCompaction);
    fireEvent.click(addCompaction);
    const keep = await screen.findByRole("spinbutton", {
      name: "Keep recent tokens",
    });
    fireEvent.change(keep, { target: { value: "12000" } });
    fireEvent.click(screen.getByRole("button", { name: "Save block" }));
    await waitFor(() => {
      const root = h.app.scene
        .getNonDeletedElements()
        .find((element) => engineeringData(element)?.project)!;
      expect(
        readProject(
          h.app.scene.getNonDeletedElements(),
          engineeringData(root)!.projectId,
        ).blocks[0].values.keepTokens,
      ).toBe(12000);
    });
    fireEvent.click(screen.getByRole("switch", { name: "Engineering mode" }));
    expect(
      screen.queryByRole("toolbar", { name: "Agent engineering tools" }),
    ).toBeNull();
    expect(
      h.app.scene
        .getNonDeletedElements()
        .some((element) => engineeringData(element)?.role === "stage"),
    ).toBe(true);
  });
});
