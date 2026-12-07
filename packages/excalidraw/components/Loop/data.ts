import { randomId, viewportCoordsToSceneCoords } from "@excalidraw/common";
import { CaptureUpdateAction, newElementWith } from "@excalidraw/element";
import {
  newArrowElement,
  newElement,
  newTextElement,
} from "@excalidraw/element/newElement";
import { pointFrom } from "@excalidraw/math";

import type { ExcalidrawElement } from "@excalidraw/element/types";

import type { AppClassProperties } from "../../types";

export type LoopSettings = {
  count: number;
  radius: number;
  nodeWidth: number;
  nodeHeight: number;
  shape: "rectangle" | "ellipse";
  clockwise: boolean;
  startAngle: number;
};

export const defaultLoopSettings: LoopSettings = {
  count: 4,
  radius: 180,
  nodeWidth: 140,
  nodeHeight: 64,
  shape: "rectangle",
  clockwise: true,
  startAngle: -90,
};

type LoopData = {
  version: 1;
  role: "ring" | "node" | "label" | "arrow";
  index: number;
  settings?: LoopSettings;
};

export const getLoopData = (element: ExcalidrawElement): LoopData | null => {
  const data = element.customData?.loop as LoopData | undefined;
  return data?.version === 1 &&
    ["ring", "node", "label", "arrow"].includes(data.role)
    ? data
    : null;
};

// Resolve by the native group, so copied loops remain independent.
export const getLoopGroup = (
  elements: readonly ExcalidrawElement[],
  selected: readonly ExcalidrawElement[],
) => {
  if (!selected.length) {
    return null;
  }
  const groupId = selected[0].groupIds.find((id) =>
    elements.some(
      (element) =>
        !element.isDeleted &&
        element.groupIds.includes(id) &&
        getLoopData(element)?.role === "ring",
    ),
  );
  if (
    !groupId ||
    selected.some((element) => !element.groupIds.includes(groupId))
  ) {
    return null;
  }
  const members = elements.filter(
    (element) =>
      !element.isDeleted &&
      element.groupIds.includes(groupId) &&
      getLoopData(element),
  );
  const ring = members.find((element) => getLoopData(element)?.role === "ring");
  const settings = ring && getLoopData(ring)?.settings;
  return ring && settings ? { groupId, ring, members, settings } : null;
};

