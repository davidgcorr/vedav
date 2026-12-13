import {
  autoDimensionElement,
  CaptureUpdateAction,
  getAutoMeasurementSides,
  getMeasurements,
  isMeasurableElement,
  newElementWith,
} from "@excalidraw/element";

import { IconButton } from "../components/IconButton";
import {
  measurementIcon,
  addDimensionIcon,
  TrashIcon,
} from "../components/icons";
import { DEFAULT_CATEGORIES } from "../components/CommandPalette/CommandPalette";
import { t } from "../i18n";

import { register } from "./register";

export const actionAutoDimension = register({
  name: "autoDimension",
  label: "measurement.auto",
  icon: measurementIcon,
  category: DEFAULT_CATEGORIES.elements,
  keywords: ["measure", "dimensions", "quotes", "all", "automatic"],
  trackEvent: false,
  predicate: (_elements, state, _value, app) =>
    !state.viewModeEnabled &&
    app.scene
      .getSelectedElements(state)
      .some(
        (element) =>
          !element.locked && getAutoMeasurementSides(element).length > 0,
      ),
  perform: (elements, state, _value, app) => {
    if (state.viewModeEnabled || !app.isInteractionEnabled()) {
      return false;
    }
    const selected = new Set(
      app.scene
        .getSelectedElements(state)
        .filter(
          (element) =>
            !element.locked && getAutoMeasurementSides(element).length > 0,
        )
        .map((element) => element.id),
    );
    if (!selected.size) {
      return false;
    }
    let changed = false;
    const nextElements = elements.map((element) => {
      if (!selected.has(element.id)) {
        return element;
      }
      const data = autoDimensionElement(element, state.measurementScale);
      if (
        JSON.stringify(data) ===
        JSON.stringify(element.customData?.vedavMeasurements)
      ) {
        return element;
      }
      changed = true;
      return newElementWith(element, {
        customData: { ...element.customData, vedavMeasurements: data },
      });
    });
    if (!changed) {
      return false;
    }
    return {
      elements: nextElements,
      appState: { selectedMeasurement: null, editingRectangleOutline: null },
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    };
  },
  PanelComponent: ({ app, appState, updateData }) => {
    if (
      appState.viewModeEnabled ||
      !app.scene
        .getSelectedElements(appState)
        .some(
          (element) =>
            !element.locked && getAutoMeasurementSides(element).length > 0,
        )
    ) {
      return null;
    }
    return (
      <IconButton
        type="button"
        icon={measurementIcon}
        aria-label={t("measurement.auto")}
        title={t("measurement.auto")}
        data-testid="auto-dimension"
        onClick={() => updateData(null)}
      />
    );
  },
});
export const actionClearDimensions = register({
  name: "clearDimensions",
  label: "measurement.clearAll",
  icon: TrashIcon,
  category: DEFAULT_CATEGORIES.elements,
  trackEvent: false,
  predicate: (_elements, state, _value, app) =>
    !state.viewModeEnabled &&
    app.scene
      .getSelectedElements(state)
      .some(
        (element) => !element.locked && getMeasurements(element)?.sides.length,
      ),
  perform: (elements, state, _value, app) => {
    if (state.viewModeEnabled || !app.isInteractionEnabled()) {
      return false;
    }
    const selected = new Set(
      app.scene
        .getSelectedElements(state)
        .filter(
          (element) =>
            !element.locked && getMeasurements(element)?.sides.length,
        )
        .map((element) => element.id),
    );
    if (!selected.size) {
      return false;
    }
    return {
      elements: elements.map((element) =>
        selected.has(element.id)
          ? newElementWith(element, {
              customData: {
                ...element.customData,
                vedavMeasurements: {
                  ...getMeasurements(element),
                  auto: false,
                  sides: [],
                },
              },
            })
          : element,
      ),
      appState: { selectedMeasurement: null },
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    };
  },
  PanelComponent: ({ app, appState, updateData }) => {
    if (
      appState.viewModeEnabled ||
      !app.scene
        .getSelectedElements(appState)
        .some((element) => !element.locked && isMeasurableElement(element))
    ) {
      return null;
    }
    return (
      <IconButton
        type="button"
        icon={TrashIcon}
        disabled={
          !app.scene
            .getSelectedElements(appState)
            .some(
              (element) =>
                !element.locked && getMeasurements(element)?.sides.length,
            )
        }
        aria-label={t("measurement.clearAll")}
        title={t("measurement.clearAll")}
        onClick={() => updateData(null)}
      />
    );
  },
});

export const actionAddDimension = register({
  name: "addDimension",
  label: "measurement.add",
  icon: addDimensionIcon,
  category: DEFAULT_CATEGORIES.elements,
  keywords: ["measure", "dimension", "quote", "manual"],
  trackEvent: false,
  predicate: (_elements, state) => !state.viewModeEnabled,
  perform: (_elements, state, _value, app) => {
    if (state.viewModeEnabled || !app.isInteractionEnabled()) {
      return false;
    }
    app.setActiveTool({ type: "custom", customType: "measurement" });
    return { captureUpdate: CaptureUpdateAction.NEVER };
  },
  PanelComponent: ({ app, appState, updateData }) => {
    if (
      appState.viewModeEnabled ||
      !app.scene
        .getSelectedElements(appState)
        .some((element) => !element.locked && isMeasurableElement(element))
    ) {
      return null;
    }
    return (
      <IconButton
        type="button"
        icon={addDimensionIcon}
        aria-label={t("measurement.add")}
        title={t("measurement.add")}
        data-testid="add-dimension"
        onClick={() => updateData(null)}
      />
    );
  },
});
