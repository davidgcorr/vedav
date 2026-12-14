import {
  getStrokeWidthByKey,
  randomId,
  ROUNDNESS,
  viewportCoordsToSceneCoords,
} from "@excalidraw/common";
import {
  CaptureUpdateAction,
  getCommonBounds,
  newElementWith,
} from "@excalidraw/element";
import {
  newArrowElement,
  newElement,
  newLinearElement,
} from "@excalidraw/element/newElement";
import { pointFrom } from "@excalidraw/math";

import type { ExcalidrawElement } from "@excalidraw/element/types";
import type { LocalPoint } from "@excalidraw/math";

import type { AppClassProperties } from "../../types";

export const furnitureKinds = [
  "bed",
  "sofa",
  "diningTable",
  "chair",
  "desk",
  "toilet",
  "sink",
  "bathtub",
  "stairs",
] as const;
export type FurnitureKind = typeof furnitureKinds[number];
export const isFurnitureKind = (value: string): value is FurnitureKind =>
  furnitureKinds.includes(value as FurnitureKind);

const symbols = {
  bed: <path d="M4 2h16v20H4zM4 10h16M6 4h5v4H6zm7 0h5v4h-5zM4 17h16" />,
  sofa: (
    <path d="M5 9V5h14v4M2 9h4v12H2zm16 0h4v12h-4zM6 11h12M6 19h12M10 11v8m4-8v8" />
  ),
  diningTable: (
    <path d="M5 7h14v10H5zM7 3h4v4H7zm6 0h4v4h-4zM7 17h4v4H7zm6 0h4v4h-4zM1 10h4v4H1zm18 0h4v4h-4z" />
  ),
  chair: <path d="M5 3h14v5H5zM7 10h10v11H7zM3 10v11m18-11v11M7 13h10" />,
  desk: (
    <path d="M2 3h20v13H2zM16 3v13m0-9h6m-6 4h6M8 18h7v4H8zM7 16v6m9-6v6" />
  ),
  toilet: (
    <>
      <path d="M6 2h12v5H6z" />
      <ellipse cx="12" cy="14" rx="6" ry="8" />
      <ellipse cx="12" cy="14" rx="3.5" ry="5" />
    </>
  ),
  sink: (
    <>
      <rect x="2" y="4" width="20" height="16" rx="2" />
      <ellipse cx="12" cy="12" rx="7" ry="5" />
      <path d="M12 3v6" />
      <circle cx="12" cy="13" r="1" />
    </>
  ),
  bathtub: (
    <>
      <rect x="5" y="2" width="14" height="20" rx="5" />
      <rect x="7.5" y="4.5" width="9" height="15" rx="3" />
      <circle cx="12" cy="7" r="1" />
    </>
  ),
  stairs: (
    <path d="M3 2h18v20H3zM3 6h18M3 10h18M3 14h18M3 18h18M12 20V4m-3 3 3-3 3 3" />
  ),
};
export const FurnitureIcon = ({ kind }: { kind: FurnitureKind }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {symbols[kind]}
  </svg>
);

