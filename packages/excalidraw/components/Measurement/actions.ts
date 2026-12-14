import { ROUNDNESS } from "@excalidraw/common";
import {
  deepCopyElement,
  getMeasurements,
  getMeasurementStyle,
  getMeasurementValue,
  getMeasurementDragDelta,
  getNearestMeasurementSide,
  isMeasurableElement,
  isAngleMeasurement,
  isTriangleMeasurementElement,
  getMeasurementVertices,
  measurementLocalPoint,
  newElementWith,
  resizeSingleElement,
  supportsMeasurement,
  getRectangleOutline,
  getOutlineCornerRadii,
  getOutlineCornerLimit,
  outlineArea,
  isValidRectangleOutline,
  isWallElement,
} from "@excalidraw/element";
import { CaptureUpdateAction } from "@excalidraw/element/store";

import type { NonDeletedExcalidrawElement } from "@excalidraw/element/types";
import type { MeasurementSide, MeasurementStyle } from "@excalidraw/element";

import { t } from "../../i18n";
import { updateRectangleOutline } from "../RectangleOutline/actions";
import { resizeWallFromMeasurement } from "../ShapePresets/wallEditing";

import type { KeyboardEvent as ReactKeyboardEvent } from "react";

import type { AppClassProperties } from "../../types";

