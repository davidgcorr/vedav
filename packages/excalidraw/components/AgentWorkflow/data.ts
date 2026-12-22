import { randomId, viewportCoordsToSceneCoords } from "@excalidraw/common";
import {
  CaptureUpdateAction,
  convertToExcalidrawElements,
  getBoundTextElement,
  newElementWith,
  redrawTextBoundingBox,
  updateBoundElements,
} from "@excalidraw/element";
import { pointFrom } from "@excalidraw/math";
import { newTextElement } from "@excalidraw/element/newElement";
import { getCommonBounds } from "@excalidraw/element/bounds";

import type { ExcalidrawElementSkeleton } from "@excalidraw/element/transform";
import type {
  ExcalidrawElement,
  ExcalidrawArrowElement,
  NonDeletedExcalidrawElement,
} from "@excalidraw/element/types";

import { t } from "../../i18n";
import { symbolSkeletons } from "../LibraryBlocks/symbols";

import type { AppClassProperties } from "../../types";

export const frameworks = ["generic", "langgraph", "pi", "opencode"] as const;
export type Framework = typeof frameworks[number];
export const nodeKinds = [
  "agent",
  "model",
  "prompt",
  "skill",
  "tool",
  "event",
  "router",
  "state",
  "start",
  "end",
] as const;
export type NodeKind = typeof nodeKinds[number];
export const edgeKinds = [
  "next",
  "conditional",
  "event",
  "retry",
  "context",
] as const;
export type EdgeKind = typeof edgeKinds[number];
export const frameworkNames: Record<Framework, string> = {
  generic: "AI",
  langgraph: "LangGraph",
  pi: "Pi",
  opencode: "OpenCode",
};
export type WorkflowNodeData = {
  version: 1;
  role: "node";
  kind: NodeKind;
  framework: Framework;
  name: string;
  model: string;
  temperature: number;
  maxSteps: number;
  maxTokens: number;
  instructions: string;
  event: string;
  condition: string;
  resource: string;
};
export type WorkflowEdgeData = {
  version: 1;
  role: "edge";
  kind: EdgeKind;
  condition: string;
};
export const defaultNode = (
  kind: NodeKind,
  framework: Framework = "generic",
): WorkflowNodeData => ({
  version: 1,
  role: "node",
  kind,
  framework,
  name: t(`agentWorkflow.${kind}`),
  model: "",
  temperature: 0.3,
  maxSteps: 8,
  maxTokens: 4096,
  instructions: "",
  event: "",
  condition: "",
  resource: "",
});
const singleLine = (value: unknown, limit: number) =>
  typeof value === "string" && value.length <= limit && !/[\r\n]/.test(value);
