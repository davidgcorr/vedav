import { randomId, viewportCoordsToSceneCoords } from "@excalidraw/common";
import { CaptureUpdateAction, newElementWith } from "@excalidraw/element";
import { getCommonBounds } from "@excalidraw/element/bounds";
import { loadHTMLImageElement } from "@excalidraw/element/image";
import {
  newElement,
  newImageElement,
  newTextElement,
} from "@excalidraw/element/newElement";

import type { ExcalidrawElement } from "@excalidraw/element/types";

import { generateIdFromFile, getDataURL } from "../../data/blob";
import { renderLatex } from "../Latex/data";

import type { AppClassProperties } from "../../types";

export type MatrixSettings = {
  rows: number;
  columns: number;
  format: "cells" | "brackets" | "dimensions";
  cellFill?: string;
  entrySymbol?: string;
};

export const validateMatrixSettings = (settings: MatrixSettings) => {
  if (
    !settings ||
    ![settings.rows, settings.columns].every(
      (dimension) =>
        Number.isInteger(dimension) && dimension >= 1 && dimension <= 10000,
    ) ||
    !["cells", "brackets", "dimensions"].includes(settings.format)
  ) {
    throw new Error(
      "Enter whole-number dimensions from 1 to 10,000 and a matrix format.",
    );
  }
  if (
    settings.format !== "dimensions" &&
    settings.rows * settings.columns > 400
  ) {
    throw new Error(
      "Cell and bracket formats support up to 400 entries. Use dimensional notation for larger matrices.",
    );
  }
  if (
    (settings.cellFill !== undefined &&
      (typeof settings.cellFill !== "string" ||
        settings.cellFill.length > 100 ||
        /[\r\n]/.test(settings.cellFill))) ||
    (settings.entrySymbol !== undefined &&
      (typeof settings.entrySymbol !== "string" ||
        Array.from(settings.entrySymbol).length !== 1 ||
        /\s/.test(settings.entrySymbol)))
  ) {
    throw new Error(
      "Use a single-line cell value up to 100 characters and one non-space entry character.",
    );
  }
  return settings;
};

export const getMatrixGroup = (
  elements: readonly ExcalidrawElement[],
  selected: readonly ExcalidrawElement[],
) => {
  const anchor = selected.find(
    (element) => element.customData?.matrix?.version === 1,
  );
  const groupId = anchor?.groupIds[0];
  if (
    !anchor ||
    !groupId ||
    selected.some((element) => !element.groupIds.includes(groupId))
  ) {
    return null;
  }
  const members = elements.filter(
    (element) => !element.isDeleted && element.groupIds.includes(groupId),
  );
  if (members.some((element) => element.locked)) {
    return null;
  }
  try {
    const { rows, columns, format, cellFill, entrySymbol } =
      anchor.customData!.matrix;
    return {
      groupId,
      members,
      settings: validateMatrixSettings({
        rows,
        columns,
        format,
        ...(cellFill !== undefined ? { cellFill } : {}),
        ...(entrySymbol !== undefined ? { entrySymbol } : {}),
      }),
    };
  } catch {
    return null;
  }
};

export const matrixLatex = ({
  rows,
  columns,
  format,
  entrySymbol = "a",
}: MatrixSettings) => {
  if (format === "dimensions") {
    return String.raw`A \in \mathbb{R}^{${rows} \times ${columns}}`;
  }
  // Treat the character as a literal, so TeX delimiters cannot alter the grid.
  const escaped: Record<string, string> = {
    "\\": String.raw`\backslash`,
    "{": String.raw`\{`,
    "}": String.raw`\}`,
    "&": String.raw`\&`,
    "%": String.raw`\%`,
    $: String.raw`\$`,
    "#": String.raw`\#`,
    _: String.raw`\_`,
    "^": String.raw`\text{\textasciicircum}`,
    "~": String.raw`\text{\textasciitilde}`,
  };
  const symbol = /[\p{L}\p{N}]/u.test(entrySymbol)
    ? entrySymbol
    : `{${escaped[entrySymbol] ?? entrySymbol}}`;
  return String.raw`\begin{bmatrix}${Array.from({ length: rows }, (_, row) =>
    Array.from(
      { length: columns },
      (_, column) => `${symbol}_{${row + 1},${column + 1}}`,
    ).join("&"),
  ).join(String.raw`\\`)}\end{bmatrix}`;
};

