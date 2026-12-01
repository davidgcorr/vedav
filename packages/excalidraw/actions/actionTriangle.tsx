import {
  getStrokeWidthByKey,
  viewportCoordsToSceneCoords,
} from "@excalidraw/common";
import { CaptureUpdateAction } from "@excalidraw/element";
import { newLinearElement } from "@excalidraw/element/newElement";
import { pointFrom } from "@excalidraw/math";

import type { LocalPoint } from "@excalidraw/math";

import { IconButton } from "../components/IconButton";
import { triangleIcon } from "../components/icons";
import { t } from "../i18n";

import { register } from "./register";
import { getShortcutFromShortcutName } from "./shortcuts";

export const actionInsertTriangle = register({
  name: "insertTriangle",
  label: "labels.insertTriangle",
  icon: triangleIcon,
  keywords: ["triangle", "polygon", "shape"],
  trackEvent: false,
  predicate: (_elements, state) => !state.viewModeEnabled,
  keyTest: (event) =>
    !event.shiftKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    !event.repeat &&
    event.key.toLowerCase() === "z",
  perform: (elements, state, _value, app) => {
    if (state.viewModeEnabled) {
      return false;
    }
    const center = viewportCoordsToSceneCoords(
      {
        clientX: state.offsetLeft + state.width / 2,
        clientY: state.offsetTop + state.height / 2,
      },
      state,
    );
    const width = 160;
    const height = (Math.sqrt(3) * width) / 2;
    // Native closed polygons retain rough rendering, fills and point editing.
    const triangle = newLinearElement({
      type: "line",
      polygon: true,
      x: center.x,
      y: center.y - height / 2,
      width,
      height,
      points: [
        pointFrom<LocalPoint>(0, 0),
        pointFrom<LocalPoint>(width / 2, height),
        pointFrom<LocalPoint>(-width / 2, height),
        pointFrom<LocalPoint>(0, 0),
      ],
      strokeColor: state.currentItemStrokeColor,
      backgroundColor: state.currentItemBackgroundColor,
      fillStyle: state.currentItemFillStyle,
      strokeWidth: getStrokeWidthByKey("line", state.currentItemStrokeWidthKey),
      strokeStyle: state.currentItemStrokeStyle,
      roughness: state.currentItemRoughness,
      opacity: state.currentItemOpacity,
      roundness: null,
    });
    app.setActiveTool({ type: state.preferredSelectionTool.type });
    return {
      elements: [...elements, triangle],
      appState: {
        selectedElementIds: { [triangle.id]: true },
        selectedGroupIds: {},
        editingGroupId: null,
      },
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    };
  },
  PanelComponent: ({ updateData }) => (
    <IconButton
      type="button"
      icon={triangleIcon}
      aria-label={t("labels.insertTriangle")}
      aria-keyshortcuts="Z"
      keyBindingLabel={getShortcutFromShortcutName("insertTriangle")}
      title={`${t("labels.insertTriangle")} (${getShortcutFromShortcutName(
        "insertTriangle",
      )})`}
      data-testid="toolbar-triangle"
      onClick={() => updateData(null)}
    />
  ),
});