/** Plan-view symbols built entirely from standard, editable Excalidraw elements. */
export const createFurniture = (
  app: AppClassProperties,
  kind: FurnitureKind,
) => {
  const state = app.state;
  const groupId = randomId();
  const common = {
    groupIds: [groupId],
    strokeColor: state.currentItemStrokeColor,
    strokeWidth: getStrokeWidthByKey(
      "rectangle",
      state.currentItemStrokeWidthKey,
    ),
    strokeStyle: state.currentItemStrokeStyle,
    backgroundColor: state.currentItemBackgroundColor,
    fillStyle: state.currentItemFillStyle,
    roughness: state.currentItemRoughness,
    opacity: state.currentItemOpacity,
    customData: { architectureAsset: { version: 1, kind } },
  };
  const elements: ExcalidrawElement[] = [];
  const rectangle = (
    x: number,
    y: number,
    width: number,
    height: number,
    rounded = false,
  ) =>
    elements.push(
      newElement({
        ...common,
        type: "rectangle",
        x,
        y,
        width,
        height,
        roundness: rounded ? { type: ROUNDNESS.PROPORTIONAL_RADIUS } : null,
      }),
    );
  const ellipse = (x: number, y: number, width: number, height = width) =>
    elements.push(
      newElement({ ...common, type: "ellipse", x, y, width, height }),
    );
  const line = (
    vertices: readonly (readonly [number, number])[],
    arrow = false,
  ) => {
    const [x, y] = vertices[0];
    const options = {
      ...common,
      backgroundColor: "transparent",
      x,
      y,
      points: vertices.map((p) => pointFrom<LocalPoint>(p[0] - x, p[1] - y)),
      width:
        Math.max(...vertices.map((p) => p[0])) -
        Math.min(...vertices.map((p) => p[0])),
      height:
        Math.max(...vertices.map((p) => p[1])) -
        Math.min(...vertices.map((p) => p[1])),
    };
    elements.push(
      arrow
        ? newArrowElement({ ...options, type: "arrow", endArrowhead: "arrow" })
        : newLinearElement({ ...options, type: "line" }),
    );
  };
  switch (kind) {
    case "bed":
      rectangle(0, 0, 160, 210, true);
      rectangle(8, 8, 144, 194, true);
      rectangle(16, 16, 58, 38, true);
      rectangle(86, 16, 58, 38, true);
      line([
        [8, 66],
        [152, 66],
      ]);
      line([
        [8, 180],
        [152, 180],
      ]);
      break;
    case "sofa":
      rectangle(16, 0, 168, 88, true);
      rectangle(0, 12, 20, 84, true);
      rectangle(180, 12, 20, 84, true);
      rectangle(20, 0, 160, 22, true);
      for (let i = 0; i < 3; i++) {
        rectangle(24 + i * 51, 26, 48, 56, true);
      }
      break;
    case "diningTable":
      rectangle(0, 0, 160, 90, true);
      for (const x of [22, 104]) {
        rectangle(x, -34, 34, 26, true);
        rectangle(x, 98, 34, 26, true);
      }
      rectangle(-34, 28, 26, 34, true);
      rectangle(168, 28, 26, 34, true);
      break;
    case "chair":
      rectangle(0, 0, 60, 14, true);
      rectangle(6, 18, 48, 46, true);
      line([
        [0, 20],
        [0, 62],
      ]);
      line([
        [60, 20],
        [60, 62],
      ]);
      break;
    case "desk":
      rectangle(0, 0, 180, 80);
      rectangle(132, 0, 48, 80);
      line([
        [132, 27],
        [180, 27],
      ]);
      line([
        [132, 53],
        [180, 53],
      ]);
      rectangle(48, 92, 54, 42, true);
      line([
        [44, 88],
        [106, 88],
      ]);
      break;
    case "toilet":
      rectangle(0, 0, 64, 26, true);
      ellipse(6, 24, 52, 76);
      ellipse(14, 36, 36, 48);
      break;
    case "sink":
      rectangle(0, 0, 76, 60, true);
      ellipse(10, 10, 56, 40);
      ellipse(34, 27, 8);
      line([
        [38, 0],
        [38, 17],
      ]);
      break;
    case "bathtub":
      rectangle(0, 0, 100, 200, true);
      rectangle(10, 10, 80, 180, true);
      ellipse(46, 28, 8);
      line([
        [44, 0],
        [44, 18],
        [56, 18],
        [56, 0],
      ]);
      break;
    case "stairs":
      rectangle(0, 0, 110, 200);
      for (let y = 20; y < 200; y += 20) {
        line([
          [0, y],
          [110, y],
        ]);
      }
      line(
        [
          [55, 180],
          [55, 20],
        ],
        true,
      );
      break;
  }
  const center = viewportCoordsToSceneCoords(
    {
      clientX: state.offsetLeft + state.width / 2,
      clientY: state.offsetTop + state.height / 2,
    },
    state,
  );
  const bounds = getCommonBounds(elements);
  const dx = center.x - (bounds[0] + bounds[2]) / 2;
  const dy = center.y - (bounds[1] + bounds[3]) / 2;
  return {
    elements: elements.map((e) =>
      newElementWith(e, { x: e.x + dx, y: e.y + dy }),
    ),
    groupId,
  };
};

export const insertFurniture = (
  app: AppClassProperties,
  kind: FurnitureKind,
) => {
  if (
    !app.isInteractionEnabled() ||
    app.state.viewModeEnabled ||
    app.props.activeTool != null
  ) {
    return;
  }
  const { elements, groupId } = createFurniture(app, kind);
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
