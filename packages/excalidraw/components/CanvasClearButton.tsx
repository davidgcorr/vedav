import { actionClearCanvas } from "../actions";
import { t } from "../i18n";

import {
  useApp,
  useEditorInterface,
  useExcalidrawActionManager,
  useExcalidrawAppState,
  useExcalidrawElements,
} from "./App";
import { activeConfirmDialogAtom } from "./ActiveConfirmDialog";
import { IconButton } from "./IconButton";
import { TrashIcon } from "./icons";
import "./CanvasClearButton.scss";

export const CanvasClearButton = () => {
  const app = useApp();
  const state = useExcalidrawAppState();
  const manager = useExcalidrawActionManager();
  const editor = useEditorInterface();
  const elements = useExcalidrawElements();
  if (
    state.zenModeEnabled ||
    !app.isInteractionEnabled() ||
    !manager.isActionEnabled(actionClearCanvas)
  ) {
    return null;
  }
  return (
    <div
      className={`canvas-clear-button${
        editor.formFactor === "phone" ? " is-mobile" : ""
      }`}
    >
      <IconButton
        type="button"
        icon={TrashIcon}
        aria-label={t("labels.clearCanvas")}
        title={t("labels.clearCanvas")}
        data-testid="canvas-clear-button"
        disabled={!elements.some((element) => !element.isDeleted)}
        onClick={() =>
          app.updateEditorAtom(activeConfirmDialogAtom, "clearCanvas")
        }
      />
    </div>
  );
};
