import { IconButton } from "../components/IconButton";
import { codeIcon } from "../components/icons";
import { CodeProperties } from "../components/Code/CodeProperties";
import { getCodeData, sampleCode, saveCode } from "../components/Code/data";
import { t } from "../i18n";
import { getSelectedElements } from "../scene";

import { register } from "./register";

const insert = (terminal: boolean) =>
  register({
    name: terminal ? "insertTerminal" : "insertCode",
    label: terminal ? "code.terminal" : "code.block",
    icon: codeIcon,
    keywords: ["code", "snippet", "syntax", "terminal", "programming"],
    trackEvent: false,
    predicate: (_elements, state, _appProps, app) =>
      !state.viewModeEnabled && app.isInteractionEnabled(),
    perform: async (_elements, state, _value, app) => {
      if (!state.viewModeEnabled && app.isInteractionEnabled()) {
        try {
          app.setActiveTool({ type: state.preferredSelectionTool.type });
          await saveCode(app, sampleCode(terminal));
        } catch (error) {
          app.setAppState({ errorMessage: (error as Error).message });
        }
      }
      return false as const;
    },
    PanelComponent: ({ updateData, appState }) => (
      <IconButton
        type="button"
        icon={codeIcon}
        aria-label={t(terminal ? "code.terminal" : "code.block")}
        title={t(terminal ? "code.terminal" : "code.block")}
        data-testid={terminal ? "insert-terminal" : "insert-code"}
        disabled={appState.viewModeEnabled}
        onClick={() => updateData(null)}
      />
    ),
  });
export const actionInsertCode = insert(false);
export const actionInsertTerminal = insert(true);
export const actionEditCode = register({
  name: "editCode",
  label: "code.block",
  icon: codeIcon,
  trackEvent: false,
  perform: () => false,
  PanelComponent: ({ elements, appState }) => {
    const selected = getSelectedElements(elements, appState);
    const element = selected.length === 1 ? selected[0] : null;
    return element?.type === "image" &&
      !element.locked &&
      !appState.viewModeEnabled &&
      getCodeData(element) ? (
      <CodeProperties key={element.id} element={element} />
    ) : null;
  },
});