export const validateNode = (data: WorkflowNodeData): WorkflowNodeData => {
  if (
    !data ||
    data.version !== 1 ||
    data.role !== "node" ||
    !nodeKinds.includes(data.kind) ||
    !frameworks.includes(data.framework) ||
    !singleLine(data.name, 80) ||
    !data.name.trim() ||
    !singleLine(data.model, 160) ||
    !singleLine(data.event, 160) ||
    !singleLine(data.resource, 240) ||
    typeof data.instructions !== "string" ||
    data.instructions.length > 6000 ||
    typeof data.condition !== "string" ||
    data.condition.length > 500 ||
    !Number.isFinite(data.temperature) ||
    data.temperature < 0 ||
    data.temperature > 2 ||
    !Number.isInteger(data.maxSteps) ||
    data.maxSteps < 1 ||
    data.maxSteps > 1000 ||
    !Number.isInteger(data.maxTokens) ||
    data.maxTokens < 1 ||
    data.maxTokens > 1000000
  ) {
    throw new Error(t("agentWorkflow.invalidNode"));
  }
  return { ...data, name: data.name.trim() };
};
export const validateEdge = (data: WorkflowEdgeData): WorkflowEdgeData => {
  if (
    !data ||
    data.version !== 1 ||
    data.role !== "edge" ||
    !edgeKinds.includes(data.kind) ||
    typeof data.condition !== "string" ||
    data.condition.length > 500
  ) {
    throw new Error(t("agentWorkflow.invalidEdge"));
  }
  return {
    version: 1,
    role: "edge",
    kind: data.kind,
    condition: data.condition,
  };
};
export const getNodeData = (
  element: ExcalidrawElement | null | undefined,
): WorkflowNodeData | null => {
  if (
    !element ||
    element.isDeleted ||
    !["rectangle", "ellipse", "diamond"].includes(element.type)
  ) {
    return null;
  }
  try {
    return validateNode(element.customData?.agentWorkflow);
  } catch {
    return null;
  }
};
export const getEdgeData = (
  element: ExcalidrawElement | null | undefined,
  elements: readonly ExcalidrawElement[],
): WorkflowEdgeData | null => {
  if (element?.type !== "arrow" || element.isDeleted) {
    return null;
  }
  try {
    return validateEdge(element.customData?.agentWorkflow);
  } catch {
    return getNodeData(
      elements.find((node) => node.id === element.startBinding?.elementId),
    ) &&
      getNodeData(
        elements.find((node) => node.id === element.endBinding?.elementId),
      )
      ? { version: 1, role: "edge", kind: "next", condition: "" }
      : null;
  }
};
const labelOf = (
  element: ExcalidrawElement,
  elements: readonly ExcalidrawElement[],
) =>
  elements.find(
    (label) =>
      !label.isDeleted &&
      label.type === "text" &&
      label.containerId === element.id,
  );
export const resolvedNodeData = (
  element: ExcalidrawElement,
  elements: readonly ExcalidrawElement[],
) => {
  const data = getNodeData(element);
  const label = labelOf(element, elements);
  return (
    data && {
      ...data,
      name:
        label?.type === "text"
          ? label.originalText.split("\n")[0].slice(0, 80) || data.name
          : data.name,
    }
  );
};
const preview = (value: string) => value.split("\n")[0].slice(0, 44);
const nodeLabel = (data: WorkflowNodeData) => {
  const lines = [
    data.name,
    `${t(`agentWorkflow.${data.kind}`)} · ${frameworkNames[data.framework]}`,
  ];
  if (data.kind === "agent" || data.kind === "model") {
    lines.push(
      preview(data.model) || t("agentWorkflow.defaultModel"),
      `T ${data.temperature} · ${
        data.kind === "model"
          ? `${t("agentWorkflow.tokens")} ${data.maxTokens}`
          : `${t("agentWorkflow.steps")} ${data.maxSteps}`
      }`,
    );
  } else if (data.kind === "skill" || data.kind === "tool") {
    lines.push(preview(data.resource || data.instructions));
  } else if (data.kind === "event") {
    lines.push(preview(data.event));
  } else if (data.kind === "router") {
    lines.push(preview(data.condition));
  } else if (!["start", "end"].includes(data.kind)) {
    lines.push(preview(data.instructions));
  }
  return lines.filter(Boolean).join("\n");
};
const dimensions = (kind: NodeKind) =>
  ["start", "end"].includes(kind)
    ? { width: 180, height: 80 }
    : kind === "router"
    ? { width: 330, height: 190 }
    : { width: 280, height: 200 };