export const ungroupLoop = (app: AppClassProperties, groupId: string) => {
  const state = app.api.getAppState();
  if (state.viewModeEnabled) {
    return;
  }
  const elements = app.api.getSceneElementsIncludingDeleted();
  const members = elements.filter(
    (element) => !element.isDeleted && element.groupIds.includes(groupId),
  );
  if (
    !getLoopGroup(elements, members) ||
    members.some((element) => element.locked)
  ) {
    return;
  }
  const memberIds = new Set(members.map((element) => element.id));
  const selectedGroupIds = { ...state.selectedGroupIds };
  delete selectedGroupIds[groupId];
  app.api.updateScene({
    elements: elements.map((element) => {
      if (!memberIds.has(element.id)) {
        return element;
      }
      const customData: NonNullable<ExcalidrawElement["customData"]> = {
        ...element.customData,
      };
      delete customData.loop;
      return newElementWith(element, {
        groupIds: element.groupIds.filter((id) => id !== groupId),
        customData,
      });
    }),
    appState: {
      selectedGroupIds,
      editingGroupId:
        state.editingGroupId === groupId ? null : state.editingGroupId,
    },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
};

export const saveLoop = (
  app: AppClassProperties,
  settings: LoopSettings,
  groupId?: string,
) => {
  if (app.state.viewModeEnabled) {
    return;
  }
  if (
    !Number.isInteger(settings.count) ||
    settings.count < 2 ||
    settings.count > 40 ||
    !Number.isFinite(settings.radius) ||
    settings.radius < 80 ||
    settings.radius > 2000 ||
    !Number.isFinite(settings.nodeWidth) ||
    settings.nodeWidth < 60 ||
    settings.nodeWidth > 400 ||
    !Number.isFinite(settings.nodeHeight) ||
    settings.nodeHeight < 40 ||
    settings.nodeHeight > 240 ||
    !Number.isFinite(settings.startAngle)
  ) {
    throw new Error(
      "Use 2–40 elements, spacing 80–2000, width 60–400, and height 40–240.",
    );
  }
  const elements = app.api.getSceneElementsIncludingDeleted();
  const old = groupId
    ? getLoopGroup(
        elements,
        elements.filter(
          (element) => !element.isDeleted && element.groupIds.includes(groupId),
        ),
      )
    : null;
  if (groupId && !old) {
    return;
  }
  if (old?.members.some((element) => element.locked)) {
    return;
  }
  const state = app.api.getAppState();
  const center = old
    ? {
        x: old.ring.x + old.ring.width / 2,
        y: old.ring.y + old.ring.height / 2,
      }
    : viewportCoordsToSceneCoords(
        {
          clientX: state.offsetLeft + state.width / 2,
          clientY: state.offsetTop + state.height / 2,
        },
        state,
      );
  const id = groupId ?? randomId();
  const groups = old?.ring.groupIds ?? [id];
  // Increase circumference automatically to leave room for every item.
  const radius = Math.max(
    settings.radius,
    (Math.hypot(settings.nodeWidth, settings.nodeHeight) + 32) /
      (2 * Math.sin(Math.PI / settings.count)),
  );
  const generated: ExcalidrawElement[] = [];
  const previous = (role: LoopData["role"], index: number) =>
    old?.members.find((element) => {
      const data = getLoopData(element);
      return data?.role === role && data.index === index;
    });
  const keep = (
    element: ExcalidrawElement,
    role: LoopData["role"],
    index: number,
  ) => {
    const before = previous(role, index);
    // Keep individual colors, fill, text, and animation when changing the count.
    return before && before.type === element.type
      ? newElementWith(before, {
          x: element.x,
          y: element.y,
          width: element.width,
          height: element.height,
          angle: element.angle,
          customData: { ...before.customData, ...element.customData },
          ...(element.type === "arrow" ? { points: element.points } : {}),
        })
      : element;
  };
  const metadata = (role: LoopData["role"], index: number) => ({
    loop: { version: 1, role, index, ...(role === "ring" ? { settings } : {}) },
  });
  generated.push(
    keep(
      newElement({
        type: "ellipse",
        x: center.x - radius,
        y: center.y - radius,
        width: radius * 2,
        height: radius * 2,
        groupIds: groups,
        strokeColor: "#1971c2",
        strokeWidth: 2,
        roughness: 0,
        customData: metadata("ring", 0),
      }),
      "ring",
      0,
    ),
  );
  const direction = settings.clockwise ? 1 : -1;
  for (let index = 0; index < settings.count; index++) {
    const angle =
      (settings.startAngle * Math.PI) / 180 +
      (direction * index * Math.PI * 2) / settings.count;
    const mid = angle + (direction * Math.PI) / settings.count;
    const start = mid - direction * 0.06;
    const end = mid + direction * 0.06;
    const x = center.x + radius * Math.cos(start);
    const y = center.y + radius * Math.sin(start);
    generated.push(
      keep(
        newArrowElement({
          type: "arrow",
          x,
          y,
          groupIds: groups,
          width: Math.abs(radius * (Math.cos(end) - Math.cos(start))),
          height: Math.abs(radius * (Math.sin(end) - Math.sin(start))),
          points: [
            pointFrom(0, 0),
            pointFrom(
              radius * (Math.cos(end) - Math.cos(start)),
              radius * (Math.sin(end) - Math.sin(start)),
            ),
          ],
          strokeColor: "#1971c2",
          strokeWidth: 2,
          roughness: 0,
          endArrowhead: "triangle",
          customData: metadata("arrow", index),
        }),
        "arrow",
        index,
      ),
    );
    let node = keep(
      newElement({
        type: settings.shape,
        x: center.x + radius * Math.cos(angle) - settings.nodeWidth / 2,
        y: center.y + radius * Math.sin(angle) - settings.nodeHeight / 2,
        width: settings.nodeWidth,
        height: settings.nodeHeight,
        groupIds: groups,
        strokeColor: "#1971c2",
        backgroundColor: "#ffffff",
        fillStyle: "solid",
        roughness: 0,
        customData: metadata("node", index),
      }),
      "node",
      index,
    );
    const oldNode = previous("node", index);
    if (
      oldNode &&
      (oldNode.type === "rectangle" || oldNode.type === "ellipse") &&
      oldNode.type !== node.type
    ) {
      node = newElementWith(
        { ...oldNode, type: settings.shape },
        {
          x: node.x,
          y: node.y,
          width: node.width,
          height: node.height,
          angle: node.angle,
        },
      );
    }
    const beforeText = previous("label", index);
    let text =
      beforeText?.type === "text"
        ? beforeText
        : newTextElement({
            text: `Step ${index + 1}`,
            x: 0,
            y: 0,
            fontSize: 20,
            textAlign: "center",
            verticalAlign: "middle",
            groupIds: groups,
            customData: metadata("label", index),
            renderEnvironment: app.renderEnvironment,
          });
    text = newElementWith(text, {
      x: node.x + (node.width - text.width) / 2,
      y: node.y + (node.height - text.height) / 2,
      containerId: node.id,
    });
    node = newElementWith(node, {
      boundElements: [
        ...(node.boundElements ?? []).filter(
          (binding) => binding.type !== "text",
        ),
        { type: "text", id: text.id },
      ],
    });
    generated.push(node, text);
  }
  const updates = new Map(generated.map((element) => [element.id, element]));
  const oldIds = new Set(old?.members.map((element) => element.id));
  // Keep the user's individual selection when a properties input commits on
  // blur. Re-selecting every member here overrides a click on a single shape.
  const selectedIds = old
    ? generated.filter((element) => state.selectedElementIds[element.id])
    : [];
  const selection =
    old && state.selectedGroupIds[id]
      ? generated
      : selectedIds.length
      ? selectedIds
      : [generated.find((element) => getLoopData(element)?.role === "node")!];
  app.api.updateScene({
    elements: [
      ...elements.map(
        (element) =>
          updates.get(element.id) ??
          (oldIds.has(element.id)
            ? newElementWith(element, { isDeleted: true })
            : element),
      ),
      ...generated.filter(
        (element) => !elements.some((before) => before.id === element.id),
      ),
    ],
    appState: {
      selectedElementIds: Object.fromEntries(
        selection.map((element) => [element.id, true]),
      ),
      selectedGroupIds: old ? state.selectedGroupIds : {},
      editingGroupId: old ? state.editingGroupId : id,
    },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
  return id;
};