export const addMeasurement = (
  app: AppClassProperties,
  element: NonDeletedExcalidrawElement,
  x: number,
  y: number,
) => {
  if (!app.isInteractionEnabled() || app.state.viewModeEnabled) {
    return;
  }
  const side = getNearestMeasurementSide(
    element,
    x,
    y,
    app.state.measurementMode,
  );
  if (
    !isMeasurableElement(element) ||
    element.locked ||
    !supportsMeasurement(element, side)
  ) {
    app.setAppState({ toast: { message: t("measurement.unsupportedMode") } });
    return;
  }
  const previous = getMeasurements(element);
  if (previous?.sides.includes(side)) {
    selectMeasurement(app, element.id, side);
    return;
  }
  const [lx, ly] = measurementLocalPoint(element, x, y);
  const data = {
    ...previous,
    mmPerUnit: previous?.mmPerUnit ?? app.state.measurementScale,
    sides: [...(previous?.sides ?? []), side],
    styles: {
      ...previous?.styles,
      ...(side === "radius"
        ? {
            [side]: {
              radiusAngle: Math.atan2(
                (ly - element.height / 2) / (element.height / 2 || 1),
                (lx - element.width / 2) / (element.width / 2 || 1),
              ),
            },
          }
        : {}),
    },
  };
  app.syncActionResult({
    elements: app.scene.getElementsIncludingDeleted().map((item) =>
      item.id === element.id
        ? newElementWith(item, {
            customData: { ...item.customData, vedavMeasurements: data },
          })
        : item,
    ),
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
};
export const selectMeasurement = (
  app: AppClassProperties,
  elementId: string,
  side: MeasurementSide,
) => {
  app.setAppState({
    selectedMeasurement: { elementId, side },
    selectedElementIds: {},
    selectedGroupIds: {},
    selectedLinearElement: null,
    croppingElementId: null,
    isCropping: false,
    editingGroupId: null,
    openDialog: null,
    openPopup: null,
  });
  app.focusContainer();
};
export const updateMeasurementStyle = (
  app: AppClassProperties,
  elementId: string,
  side: MeasurementSide,
  patch: Partial<MeasurementStyle>,
  capture = true,
) => {
  const element = app.scene.getNonDeletedElement(elementId);
  const data = element && getMeasurements(element);
  if (
    !element ||
    !data?.sides.includes(side) ||
    element.locked ||
    !app.isInteractionEnabled() ||
    app.state.viewModeEnabled
  ) {
    return;
  }
  const customData = {
    ...element.customData,
    vedavMeasurements: {
      ...data,
      styles: {
        ...data.styles,
        [side]: { ...getMeasurementStyle(element, side), ...patch },
      },
    },
  };
  if (capture) {
    app.syncActionResult({
      elements: app.scene
        .getElementsIncludingDeleted()
        .map((item) =>
          item.id === elementId ? newElementWith(item, { customData }) : item,
        ),
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
  } else {
    app.scene.mutateElement(element, { customData });
  }
};
export const removeMeasurement = (
  app: AppClassProperties,
  elementId: string,
  side: MeasurementSide,
) => {
  const element = app.scene.getNonDeletedElement(elementId);
  const data = element && getMeasurements(element);
  if (
    !element ||
    !data ||
    element.locked ||
    !app.isInteractionEnabled() ||
    app.state.viewModeEnabled
  ) {
    return;
  }
  app.syncActionResult({
    elements: app.scene.getElementsIncludingDeleted().map((item) =>
      item.id === elementId
        ? newElementWith(item, {
            customData: {
              ...item.customData,
              vedavMeasurements: {
                ...data,
                auto: false,
                sides: data.sides.filter((value) => value !== side),
              },
            },
          })
        : item,
    ),
    appState: { selectedMeasurement: null, openDialog: null, openPopup: null },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
};
export const resizeFromMeasurement = (
  app: AppClassProperties,
  element: NonDeletedExcalidrawElement,
  side: MeasurementSide,
  value: number,
) => {
  const data = getMeasurements(element);
  if (
    !app.isInteractionEnabled() ||
    app.state.viewModeEnabled ||
    !data?.sides.includes(side) ||
    element.locked ||
    !Number.isFinite(value) ||
    value <= 0 ||
    value > 1e9
  ) {
    return false;
  }
  const style = getMeasurementStyle(element, side);
  if (style.sketch) {
    updateMeasurementStyle(app, element.id, side, {
      sketchValue: `${
        side.startsWith("radius") || side.startsWith("corner-radius-")
          ? "R "
          : ""
      }${value}${isAngleMeasurement(side) ? "°" : " mm"}`,
    });
    return true;
  }
  const target = isAngleMeasurement(side) ? value : value / data.mmPerUnit;
  if (!Number.isFinite(target) || target < 0.01 || target > 1e7) {
    return false;
  }
  if (
    isWallElement(element) &&
    (side === "length" || side === "wall-thickness")
  ) {
    return resizeWallFromMeasurement(app, element, side, target);
  }
  const outline = getRectangleOutline(element);
  if (
    outline &&
    (side.startsWith("edge-") ||
      side.startsWith("corner-radius-") ||
      isAngleMeasurement(side))
  ) {
    const index = Number(side.slice(side.lastIndexOf("-") + 1));
    const points = outline.slice();
    if (side.startsWith("corner-radius-")) {
      if (target > getOutlineCornerLimit(points, index)) {
        return false;
      }
      const radii = getOutlineCornerRadii(element);
      radii[index] = target;
      return updateRectangleOutline(app, element, points, true, element, radii);
    }
    const next = (index + 1) % points.length;
    const v = points[index];
    const b = points[next];
    if (isAngleMeasurement(side)) {
      if (target >= 359.9) {
        return false;
      }
      const prev = points[(index + points.length - 1) % points.length];
      const theta =
        Math.atan2(prev[1] - v[1], prev[0] - v[0]) -
        ((outlineArea(points) >= 0 ? 1 : -1) * target * Math.PI) / 180;
      const length = Math.hypot(b[0] - v[0], b[1] - v[1]);
      // Shorten the adjacent edge when the full rotation would cross another side.
      let valid = false;
      for (const factor of [1, 0.9, 0.75, 0.5, 0.25, 0.1]) {
        points[next] = [
          v[0] + Math.cos(theta) * length * factor,
          v[1] + Math.sin(theta) * length * factor,
        ];
        if (
          isValidRectangleOutline(points) &&
          outlineArea(points) * outlineArea(outline) > 0
        ) {
          valid = true;
          break;
        }
      }
      if (!valid) {
        return false;
      }
    } else {
      const length = Math.hypot(b[0] - v[0], b[1] - v[1]);
      if (!length) {
        return false;
      }
      points[next] = [
        v[0] + ((b[0] - v[0]) * target) / length,
        v[1] + ((b[1] - v[1]) * target) / length,
      ];
    }
    return updateRectangleOutline(app, element, points);
  }
  if (side.startsWith("corner-radius-")) {
    if (target > Math.min(element.width, element.height) / 4) {
      return false;
    }
    app.syncActionResult({
      elements: app.scene.getElementsIncludingDeleted().map((item) =>
        item.id === element.id
          ? newElementWith(item, {
              roundness: { type: ROUNDNESS.ADAPTIVE_RADIUS, value: target },
            })
          : item,
      ),
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
    return true;
  }
  let width = element.width;
  let height = element.height;
  if (side.startsWith("edge-")) {
    const current = getMeasurementValue(element, side) / data.mmPerUnit;
    if (!current) {
      return false;
    }
    width *= target / current;
    height *= target / current;
  } else if (side === "radius-x") {
    width = target * 2;
  } else if (side === "radius-y") {
    height = target * 2;
  } else if (isAngleMeasurement(side)) {
    if (target >= 179.9) {
      return false;
    }
    const index = Number(side.slice(side.lastIndexOf("-") + 1));
    if (element.type === "diamond") {
      width =
        index % 2 === 0
          ? height * Math.tan((target * Math.PI) / 360)
          : height / Math.tan((target * Math.PI) / 360);
    } else if (isTriangleMeasurementElement(element)) {
      const vertices = getMeasurementVertices(element);
      const vertex = vertices[index];
      const prev = vertices[(index + 2) % 3];
      const next = vertices[(index + 1) % 3];
      const angleAt = (ratio: number) => {
        const a = [(prev[0] - vertex[0]) * ratio, prev[1] - vertex[1]];
        const b = [(next[0] - vertex[0]) * ratio, next[1] - vertex[1]];
        return (
          (Math.acos(
            Math.max(
              -1,
              Math.min(
                1,
                (a[0] * b[0] + a[1] * b[1]) /
                  (Math.hypot(...a) * Math.hypot(...b) || 1),
              ),
            ),
          ) *
            180) /
          Math.PI
        );
      };
      let low = 0.0001;
      let high = 10000;
      const increasing = angleAt(high) > angleAt(low);
      if (
        target < Math.min(angleAt(low), angleAt(high)) ||
        target > Math.max(angleAt(low), angleAt(high))
      ) {
        return false;
      }
      for (let i = 0; i < 60; i++) {
        const mid = (low + high) / 2;
        const belowTarget = angleAt(mid) < target;
        if (belowTarget === increasing) {
          low = mid;
        } else {
          high = mid;
        }
      }
      width *= (low + high) / 2;
    } else {
      return false;
    }
  } else if (side === "radius") {
    const current = getMeasurementValue(element, side) / data.mmPerUnit;
    if (!current) {
      return false;
    }
    width *= target / current;
    height *= target / current;
  } else if (
    side === "length" &&
    (element.type === "line" || element.type === "arrow")
  ) {
    const [a, b] = element.points;
    const current = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!current) {
      return false;
    }
    width *= target / current;
    height *= target / current;
  } else if (side === "top" || side === "bottom") {
    width = target;
  } else {
    height = target;
  }
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width > 1e7 ||
    height > 1e7
  ) {
    return false;
  }
  const originals = new Map(
    app.scene
      .getNonDeletedElements()
      .map((item) => [item.id, deepCopyElement(item)]),
  );
  resizeSingleElement(
    width,
    height,
    element,
    originals.get(element.id)!,
    originals,
    app.scene,
    side === "length" || side === "radius"
      ? "se"
      : side === "left" || side === "right"
      ? "s"
      : "e",
    { renderEnvironment: app.renderEnvironment },
  );
  app.syncActionResult({ captureUpdate: CaptureUpdateAction.IMMEDIATELY });
  return true;
};
export const handleMeasurementKeyDown = (
  app: AppClassProperties,
  event: KeyboardEvent | ReactKeyboardEvent,
) => {
  const selected = app.state.selectedMeasurement;
  if (
    !selected ||
    !app.isInteractionEnabled() ||
    app.state.viewModeEnabled ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey
  ) {
    return false;
  }
  const target = event.target;
  if (
    target instanceof app.ownerWindow.HTMLElement &&
    (target.matches("input,textarea,select") || target.isContentEditable)
  ) {
    return false;
  }
  const element = app.scene.getNonDeletedElement(selected.elementId);
  if (!element || element.locked) {
    return false;
  }
  if (event.key === "Escape") {
    app.setAppState({ selectedMeasurement: null, openPopup: null });
  } else if (event.key === "Delete" || event.key === "Backspace") {
    removeMeasurement(app, element.id, selected.side);
  } else {
    const delta =
      event.key === "ArrowLeft"
        ? [-1, 0]
        : event.key === "ArrowRight"
        ? [1, 0]
        : event.key === "ArrowUp"
        ? [0, -1]
        : event.key === "ArrowDown"
        ? [0, 1]
        : null;
    if (!delta) {
      return false;
    }
    const step = event.shiftKey ? 10 : 1;
    const style = getMeasurementStyle(element, selected.side);
    const [x, y] = getMeasurementDragDelta(
      element,
      selected.side,
      delta[0] * step,
      delta[1] * step,
    );
    if (Math.hypot(x, y) > 1e-8) {
      updateMeasurementStyle(app, element.id, selected.side, {
        offsetX: style.offsetX + x,
        offsetY: style.offsetY + y,
      });
    }
  }
  event.preventDefault();
  return true;
};
