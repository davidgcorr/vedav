import { CaptureUpdateAction } from "@excalidraw/element";

import type { ExcalidrawElement } from "@excalidraw/element/types";

import { getMatrixGroup, saveMatrix } from "../components/Matrix/data";
import { getArrayGroup, saveArray } from "../components/Array/data";
import { flushDiagramEditor } from "../components/diagramEditor";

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
  if (
    matrix &&
    (state.selectedGroupIds[matrix.groupId] ||
      (matrix.members.length === 1 && selected.length === 1))
  ) {
    return { kind: "matrix" as const, ...matrix };
  }
  const array = getArrayGroup(elements, selected);
  if (array && state.selectedGroupIds[array.groupId]) {
    return { kind: "array" as const, ...array };
  }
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
  if (!diagram) {
    return;
  }
  const result: ActionResult = {
    appState: nextState,
    captureUpdate: CaptureUpdateAction.NEVER,
  };
  if (diagram.kind === "matrix") {
    return flushDiagramEditor(app, diagram.groupId).then(async () => {
      const current = app.scene.getNonDeletedElements();
      const group = getMatrixGroup(
        current,
        current.filter((element) => element.groupIds.includes(diagram.groupId)),
      );
      if (group) {
        await saveMatrix(app, { ...group.settings, ...style }, group.groupId, {
          preserveSelection: true,
        });
      }
      return result;
    });
  }
  if (style.strokeWidth !== undefined) {
    return;
  }
  return flushDiagramEditor(app, diagram.groupId).then(() => {
    const current = app.scene.getNonDeletedElements();
    const group = getArrayGroup(
      current,
      current.filter((element) => element.groupIds.includes(diagram.groupId)),
    );
    if (group) {
      saveArray(app, { ...group.settings, ...style }, group.groupId);
    }
    return result;
  });
};
