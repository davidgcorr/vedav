import { IconButton } from "../components/IconButton";
import { arrayIcon } from "../components/icons";
import { ArrayProperties } from "../components/Array/ArrayProperties";
import { getArrayGroup, saveArray } from "../components/Array/data";
import { getSelectedElements } from "../scene";
import { t } from "../i18n";

import { register } from "./register";
import { getShortcutFromShortcutName } from "./shortcuts";

export const actionInsertArray = register({
  name: "insertArray",
  keyTest: (event) =>
    !event.shiftKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    !event.repeat &&
    event.key.toLowerCase() === "y",
  label: "labels.insertArray",
  icon: arrayIcon,
  keywords: ["array", "vector", "list", "cells"],
  trackEvent: false,
  predicate: (_elements, state) => !state.viewModeEnabled,
  perform: (_elements, state, _value, app) => {
    if (!state.viewModeEnabled) {
      app.setActiveTool({ type: state.preferredSelectionTool.type });
      saveArray(app, {
        values: ["1", "2", "3", "4", "5"],
        vertical: false,
        indices: true,
      });
    }
    return false;
  },
  PanelComponent: ({ updateData }) => (
    <IconButton
      type="button"
      icon={arrayIcon}
      aria-label={t("labels.insertArray")}
      aria-keyshortcuts="Y"
      keyBindingLabel={getShortcutFromShortcutName("insertArray")}
      title={`${t("labels.insertArray")} (${getShortcutFromShortcutName(
        "insertArray",
      )})`}
      data-testid="toolbar-array"
      onClick={() => updateData(null)}
    />
  ),
});

export const actionEditArray = register({
  name: "editArray",
  label: "labels.arrayProperties",
  icon: arrayIcon,
  trackEvent: false,
  perform: () => false,
  PanelComponent: ({ elements, appState }) => {
    const group = getArrayGroup(
      elements,
      getSelectedElements(elements, appState),
    );
    return !appState.viewModeEnabled && group ? (
      <ArrayProperties
        key={`${group.groupId}:${JSON.stringify(group.settings)}`}
        groupId={group.groupId}
        settings={group.settings}
      />
    ) : null;
  },
});
