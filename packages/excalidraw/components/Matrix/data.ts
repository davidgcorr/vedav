import {
  isTransparent,
  SVG_NS,
  normalizeInputColor,
  randomId,
  viewportCoordsToSceneCoords,
} from "@excalidraw/common";
import { CaptureUpdateAction, newElementWith } from "@excalidraw/element";
import { getCommonBounds } from "@excalidraw/element/bounds";
import { loadHTMLImageElement } from "@excalidraw/element/image";
import {
  newElement,
  newImageElement,
  newTextElement,
} from "@excalidraw/element/newElement";

import type { ExcalidrawElement } from "@excalidraw/element/types";

import {
  dataURLToString,
  generateIdFromFile,
  getDataURL,
} from "../../data/blob";
import { renderLatex } from "../Latex/data";

import type { AppClassProperties } from "../../types";

export type MatrixSettings = {
  rows: number;
  columns: number;
  format: "cells" | "brackets" | "summarized" | "dimensions";
  cellFill?: string;
  entrySymbol?: string;
  matrixName?: string;
  color?: string;
  backgroundColor?: string;
  strokeWidth?: number;
  notationStyle?: "normal" | "handdrawn";
  handFont?: "Caveat" | "Patrick Hand";
  variation?: number;
};

const isMatrixName = (name: string) => {
  if (
    !/^\p{L}[\p{L}*]?(?:[_^](?:[\p{L}\p{N}*+-]{1,16}|\{[\p{L}\p{N}*+-]{1,16}\})){0,2}$/u.test(
      name,
    )
  ) {
    return false;
  }
  const scripts = name.match(/[_^]/g) ?? [];
  return new Set(scripts).size === scripts.length;
};

