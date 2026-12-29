import {
  randomId,
  viewportCoordsToSceneCoords,
  normalizeInputColor,
  isTransparent,
} from "@excalidraw/common";
import { CaptureUpdateAction, newElementWith } from "@excalidraw/element";
import {
  newElement,
  newLinearElement,
  newTextElement,
} from "@excalidraw/element/newElement";
import { getCommonBounds } from "@excalidraw/element/bounds";
import { pointFrom } from "@excalidraw/math";

import type {
  ExcalidrawElement,
  ExcalidrawRectangleElement,
  ExcalidrawTextElement,
  NonDeleted,
} from "@excalidraw/element/types";

import type { AppClassProperties } from "../../types";

export type ArraySettings = {
  values: string[];
  vertical: boolean;
  indices: boolean;
  style?: "cells" | "brackets" | "custom";
  openingDelimiter?: string;
  closingDelimiter?: string;
  separator?: string;
  color?: string;
  backgroundColor?: string;
};

export const parseArrayValues = (source: string): string[] => {
  let values: unknown;
  try {
    values = JSON.parse(source);
  } catch {
    values = source;
  }
  // Keep decimal points and signs inside numeric tokens while still splitting
  // phrases on punctuation. Boundaries prevent splitting words such as 3D.
  // JSON arrays keep explicit cell boundaries, including empty cells.
  if (typeof values === "string") {
    values =
      values.match(
        /(?<![\p{L}\p{N}_])[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?(?![\p{L}\p{N}_])|[^\s\p{P}\p{S}]+/gu,
      ) ?? [];
  }
  if (
    !Array.isArray(values) &&
    (values === null || ["string", "number", "boolean"].includes(typeof values))
  ) {
    values = [values];
  }
  if (
    !Array.isArray(values) ||
    !values.length ||
    values.length > 100 ||
    values.some(
      (value) =>
        !["string", "number", "boolean"].includes(typeof value) &&
        value !== null,
    )
  ) {
    throw new Error(
      "Enter 1–100 values, separated by spaces or punctuation, or a JSON array.",
    );
  }
  const result = values.map(String);
  if (result.some((value) => value.length > 100 || /[\r\n]/.test(value))) {
    throw new Error(
      "Each value must be a single line of up to 100 characters.",
    );
  }
  return result;
};

// Group IDs are remapped by duplication/import, unlike IDs in customData.
export const getArrayGroup = (
  elements: readonly ExcalidrawElement[],
  selected: readonly ExcalidrawElement[],
) => {
  const cell = selected.find(
    (element) =>
      element.type === "rectangle" &&
      element.customData?.arrayCell?.version === 1,
  );
  const groupId = cell?.groupIds[0];
  if (
    !groupId ||
    selected.some((element) => !element.groupIds.includes(groupId))
  ) {
    return null;
  }
  const members = elements.filter(
    (element) => !element.isDeleted && element.groupIds.includes(groupId),
  );
  const cells = members
    .filter(
      (element): element is NonDeleted<ExcalidrawRectangleElement> =>
        element.type === "rectangle" &&
        element.customData?.arrayCell?.version === 1,
    )
    .sort(
      (a, b) => a.customData!.arrayCell.index - b.customData!.arrayCell.index,
    );
  if (!cells.length || members.some((element) => element.locked)) {
    return null;
  }
  const values = cells
    .map((cell) =>
      members.find(
        (element) => element.type === "text" && element.containerId === cell.id,
      ),
    )
    .map((text) => (text?.type === "text" ? text.originalText : ""));
  const settings: ArraySettings = {
    values,
    vertical: !!cells[0].customData!.arrayCell.vertical,
    indices: !!cells[0].customData!.arrayCell.indices,
    color:
      members.find(
        (element) =>
          element.type === "text" && element.containerId === cells[0].id,
      )?.strokeColor ?? "#1e1e1e",
    backgroundColor:
      cells[0].customData?.arrayCell?.cellStyle?.backgroundColor ??
      cells[0].backgroundColor,
    ...Object.fromEntries(
      ["style", "openingDelimiter", "closingDelimiter", "separator"].flatMap(
        (key) => {
          const value = cells[0].customData!.arrayCell[key];
          return value !== undefined ? [[key, value]] : [];
        },
      ),
    ),
  };
  return {
    groupId,
    members,
    cells,
    settings,
  };
};

export const createArrayElements = (
  app: Pick<AppClassProperties, "renderEnvironment" | "state">,
  settings: ArraySettings,
  x: number,
  y: number,
  previous?: ReturnType<typeof getArrayGroup>,
): ExcalidrawElement[] => {
  const groupId = previous?.groupId ?? randomId();
  const template = previous?.cells[0];
  const style = settings.style ?? "cells";
  const previousLabel = (index: number) =>
    previous?.members.find(
      (element): element is ExcalidrawTextElement =>
        element.type === "text" &&
        element.containerId === previous.cells[index]?.id,
    );
  const labels = settings.values.map((text, index) => {
    const old = previousLabel(index) ?? previousLabel(0);
    return newTextElement({
      x: 0,
      y: 0,
      text,
      fontSize: old?.fontSize ?? 24,
      fontFamily: old?.fontFamily,
      lineHeight: old?.lineHeight,
      textAlign: "center",
      verticalAlign: "middle",
      strokeColor:
        settings.color ??
        old?.strokeColor ??
        template?.strokeColor ??
        "#1e1e1e",
      groupIds: [groupId],
      renderEnvironment: app.renderEnvironment,
    });
  });
  const width = Math.max(
    template?.width ?? 64,
    ...labels.map((label) => label.width + 28),
  );
  const height = Math.max(
    template?.height ?? 56,
    ...labels.map((label) => label.height + 24),
  );
  const result: ExcalidrawElement[] = [];
  const separator = settings.separator ?? ",";
  const separatorWidth =
    style !== "cells" && !settings.vertical && separator
      ? newTextElement({
          text: separator,
          x: 0,
          y: 0,
          fontSize: labels[0].fontSize,
          fontFamily: labels[0].fontFamily,
          renderEnvironment: app.renderEnvironment,
        }).width + 8
      : 0;
  labels.forEach((label, index) => {
    const template = previous?.cells[index] ?? previous?.cells[0];
    const savedCellStyle =
      (previous?.settings.style ?? "cells") === "cells"
        ? {
            strokeColor: template?.strokeColor ?? "#1e1e1e",
            backgroundColor: template?.backgroundColor ?? "transparent",
          }
        : template?.customData?.arrayCell?.cellStyle ?? {
            strokeColor: label.strokeColor,
            backgroundColor: "transparent",
          };
    const cellStyle = {
      strokeColor: settings.color ?? savedCellStyle.strokeColor,
      backgroundColor:
        settings.backgroundColor ?? savedCellStyle.backgroundColor,
    };
    const cell = newElement({
      type: "rectangle",
      x: x + (settings.vertical ? 0 : (width + separatorWidth) * index),
      y: y + (settings.vertical ? height * index : 0),
      width,
      height,
      strokeColor: style === "cells" ? cellStyle.strokeColor : "transparent",
      backgroundColor:
        style === "cells" ? cellStyle.backgroundColor : "transparent",
      fillStyle: template?.fillStyle ?? "hachure",
      roughness: template?.roughness ?? app.state.currentItemRoughness,
      strokeWidth: template?.strokeWidth ?? 2,
      strokeStyle: template?.strokeStyle ?? "solid",
      opacity: template?.opacity ?? 100,
      roundness: template?.roundness ?? null,
      groupIds: [groupId],
      boundElements: [{ type: "text", id: label.id }],
      customData: {
        arrayCell: {
          version: 1,
          index,
          vertical: settings.vertical,
          indices: settings.indices,
          ...(settings.style !== undefined ? { style: settings.style } : {}),
          ...(settings.openingDelimiter !== undefined
            ? { openingDelimiter: settings.openingDelimiter }
            : {}),
          ...(settings.closingDelimiter !== undefined
            ? { closingDelimiter: settings.closingDelimiter }
            : {}),
          ...(settings.separator !== undefined
            ? { separator: settings.separator }
            : {}),
          ...(style !== "cells" ? { cellStyle } : {}),
        },
      },
    });
    result.push(
      cell,
      newElementWith(label, {
        containerId: cell.id,
        x: cell.x + (width - label.width) / 2,
        y: cell.y + (height - label.height) / 2,
        opacity: cell.opacity,
      }),
    );
    if (settings.indices) {
      const marker = newTextElement({
        x: 0,
        y: 0,
        text: String(index),
        fontSize: 14,
        strokeColor: label.strokeColor,
        opacity: cell.opacity,
        groupIds: [groupId],
        customData: { arrayIndex: index },
        renderEnvironment: app.renderEnvironment,
      });
      result.push(
        newElementWith(marker, {
          x: settings.vertical
            ? cell.x - marker.width - 12 - (style === "cells" ? 0 : 32)
            : cell.x + (width - marker.width) / 2,
          y: settings.vertical
            ? cell.y + (height - marker.height) / 2
            : cell.y + height + 10,
        }),
      );
    }
    if (separatorWidth && index < labels.length - 1) {
      const marker = newTextElement({
        text: separator,
        x: cell.x + width + 4,
        y: cell.y + (height - label.height) / 2,
        fontSize: label.fontSize,
        fontFamily: label.fontFamily,
        strokeColor: label.strokeColor,
        groupIds: [groupId],
        customData: { arrayDecoration: `separator:${index}` },
        renderEnvironment: app.renderEnvironment,
      });
      result.push(marker);
    }
  });
  if (style !== "cells") {
    const bodyWidth = settings.vertical
      ? width
      : width * labels.length + separatorWidth * (labels.length - 1);
    const bodyHeight = settings.vertical ? height * labels.length : height;
    const left = style === "brackets" ? "(" : settings.openingDelimiter ?? "|";
    const right = style === "brackets" ? ")" : settings.closingDelimiter ?? "|";
    [left, right].forEach((text, index) => {
      if (!text) {
        return;
      }
      const role = index ? "closing" : "opening";
      const common = {
        strokeColor: labels[0].strokeColor,
        strokeWidth: template?.strokeWidth ?? 2,
        roughness: template?.roughness ?? app.state.currentItemRoughness,
        opacity: template?.opacity ?? 100,
        groupIds: [groupId],
        customData: { arrayDecoration: role },
      };
      const shape = delimiterPoints(text, bodyHeight);
      if (shape) {
        const [originX, originY] = shape[0];
        result.push(
          newLinearElement({
            ...common,
            type: "line",
            x: (index ? x + bodyWidth + 8 : x - 24) + originX,
            y: y + originY,
            width:
              Math.max(...shape.map(([px]) => px)) -
              Math.min(...shape.map(([px]) => px)),
            height: bodyHeight,
            points: shape.map(([px, py]) =>
              pointFrom(px - originX, py - originY),
            ),
          }),
        );
      } else {
        const delimiter = newTextElement({
          text,
          x: 0,
          y: 0,
          fontSize: labels[0].fontSize * 1.25,
          fontFamily: labels[0].fontFamily,
          ...common,
          renderEnvironment: app.renderEnvironment,
        });
        result.push(
          newElementWith(delimiter, {
            x: index ? x + bodyWidth + 8 : x - delimiter.width - 8,
            y: y + (bodyHeight - delimiter.height) / 2,
          }),
        );
      }
    });
  }
  return result;
};

const delimiterPoints = (
  delimiter: string,
  height: number,
): [number, number][] | null => {
  if (delimiter === "(" || delimiter === ")") {
    return Array.from({ length: 25 }, (_, index) => {
      const angle = -Math.PI / 2 + (Math.PI * index) / 24;
      const x = 16 * (1 - Math.cos(angle));
      return [
        delimiter === "(" ? x : 16 - x,
        (height * (1 + Math.sin(angle))) / 2,
      ];
    });
  }
  const paths: Record<string, [number, number][]> = {
    "[": [
      [16, 0],
      [0, 0],
      [0, height],
      [16, height],
    ],
    "]": [
      [0, 0],
      [16, 0],
      [16, height],
      [0, height],
    ],
    "|": [
      [8, 0],
      [8, height],
    ],
    "<": [
      [16, 0],
      [0, height / 2],
      [16, height],
    ],
    ">": [
      [0, 0],
      [16, height / 2],
      [0, height],
    ],
    "{": [
      [16, 0],
      [8, 0],
      [8, height * 0.4],
      [0, height * 0.5],
      [8, height * 0.6],
      [8, height],
      [16, height],
    ],
    "}": [
      [0, 0],
      [8, 0],
      [8, height * 0.4],
      [16, height * 0.5],
      [8, height * 0.6],
      [8, height],
      [0, height],
    ],
  };
  return paths[delimiter] ?? null;
};

export const saveArray = (
  app: AppClassProperties,
  settings: ArraySettings,
  groupId?: string,
) => {
  const state = app.api.getAppState();
  if (state.viewModeEnabled) {
    return;
  }
  if (
    !Array.isArray(settings.values) ||
    !settings.values.length ||
    settings.values.length > 100 ||
    settings.values.some(
      (value) =>
        typeof value !== "string" || value.length > 100 || /[\r\n]/.test(value),
    ) ||
    !["cells", "brackets", "custom"].includes(settings.style ?? "cells") ||
    [
      settings.openingDelimiter,
      settings.closingDelimiter,
      settings.separator,
    ].some(
      (value) =>
        value !== undefined &&
        (typeof value !== "string" ||
          Array.from(value).length > 16 ||
          /[\r\n]/.test(value)),
    )
  ) {
    throw new Error(
      "Use 1–100 single-line values and delimiters of up to 16 characters.",
    );
  }
  const elements = app.api.getSceneElementsIncludingDeleted();
  if (
    (settings.color !== undefined &&
      (!normalizeInputColor(settings.color) ||
        isTransparent(settings.color))) ||
    (settings.backgroundColor !== undefined &&
      !normalizeInputColor(settings.backgroundColor))
  ) {
    throw new Error(
      "Choose a visible vector color and a valid cell background color.",
    );
  }
  const previous = groupId
    ? getArrayGroup(
        elements,
        elements.filter(
          (element) => !element.isDeleted && element.groupIds.includes(groupId),
        ),
      )
    : null;
  if (groupId && !previous) {
    return;
  }
  const center = viewportCoordsToSceneCoords(
    {
      clientX: state.offsetLeft + state.width / 2,
      clientY: state.offsetTop + state.height / 2,
    },
    state,
  );
  const created = createArrayElements(app, settings, 0, 0, previous);
  const [x1, y1, x2, y2] = getCommonBounds(created);
  const oldBounds = previous ? getCommonBounds(previous.members) : null;
  const cx = oldBounds ? (oldBounds[0] + oldBounds[2]) / 2 : center.x;
  const cy = oldBounds ? (oldBounds[1] + oldBounds[3]) / 2 : center.y;
  const angle = previous?.cells[0].angle ?? created[0].angle;
  const identities = new Map<string, ExcalidrawElement>();
  if (previous) {
    created.forEach((element) => {
      let old: ExcalidrawElement | undefined;
      if (element.customData?.arrayDecoration !== undefined) {
        old = previous.members.find(
          (candidate) =>
            candidate.type === element.type &&
            candidate.customData?.arrayDecoration ===
              element.customData?.arrayDecoration,
        );
      } else if (element.type === "rectangle") {
        old = previous.cells[element.customData!.arrayCell.index];
      } else if (element.type === "text" && element.containerId) {
        const cell = created.find(
          (candidate) => candidate.id === element.containerId,
        );
        const oldCell = previous.cells[cell?.customData?.arrayCell.index];
        old = previous.members.find(
          (candidate) =>
            candidate.type === "text" && candidate.containerId === oldCell?.id,
        );
      } else if (element.customData?.arrayIndex !== undefined) {
        old = previous.members.find(
          (candidate) =>
            candidate.customData?.arrayIndex === element.customData!.arrayIndex,
        );
      }
      if (old) {
        identities.set(element.id, old);
      }
    });
  }
  const next = created.map((element) => {
    const [ex1, ey1, ex2, ey2] = getCommonBounds([element]);
    const centerX = (ex1 + ex2) / 2;
    const centerY = (ey1 + ey2) / 2;
    const dx = centerX - (x1 + x2) / 2;
    const dy = centerY - (y1 + y2) / 2;
    const old = identities.get(element.id);
    const positioned = newElementWith(element, {
      boundElements:
        element.boundElements?.map((binding) => ({
          ...binding,
          id: identities.get(binding.id)?.id ?? binding.id,
        })) ?? null,
      ...(element.type === "text" && element.containerId
        ? {
            containerId:
              identities.get(element.containerId)?.id ?? element.containerId,
          }
        : {}),
      x:
        cx +
        dx * Math.cos(angle) -
        dy * Math.sin(angle) -
        (centerX - element.x),
      y:
        cy +
        dx * Math.sin(angle) +
        dy * Math.cos(angle) -
        (centerY - element.y),
      angle,
      frameId: previous?.cells[0].frameId ?? null,
      groupIds: previous
        ? [element.groupIds[0], ...previous.cells[0].groupIds.slice(1)]
        : element.groupIds,
    });
    if (!old) {
      return positioned;
    }
    return newElementWith(old, {
      x: positioned.x,
      y: positioned.y,
      width: positioned.width,
      height: positioned.height,
      angle: positioned.angle,
      groupIds: positioned.groupIds,
      customData: { ...old.customData, ...positioned.customData },
      ...(positioned.type === "rectangle" &&
      ((previous?.settings.style ?? "cells") !== (settings.style ?? "cells") ||
        settings.color !== undefined ||
        settings.backgroundColor !== undefined)
        ? {
            strokeColor: positioned.strokeColor,
            backgroundColor: positioned.backgroundColor,
          }
        : {}),
      ...(positioned.type !== "rectangle" && settings.color !== undefined
        ? { strokeColor: positioned.strokeColor }
        : {}),
      ...(positioned.type === "line" ? { points: positioned.points } : {}),
      boundElements: [
        ...(positioned.boundElements ?? []),
        ...(old.boundElements ?? []).filter(
          (binding) => binding.type === "arrow",
        ),
      ],
      ...(positioned.type === "text"
        ? {
            text: positioned.text,
            originalText: positioned.originalText,
            containerId: positioned.containerId,
          }
        : {}),
    });
  });
  const oldIds = new Set(previous?.members.map((element) => element.id));
  const updates = new Map(next.map((element) => [element.id, element]));
  const existingIds = new Set(elements.map((element) => element.id));
  const newGroupId = next[0].groupIds[0];
  app.api.updateScene({
    elements: [
      ...elements.map(
        (element) =>
          updates.get(element.id) ??
          (oldIds.has(element.id)
            ? newElementWith(element, { isDeleted: true })
            : element),
      ),
      ...next.filter((element) => !existingIds.has(element.id)),
    ],
    appState: {
      selectedElementIds: Object.fromEntries(
        next.map((element) => [element.id, true]),
      ),
      selectedGroupIds: { [newGroupId]: true },
      editingGroupId: null,
    },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
};
