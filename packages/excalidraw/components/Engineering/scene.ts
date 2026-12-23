import { FONT_FAMILY, viewportCoordsToSceneCoords } from "@excalidraw/common";
import {
  CaptureUpdateAction,
  convertToExcalidrawElements,
  newElementWith,
} from "@excalidraw/element";
import { getCommonBounds } from "@excalidraw/element/bounds";
import { pointFrom } from "@excalidraw/math";

import type { LocalPoint } from "@excalidraw/math";

import type { ExcalidrawElementSkeleton } from "@excalidraw/element/transform";
import type { ExcalidrawElement } from "@excalidraw/element/types";

import { t } from "../../i18n";
import { symbolSkeletons } from "../LibraryBlocks/symbols";

import {
  blockDefinitions,
  stages,
  validateProject,
  stageAppearance,
  stageSize,
  blockSize,
} from "./model";

import type { BlockSymbolKind } from "../LibraryBlocks/symbols";

import type { EngineeringProject, Stage } from "./model";
import type { AppClassProperties } from "../../types";

type Metadata = {
  version: 1;
  projectId: string;
  role: "stage" | "block" | "edge" | "attachment" | "decoration";
  stage?: Stage;
  blockId?: string;
  project?: EngineeringProject;
};
export const engineeringData = (
  element: ExcalidrawElement | null | undefined,
): Metadata | null => {
  const data = element?.customData?.engineering;
  return !element?.isDeleted &&
    data?.version === 1 &&
    typeof data.projectId === "string"
    ? data
    : null;
};
const editable = (app: AppClassProperties) => {
  if (
    app.api.isDestroyed ||
    app.state.viewModeEnabled ||
    !app.isInteractionEnabled() ||
    app.props.activeTool != null
  ) {
    throw new Error("This drawing is not editable.");
  }
};
export const projectRoots = (elements: readonly ExcalidrawElement[]) =>
  elements.filter((element) => engineeringData(element)?.project);
