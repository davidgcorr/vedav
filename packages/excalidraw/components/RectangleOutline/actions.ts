import {
  CaptureUpdateAction,
  getEditableRectanglePoints,
  rebaseRectangleOutline,
  updateBoundElements,
  handleBindTextResize,
  isSculptShape,
  outlineArea,
  constrainSculptPoint,
} from "@excalidraw/element";

import type { OutlinePoint, OutlinePointMode } from "@excalidraw/element";
import type { NonDeletedExcalidrawElement } from "@excalidraw/element/types";

import type { AppClassProperties } from "../../types";

export const updateRectangleOutline = (
  app: AppClassProperties,
  element: NonDeletedExcalidrawElement,
  points: readonly OutlinePoint[],
  commit = true,
  source: NonDeletedExcalidrawElement = element,
  cornerRadii?: readonly number[],
  pointModes?: readonly OutlinePointMode[],
) => {
  if (
    !app.isInteractionEnabled() ||
    !isSculptShape(element) ||
    element.locked ||
    app.state.viewModeEnabled
  ) {
    return false;
  }
  if (
    outlineArea(points) * outlineArea(getEditableRectanglePoints(source)) <=
    0
  ) {
    return false;
  }
  const updates = rebaseRectangleOutline(
    source,
    points,
    cornerRadii,
    pointModes,
  );
  if (!updates) {
    return false;
  }
  app.scene.mutateElement(element, updates);
  handleBindTextResize(
    element,
    app.scene,
    "se",
    false,
    false,
    false,
    app.renderEnvironment,
  );
  updateBoundElements(element, app.scene, {
    renderEnvironment: app.renderEnvironment,
  });
  if (commit) {
    app.syncActionResult({ captureUpdate: CaptureUpdateAction.IMMEDIATELY });
  }
  return true;
};

export const handleRectangleOutlineKeyDown = (
  app: AppClassProperties,
  event: React.KeyboardEvent | KeyboardEvent,
) => {
  const editing = app.state.editingRectangleOutline;
  if (!editing) {
    return false;
  }
  if (event.key === "Escape" || event.key === "Enter") {
    app.setAppState({ editingRectangleOutline: null });
    event.preventDefault();
    return true;
  }
  if (event.ctrlKey || event.metaKey || event.altKey) {
    return false;
  }
  const element = app.scene.getNonDeletedElement(editing.elementId);
  if (!element || element.locked || editing.pointIndex === null) {
    return false;
  }
  const points = getEditableRectanglePoints(element);
  const index = editing.pointIndex;
  if (!points[index]) {
    return false;
  }
  if (event.key === "Delete" || event.key === "Backspace") {
    if (
      points.length > 3 &&
      updateRectangleOutline(
        app,
        element,
        points.filter((_, i) => i !== index),
      )
    ) {
      app.setAppState({
        editingRectangleOutline: { ...editing, pointIndex: null },
      });
    }
  } else if (
    ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)
  ) {
    const distance = event.shiftKey ? 10 : 1;
    const dx =
      event.key === "ArrowLeft"
        ? -distance
        : event.key === "ArrowRight"
        ? distance
        : 0;
    const dy =
      event.key === "ArrowUp"
        ? -distance
        : event.key === "ArrowDown"
        ? distance
        : 0;
    const p = points[index];
    points[index] = constrainSculptPoint(
      points,
      index,
      [
        p[0] + dx * Math.cos(element.angle) + dy * Math.sin(element.angle),
        p[1] - dx * Math.sin(element.angle) + dy * Math.cos(element.angle),
      ],
      editing.constraint ?? "free",
      editing.constraintAngle,
      element.angle,
    );
    if (Math.hypot(points[index][0] - p[0], points[index][1] - p[1]) > 1e-8) {
      updateRectangleOutline(app, element, points);
    }
  } else {
    return false;
  }
  event.preventDefault();
  return true;
};