const skeleton = (
  app: AppClassProperties,
  data: WorkflowNodeData,
  id: string,
  x: number,
  y: number,
): ExcalidrawElementSkeleton => ({
  id,
  type:
    data.kind === "router"
      ? "diamond"
      : ["start", "end"].includes(data.kind)
      ? "ellipse"
      : "rectangle",
  x,
  y,
  ...dimensions(data.kind),
  strokeColor: "#6741d9",
  backgroundColor: "#f3f0ff",
  fillStyle: "solid",
  roughness: 0,
  strokeWidth: 1.5,
  roundness: { type: 3 },
  customData: { agentWorkflow: data },
  label: {
    text: nodeLabel(data),
    fontSize: 18,
    fontFamily: app.state.currentItemFontFamily,
    verticalAlign: data.kind === "router" ? "middle" : "bottom",
  },
});
const editableApp = (app: AppClassProperties) => {
  if (
    app.api.isDestroyed ||
    app.state.viewModeEnabled ||
    !app.isInteractionEnabled() ||
    app.props.activeTool != null
  ) {
    throw new Error(t("agentWorkflow.readOnly"));
  }
};
const center = (app: AppClassProperties) =>
  viewportCoordsToSceneCoords(
    {
      clientX: app.state.offsetLeft + app.state.width / 2,
      clientY: app.state.offsetTop + app.state.height / 2,
    },
    app.state,
  );
