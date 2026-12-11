import {
  deepCopyElement,
  getMeasurements,
  getNearestMeasurementSide,
  isMeasurableElement,
  newElementWith,
  resizeSingleElement,
} from "@excalidraw/element";
import { CaptureUpdateAction } from "@excalidraw/element/store";

import type { NonDeletedExcalidrawElement } from "@excalidraw/element/types";
import type { MeasurementSide } from "@excalidraw/element";

import { t } from "../../i18n";

import type { AppClassProperties } from "../../types";

export const addMeasurement = (
  app: AppClassProperties,
  element: NonDeletedExcalidrawElement,
  x: number,
  y: number,
) => {
  if (!app.isInteractionEnabled()) {
    return;
  }
  if (!isMeasurableElement(element) || element.locked) {
    app.setAppState({ toast: { message: t("measurement.unsupported") } });
    return;
  }
  const side = getNearestMeasurementSide(element, x, y);
  const previous = getMeasurements(element);
  if (previous?.sides.includes(side)) {
    return;
  }
  const data = {
    mmPerUnit: previous?.mmPerUnit ?? app.state.measurementScale,
    sides: [...new Set([...(previous?.sides ?? []), side])],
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

export const resizeFromMeasurement = (
  app: AppClassProperties,
  element: NonDeletedExcalidrawElement,
  side: MeasurementSide,
  mm: number,
) => {
  const data = getMeasurements(element);
  if (
    !app.isInteractionEnabled() ||
    !data ||
    element.locked ||
    !Number.isFinite(mm) ||
    mm <= 0 ||
    mm > 1e9
  ) {
    return false;
  }
  const target = mm / data.mmPerUnit;
  if (!Number.isFinite(target) || target < 0.01 || target > 1e7) {
    return false;
  }
  const originals = new Map(
    app.scene
      .getNonDeletedElements()
      .map((item) => [item.id, deepCopyElement(item)]),
  );
  const original = originals.get(element.id)!;
  let width = element.width;
  let height = element.height;
  if (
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
  resizeSingleElement(
    width,
    height,
    element,
    original,
    originals,
    app.scene,
    side === "length" ? "se" : side === "top" || side === "bottom" ? "e" : "s",
    { renderEnvironment: app.renderEnvironment },
  );
  app.syncActionResult({ captureUpdate: CaptureUpdateAction.IMMEDIATELY });
  return true;
};
