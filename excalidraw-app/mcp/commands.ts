import {
  CaptureUpdateAction,
  convertToExcalidrawElements,
} from "@excalidraw/excalidraw";
import { FONT_FAMILY, normalizeInputColor } from "@excalidraw/common";
import {
  newElementWith,
  getBoundTextElement,
  redrawTextBoundingBox,
  updateBoundElements,
} from "@excalidraw/element";

import {
  sampleLatex,
  saveLatex,
} from "@excalidraw/excalidraw/components/Latex/data";

import {
  sampleCode,
  saveCode,
} from "@excalidraw/excalidraw/components/Code/data";

import {
  defaultLoopSettings,
  saveLoop,
} from "@excalidraw/excalidraw/components/Loop/data";
import { saveArray } from "@excalidraw/excalidraw/components/Array/data";
import { saveMatrix } from "@excalidraw/excalidraw/components/Matrix/data";

import type { ExcalidrawElementSkeleton } from "@excalidraw/element/transform";
import type { AppClassProperties } from "@excalidraw/excalidraw/types";

import { validateArguments } from "../../workers/mcp/tools.mjs";

const editable = new Set([
  "x",
  "y",
  "width",
  "height",
  "angle",
  "strokeColor",
  "backgroundColor",
  "fillStyle",
  "strokeWidth",
  "strokeStyle",
  "roughness",
  "opacity",
  "text",
  "fontSize",
  "fontFamily",
  "textAlign",
  "points",
]);
const numeric = new Set([
  "x",
  "y",
  "width",
  "height",
  "angle",
  "strokeWidth",
  "roughness",
  "opacity",
  "fontSize",
  "fontFamily",
]);
const patchOf = (value: unknown) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Changes must be an object");
  }
  const patch: Record<string, any> = {};
  for (const [key, val] of Object.entries(value)) {
    if (!editable.has(key)) {
      throw new Error(`Unsupported property: ${key}`);
    }
    if (
      numeric.has(key) &&
      (typeof val !== "number" ||
        !Number.isFinite(val) ||
        Math.abs(val) > 1e6 ||
        ([
          "width",
          "height",
          "strokeWidth",
          "roughness",
          "fontSize",
          "fontFamily",
        ].includes(key) &&
          val < 0))
    ) {
      throw new Error(`Invalid ${key}`);
    }
    if (
      key === "fontFamily" &&
      !Object.values(FONT_FAMILY).includes(val as number)
    ) {
      throw new Error("Unknown font family");
    }
    if (key === "roughness" && Number(val) > 10) {
      throw new Error("Roughness must be at most 10");
    }
    if (key === "opacity" && (Number(val) < 0 || Number(val) > 100)) {
      throw new Error("Opacity must be between 0 and 100");
    }
    if (
      ["strokeColor", "backgroundColor"].includes(key) &&
      (typeof val !== "string" || !normalizeInputColor(val))
    ) {
      throw new Error("Invalid colour");
    }
    if (key === "text" && (typeof val !== "string" || val.length > 12000)) {
      throw new Error("Text must be at most 12,000 characters");
    }
    if (
      key === "points" &&
      (!Array.isArray(val) ||
        val.length > 500 ||
        !val.every(
          (point) =>
            Array.isArray(point) &&
            point.length === 2 &&
            point.every(
              (n) =>
                typeof n === "number" &&
                Number.isFinite(n) &&
                Math.abs(n) <= 1e6,
            ),
        ))
    ) {
      throw new Error("Invalid line points");
    }
    if (
      key === "fillStyle" &&
      !["hachure", "cross-hatch", "solid", "zigzag"].includes(String(val))
    ) {
      throw new Error("Invalid fill style");
    }
    if (
      key === "strokeStyle" &&
      !["solid", "dashed", "dotted"].includes(String(val))
    ) {
      throw new Error("Invalid stroke style");
    }
    if (
      key === "textAlign" &&
      !["left", "center", "right"].includes(String(val))
    ) {
      throw new Error("Invalid text alignment");
    }
    patch[key] = val;
  }
  return patch;
};
const batch = (value: unknown) => {
  if (!Array.isArray(value) || !value.length || value.length > 200) {
    throw new Error("Provide between 1 and 200 items");
  }
  return value;
};
export const runMcpCommand = async (
  app: AppClassProperties,
  name: string,
  args: Record<string, any>,
  isCurrent: () => boolean = () => true,
) => {
  if (!isCurrent() || app.api.isDestroyed) {
    throw new Error("This drawing is no longer connected");
  }
  validateArguments(name, args);
  if (name === "get_scene") {
    return {
      name: app.state.name,
      elements: app.scene.getNonDeletedElements(),
      backgroundColor: app.state.viewBackgroundColor,
    };
  }
  if (name === "get_selection") {
    return { elements: app.scene.getSelectedElements(app.state) };
  }
  if (
    app.state.viewModeEnabled ||
    !app.isInteractionEnabled() ||
    app.state.openDialog ||
    app.state.editingTextElement
  ) {
    throw new Error(
      "Finish editing or close the dialog in VeDav before changing the drawing",
    );
  }
  if (name === "zoom_to_fit") {
    app.api.setViewport({
      target: app.scene.getNonDeletedElements(),
      fit: "contain",
    });
    return { fitted: true };
  }
  if (["create_loop", "create_vector", "create_matrix"].includes(name)) {
    const previousIds = new Set(
      app.scene.getNonDeletedElements().map((element) => element.id),
    );
    if (name === "create_loop") {
      saveLoop(app, { ...defaultLoopSettings, ...args });
    } else if (name === "create_vector") {
      saveArray(app, {
        vertical: false,
        indices: false,
        ...args,
        values: args.values,
      });
    } else {
      await saveMatrix(
        app,
        { format: "cells", ...args, rows: args.rows, columns: args.columns },
        undefined,
        { shouldCommit: isCurrent },
      );
    }
    if (!isCurrent()) {
      throw new Error("Drawing disconnected during rendering");
    }
    return {
      elements: app.scene
        .getNonDeletedElements()
        .filter((element) => !previousIds.has(element.id)),
    };
  }
  if (name === "create_latex") {
    const element = await saveLatex(
      app,
      {
        ...sampleLatex(),
        source: args.source,
        ...(args.color ? { color: args.color } : {}),
        style: args.handwritten ? "handdrawn" : "normal",
      },
      undefined,
      { isCurrent },
    );
    if (!element) {
      throw new Error("Drawing disconnected during rendering");
    }
    return { element };
  }
  if (name === "create_code") {
    const element = await saveCode(
      app,
      {
        ...sampleCode(),
        source: args.source,
        ...(args.language ? { language: args.language } : {}),
        ...(args.theme ? { theme: args.theme } : {}),
      },
      undefined,
      { isCurrent },
    );
    if (!element) {
      throw new Error("Drawing disconnected during rendering");
    }
    return { element };
  }
  if (name === "create_elements") {
    const skeletons = batch(args.elements).map((raw) => {
      if (
        !raw ||
        typeof raw !== "object" ||
        ![
          "rectangle",
          "ellipse",
          "diamond",
          "arrow",
          "line",
          "text",
          "frame",
        ].includes(raw.type)
      ) {
        throw new Error("Unsupported element type");
      }
      const { type, id, label, start, end, ...style } = raw;
      const props = patchOf(style);
      if (
        label &&
        (typeof label.text !== "string" || label.text.length > 12000)
      ) {
        throw new Error("Invalid label");
      }
      return {
        type,
        ...(typeof id === "string" ? { id } : {}),
        ...props,
        ...(label ? { label: { text: label.text } } : {}),
        ...(start ? { start } : {}),
        ...(end ? { end } : {}),
      };
    });
    const elements = convertToExcalidrawElements(
      skeletons as ExcalidrawElementSkeleton[],
      { regenerateIds: true, renderEnvironment: app.renderEnvironment },
    );
    app.api.updateScene({
      elements: [...app.scene.getElementsIncludingDeleted(), ...elements],
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
    return { elements };
  }
  if (name === "update_elements") {
    const updates = batch(args.updates).map((raw) => {
      const element = app.scene.getNonDeletedElement(raw?.id);
      if (!element || element.isDeleted || element.locked) {
        throw new Error(`Element is missing or locked: ${raw?.id}`);
      }
      const patch = patchOf(raw.changes);
      if ("text" in patch && element.type !== "text") {
        throw new Error("Use the bound text element's ID to edit its label");
      }
      if ("text" in patch) {
        patch.originalText = patch.text;
      }
      return newElementWith(element, patch);
    });
    const byId = new Map(updates.map((element) => [element.id, element]));
    app.api.updateScene({
      elements: app.scene
        .getElementsIncludingDeleted()
        .map((element) => byId.get(element.id) ?? element),
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
    for (const element of updates) {
      if (!element.isDeleted) {
        updateBoundElements(element, app.scene, {
          simultaneouslyUpdated: updates.filter((e) => !e.isDeleted),
          renderEnvironment: app.renderEnvironment,
        });
      }
      const text =
        element.type === "text"
          ? element
          : getBoundTextElement(element, app.scene.getNonDeletedElementsMap());
      if (text) {
        redrawTextBoundingBox(
          text,
          text.containerId ? app.scene.getElement(text.containerId) : null,
          app.scene,
          app.renderEnvironment,
        );
      }
    }
    app.scene.triggerUpdate();
    return { elements: updates };
  }
  if (name === "delete_elements") {
    const ids = new Set(batch(args.ids));
    const elements = app.scene
      .getNonDeletedElements()
      .filter((element) => ids.has(element.id));
    if (
      elements.length !== ids.size ||
      elements.some((element) => element.locked)
    ) {
      throw new Error("An element is missing or locked");
    }
    for (const element of elements) {
      if (element.boundElements) {
        for (const bound of element.boundElements) {
          if (bound.type === "text") {
            ids.add(bound.id);
          }
        }
      }
    }
    app.api.updateScene({
      elements: app.scene
        .getElementsIncludingDeleted()
        .map((element) =>
          ids.has(element.id)
            ? newElementWith(element, { isDeleted: true })
            : element,
        ),
      appState: { selectedElementIds: {}, selectedGroupIds: {} },
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
    return { deleted: [...ids] };
  }
  throw new Error("Unknown drawing operation");
};