const commitInsert = (
  app: AppClassProperties,
  drafts: ExcalidrawElementSkeleton[],
  centerOnViewport: boolean,
) => {
  editableApp(app);
  let elements = convertToExcalidrawElements(drafts, {
    regenerateIds: true,
    renderEnvironment: app.renderEnvironment,
  });
  const groups = new Map(
    elements
      .filter((element) => getNodeData(element))
      .map((element) => [element.id, randomId()]),
  );
  const symbols = elements.flatMap((element) => {
    const data = getNodeData(element);
    if (!data) {
      return [];
    }
    const size = ["start", "end"].includes(data.kind)
      ? 20
      : data.kind === "router"
      ? 32
      : 64;
    return symbolSkeletons(
      data.kind,
      element.x + (element.width - size) / 2,
      element.y + (data.kind === "router" ? 30 : 10),
      size,
      groups.get(element.id)!,
      element.strokeColor,
    );
  });
  elements = elements.map((element) => {
    const group = groups.get(
      element.type === "text" && element.containerId
        ? element.containerId
        : element.id,
    );
    return group ? newElementWith(element, { groupIds: [group] }) : element;
  });
  elements.push(
    ...convertToExcalidrawElements(symbols, {
      renderEnvironment: app.renderEnvironment,
    }),
  );
  if (centerOnViewport) {
    const [x1, y1, x2, y2] = getCommonBounds(elements);
    const point = center(app);
    elements = elements.map((element) =>
      newElementWith(element, {
        x: element.x + point.x - (x1 + x2) / 2,
        y: element.y + point.y - (y1 + y2) / 2,
      }),
    );
  }
  app.setActiveTool({ type: "selection" });
  app.api.updateScene({
    elements: [...app.scene.getElementsIncludingDeleted(), ...elements],
    appState: {
      selectedElementIds: Object.fromEntries(
        elements.map((element) => [element.id, true]),
      ),
      selectedGroupIds: {},
      editingGroupId: null,
    },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
  return elements;
};
export const insertWorkflowNode = (
  app: AppClassProperties,
  kind: NodeKind,
  framework: Framework = "generic",
) =>
  commitInsert(
    app,
    [skeleton(app, defaultNode(kind, framework), "node", 0, 0)],
    true,
  );

const edgeSkeleton = (
  from: { id: string; x: number; y: number; width: number; height: number },
  to: { id: string; x: number; y: number; width: number; height: number },
  kind: EdgeKind,
  condition: string,
): ExcalidrawElementSkeleton => {
  const horizontal = Math.abs(to.x - from.x) >= Math.abs(to.y - from.y);
  const forward = horizontal ? to.x >= from.x : to.y >= from.y;
  const sx = horizontal
    ? from.x + (forward ? from.width + 8 : -8)
    : from.x + from.width / 2;
  const sy = horizontal
    ? from.y + from.height / 2
    : from.y + (forward ? from.height + 8 : -8);
  const ex = horizontal
    ? to.x + (forward ? -8 : to.width + 8)
    : to.x + to.width / 2;
  const ey = horizontal
    ? to.y + to.height / 2
    : to.y + (forward ? -8 : to.height + 8);
  return {
    type: "arrow",
    x: sx,
    y: sy,
    width: Math.abs(ex - sx),
    height: Math.abs(ey - sy),
    points: [pointFrom(0, 0), pointFrom(ex - sx, ey - sy)],
    start: { id: from.id },
    end: { id: to.id },
    endArrowhead: "arrow",
    strokeColor: "#495057",
    strokeStyle:
      kind === "context" ? "dotted" : kind === "next" ? "solid" : "dashed",
    customData: {
      agentWorkflow: { version: 1, role: "edge", kind, condition },
    },
    ...(condition ? { label: { text: condition, fontSize: 14 } } : {}),
  };
};

export const insertWorkflowTemplate = (
  app: AppClassProperties,
  framework: Exclude<Framework, "generic">,
) => {
  const nodes: { id: string; data: WorkflowNodeData; x: number; y: number }[] =
    [];
  const add = (
    id: string,
    kind: NodeKind,
    name: string,
    x: number,
    y: number,
    patch: Partial<WorkflowNodeData> = {},
  ) =>
    nodes.push({
      id,
      data: validateNode({ ...defaultNode(kind, framework), name, ...patch }),
      x,
      y,
    });
  const links: [string, string, EdgeKind, string][] = [];
  if (framework === "langgraph") {
    add("start", "start", "START", 0, 0);
    add("agent", "agent", "Agent", 300, 0);
    add("route", "router", "Route", 700, -15, { condition: "has_tool_calls" });
    add("tools", "tool", "Tools", 700, 300, { resource: "ToolNode" });
    add("end", "end", "END", 1160, 0);
    add("state", "state", "Shared state", 300, -280, {
      instructions: "messages, tool results",
    });
    links.push(
      ["start", "agent", "next", ""],
      ["agent", "route", "next", ""],
      ["route", "tools", "conditional", "tool calls"],
      ["route", "end", "conditional", "done"],
      ["tools", "agent", "retry", "tool results"],
      ["state", "agent", "context", "read / update"],
    );
  } else {
    add(
      "prompt",
      "prompt",
      framework === "pi" ? "System prompt" : "Agent instructions",
      0,
      -280,
      {
        instructions: "Describe the goal, constraints and expected result.",
        resource:
          framework === "pi" ? "AGENTS.md" : ".opencode/agents/agent.md",
      },
    );
    add("skill", "skill", "Project skill", -400, 0, {
      resource:
        framework === "pi"
          ? ".pi/skills/review/SKILL.md"
          : ".opencode/skills/review/SKILL.md",
      instructions: "Reusable review instructions",
    });
    add(
      "agent",
      "agent",
      framework === "pi" ? "Pi agent" : "OpenCode agent",
      0,
      0,
    );
    add("event", "event", "Before tool", 400, 0, {
      event: framework === "pi" ? "tool_call" : "tool.execute.before",
      instructions: "Validate tool input",
    });
    add("tool", "tool", "Workspace tools", 400, 300, {
      resource: "read / edit / shell",
    });
    add("end", "end", "Finish", 850, 0);
    links.push(
      ["prompt", "agent", "context", "instructions"],
      ["skill", "agent", "context", "on demand"],
      ["agent", "event", "event", "tool call"],
      ["event", "tool", "next", "allowed"],
      ["tool", "agent", "retry", "tool result"],
      ["agent", "end", "conditional", "no pending work"],
    );
  }
  const drafts = nodes.map((node) =>
    skeleton(app, node.data, node.id, node.x, node.y),
  );
  for (const [source, target, kind, condition] of links) {
    const from = nodes.find((node) => node.id === source)!;
    const to = nodes.find((node) => node.id === target)!;
    drafts.push(
      edgeSkeleton(
        { ...from, ...dimensions(from.data.kind) },
        { ...to, ...dimensions(to.data.kind) },
        kind,
        condition,
      ),
    );
  }
  const inserted = commitInsert(app, drafts, true);
  app.api.setViewport({ target: inserted, fit: "contain" });
  return inserted;
};

const updateLabel = (
  app: AppClassProperties,
  element: NonDeletedExcalidrawElement,
  text: string,
  customData: WorkflowNodeData | WorkflowEdgeData,
) => {
  editableApp(app);
  const label = getBoundTextElement(
    element,
    app.scene.getNonDeletedElementsMap(),
  );
  if (element.locked || label?.locked) {
    throw new Error(t("agentWorkflow.locked"));
  }
  const updatedText = label
    ? newElementWith(label, { text, originalText: text })
    : newTextElement({
        x: element.x + element.width / 2,
        y: element.y + element.height / 2,
        text,
        fontSize: element.type === "arrow" ? 14 : 18,
        fontFamily: app.state.currentItemFontFamily,
        strokeColor: element.strokeColor,
        textAlign: "center",
        verticalAlign: "middle",
        containerId: element.id,
        renderEnvironment: app.renderEnvironment,
      });
  const changedEdgeKind =
    element.type === "arrow" &&
    customData.role === "edge" &&
    getEdgeData(element, app.scene.getNonDeletedElements())?.kind !==
      customData.kind;
  const updated = newElementWith(element, {
    ...(changedEdgeKind && customData.role === "edge"
      ? {
          strokeStyle:
            customData.kind === "context"
              ? "dotted"
              : customData.kind === "next"
              ? "solid"
              : "dashed",
        }
      : {}),
    customData: { ...element.customData, agentWorkflow: customData },
    boundElements: label
      ? element.boundElements
      : [
          ...(element.boundElements ?? []),
          { id: updatedText.id, type: "text" },
        ],
  });
  app.api.updateScene({
    elements: [
      ...app.scene
        .getElementsIncludingDeleted()
        .map((item) =>
          item.id === element.id
            ? updated
            : item.id === label?.id
            ? updatedText
            : item,
        ),
      ...(!label ? [updatedText] : []),
    ],
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
  redrawTextBoundingBox(updatedText, updated, app.scene, app.renderEnvironment);
  updateBoundElements(updated, app.scene, {
    renderEnvironment: app.renderEnvironment,
  });
  app.scene.triggerUpdate();
};
export const updateWorkflowNode = (
  app: AppClassProperties,
  id: string,
  draft: WorkflowNodeData,
) => {
  const node = app.scene.getNonDeletedElement(id);
  if (!getNodeData(node) || !node) {
    throw new Error(t("agentWorkflow.missingNode"));
  }
  const data = validateNode(draft);
  updateLabel(app, node, nodeLabel(data), data);
};
export const updateWorkflowEdge = (
  app: AppClassProperties,
  id: string,
  draft: WorkflowEdgeData,
) => {
  const arrow = app.scene.getNonDeletedElement(id);
  if (!getEdgeData(arrow, app.scene.getNonDeletedElements()) || !arrow) {
    throw new Error(t("agentWorkflow.missingEdge"));
  }
  const data = validateEdge(draft);
  updateLabel(
    app,
    arrow,
    data.condition || t(`agentWorkflow.${data.kind}`),
    data,
  );
};

export const connectWorkflowNodes = (
  app: AppClassProperties,
  source: string,
  target: string,
  data: WorkflowEdgeData,
) => {
  editableApp(app);
  validateEdge(data);
  const from = app.scene.getNonDeletedElement(source);
  const to = app.scene.getNonDeletedElement(target);
  if (
    !from ||
    !to ||
    !getNodeData(from) ||
    !getNodeData(to) ||
    from.locked ||
    to.locked ||
    source === target
  ) {
    throw new Error(t("agentWorkflow.invalidConnection"));
  }
  // Convert with temporary node skeletons to reuse native binding/label layout;
  // remap only the newly-created arrow endpoints to existing scene IDs.
  const drafts: ExcalidrawElementSkeleton[] = [
    {
      id: "source",
      type: from.type as "rectangle",
      x: from.x,
      y: from.y,
      width: from.width,
      height: from.height,
    },
    {
      id: "target",
      type: to.type as "rectangle",
      x: to.x,
      y: to.y,
      width: to.width,
      height: to.height,
    },
    edgeSkeleton(
      { ...from, id: "source" },
      { ...to, id: "target" },
      data.kind,
      data.condition,
    ),
  ];
  const converted = convertToExcalidrawElements(drafts, {
    regenerateIds: false,
    renderEnvironment: app.renderEnvironment,
  });
  const arrow = converted.find(
    (element) => element.type === "arrow",
  ) as ExcalidrawArrowElement;
  const newArrow = newElementWith(arrow, {
    startBinding: arrow.startBinding && {
      ...arrow.startBinding,
      elementId: from.id,
    },
    endBinding: arrow.endBinding && { ...arrow.endBinding, elementId: to.id },
  });
  const additions = converted
    .filter((element) => element.id !== "source" && element.id !== "target")
    .map((element) => (element.id === arrow.id ? newArrow : element));
  app.api.updateScene({
    elements: [
      ...app.scene.getElementsIncludingDeleted().map((element) =>
        element.id === from.id || element.id === to.id
          ? newElementWith(element, {
              boundElements: [
                ...(element.boundElements ?? []),
                { id: newArrow.id, type: "arrow" },
              ],
            })
          : element,
      ),
      ...additions,
    ],
    appState: {
      selectedElementIds: { [newArrow.id]: true },
      selectedGroupIds: {},
    },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
  return newArrow;
};

export const exportWorkflow = (
  elements: readonly ExcalidrawElement[],
  anchorId: string,
) => {
  const nodes = elements.filter((element) => getNodeData(element));
  const ids = new Set(nodes.map((element) => element.id));
  const edges = elements.filter(
    (element): element is ExcalidrawArrowElement =>
      element.type === "arrow" &&
      !element.isDeleted &&
      ids.has(element.startBinding?.elementId ?? "") &&
      ids.has(element.endBinding?.elementId ?? ""),
  );
  const anchor = elements.find((element) => element.id === anchorId);
  const start = ids.has(anchorId)
    ? anchorId
    : anchor?.type === "arrow"
    ? anchor.startBinding?.elementId
    : anchor?.type === "text"
    ? anchor.containerId
    : undefined;
  if (!start || !ids.has(start)) {
    throw new Error(t("agentWorkflow.missingNode"));
  }
  const neighbours = new Map<string, string[]>();
  for (const edge of edges) {
    const from = edge.startBinding!.elementId;
    const to = edge.endBinding!.elementId;
    neighbours.set(from, [...(neighbours.get(from) ?? []), to]);
    neighbours.set(to, [...(neighbours.get(to) ?? []), from]);
  }
  const connected = new Set([start]);
  const queue = [start];
  for (let index = 0; index < queue.length; index++) {
    for (const id of neighbours.get(queue[index]) ?? []) {
      if (!connected.has(id)) {
        connected.add(id);
        queue.push(id);
      }
    }
  }
  return {
    format: "vedav.agent-workflow",
    version: 1,
    nodes: nodes
      .filter((node) => connected.has(node.id))
      .map((node) => {
        const label = labelOf(node, elements);
        return {
          id: node.id,
          ...resolvedNodeData(node, elements),
          x: node.x,
          y: node.y,
          label: label?.type === "text" ? label.originalText : "",
        };
      }),
    edges: edges
      .filter(
        (edge) =>
          connected.has(edge.startBinding!.elementId) &&
          connected.has(edge.endBinding!.elementId),
      )
      .map((edge) => {
        const data = getEdgeData(edge, elements)!;
        const label = labelOf(edge, elements);
        return {
          id: edge.id,
          source: edge.startBinding!.elementId,
          target: edge.endBinding!.elementId,
          ...data,
          condition:
            label?.type === "text" ? label.originalText : data.condition,
        };
      }),
  };
};
