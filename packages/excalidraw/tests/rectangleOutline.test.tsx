import React from "react";
import {
  getEditableRectanglePoints,
  getRectangleOutline,
  getOutlineCornerRadii,
  getRectangleOutlineGeometry,
  isSculptShape,
  isValidRectangleOutline,
  newElementWith,
  offsetOutlineEdge,
  rebaseRectangleOutline,
  rectangleOutlineToWorld,
  isPointInElement,
  intersectElementWithLineSegment,
  ShapeCache,
  getNonDeletedElements,
  getBindingSideMidPoint,
  deconstructRectanguloidElement,
} from "@excalidraw/element";
import { lineSegment, pointFrom } from "@excalidraw/math";

import type { GlobalPoint, LocalPoint, Radians } from "@excalidraw/math";
import type {
  ExcalidrawRectangleElement,
  NonDeleted,
} from "@excalidraw/element/types";

import { Excalidraw } from "../index";
import { restoreElements } from "../data/restore";
import { exportScene } from "../scene/export";
import {
  actionFlipHorizontal,
  actionFlipVertical,
} from "../actions/actionFlip";
import { updateRectangleOutline } from "../components/RectangleOutline/actions";

import { API } from "./helpers/api";
import { Keyboard, Pointer } from "./helpers/ui";
import { act, fireEvent, render, screen } from "./test-utils";

const { h } = window;
const rectangle = () =>
  API.createElement({
    type: "rectangle",
    x: 100,
    y: 200,
    width: 200,
    height: 100,
    roundness: null,
  }) as NonDeleted<ExcalidrawRectangleElement>;
const sculpt = () =>
  newElementWith(rectangle(), {
    customData: {
      vedavRectangleOutline: {
        version: 1,
        kind: "sculpt",
        points: [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ],
        cornerRadii: [0, 0, 0, 0],
      },
    },
  });
const enter = () => {
  const shape = sculpt();
  API.setElements([shape]);
  API.setSelectedElements([shape]);
  // Observe the fixture as an existing scene before the next durable edit.
  act(() =>
    h.app.syncActionResult({
      appState: { openPopup: null },
      captureUpdate: "NEVER",
    }),
  );
  return shape;
};
const drag = (
  target: Element,
  from: [number, number],
  to: [number, number],
  cancel = false,
  altKey = false,
) => {
  fireEvent.pointerDown(target, {
    pointerId: 5,
    isPrimary: true,
    button: 0,
    clientX: from[0],
    clientY: from[1],
    altKey,
  });
  fireEvent.pointerMove(window, {
    pointerId: 5,
    isPrimary: true,
    clientX: to[0],
    clientY: to[1],
    altKey,
  });
  if (cancel) {
    fireEvent.pointerCancel(window, { pointerId: 5 });
  } else {
    fireEvent.pointerUp(window, {
      pointerId: 5,
      isPrimary: true,
      clientX: to[0],
      clientY: to[1],
      altKey,
    });
  }
};

