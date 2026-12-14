import {
  getStrokeWidthByKey,
  randomId,
  viewportCoordsToSceneCoords,
} from "@excalidraw/common";
import { CaptureUpdateAction, newElementWith } from "@excalidraw/element";
import {
  newArrowElement,
  newElement,
  newTextElement,
} from "@excalidraw/element/newElement";
import { pointFrom } from "@excalidraw/math";

import type { ExcalidrawElement } from "@excalidraw/element/types";

import { t } from "../../i18n";

import type { AppClassProperties } from "../../types";

/** A native starter flowchart; every node, bound label and connector stays editable. */
export const insertFlowchart = (app: AppClassProperties) => {
  if (
    app.state.viewModeEnabled ||
    !app.isInteractionEnabled() ||
    app.props.activeTool != null
  ) {
    return;
  }
  const state = app.state;
  const center = viewportCoordsToSceneCoords(
    {
      clientX: state.offsetLeft + state.width / 2,
      clientY: state.offsetTop + state.height / 2,
    },
    state,
  );
  const groupId = randomId();
  const common = {
    groupIds: [groupId],
    strokeColor: state.currentItemStrokeColor,
    backgroundColor: state.currentItemBackgroundColor,
    fillStyle: state.currentItemFillStyle,
    roughness: state.currentItemRoughness,
    strokeWidth: getStrokeWidthByKey(
      "rectangle",
      state.currentItemStrokeWidthKey,
    ),
    opacity: state.currentItemOpacity,
  };
  const elements: ExcalidrawElement[] = [];
  const nodes = [
    {
      type: "ellipse",
      width: 110,
      height: 54,
      y: -205,
      label: t("shapePresets.flowStart"),
    },
    {
      type: "rectangle",
      width: 150,
      height: 64,
      y: -100,
      label: t("shapePresets.flowProcess"),
    },
    {
      type: "diamond",
      width: 170,
      height: 96,
      y: 30,
      label: t("shapePresets.flowDecision"),
    },
    {
      type: "ellipse",
      width: 110,
      height: 54,
      y: 180,
      label: t("shapePresets.flowEnd"),
    },
  ] as const;
  const shapeIds: string[] = [];
  nodes.forEach((node, index) => {
    const shape = newElement({
      ...common,
      type: node.type,
      x: center.x - node.width / 2,
      y: center.y + node.y - node.height / 2,
      width: node.width,
      height: node.height,
    });
    shapeIds.push(shape.id);
    const text = newTextElement({
      text: node.label,
      x: center.x,
      y: center.y + node.y,
      fontSize: 20,
      fontFamily: state.currentItemFontFamily,
      strokeColor: state.currentItemStrokeColor,
      textAlign: "center",
      verticalAlign: "middle",
      containerId: shape.id,
      groupIds: [groupId],
      renderEnvironment: app.renderEnvironment,
    });
    elements.push(
      newElementWith(shape, { boundElements: [{ id: text.id, type: "text" }] }),
      text,
    );
    if (index) {
      const previous = nodes[index - 1];
      const start = center.y + previous.y + previous.height / 2 + 8;
      const end = center.y + node.y - node.height / 2 - 8;
      const arrow = newArrowElement({
        ...common,
        type: "arrow",
        x: center.x,
        y: start,
        width: 0,
        height: end - start,
        backgroundColor: "transparent",
        points: [pointFrom(0, 0), pointFrom(0, end - start)],
        endArrowhead: "arrow",
      });
      elements.push(
        newElementWith(arrow, {
          startBinding: {
            elementId: shapeIds[index - 1],
            fixedPoint: [0.5, 1],
            mode: "orbit",
          },
          endBinding: {
            elementId: shape.id,
            fixedPoint: [0.5, 0],
            mode: "orbit",
          },
        }),
      );
      for (const id of [shapeIds[index - 1], shape.id]) {
        const at = elements.findIndex((e) => e.id === id);
        elements[at] = newElementWith(elements[at], {
          boundElements: [
            ...(elements[at].boundElements ?? []),
            { id: arrow.id, type: "arrow" },
          ],
        });
      }
    }
  });
  app.setActiveTool({ type: "selection" });
  app.api.updateScene({
    elements: [...app.api.getSceneElementsIncludingDeleted(), ...elements],
    appState: {
      selectedElementIds: Object.fromEntries(elements.map((e) => [e.id, true])),
      selectedGroupIds: { [groupId]: true },
      editingGroupId: null,
    },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
};
