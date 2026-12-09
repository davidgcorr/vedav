import { CaptureUpdateAction } from "@excalidraw/element";
import { getMatrixGroup, saveMatrix } from "../components/Matrix/data";
import { getArrayGroup, saveArray } from "../components/Array/data";
import type { ExcalidrawElement } from "@excalidraw/element/types";
import type { AppClassProperties, AppState, UIAppState } from "../types";
import type { ActionResult } from "./types";

export const selectedDiagram = (
  elements: readonly ExcalidrawElement[],
  state: Pick<UIAppState, "selectedElementIds" | "selectedGroupIds">,
) => {
  const selected = elements.filter(
    (element) => !element.isDeleted && state.selectedElementIds[element.id],
  );
  const matrix = getMatrixGroup(elements, selected);
  if (matrix && state.selectedGroupIds[matrix.groupId])
    return { kind: "matrix" as const, ...matrix };
  const array = getArrayGroup(elements, selected);
  if (array && state.selectedGroupIds[array.groupId])
    return { kind: "array" as const, ...array };
  return null;
};

// Diagram renderers own their visible ink and hidden cell styles. Rebuilding via
// their normal save path also keeps SVG files, metadata and undo in sync.
export const updateDiagramStyle = (
  app: AppClassProperties,
  elements: readonly ExcalidrawElement[],
  state: AppState,
  style: { color?: string; backgroundColor?: string; strokeWidth?: number },
  nextState: Partial<AppState>,
): ActionResult | Promise<ActionResult> | undefined => {
  const diagram = selectedDiagram(elements, state);
  if (!diagram) return;
  const result: ActionResult = {
    appState: nextState,
    captureUpdate: CaptureUpdateAction.NEVER,
  };
  if (diagram.kind === "matrix") {
    return saveMatrix(
      app,
      { ...diagram.settings, ...style },
      diagram.groupId,
    ).then(() => result);
  }
  if (style.strokeWidth !== undefined) return;
  saveArray(app, { ...diagram.settings, ...style }, diagram.groupId);
  return result;
};
