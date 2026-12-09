import { IconButton } from "../components/IconButton";
import { loopIcon } from "../components/icons";
import { LoopProperties } from "../components/Loop/LoopProperties";
import {
  defaultLoopSettings,
  getLoopGroup,
  saveLoop,
} from "../components/Loop/data";
import { t } from "../i18n";
import { getSelectedElements } from "../scene";

import { register } from "./register";
import { getShortcutFromShortcutName } from "./shortcuts";

export const actionInsertLoop = register({
  name: "insertLoop",
  keyTest: (event) =>
    !event.shiftKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    !event.repeat &&
    event.key.toLowerCase() === "i",
  label: "labels.insertLoop",
  icon: loopIcon,
  keywords: ["loop", "cycle", "circular", "process", "steps"],
  trackEvent: false,
  predicate: (_elements, state) => !state.viewModeEnabled,
  perform: (_elements, state, _value, app) => {
    if (!state.viewModeEnabled) {
      app.setActiveTool({ type: state.preferredSelectionTool.type });
      saveLoop(app, defaultLoopSettings);
    }
    return false;
  },
  PanelComponent: ({ updateData }) => (
    <IconButton
      type="button"
      icon={loopIcon}
      aria-label={t("labels.insertLoop")}
      aria-keyshortcuts="I"
      keyBindingLabel={getShortcutFromShortcutName("insertLoop")}
      title={`${t("labels.insertLoop")} (${getShortcutFromShortcutName(
        "insertLoop",
      )})`}
      data-testid="toolbar-loop"
      onClick={() => updateData(null)}
    />
  ),
});

export const actionEditLoop = register({
  name: "editLoop",
  label: "labels.loop",
  icon: loopIcon,
  trackEvent: false,
  perform: () => false,
  PanelComponent: ({ elements, appState }) => {
    const group = getLoopGroup(
      elements,
      getSelectedElements(elements, appState),
    );
    return !appState.viewModeEnabled &&
      group &&
      !group.members.some((element) => element.locked) ? (
      <LoopProperties
        key={group.groupId}
        groupId={group.groupId}
        settings={group.settings}
      />
    ) : null;
  },
});