describe("hover editing Sculpt shapes", () => {
  beforeEach(async () => {
    await render(<Excalidraw handleKeyboardGlobally />);
  });
  it("creates a distinct Sculpt shape with its own toolbar icon, keeping normal rectangles unchanged", () => {
    const button = screen.getByTestId("toolbar-sculpt");
    expect(button.querySelector("svg")).toBeTruthy();
    fireEvent.click(button);
    expect(h.state.activeTool.type).toBe("sculpt");
    const mouse = new Pointer("mouse");
    mouse.down(100, 200);
    mouse.move(200, 100);
    mouse.up();
    expect(isSculptShape(h.elements[0])).toBe(true);
    expect(h.elements[0].width).toBe(200);
    expect(
      screen.queryByTestId("edit-rectangle-outline"),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("sculpt-edge-0")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Outward" }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("toolbar-rectangle"));
    mouse.down(400, 200);
    mouse.move(200, 100);
    mouse.up();
    expect(isSculptShape(h.elements[1])).toBe(false);
    expect(h.elements[1].customData?.vedavRectangleOutline).toBeUndefined();
    expect(screen.queryByTestId("sculpt-edge-0")).not.toBeInTheDocument();
  });
  it("snaps hover to an exact midpoint and adds a draggable point without an edit mode", () => {
    enter();
    const edge = screen.getByTestId("sculpt-edge-0");
    fireEvent.pointerMove(edge, { clientX: 207, clientY: 200 });
    expect(edge.querySelector("title")).toHaveTextContent(
      "Click to split this edge",
    );
    drag(edge, [207, 200], [207, 170]);
    expect(h.elements[0].y).toBe(200);
    expect(getRectangleOutline(h.elements[0])).toHaveLength(5);
    expect(
      screen.getByTestId("sculpt-split-feedback").querySelectorAll("path"),
    ).toHaveLength(2);
    drag(screen.getByTestId("sculpt-corner-1"), [200, 200], [200, 170]);
    const outline = getRectangleOutline(h.elements[0])!;
    expect(outline).toHaveLength(5);
    const world = rectangleOutlineToWorld(h.elements[0], outline[1]);
    expect(world[0]).toBe(200);
    expect(world[1]).toBe(170);
    Keyboard.keyPress("ArrowUp");
    expect(h.elements[0].y).toBe(169);
    Keyboard.keyPress("Delete");
    expect(h.elements[0].isDeleted).toBe(false);
    expect(getRectangleOutline(h.elements[0])).toHaveLength(4);
    Keyboard.undo();
    expect(getRectangleOutline(h.elements[0])).toHaveLength(5);
    Keyboard.undo();
    expect(h.elements[0].y).toBe(170);
    Keyboard.undo();
    expect(getRectangleOutline(h.elements[0])).toHaveLength(5);
    expect(h.elements[0].y).toBe(200);
    Keyboard.undo();
    expect(getRectangleOutline(h.elements[0])).toHaveLength(4);
  });
  it("shows a drag arrow away from the midpoint and grows or shrinks the edge", () => {
    enter();
    const edge = screen.getByTestId("sculpt-edge-0");
    fireEvent.pointerMove(edge, { clientX: 140, clientY: 200 });
    expect(edge.querySelector("title")).toHaveTextContent("grow or shrink");
    drag(edge, [140, 200], [140, 150]);
    expect(h.elements[0].y).toBe(150);
    expect(h.elements[0].height).toBe(150);
    expect(getRectangleOutline(h.elements[0])).toHaveLength(4);
    Keyboard.undo();
    expect(h.elements[0].y).toBe(200);
    drag(screen.getByTestId("sculpt-edge-0"), [140, 200], [140, 240]);
    expect(h.elements[0].y).toBe(240);
    expect(h.elements[0].height).toBe(60);
    expect(isValidRectangleOutline(getRectangleOutline(h.elements[0])!)).toBe(
      true,
    );
  });
  it("makes a step by splitting a line and pulling one of the resulting edges", () => {
    enter();
    drag(screen.getByTestId("sculpt-edge-0"), [200, 200], [200, 200]);
    expect(getRectangleOutline(h.elements[0])).toHaveLength(5);
    drag(screen.getByTestId("sculpt-edge-0"), [130, 200], [130, 160]);
    const shape = h.elements[0];
    const outline = getRectangleOutline(shape)!;
    expect(outline).toHaveLength(6);
    expect(isValidRectangleOutline(outline)).toBe(true);
    const map = new Map([[shape.id, shape]]);
    expect(isPointInElement(pointFrom<GlobalPoint>(150, 180), shape, map)).toBe(
      true,
    );
    expect(isPointInElement(pointFrom<GlobalPoint>(250, 180), shape, map)).toBe(
      false,
    );
  });
  it("adjusts only the hovered corner radius, clamps it, shrinks it, and supports undo", () => {
    enter();
    drag(screen.getByTestId("sculpt-corner-0"), [100, 200], [110, 210]);
    expect(getOutlineCornerRadii(h.elements[0])[0]).toBeCloseTo(40);
    expect(getOutlineCornerRadii(h.elements[0]).slice(1)).toEqual([0, 0, 0]);
    const corners = getRectangleOutlineGeometry(h.elements[0], 0)!;
    expect(corners[0].incoming[1]).toBeCloseTo(40);
    expect(corners[0].outgoing[0]).toBeCloseTo(40);
    expect(
      deconstructRectanguloidElement(
        h.elements[0] as ExcalidrawRectangleElement,
      )[1],
    ).toHaveLength(1);
    drag(screen.getByTestId("sculpt-corner-0"), [110, 210], [200, 300]);
    expect(getOutlineCornerRadii(h.elements[0])[0]).toBe(50);
    Keyboard.undo();
    expect(getOutlineCornerRadii(h.elements[0])[0]).toBeCloseTo(40);
    drag(screen.getByTestId("sculpt-corner-0"), [110, 210], [100, 200]);
    expect(getOutlineCornerRadii(h.elements[0])[0]).toBe(0);
    expect(h.elements[0].width).toBe(200);
    expect(h.elements[0].height).toBe(100);
  });
  it("allows Alt-dragging a corner point and cancels point, edge and radius gestures", () => {
    enter();
    drag(
      screen.getByTestId("sculpt-corner-0"),
      [100, 200],
      [80, 180],
      false,
      true,
    );
    expect(h.elements[0].x).toBe(80);
    expect(h.elements[0].y).toBe(180);
    expect(getOutlineCornerRadii(h.elements[0])).toEqual([0, 0, 0, 0]);
    Keyboard.undo();
    drag(screen.getByTestId("sculpt-corner-0"), [100, 200], [110, 210], true);
    expect(getOutlineCornerRadii(h.elements[0])).toEqual([0, 0, 0, 0]);
    drag(screen.getByTestId("sculpt-edge-0"), [140, 200], [140, 150], true);
    expect(h.elements[0].y).toBe(200);
    drag(screen.getByTestId("sculpt-edge-0"), [200, 200], [200, 170], true);
    expect(getRectangleOutline(h.elements[0])).toHaveLength(4);
  });
  it("rejects crossing edges and restores the original if a drag returns to its start", () => {
    enter();
    drag(screen.getByTestId("sculpt-edge-0"), [140, 200], [140, 350]);
    // Crossing the opposing side cannot turn the shape inside-out.
    expect(h.elements[0].y).toBe(200);
    expect(h.elements[0].height).toBe(100);
    const edge = screen.getByTestId("sculpt-edge-0");
    fireEvent.pointerDown(edge, {
      pointerId: 6,
      isPrimary: true,
      button: 0,
      clientX: 140,
      clientY: 200,
    });
    fireEvent.pointerMove(window, {
      pointerId: 6,
      isPrimary: true,
      clientX: 140,
      clientY: 150,
    });
    expect(h.elements[0].y).toBe(150);
    fireEvent.pointerMove(window, {
      pointerId: 6,
      isPrimary: true,
      clientX: 140,
      clientY: 200,
    });
    fireEvent.pointerUp(window, {
      pointerId: 6,
      isPrimary: true,
      clientX: 140,
      clientY: 200,
    });
    expect(h.elements[0].y).toBe(200);
  });
  it("offsets the closing edge, rebases rotated shapes and keeps untouched vertices fixed", () => {
    const original = newElementWith(sculpt(), {
      angle: (Math.PI / 3) as Radians,
    });
    const points = getEditableRectanglePoints(original);
    const edited = offsetOutlineEdge(points, 3, 40);
    const next = newElementWith(
      original,
      rebaseRectangleOutline(original, edited)!,
    );
    const outline = getRectangleOutline(next)!;
    expect(next.width).toBe(240);
    for (const i of [1, 2]) {
      const a = rectangleOutlineToWorld(original, points[i]);
      const b = rectangleOutlineToWorld(next, outline[i]);
      expect(b[0]).toBeCloseTo(a[0]);
      expect(b[1]).toBeCloseTo(a[1]);
    }
  });
  it("keeps labels and arrows attached while sculpting, with undo", () => {
    const [shape, text] = API.createTextContainer({ label: { text: "Label" } });
    const arrow = API.createElement({
      type: "arrow",
      x: 600,
      y: 250,
      width: 300,
      height: 0,
      points: [pointFrom<LocalPoint>(0, 0), pointFrom<LocalPoint>(-300, 0)],
      endBinding: { elementId: shape.id, fixedPoint: [1, 0.5], mode: "orbit" },
    });
    const rect = newElementWith(shape, {
      x: 100,
      y: 200,
      width: 200,
      height: 100,
      customData: sculpt().customData,
      boundElements: [
        { id: text.id, type: "text" },
        { id: arrow.id, type: "arrow" },
      ],
    });
    API.setElements([rect, text, arrow]);
    API.setSelectedElements([rect]);
    act(() =>
      h.app.syncActionResult({
        appState: { openPopup: null },
        captureUpdate: "NEVER",
      }),
    );
    act(() => {
      const target = h.app.scene.getNonDeletedElement(rect.id)!;
      updateRectangleOutline(
        h.app,
        target,
        offsetOutlineEdge(getEditableRectanglePoints(target), 1, 60),
      );
    });
    const updated = h.app.scene.getNonDeletedElement(arrow.id)!;
    expect(updated.type === "arrow" && updated.endBinding?.elementId).toBe(
      rect.id,
    );
    expect(
      updated.type === "arrow" && updated.x + updated.points[1][0],
    ).toBeGreaterThan(350);
    const label = h.app.scene.getNonDeletedElement(text.id)!;
    expect(label.type === "text" && label.containerId).toBe(rect.id);
    Keyboard.undo();
    expect(h.elements[0].width).toBe(200);
  });
  it("persists custom corners and the tool identity in files, SVG, resize and native flips", async () => {
    const custom = newElementWith(sculpt(), {
      customData: {
        ...sculpt().customData,
        vedavRectangleOutline: {
          ...sculpt().customData!.vedavRectangleOutline,
          cornerRadii: [0.2, 0, 0, 0],
        },
      },
    });
    const restored = restoreElements(
      JSON.parse(JSON.stringify([custom])),
      null,
    )[0];
    expect(isSculptShape(restored)).toBe(true);
    expect(getOutlineCornerRadii(restored)).toEqual([20, 0, 0, 0]);
    const enlarged = newElementWith(restored, { width: 400, height: 200 });
    expect(getOutlineCornerRadii(enlarged)).toEqual([40, 0, 0, 0]);
    API.setElements([custom]);
    API.setSelectedElements([custom]);
    act(() =>
      h.app.syncActionResult({
        appState: { openPopup: null },
        captureUpdate: "NEVER",
      }),
    );
    API.executeAction(actionFlipHorizontal);
    API.executeAction(actionFlipVertical);
    expect(isSculptShape(h.elements[0])).toBe(true);
    expect(getOutlineCornerRadii(h.elements[0])).toEqual([20, 0, 0, 0]);
    expect(getRectangleOutline(h.elements[0])![0]).toEqual([200, 100]);
    expect(ShapeCache.generateElementShape(custom, null)).not.toEqual(
      ShapeCache.generateElementShape(rectangle(), null),
    );
    const svg = await exportScene({
      type: "svg",
      data: {
        elements: getNonDeletedElements([restored]),
        appState: h.state,
        files: {},
      },
    });
    expect(svg.querySelectorAll("path").length).toBeGreaterThan(0);
    const map = new Map([[restored.id, restored]]);
    const hits = intersectElementWithLineSegment(
      restored,
      map,
      lineSegment(
        pointFrom<GlobalPoint>(80, 250),
        pointFrom<GlobalPoint>(160, 250),
      ),
    );
    expect(hits.length).toBeGreaterThan(0);
    expect(
      getBindingSideMidPoint(
        { elementId: restored.id, fixedPoint: [0, 0.5], mode: "orbit" },
        map,
      )?.[0],
    ).toBeCloseTo(99.99);
  });
  it("does not offer hover edits on ordinary, locked, multi-selected or view-only shapes", () => {
    const rect = rectangle();
    API.setElements([rect]);
    API.setSelectedElements([rect]);
    expect(screen.queryByTestId("sculpt-edge-0")).not.toBeInTheDocument();
    const shape = newElementWith(sculpt(), { locked: true });
    API.setElements([shape]);
    API.setSelectedElements([shape]);
    expect(screen.queryByTestId("sculpt-edge-0")).not.toBeInTheDocument();
    const unlocked = newElementWith(shape, { locked: false });
    API.setElements([unlocked, rect]);
    API.setSelectedElements([unlocked, rect]);
    expect(screen.queryByTestId("sculpt-edge-0")).not.toBeInTheDocument();
    API.setSelectedElements([unlocked]);
    act(() => h.setState({ viewModeEnabled: true }));
    expect(screen.queryByTestId("sculpt-edge-0")).not.toBeInTheDocument();
  });
});
