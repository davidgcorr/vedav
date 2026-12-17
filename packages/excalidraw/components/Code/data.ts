import {
  normalizeInputColor,
  viewportCoordsToSceneCoords,
} from "@excalidraw/common";
import {
  CaptureUpdateAction,
  newElementWith,
  codeLayout,
  CODE_FONT_SIZE as SIZE,
  CODE_CELL as CELL,
  CODE_LINE as LINE,
  CODE_PADDING as PAD,
} from "@excalidraw/element";
import { newImageElement } from "@excalidraw/element/newElement";

import type { ExcalidrawElement } from "@excalidraw/element/types";

import { generateIdFromFile, getDataURL } from "../../data/blob";

import { codeLanguages, highlightCode } from "./highlight";

import type { CodeLanguage, TokenKind } from "./highlight";
import type { AppClassProperties } from "../../types";

export type CodeData = {
  version: 1;
  source: string;
  language: CodeLanguage;
  font: "Cascadia" | "Caveat" | "Patrick Hand";
  theme: "light" | "dark";
  backgroundColor?: string;
  lineNumbers: boolean;
  naturalWidth?: number;
  naturalHeight?: number;
};
export const sampleCode = (terminal = false): CodeData => ({
  version: 1,
  source: terminal
    ? "$ npm install\n$ npm run dev\n\n# Ready to build something great"
    : 'function greet(name) {\n  const message = "Hello, " + name + "!";\n  return message;\n}\n\ngreet("VeDav");',
  language: terminal ? "bash" : "javascript",
  font: "Cascadia",
  theme: terminal ? "dark" : "light",
  lineNumbers: !terminal,
});
export const validateCode = (value: unknown): CodeData => {
  const raw = value as CodeData;
  const data =
    raw && typeof raw.source === "string"
      ? {
          ...raw,
          source: raw.source.replace(/\r\n?/g, "\n").replace(/\t/g, "    "),
        }
      : raw;
  if (
    !data ||
    data.version !== 1 ||
    typeof data.source !== "string" ||
    data.source.length > 12000 ||
    data.source.split("\n").length > 200 ||
    !codeLanguages.includes(data.language) ||
    !["Cascadia", "Caveat", "Patrick Hand"].includes(data.font) ||
    !["light", "dark"].includes(data.theme) ||
    typeof data.lineNumbers !== "boolean" ||
    (data.backgroundColor !== undefined &&
      (typeof data.backgroundColor !== "string" ||
        !normalizeInputColor(data.backgroundColor))) ||
    [data.naturalWidth, data.naturalHeight].some(
      (size) =>
        size !== undefined &&
        (!Number.isFinite(size) || size <= 0 || size > 1e6),
    )
  ) {
    throw new Error("Use up to 12,000 characters and 200 lines of code.");
  }
  return data.backgroundColor === undefined
    ? data
    : { ...data, backgroundColor: normalizeInputColor(data.backgroundColor)! };
};
export const getCodeData = (
  element: ExcalidrawElement | null | undefined,
): CodeData | null => {
  if (element?.type !== "image" || !element.customData?.code) {
    return null;
  }
  try {
    return validateCode(element.customData.code);
  } catch {
    return null;
  }
};
export const codePalette: Record<
  CodeData["theme"],
  Record<TokenKind | "background" | "gutter", string>
> = {
  light: {
    background: "#f6f8fa",
    text: "#24292f",
    keyword: "#cf222e",
    string: "#0a3069",
    comment: "#57606a",
    number: "#0550ae",
    function: "#8250df",
    operator: "#cf222e",
    gutter: "#6e7781",
  },
  dark: {
    background: "#0d1117",
    text: "#e6edf3",
    keyword: "#ff7b72",
    string: "#a5d6ff",
    comment: "#8b949e",
    number: "#79c0ff",
    function: "#d2a8ff",
    operator: "#ff7b72",
    gutter: "#8b949e",
  },
};
export const getCodeBackground = (data: CodeData) =>
  data.backgroundColor ?? codePalette[data.theme].background;

