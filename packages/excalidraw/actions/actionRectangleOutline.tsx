import { CaptureUpdateAction } from "@excalidraw/element";

import { IconButton } from "../components/IconButton";
import { lineEditorIcon } from "../components/icons";
import { DEFAULT_CATEGORIES } from "../components/CommandPalette/CommandPalette";
import { t } from "../i18n";

import { register } from "./register";

export const actionEditRectangleOutline = register({
  name: "editRectangleOutline",
  label: "rectangleOutline.edit",
  icon: lineEditorIcon,
  category: DEFAULT_CATEGORIES.elements,
  keywords: ["rectangle", "outline", "points", "extrude", "polygon"],
  trackEvent: false,
  predicate: (_elements, state, _data, app) => {
    const selected = app.scene.getSelectedElements(state);
    return (
      !state.viewModeEnabled &&
      selected.length === 1 &&
      selected[0].type === "rectangle" &&
      !selected[0].locked
    );
  },
  perform: (_elements, state, _data, app) => {
    const selected = app.scene.getSelectedElements(state);
    if (
      state.viewModeEnabled ||
      selected.length !== 1 ||
      selected[0].type !== "rectangle" ||
      selected[0].locked
    ) {
      return false;
    }
    return {
      appState: {
        editingRectangleOutline: {
          elementId: selected[0].id,
          pointIndex: null,
        },
        selectedMeasurement: null,
        selectedLinearElement: null,
        openPopup: null,
      },
      captureUpdate: CaptureUpdateAction.NEVER,
    };
  },
  PanelComponent: ({ app, appState, updateData }) => {
    const selected = app.scene.getSelectedElements(appState);
    if (
      appState.viewModeEnabled ||
      selected.length !== 1 ||
      selected[0].type !== "rectangle" ||
      selected[0].locked
    ) {
      return null;
    }
    return (
      <IconButton
        type="button"
        icon={lineEditorIcon}
        aria-label={t("rectangleOutline.edit")}
        title={t("rectangleOutline.edit")}
        data-testid="edit-rectangle-outline"
        showAriaLabel
        onClick={() => updateData(null)}
      />
    );
  },
});