export const selectedProjectId = (app: AppClassProperties) => {
  const elements = app.scene.getNonDeletedElements();
  const selected = app.scene.getSelectedElements(app.state);
  for (const element of selected) {
    const data =
      engineeringData(element) ??
      (element.type === "text" && element.containerId
        ? engineeringData(app.scene.getElement(element.containerId))
        : null);
    if (data) {
      return data.projectId;
    }
    const member = elements.find(
      (item) =>
        item.groupIds.some((group) => element.groupIds.includes(group)) &&
        engineeringData(item),
    );
    if (member) {
      return engineeringData(member)!.projectId;
    }
  }
  return null;
};
export const readProject = (
  elements: readonly ExcalidrawElement[],
  projectId: string,
): EngineeringProject => {
  const members = elements.filter(
    (element) =>
      engineeringData(element)?.projectId === projectId && !element.isDeleted,
  );
  const roots = members.filter((element) => engineeringData(element)?.project);
  if (roots.length !== 1) {
    throw new Error(
      "The loop must have one context root. Use Pi or OpenCode to create a new loop after duplicating a complete project.",
    );
  }
  const project = validateProject(engineeringData(roots[0])!.project);
  const nodes = stages.map((stage) => {
    const matches = members.filter(
      (element) =>
        engineeringData(element)?.role === "stage" &&
        engineeringData(element)?.stage === stage,
    );
    if (matches.length !== 1) {
      throw new Error(
        "Restore the four loop stages before exporting or applying source.",
      );
    }
    return matches[0];
  });
  const edges = members.filter(
    (element) => engineeringData(element)?.role === "edge",
  );
  if (
    edges.length !== 4 ||
    nodes.some(
      (node, i) =>
        !edges.some(
          (edge) =>
            edge.type === "arrow" &&
            edge.startBinding?.elementId === node.id &&
            edge.endBinding?.elementId === nodes[(i + 1) % 4].id,
        ),
    )
  ) {
    throw new Error(
      "Restore the four bound loop connections. Runtime lifecycle order is fixed.",
    );
  }
  project.stages = nodes.map((node, i) => ({
    stage: stages[i],
    x: node.x,
    y: node.y,
  }));
  project.blocks = project.blocks.flatMap((block) => {
    const matches = members.filter(
      (element) =>
        engineeringData(element)?.role === "block" &&
        engineeringData(element)?.blockId === block.id,
    );
    if (matches.length > 1) {
      throw new Error(
        "A block was duplicated. Add another block from the Engineering bar so it receives its own configuration.",
      );
    }
    if (matches.length) {
      const parent = nodes[stages.indexOf(blockDefinitions[block.kind].stage)];
      const attachments = members.filter(
        (element) =>
          engineeringData(element)?.role === "attachment" &&
          engineeringData(element)?.blockId === block.id,
      );
      if (
        attachments.length !== 1 ||
        attachments[0].type !== "arrow" ||
        attachments[0].startBinding?.elementId !== parent.id ||
        attachments[0].endBinding?.elementId !== matches[0].id
      ) {
        throw new Error(
          "Reconnect each block to its supported loop stage before exporting.",
        );
      }
      return [{ ...block, x: matches[0].x, y: matches[0].y }];
    }
    return [];
  });
  return validateProject(project);
};
const symbols = {
  context: "state",
  calling: "model",
  execution: "tool",
  monitoring: "event",
} as const;
export const renderProject = (
  app: AppClassProperties,
  input: EngineeringProject,
) => {
  const project = validateProject(input);
  const drafts: ExcalidrawElementSkeleton[] = [];
  const metadata = (data: Omit<Metadata, "version" | "projectId">) => ({
    engineering: { version: 1, projectId: project.id, ...data },
  });
  const fontFamily = FONT_FAMILY.Helvetica;
  const decoration = (stage?: Stage, blockId?: string) =>
    metadata({ role: "decoration", stage, blockId });
  const text = (
    value: string,
    x: number,
    y: number,
    size: number,
    color: string,
    groupId?: string,
    data = decoration(),
  ) => {
    drafts.push({
      type: "text",
      x,
      y,
      text: value,
      fontSize: size,
      fontFamily,
      strokeColor: color,
      groupIds: groupId ? [groupId] : [],
      customData: data,
    });
  };
  const card = (
    id: string,
    x: number,
    y: number,
    width: number,
    height: number,
    label: string,
    eyebrow: string,
    description: string,
    data: Omit<Metadata, "version" | "projectId">,
    symbol: BlockSymbolKind,
  ) => {
    const groupId = `${project.id}-${id}`;
    const appearance = stageAppearance[data.stage!];
    const deco = decoration(data.stage, data.blockId);
    // Native grouped shadows, icon badges and text remain editable with the card.
    drafts.push({
      type: "rectangle",
      x: x + 2,
      y: y + 4,
      width,
      height,
      roundness: { type: 3 },
      strokeColor: "transparent",
      backgroundColor: "#0f172a",
      fillStyle: "solid",
      strokeWidth: 0,
      roughness: 0,
      opacity: 5,
      groupIds: [groupId],
      customData: deco,
    });
    drafts.push({
      type: "rectangle",
      id: groupId,
      x,
      y,
      width,
      height,
      roundness: { type: 3 },
      strokeColor: "#cbd5e1",
      backgroundColor: "#ffffff",
      fillStyle: "solid",
      strokeWidth: 1,
      roughness: 0,
      groupIds: [groupId],
      customData: metadata(data),
      label: {
        text: label,
        fontSize: data.role === "stage" ? 18 : 14,
        strokeColor: "#0f172a",
        fontFamily,
        verticalAlign: data.role === "stage" ? "middle" : "bottom",
        textAlign: "center",
      },
    });
    drafts.push({
      type: "rectangle",
      x: x + 16,
      y: y + 14,
      width: 34,
      height: 34,
      roundness: { type: 3 },
      strokeColor: "transparent",
      backgroundColor: appearance.tint,
      fillStyle: "solid",
      roughness: 0,
      groupIds: [groupId],
      customData: deco,
    });
    for (const glyph of symbolSkeletons(
      symbol,
      x + 23,
      y + 21,
      20,
      groupId,
      appearance.color,
    )) {
      drafts.push({ ...glyph, customData: deco });
    }
    text(
      eyebrow.toUpperCase(),
      x + 62,
      y + 24,
      10,
      appearance.color,
      groupId,
      deco,
    );
    if (description) {
      text(description, x + 18, y + height - 29, 12, "#64748b", groupId, deco);
    }
  };
  const cx =
    project.stages.reduce(
      (sum, node) => sum + node.x + stageSize.width / 2,
      0,
    ) / 4;
  const cy =
    project.stages.reduce(
      (sum, node) => sum + node.y + stageSize.height / 2,
      0,
    ) / 4;
  const hubGroup = `${project.id}-hub`;
  const brand = project.runtime === "pi" ? "#6366f1" : "#0f766e";
  drafts.push({
    type: "ellipse",
    x: cx - 82,
    y: cy - 82,
    width: 164,
    height: 164,
    strokeColor: "#e2e8f0",
    backgroundColor: "#f8fafc",
    fillStyle: "solid",
    strokeWidth: 1.5,
    roughness: 0,
    groupIds: [hubGroup],
    customData: decoration(),
    label: {
      text: `${project.runtime === "pi" ? "Pi" : "OpenCode"}\nAgent loop`,
      fontSize: 20,
      fontFamily,
      strokeColor: brand,
    },
  });
  const name =
    project.name.length > 28 ? `${project.name.slice(0, 27)}…` : project.name;
  text(name, cx - name.length * 3.4, cy + 100, 14, "#334155", hubGroup);
  const count = `4 steps · ${project.blocks.length} ${
    project.blocks.length === 1 ? "policy" : "policies"
  }`;
  text(count, cx - count.length * 2.7, cy + 124, 11, "#64748b", hubGroup);
  for (const [i, stage] of stages.entries()) {
    const node = project.stages.find((node) => node.stage === stage)!;
    const appearance = stageAppearance[stage];
    card(
      `stage-${stage}`,
      node.x,
      node.y,
      stageSize.width,
      stageSize.height,
      appearance.title,
      `0${i + 1} / ${stage === "monitoring" ? "monitor" : stage}`,
      appearance.description,
      { role: "stage", stage, ...(stage === "context" ? { project } : {}) },
      symbols[stage],
    );
  }
  type Box = {
    x: number;
    y: number;
    id: string;
    width: number;
    height: number;
  };
  type Direction = readonly [number, number];
  const port = (box: Box, [dx, dy]: Direction) =>
    [
      box.x + box.width / 2 + dx * (box.width / 2 + 8),
      box.y + box.height / 2 + dy * (box.height / 2 + 8),
    ] as const;
  const arrow = (
    from: Box,
    to: Box,
    start: Direction,
    end: Direction,
    data: Omit<Metadata, "version" | "projectId">,
    dotted = false,
  ) => {
    const [sx, sy] = port(from, start);
    const [ex, ey] = port(to, end);
    const startDistance = Math.max(
      24,
      Math.min(200, (start[0] ? Math.abs(ex - sx) : Math.abs(ey - sy)) * 0.56),
    );
    const endDistance = Math.max(
      24,
      Math.min(200, (end[0] ? Math.abs(ex - sx) : Math.abs(ey - sy)) * 0.56),
    );
    const c1 = [sx + start[0] * startDistance, sy + start[1] * startDistance];
    const c2 = [ex + end[0] * endDistance, ey + end[1] * endDistance];
    const points = Array.from({ length: 13 }, (_, i) => {
      const u = i / 12;
      const v = 1 - u;
      return pointFrom<LocalPoint>(
        v * v * v * sx +
          3 * v * v * u * c1[0] +
          3 * v * u * u * c2[0] +
          u * u * u * ex -
          sx,
        v * v * v * sy +
          3 * v * v * u * c1[1] +
          3 * v * u * u * c2[1] +
          u * u * u * ey -
          sy,
      );
    });
    drafts.push({
      type: "arrow",
      x: sx,
      y: sy,
      points,
      start: { id: `${project.id}-${from.id}` },
      end: { id: `${project.id}-${to.id}` },
      endArrowhead: "triangle",
      roundness: { type: 2 },
      strokeColor: dotted ? "#cbd5e1" : stageAppearance[data.stage!].color,
      strokeWidth: dotted ? 1 : 2.5,
      roughness: 0,
      strokeStyle: dotted ? "dashed" : "solid",
      customData: metadata(data),
    });
  };
  const ports: [Direction, Direction][] = [
    [
      [1, 0],
      [0, -1],
    ],
    [
      [0, 1],
      [1, 0],
    ],
    [
      [-1, 0],
      [0, 1],
    ],
    [
      [0, -1],
      [-1, 0],
    ],
  ];
  const order = stages.map(
    (stage) => project.stages.find((node) => node.stage === stage)!,
  );
  order.forEach((node, i) => {
    const next = order[(i + 1) % 4];
    arrow(
      { ...node, id: `stage-${node.stage}`, ...stageSize },
      { ...next, id: `stage-${next.stage}`, ...stageSize },
      ports[i][0],
      ports[i][1],
      { role: "edge", stage: node.stage },
    );
  });
  for (const block of project.blocks) {
    const definition = blockDefinitions[block.kind];
    let detail =
      block.kind === "model"
        ? [block.values.provider, block.values.model]
            .filter(Boolean)
            .join("/") || "Runtime default"
        : block.kind === "compaction"
        ? `${block.values.enabled ? "Automatic" : "Manual"} · keep ${
            block.values.keepTokens
          } tokens`
        : block.kind === "callRule"
        ? `${block.values.effect}: ${block.values.tool} · ${
            block.values.contains || "all inputs"
          }`
        : block.kind === "executionRule"
        ? `${block.values.maxOutputChars} character limit`
        : block.kind === "monitor"
        ? String(block.values.instructions)
        : String(block.values.name);
    detail = detail.split("\n")[0];
    if (detail.length > 48) {
      detail = `${detail.slice(0, 47)}…`;
    }
    card(
      `block-${block.id}`,
      block.x,
      block.y,
      blockSize.width,
      blockSize.height,
      detail,
      t(`engineering.${block.kind}`),
      "",
      { role: "block", blockId: block.id, stage: definition.stage },
      definition.symbol,
    );
    const parent = project.stages.find(
      (node) => node.stage === definition.stage,
    )!;
    const dx = block.x - parent.x;
    const dy = block.y - parent.y;
    const dir: Direction =
      Math.abs(dx) > Math.abs(dy)
        ? [Math.sign(dx), 0]
        : [0, Math.sign(dy) || 1];
    arrow(
      { ...parent, id: `stage-${parent.stage}`, ...stageSize },
      { ...block, id: `block-${block.id}`, ...blockSize },
      dir,
      [-dir[0], -dir[1]],
      { role: "attachment", blockId: block.id, stage: definition.stage },
      true,
    );
  }
  return convertToExcalidrawElements(drafts, {
    regenerateIds: false,
    renderEnvironment: app.renderEnvironment,
  });
};
export const applyProject = (
  app: AppClassProperties,
  input: EngineeringProject,
  replaceId?: string,
) => {
  editable(app);
  const project = validateProject(input);
  const all = app.scene.getElementsIncludingDeleted();
  if (
    !replaceId &&
    all.some((element) => engineeringData(element)?.projectId === project.id)
  ) {
    throw new Error(
      "This loop ID already exists. Create a new loop or apply to the existing one.",
    );
  }
  const owned = replaceId
    ? all.filter((element) => engineeringData(element)?.projectId === replaceId)
    : [];
  const ownedIds = new Set(owned.map((element) => element.id));
  const previous = all.filter(
    (element) =>
      ownedIds.has(element.id) ||
      (element.type === "text" &&
        element.containerId &&
        ownedIds.has(element.containerId)),
  );
  if (previous.some((element) => element.locked)) {
    throw new Error("Unlock the loop and its blocks before editing.");
  }
  if (replaceId && !previous.length) {
    throw new Error("The selected loop no longer exists.");
  }
  let elements = renderProject(app, project);
  const previousIds = new Set(previous.map((element) => element.id));
  elements = elements.map((element) => {
    const old = previous.find((item) => item.id === element.id);
    const external =
      old?.boundElements?.filter(
        (binding) =>
          binding.type === "arrow" &&
          !previousIds.has(binding.id) &&
          all.some(
            (element) => element.id === binding.id && !element.isDeleted,
          ),
      ) ?? [];
    return external.length
      ? newElementWith(element, {
          boundElements: [...(element.boundElements ?? []), ...external],
        })
      : element;
  });
  const removedIds = new Set(previous.map((element) => element.id));
  const retained = all.filter(
    (element) =>
      !removedIds.has(element.id) &&
      !(
        element.type === "text" &&
        element.containerId &&
        removedIds.has(element.containerId)
      ),
  );
  const context = elements.find(
    (element) =>
      engineeringData(element)?.role === "stage" &&
      engineeringData(element)?.stage === "context",
  )!;
  app.setActiveTool({ type: "selection" });
  const selection = app.scene
    .getSelectedElements(app.state)
    .map((element) => elements.find((item) => item.id === element.id))
    .filter((element): element is NonNullable<typeof element> => !!element);
  app.api.updateScene({
    elements: [...retained, ...elements],
    appState: {
      engineeringMode: true,
      selectedElementIds: Object.fromEntries(
        (selection.length ? selection : [context]).map((element) => [
          element.id,
          true,
        ]),
      ),
      selectedGroupIds: {},
    },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
  return elements;
};
export const insertProject = (
  app: AppClassProperties,
  project: EngineeringProject,
) => {
  const center = viewportCoordsToSceneCoords(
    {
      clientX: app.state.offsetLeft + app.state.width / 2,
      clientY: app.state.offsetTop + app.state.height / 2,
    },
    app.state,
  );
  const bounds = getCommonBounds(renderProject(app, project));
  const dx = center.x - (bounds[0] + bounds[2]) / 2;
  const dy = center.y - (bounds[1] + bounds[3]) / 2;
  const placed = {
    ...project,
    stages: project.stages.map((node) => ({
      ...node,
      x: node.x + dx,
      y: node.y + dy,
    })),
    blocks: project.blocks.map((block) => ({
      ...block,
      x: block.x + dx,
      y: block.y + dy,
    })),
  };
  const elements = applyProject(app, placed);
  app.api.setViewport({ target: elements, fit: "contain" });
  return project.id;
};