const NS = "http://www.w3.org/2000/svg";
export const renderCode = async (draft: CodeData, ownerDocument: Document) => {
  const data = validateCode(draft);
  const [cascadia, handwriting] = await Promise.all([
    import("../../fonts/Cascadia/glyphs.json"),
    data.font === "Cascadia"
      ? null
      : data.font === "Caveat"
      ? import("../../fonts/Caveat/glyphs.json")
      : import("../../fonts/PatrickHand/glyphs.json"),
  ]);
  type Glyph = {
    d: string;
    xMin: number;
    xMax: number;
    yMin: number;
    yMax: number;
  };
  const glyphs: Record<string, Glyph> =
    handwriting?.default ?? cascadia.default;
  const fallback: Record<string, Glyph> = cascadia.default;
  const { lines, gutter, width, height } = codeLayout(
    data.source,
    data.lineNumbers,
  );
  const palette = codePalette[data.theme];
  const svg = ownerDocument.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(height));
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", data.source);
  const background = ownerDocument.createElementNS(NS, "rect");
  background.setAttribute("width", String(width));
  background.setAttribute("height", String(height));
  background.setAttribute("rx", "10");
  background.setAttribute(
    "fill",
    getCodeBackground(data) === "transparent"
      ? "none"
      : getCodeBackground(data),
  );
  svg.append(background);
  const draw = (char: string, x: number, y: number, color: string) => {
    if (/\s/u.test(char)) {
      return;
    }
    const glyph = glyphs[char] ?? fallback[char] ?? fallback["?"];
    const path = ownerDocument.createElementNS(NS, "path");
    const hand = !!handwriting && glyphs[char] === glyph;
    // Handwritten fonts share the monospace grid so switching fonts preserves alignment.
    const scale = hand
      ? Math.min(SIZE / 1000, (CELL - 1) / Math.max(1, glyph.xMax - glyph.xMin))
      : SIZE / 2048;
    const offset = hand
      ? (CELL - (glyph.xMax - glyph.xMin) * scale) / 2 - glyph.xMin * scale
      : 0;
    path.setAttribute("d", glyph.d);
    path.setAttribute(
      "transform",
      `translate(${x + offset} ${y}) scale(${scale} ${-scale})`,
    );
    path.setAttribute("fill", color);
    svg.append(path);
  };
  if (data.lineNumbers) {
    lines.forEach((_, index) => {
      Array.from(
        String(index + 1).padStart(String(lines.length).length),
      ).forEach((char, col) =>
        draw(char, PAD + col * CELL, PAD + SIZE + index * LINE, palette.gutter),
      );
    });
  }
  let row = 0;
  let column = 0;
  for (const token of highlightCode(data.source, data.language)) {
    for (const char of token.text) {
      if (char === "\n") {
        row++;
        column = 0;
      } else {
        draw(
          char,
          PAD + gutter + column * CELL,
          PAD + SIZE + row * LINE,
          palette[token.kind],
        );
        column++;
      }
    }
  }
  return { svg, width, height };
};
export const saveCode = async (
  app: AppClassProperties,
  draft: CodeData,
  elementId?: string,
  options: { isCurrent?: () => boolean; preserveSelection?: boolean } = {},
) => {
  const data = validateCode(draft);
  const { svg, width, height } = await renderCode(data, app.ownerDocument);
  const file = new app.ownerWindow.File(
    [new app.ownerWindow.XMLSerializer().serializeToString(svg)],
    "code.svg",
    { type: "image/svg+xml" },
  );
  const [fileId, dataURL] = await Promise.all([
    generateIdFromFile(file),
    getDataURL(file),
  ]);
  if (app.api.isDestroyed || options.isCurrent?.() === false) {
    return;
  }
  const target = elementId ? app.scene.getElement(elementId) : null;
  if (
    app.state.viewModeEnabled ||
    !app.isInteractionEnabled() ||
    (elementId &&
      (!target || target.isDeleted || target.locked || !getCodeData(target)))
  ) {
    return;
  }
  const state = app.api.getAppState();
  const center = viewportCoordsToSceneCoords(
    {
      clientX: state.offsetLeft + state.width / 2,
      clientY: state.offsetTop + state.height / 2,
    },
    state,
  );
  const previous = getCodeData(target);
  const scaleX =
    target && previous?.naturalWidth ? target.width / previous.naturalWidth : 1;
  const scaleY =
    target && previous?.naturalHeight
      ? target.height / previous.naturalHeight
      : scaleX;
  const metadata = { ...data, naturalWidth: width, naturalHeight: height };
  const element =
    target?.type === "image"
      ? newElementWith(target, {
          fileId,
          backgroundColor: getCodeBackground(data),
          width: width * scaleX,
          height: height * scaleY,
          crop: null,
          status: "saved",
          customData: { ...target.customData, code: metadata },
        })
      : newImageElement({
          type: "image",
          x: center.x - width / 2,
          y: center.y - height / 2,
          width,
          height,
          fileId,
          status: "saved",
          backgroundColor: getCodeBackground(data),
          customData: { code: metadata },
        });
  app.api.addFiles([
    {
      id: fileId,
      dataURL,
      mimeType: "image/svg+xml",
      created: Date.now(),
      lastRetrieved: Date.now(),
    },
  ]);
  app.api.updateScene({
    elements: target
      ? app.scene
          .getElementsIncludingDeleted()
          .map((item) => (item.id === element.id ? element : item))
      : [...app.scene.getElementsIncludingDeleted(), element],
    appState: options.preserveSelection
      ? undefined
      : {
          selectedElementIds: { [element.id]: true },
          selectedGroupIds: {},
          editingGroupId: null,
        },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
  return element;
};
