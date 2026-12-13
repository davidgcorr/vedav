import { isMeasurableElement } from "@excalidraw/element";

import { t } from "../i18n";

import { useApp, useExcalidrawAppState } from "./App";

import type { ActionManager } from "../actions/manager";

export const DimensionsActions = ({
  renderAction,
}: {
  renderAction: ActionManager["renderAction"];
}) => {
  const app = useApp();
  const state = useExcalidrawAppState();
  if (
    state.viewModeEnabled ||
    !app.scene
      .getSelectedElements(state)
      .some((element) => !element.locked && isMeasurableElement(element))
  ) {
    return null;
  }
  return (
    <fieldset data-testid="dimensions-actions">
      <legend>{t("measurement.dimensions")}</legend>
      <div className="buttonList">
        {renderAction("autoDimension")}
        {renderAction("clearDimensions")}
        {renderAction("addDimension")}
      </div>
    </fieldset>
  );
};
