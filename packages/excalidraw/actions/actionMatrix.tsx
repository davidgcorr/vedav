import { CaptureUpdateAction } from "@excalidraw/element";

import { IconButton } from "../components/IconButton";
import { matrixIcon } from "../components/icons";
import { MatrixProperties } from "../components/Matrix/MatrixProperties";
import { getMatrixGroup } from "../components/Matrix/data";
import { t } from "../i18n";
import { getSelectedElements } from "../scene";

import { register } from "./register";
import { getShortcutFromShortcutName } from "./shortcuts";

export const actionInsertMatrix = register({
  name: "insertMatrix",
  keyTest: (event) =>
    !event.shiftKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    !event.repeat &&
    event.key.toLowerCase() === "m",
  label: "labels.insertMatrix",
  icon: matrixIcon,
  keywords: ["matrix", "dimensions", "rows", "columns", "math"],
  trackEvent: false,
  predicate: (_elements, state) => !state.viewModeEnabled,
  perform: (_elements, state, _value, app) => {
    if (state.viewModeEnabled) {
      return false;
    }
    app.setActiveTool({ type: state.preferredSelectionTool.type });
    return {
      appState: { openDialog: { name: "matrix" } },
      captureUpdate: CaptureUpdateAction.NEVER,
    };
  },
  PanelComponent: ({ updateData }) => (
    <IconButton
      type="button"
      icon={matrixIcon}
      aria-label={t("labels.insertMatrix")}
      aria-keyshortcuts="M"
      keyBindingLabel={getShortcutFromShortcutName("insertMatrix")}
      title={`${t("labels.insertMatrix")} (${getShortcutFromShortcutName(
        "insertMatrix",
      )})`}
      data-testid="toolbar-matrix"
      onClick={() => updateData(null)}
    />
  ),
});

export const actionEditMatrix = register({
  name: "editMatrix",
  label: "labels.matrixProperties",
  icon: matrixIcon,
  trackEvent: false,
  perform: () => false,
  PanelComponent: ({ elements, appState }) => {
    const group = getMatrixGroup(
      elements,
      getSelectedElements(elements, appState),
    );
    return !appState.viewModeEnabled && group ? (
      <MatrixProperties
        key={group.groupId}
        groupId={group.groupId}
        settings={group.settings}
      />
    ) : null;
  },
});