export const saveMatrix = async (
  app: AppClassProperties,
  draft: MatrixSettings,
  groupId?: string,
  options: { fillCells?: boolean } = {},
) => {
  const settings = { ...validateMatrixSettings(draft) };
  const resolvePrevious = () => {
    const elements = app.api.getSceneElementsIncludingDeleted();
    return groupId
      ? getMatrixGroup(
          elements,
          elements.filter(
            (element) =>
              !element.isDeleted && element.groupIds.includes(groupId),
          ),
        )
      : null;
  };
  const initial = resolvePrevious();
  if (app.state.viewModeEnabled || (groupId && !initial)) {
    throw new Error("This matrix is no longer editable.");
  }
  let formula: Awaited<ReturnType<typeof renderLatex>> | undefined;
  let imageFile:
    | Parameters<AppClassProperties["api"]["addFiles"]>[0][number]
    | undefined;
  let decodedImage: HTMLImageElement | undefined;
  if (settings.format !== "cells") {
    formula = await renderLatex(
      {
        version: 1,
        source: matrixLatex(settings),
        fontSize: 28,
        color: initial?.members[0].strokeColor ?? "#1e1e1e",
      },
      app.ownerDocument,
    );
    const file = new app.ownerWindow.File(
      [new app.ownerWindow.XMLSerializer().serializeToString(formula.svg)],
      "matrix.svg",
      { type: "image/svg+xml" },
    );
    const [id, dataURL] = await Promise.all([
      generateIdFromFile(file),
      getDataURL(file),
    ]);
    imageFile = {
      id,
      dataURL,
      mimeType: "image/svg+xml",
      created: Date.now(),
      lastRetrieved: Date.now(),
    };
    try {
      decodedImage = await loadHTMLImageElement(dataURL, () =>
        app.renderEnvironment.createImage(),
      );
      if (!decodedImage.naturalWidth || !decodedImage.naturalHeight) {
        throw new Error("Empty matrix image");
      }
    } catch {
      throw new Error(
        "The matrix could not be rendered. Your previous matrix has been kept. Try applying again.",
      );
    }
  }
  // Rendering is asynchronous: resolve the group again before committing.
  const previous = resolvePrevious();
  if (
    app.api.isDestroyed ||
    app.state.viewModeEnabled ||
    (groupId && !previous)
  ) {
    return;
  }
  const id = previous?.groupId ?? randomId();
  const template = previous?.members[0];
  const groupIds = [id, ...(template?.groupIds.slice(1) ?? [])];
  const metadata = (role: string) => ({
    matrix: { version: 1, ...settings, role },
  });
  const created: ExcalidrawElement[] = [];
  if (settings.format === "cells") {
    const size = Math.max(
      64,
      template?.type === "rectangle" ? template.width : 64,
    );
    for (let row = 0; row < settings.rows; row++) {
      for (let column = 0; column < settings.columns; column++) {
        const role = `cell:${row}:${column}`;
        const old = previous?.members.find(
          (element) => element.customData?.matrix?.role === role,
        );
        const oldLabel = previous?.members.find(
          (element) =>
            element.type === "text" && element.containerId === old?.id,
        );
        const label = newTextElement({
          x: 0,
          y: 0,
          text:
            options.fillCells ||
            settings.cellFill !== previous?.settings.cellFill
              ? settings.cellFill ?? "0"
              : oldLabel?.type === "text"
              ? oldLabel.originalText
              : settings.cellFill ?? "0",
          fontSize: oldLabel?.type === "text" ? oldLabel.fontSize : 20,
          fontFamily:
            oldLabel?.type === "text" ? oldLabel.fontFamily : undefined,
          strokeColor: oldLabel?.strokeColor ?? old?.strokeColor ?? "#1e1e1e",
          textAlign: "center",
          verticalAlign: "middle",
          groupIds,
          renderEnvironment: app.renderEnvironment,
          customData: metadata(`label:${row}:${column}`),
        });
        const cell = newElement({
          type: "rectangle",
          x: column * size,
          y: row * size,
          width: size,
          height: size,
          strokeColor: old?.strokeColor ?? template?.strokeColor ?? "#1e1e1e",
          backgroundColor: old?.backgroundColor ?? "transparent",
          fillStyle: old?.fillStyle ?? "hachure",
          roughness: old?.roughness ?? 1,
          strokeWidth: old?.strokeWidth ?? 2,
          strokeStyle: old?.strokeStyle ?? "solid",
          roundness: old?.roundness ?? null,
          groupIds,
          boundElements: [{ type: "text", id: label.id }],
          customData: metadata(role),
        });
        created.push(
          cell,
          newElementWith(label, {
            containerId: cell.id,
            x: cell.x + (size - label.width) / 2,
            y: cell.y + (size - label.height) / 2,
          }),
        );
      }
    }
    // Keep cells square and large enough for the chosen value.
    const fittedSize = Math.max(
      size,
      ...created
        .filter((element) => element.type === "text")
        .map((label) => Math.max(label.width, label.height) + 24),
    );
    for (let index = 0; index < created.length; index += 2) {
      const cell = created[index];
      const label = created[index + 1];
      const row = Math.floor(index / 2 / settings.columns);
      const column = (index / 2) % settings.columns;
      created[index] = newElementWith(cell, {
        x: column * fittedSize,
        y: row * fittedSize,
        width: fittedSize,
        height: fittedSize,
      });
      created[index + 1] = newElementWith(label, {
        x: column * fittedSize + (fittedSize - label.width) / 2,
        y: row * fittedSize + (fittedSize - label.height) / 2,
      });
    }
  } else if (formula && imageFile) {
    created.push(
      newImageElement({
        type: "image",
        x: 0,
        y: 0,
        width: formula.width,
        height: formula.height,
        fileId: imageFile.id,
        status: "saved",
        groupIds,
        strokeColor: template?.strokeColor ?? "#1e1e1e",
        customData: metadata("formula"),
      }),
    );
  }
  const state = app.api.getAppState();
  const center = viewportCoordsToSceneCoords(
    {
      clientX: state.offsetLeft + state.width / 2,
      clientY: state.offsetTop + state.height / 2,
    },
    state,
  );
  const bounds = getCommonBounds(created);
  const oldBounds = previous ? getCommonBounds(previous.members) : null;
  const cx = oldBounds ? (oldBounds[0] + oldBounds[2]) / 2 : center.x;
  const cy = oldBounds ? (oldBounds[1] + oldBounds[3]) / 2 : center.y;
  const angle = template?.angle ?? created[0].angle;
  const identities = new Map(
    created.flatMap((element) => {
      const old = previous?.members.find(
        (member) =>
          member.type === element.type &&
          member.customData?.matrix?.role === element.customData?.matrix?.role,
      );
      return old ? [[element.id, old] as const] : [];
    }),
  );
  const next = created.map((element) => {
    const old = identities.get(element.id);
    const dx = element.x + element.width / 2 - (bounds[0] + bounds[2]) / 2;
    const dy = element.y + element.height / 2 - (bounds[1] + bounds[3]) / 2;
    const positioned = newElementWith(element, {
      x: cx + dx * Math.cos(angle) - dy * Math.sin(angle) - element.width / 2,
      y: cy + dx * Math.sin(angle) + dy * Math.cos(angle) - element.height / 2,
      angle,
      frameId: template?.frameId ?? null,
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
    });
    // Update the existing version so undo and collaboration see a real mutation.
    return old
      ? newElementWith(old, {
          x: positioned.x,
          y: positioned.y,
          width: positioned.width,
          height: positioned.height,
          angle: positioned.angle,
          frameId: positioned.frameId,
          groupIds: positioned.groupIds,
          customData: { ...old.customData, ...positioned.customData },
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
          ...(positioned.type === "image"
            ? {
                fileId: positioned.fileId,
                status: positioned.status,
                crop: null,
              }
            : {}),
        })
      : positioned;
  });
  const updates = new Map(next.map((element) => [element.id, element]));
  const oldIds = new Set(previous?.members.map((element) => element.id));
  const elements = app.api.getSceneElementsIncludingDeleted();
  const existingIds = new Set(elements.map((element) => element.id));
  if (imageFile && decodedImage) {
    app.api.addFiles([imageFile]);
    // addFiles invalidates cached images for existing scene elements. Seed the
    // decoded replacement afterwards, before exposing its new fileId to render.
    app.imageCache.set(imageFile.id, {
      image: decodedImage,
      mimeType: "image/svg+xml",
    });
  }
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
      selectedGroupIds: { [id]: true },
      editingGroupId: null,
    },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
};