export const validateMatrixSettings = (settings: MatrixSettings) => {
  if (
    !settings ||
    ![settings.rows, settings.columns].every(
      (dimension) =>
        Number.isInteger(dimension) && dimension >= 1 && dimension <= 10000,
    ) ||
    !["cells", "brackets", "summarized", "dimensions"].includes(settings.format)
  ) {
    throw new Error(
      "Enter whole-number dimensions from 1 to 10,000 and a matrix format.",
    );
  }
  if (
    (settings.format === "cells" || settings.format === "brackets") &&
    settings.rows * settings.columns > 400
  ) {
    throw new Error(
      "Cell and bracket formats support up to 400 entries. Use summarized brackets or dimensional notation for larger matrices.",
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
  if (
    settings.matrixName !== undefined &&
    (typeof settings.matrixName !== "string" ||
      !isMatrixName(settings.matrixName))
  ) {
    throw new Error(
      "Use one or two characters for the matrix name (A, AB, T*), with optional subscripts (_q) and superscripts (^2 or ^{*}).",
    );
  }
  if (
    (settings.notationStyle !== undefined &&
      !["normal", "handdrawn"].includes(settings.notationStyle)) ||
    (settings.handFont !== undefined &&
      !["Caveat", "Patrick Hand"].includes(settings.handFont)) ||
    (settings.variation !== undefined &&
      (!Number.isFinite(settings.variation) ||
        settings.variation < 0 ||
        settings.variation > 2))
  ) {
    throw new Error(
      "Choose a notation style, handwriting font, and variation from 0 to 2.",
    );
  }
  if (
    settings.strokeWidth !== undefined &&
    (!Number.isFinite(settings.strokeWidth) ||
      settings.strokeWidth < 1 ||
      settings.strokeWidth > 8)
  ) {
    throw new Error("Choose a matrix stroke width from 1 to 8.");
  }
  for (const value of [settings.color, settings.backgroundColor]) {
    if (
      value !== undefined &&
      (typeof value !== "string" || !normalizeInputColor(value))
    ) {
      throw new Error("Enter a valid matrix color and cell background color.");
    }
  }
  if (settings.color !== undefined && isTransparent(settings.color)) {
    throw new Error(
      "Choose a visible matrix color. Cell backgrounds can be transparent.",
    );
  }
  return {
    ...settings,
    ...(settings.color !== undefined
      ? { color: normalizeInputColor(settings.color)! }
      : {}),
    ...(settings.backgroundColor !== undefined
      ? { backgroundColor: normalizeInputColor(settings.backgroundColor)! }
      : {}),
  };
};

export const getMatrixGroup = (
  elements: readonly ExcalidrawElement[],
  selected: readonly ExcalidrawElement[],
) => {
  const anchor = selected.find(
    (element) =>
      !element.isDeleted && element.customData?.matrix?.version === 1,
  );
  const groupId = anchor?.groupIds[0];
  if (
    !anchor ||
    !groupId ||
    selected.some(
      (element) => !element.isDeleted && !element.groupIds.includes(groupId),
    )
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
    const {
      rows,
      columns,
      format,
      cellFill,
      entrySymbol,
      matrixName,
      notationStyle,
      handFont,
      variation,
      color: savedColor,
      backgroundColor: savedBackground,
      strokeWidth: savedStrokeWidth,
    } = anchor.customData!.matrix;
    const cell = members.find((element) => element.type === "rectangle");
    const color =
      cell && !isTransparent(cell.strokeColor) ? cell.strokeColor : savedColor;
    const backgroundColor = cell?.backgroundColor ?? savedBackground;
    const strokeWidth = cell?.strokeWidth ?? savedStrokeWidth;
    return {
      groupId,
      members,
      settings: validateMatrixSettings({
        rows,
        columns,
        format,
        ...(cellFill !== undefined ? { cellFill } : {}),
        ...(entrySymbol !== undefined ? { entrySymbol } : {}),
        ...(matrixName !== undefined ? { matrixName } : {}),
        ...(notationStyle !== undefined ? { notationStyle } : {}),
        ...(handFont !== undefined ? { handFont } : {}),
        ...(variation !== undefined ? { variation } : {}),
        ...(color !== undefined ? { color } : {}),
        ...(backgroundColor !== undefined ? { backgroundColor } : {}),
        ...(strokeWidth !== undefined ? { strokeWidth } : {}),
      }),
    };
  } catch {
    return null;
  }
};

export const matrixEntrySymbol = (entrySymbol: string) => {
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
  return /[\p{L}\p{N}]/u.test(entrySymbol)
    ? entrySymbol
    : `{${escaped[entrySymbol] ?? entrySymbol}}`;
};

export const matrixLatex = ({
  rows,
  columns,
  format,
  entrySymbol = "a",
  matrixName = "A",
}: MatrixSettings) => {
  if (format === "dimensions") {
    const name = matrixName.replace(/([_^])([\p{L}\p{N}*+-]+)/gu, "$1{$2}");
    return String.raw`${name} \in \mathbb{R}^{${rows} \times ${columns}}`;
  }
  const symbol = matrixEntrySymbol(entrySymbol);
  if (format === "summarized") {
    const entry = (row: number, column: number) =>
      `${symbol}_{${row},${column}}`;
    let body: string;
    if (rows > 2 && columns > 2) {
      body = String.raw`${entry(1, 1)}&&\\&\ddots&\\&&${entry(rows, columns)}`;
    } else {
      // Vectors and small axes have no omitted diagonal: abbreviate only
      // the long axis, without inventing entries or duplicating corners.
      const indices = (size: number) =>
        size > 2
          ? [1, null, size]
          : Array.from({ length: size }, (_, index) => index + 1);
      body = indices(rows)
        .map((row) =>
          indices(columns)
            .map((column) =>
              row === null
                ? String.raw`\vdots`
                : column === null
                ? String.raw`\cdots`
                : entry(row, column),
            )
            .join("&"),
        )
        .join(String.raw`\\`);
    }
    return String.raw`\begin{gathered}\begin{bmatrix}${body}\end{bmatrix}\\\scriptstyle ${rows}\times ${columns}\end{gathered}`;
  }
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
  options: {
    fillCells?: boolean;
    shouldCommit?: () => boolean;
    preserveSelection?: boolean;
  } = {},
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
  settings.notationStyle ??= initial?.settings.notationStyle;
  settings.handFont ??= initial?.settings.handFont;
  settings.variation ??= initial?.settings.variation;
  if (app.state.viewModeEnabled || (groupId && !initial)) {
    throw new Error("This matrix is no longer editable.");
  }
  if (
    settings.matrixName === undefined &&
    initial?.settings.matrixName !== undefined
  ) {
    settings.matrixName = initial.settings.matrixName;
  }
  // Image strokeColor is always transparent, regardless of its SVG's ink.
  // Keep the ink in matrix metadata instead; older images fall back to black.
  const savedColor = settings.color ?? initial?.settings.color;
  const strokeColor = initial?.members[0].strokeColor;
  const color =
    typeof savedColor === "string" && !isTransparent(savedColor)
      ? savedColor
      : strokeColor && !isTransparent(strokeColor)
      ? strokeColor
      : "#1e1e1e";
  const backgroundColor =
    settings.backgroundColor ??
    initial?.settings.backgroundColor ??
    "transparent";
  const recolor =
    settings.color !== undefined && settings.color !== initial?.settings.color;
  const recolorBackground =
    settings.backgroundColor !== undefined &&
    settings.backgroundColor !== initial?.settings.backgroundColor;
  const strokeWidth =
    settings.strokeWidth ?? initial?.settings.strokeWidth ?? 2;
  const restroke =
    settings.strokeWidth !== undefined &&
    settings.strokeWidth !== initial?.settings.strokeWidth;
  let formula: Awaited<ReturnType<typeof renderLatex>> | undefined;
  let imageFile:
    | Parameters<AppClassProperties["api"]["addFiles"]>[0][number]
    | undefined;
  let decodedImage: HTMLImageElement | undefined;
  if (settings.format !== "cells") {
    const render =
      settings.format === "summarized"
        ? (await import("./renderSummarizedMatrix")).renderSummarizedMatrix
        : renderLatex;
    formula = await render(
      {
        version: 1,
        source: matrixLatex(settings),
        fontSize: 28,
        color,
        style: settings.notationStyle,
        handFont: settings.handFont,
        variation: settings.variation,
      },
      app.ownerDocument,
      settings,
    );
    formula.svg.setAttribute("data-matrix-stroke-width", String(strokeWidth));
    // MathJax uses filled glyph outlines. Add a small outline in pixel units
    // so entries, subscripts, and brackets thicken consistently at every size.
    formula.svg.querySelectorAll("path").forEach((path) => {
      const isBracket = path.hasAttribute("data-matrix-brackets");
      path.setAttribute("stroke", color);
      path.setAttribute(
        "stroke-width",
        String(isBracket ? strokeWidth : (strokeWidth - 1) * 0.5),
      );
      path.setAttribute("stroke-linejoin", "round");
      path.setAttribute("vector-effect", "non-scaling-stroke");
    });
    if (!isTransparent(backgroundColor)) {
      const background = app.ownerDocument.createElementNS(SVG_NS, "rect");
      const viewBox = formula.svg
        .getAttribute("viewBox")!
        .split(/\s+/)
        .map(Number);
      background.setAttribute("x", String(viewBox[0]));
      background.setAttribute("y", String(viewBox[1]));
      background.setAttribute("width", String(viewBox[2]));
      background.setAttribute("height", String(viewBox[3]));
      background.setAttribute("fill", backgroundColor);
      background.setAttribute("data-matrix-background", "true");
      formula.svg.insertBefore(background, formula.svg.firstChild);
    }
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
        "The matrix could not be rendered. Your previous matrix has been kept. Try editing the matrix again.",
      );
    }
  }
  // Rendering is asynchronous: resolve the group again before committing.
  const previous = resolvePrevious();
  if (
    options.shouldCommit?.() === false ||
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
    matrix: {
      version: 1,
      ...settings,
      role,
      color,
      backgroundColor,
      strokeWidth,
    },
  });
  const created: ExcalidrawElement[] = [];
  if (settings.format === "cells") {
    const size = template?.type === "rectangle" ? template.width : 64;
    const cellHeight = template?.type === "rectangle" ? template.height : 64;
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
          strokeColor: recolor
            ? color
            : oldLabel?.strokeColor ?? old?.strokeColor ?? color,
          textAlign: "center",
          verticalAlign: "middle",
          opacity: oldLabel?.opacity ?? template?.opacity ?? 100,
          groupIds,
          renderEnvironment: app.renderEnvironment,
          customData: metadata(`label:${row}:${column}`),
        });
        const cell = newElement({
          type: "rectangle",
          x: column * size,
          y: row * cellHeight,
          width: size,
          height: cellHeight,
          strokeColor: recolor ? color : old?.strokeColor ?? color,
          backgroundColor: recolorBackground
            ? backgroundColor
            : old?.backgroundColor ?? backgroundColor,
          fillStyle: old?.fillStyle ?? "hachure",
          roughness:
            old?.roughness ??
            template?.roughness ??
            app.state.currentItemRoughness,
          strokeWidth: restroke ? strokeWidth : old?.strokeWidth ?? strokeWidth,
          strokeStyle: old?.strokeStyle ?? "solid",
          roundness: old?.roundness ?? null,
          opacity: old?.opacity ?? template?.opacity ?? 100,
          groupIds,
          boundElements: [{ type: "text", id: label.id }],
          customData: metadata(role),
        });
        created.push(
          cell,
          newElementWith(label, {
            containerId: cell.id,
            x: cell.x + (size - label.width) / 2,
            y: cell.y + (cellHeight - label.height) / 2,
          }),
        );
      }
    }
    // Keep manually resized proportions, growing only if labels need room.
    const fitScale = Math.max(
      1,
      ...created
        .filter((element) => element.type === "text")
        .map((label) =>
          Math.max((label.width + 24) / size, (label.height + 24) / cellHeight),
        ),
    );
    const fittedWidth = size * fitScale;
    const fittedHeight = cellHeight * fitScale;
    for (let index = 0; index < created.length; index += 2) {
      const cell = created[index];
      const label = created[index + 1];
      const row = Math.floor(index / 2 / settings.columns);
      const column = (index / 2) % settings.columns;
      created[index] = newElementWith(cell, {
        x: column * fittedWidth,
        y: row * fittedHeight,
        width: fittedWidth,
        height: fittedHeight,
      });
      created[index + 1] = newElementWith(label, {
        x: column * fittedWidth + (fittedWidth - label.width) / 2,
        y: row * fittedHeight + (fittedHeight - label.height) / 2,
      });
    }
  } else if (formula && imageFile) {
    let scaleX = 1;
    let scaleY = 1;
    if (template?.type === "image") {
      const file = template.fileId && app.api.getFiles()[template.fileId];
      const stored = template.customData?.matrix;
      // Older matrices have no natural-size metadata; recover it from the SVG.
      const svg =
        file &&
        new app.ownerWindow.DOMParser().parseFromString(
          dataURLToString(file.dataURL),
          "image/svg+xml",
        ).documentElement;
      const naturalWidth =
        stored?.naturalWidth ?? (svg && Number(svg.getAttribute("width")));
      const naturalHeight =
        stored?.naturalHeight ?? (svg && Number(svg.getAttribute("height")));
      if (naturalWidth > 0 && naturalHeight > 0) {
        scaleX = template.width / naturalWidth;
        scaleY = template.height / naturalHeight;
      }
    }
    created.push(
      newImageElement({
        type: "image",
        x: 0,
        y: 0,
        width: formula.width * scaleX,
        height: formula.height * scaleY,
        fileId: imageFile.id,
        status: "saved",
        opacity: template?.opacity ?? 100,
        groupIds,
        customData: {
          matrix: {
            ...metadata("formula").matrix,
            naturalWidth: formula.width,
            naturalHeight: formula.height,
          },
        },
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
          strokeColor: positioned.strokeColor,
          backgroundColor: positioned.backgroundColor,
          strokeWidth: positioned.strokeWidth,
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
    appState:
      options.preserveSelection &&
      previous &&
      !previous.members.some(
        (element) => state.selectedElementIds[element.id],
      ) &&
      !state.selectedGroupIds[id]
        ? {
            selectedElementIds: state.selectedElementIds,
            selectedGroupIds: state.selectedGroupIds,
            editingGroupId: state.editingGroupId,
          }
        : {
            selectedElementIds: Object.fromEntries(
              next.map((element) => [element.id, true]),
            ),
            selectedGroupIds: { [id]: true },
            editingGroupId: null,
          },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
};
