import React from "react";
import {
  extrudeRectangleEdge,
  getEditableRectanglePoints,
  getRectangleOutline,
  isValidRectangleOutline,
  newElementWith,
  rebaseRectangleOutline,
  rectangleOutlineToWorld,
  mirrorRectangleOutline,
  isPointInElement,
  intersectElementWithLineSegment,
  ShapeCache,
  getNonDeletedElements,
  getBindingSideMidPoint,
  deconstructRectanguloidElement,
} from "@excalidraw/element";
import { lineSegment, pointFrom } from "@excalidraw/math";

import type {
  ExcalidrawRectangleElement,
  NonDeleted,
} from "@excalidraw/element/types";
import type { GlobalPoint, LocalPoint, Radians } from "@excalidraw/math";

import {
  actionFlipHorizontal,
  actionFlipVertical,
} from "../actions/actionFlip";

import { Excalidraw } from "../index";
import { restoreElements } from "../data/restore";
import { exportScene } from "../scene/export";
import { updateRectangleOutline } from "../components/RectangleOutline/actions";

import { API } from "./helpers/api";
import { Keyboard } from "./helpers/ui";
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
const enter = () => {
  const rect = rectangle();
  API.setElements([rect]);
  API.setSelectedElements([rect]);
  fireEvent.click(screen.getByTestId("edit-rectangle-outline"));
  return rect;
};
const drag = (
  target: Element,
  from: [number, number],
  to: [number, number],
  cancel = false,
) => {
  fireEvent.pointerDown(target, {
    pointerId: 5,
    isPrimary: true,
    button: 0,
    clientX: from[0],
    clientY: from[1],
  });
  fireEvent.pointerMove(window, {
    pointerId: 5,
    isPrimary: true,
    clientX: to[0],
    clientY: to[1],
  });
  if (cancel) {
    fireEvent.pointerCancel(window, { pointerId: 5 });
  } else {
    fireEvent.pointerUp(window, {
      pointerId: 5,
      isPrimary: true,
      clientX: to[0],
      clientY: to[1],
    });
  }
};

describe("editable rectangle outlines", () => {
  beforeEach(async () => {
    await render(<Excalidraw handleKeyboardGlobally />);
  });
  it("extrudes an edge outward and inward, including the closing edge", () => {
    const rect = rectangle();
    const points = getEditableRectanglePoints(rect);
    const outward = extrudeRectangleEdge(points, 0, 40);
    expect(isValidRectangleOutline(outward)).toBe(true);
    const shape = newElementWith(rect, rebaseRectangleOutline(rect, outward)!);
    expect(shape.y).toBe(160);
    expect(shape.height).toBe(140);
    const inward = extrudeRectangleEdge(points, 3, -40);
    expect(isValidRectangleOutline(inward)).toBe(true);
    const notch = newElementWith(rect, rebaseRectangleOutline(rect, inward)!);
    const map = new Map([[notch.id, notch]]);
    expect(isPointInElement(pointFrom<GlobalPoint>(110, 250), notch, map)).toBe(
      false,
    );
    expect(isPointInElement(pointFrom<GlobalPoint>(160, 250), notch, map)).toBe(
      true,
    );
    const intersections = intersectElementWithLineSegment(
      notch,
      map,
      lineSegment(
        pointFrom<GlobalPoint>(80, 250),
        pointFrom<GlobalPoint>(160, 250),
      ),
    );
    expect(intersections.some((p) => Math.abs(p[0] - 140) < 0.1)).toBe(true);
    const mid = getBindingSideMidPoint(
      { elementId: notch.id, fixedPoint: [0, 0.5], mode: "orbit" },
      map,
    );
    expect(mid?.[0]).toBeCloseTo(139.99);
  });
  it("rebases rotated geometry without moving its untouched vertices", () => {
    const rect = newElementWith(rectangle(), {
      angle: (Math.PI / 3) as Radians,
    });
    const points = getEditableRectanglePoints(rect);
    const changed = [[-40, -20] as const, ...points.slice(1)];
    const next = newElementWith(rect, rebaseRectangleOutline(rect, changed)!);
    const outline = getRectangleOutline(next)!;
    for (let i = 1; i < points.length; i++) {
      const a = rectangleOutlineToWorld(rect, points[i]);
      const b = rectangleOutlineToWorld(next, outline[i]);
      expect(b[0]).toBeCloseTo(a[0]);
      expect(b[1]).toBeCloseTo(a[1]);
    }
  });
  it("rejects crossing, touching, collapsed and oversized outlines", () => {
    expect(
      isValidRectangleOutline([
        [0, 0],
        [100, 100],
        [0, 100],
        [100, 0],
      ]),
    ).toBe(false);
    expect(
      isValidRectangleOutline([
        [0, 0],
        [100, 0],
        [100, 100],
        [50, 0],
        [0, 100],
      ]),
    ).toBe(false);
    expect(
      isValidRectangleOutline([
        [0, 0],
        [100, 0],
        [0, 0],
      ]),
    ).toBe(false);
    expect(
      rebaseRectangleOutline(
        rectangle(),
        extrudeRectangleEdge(getEditableRectanglePoints(rectangle()), 0, -150),
      ),
    ).toBeNull();
    expect(
      isValidRectangleOutline(
        Array.from(
          { length: 129 },
          (_, i) => [Math.cos(i) * 100, Math.sin(i) * 100] as const,
        ),
      ),
    ).toBe(false);
  });
  it("adds points, moves them independently, deletes them, and undoes each change", () => {
    enter();
    drag(screen.getByTestId("outline-edge-0"), [200, 200], [200, 170]);
    expect(getRectangleOutline(h.elements[0])).toHaveLength(5);
    expect(h.elements[0].y).toBe(170);
    const width = h.elements[0].width;
    Keyboard.keyPress("ArrowUp");
    expect(h.elements[0].y).toBe(169);
    expect(h.elements[0].width).toBe(width);
    Keyboard.keyPress("Delete");
    expect(h.elements[0].isDeleted).toBe(false);
    expect(getRectangleOutline(h.elements[0])).toHaveLength(4);
    Keyboard.undo();
    expect(getRectangleOutline(h.elements[0])).toHaveLength(5);
    Keyboard.undo();
    expect(h.elements[0].y).toBe(170);
    Keyboard.undo();
    expect(getRectangleOutline(h.elements[0])).toBeNull();
  });
  it("previews an extrusion and rolls back a cancelled or invalid drag", () => {
    enter();
    fireEvent.click(screen.getByRole("radio", { name: "Extrude" }));
    drag(screen.getByTestId("outline-edge-0"), [200, 200], [200, 150], true);
    expect(getRectangleOutline(h.elements[0])).toBeNull();
    expect(h.elements[0].y).toBe(200);
    drag(screen.getByTestId("outline-edge-0"), [200, 200], [200, 150]);
    expect(getRectangleOutline(h.elements[0])).toHaveLength(8);
    expect(h.elements[0].y).toBe(150);
    Keyboard.undo();
    expect(getRectangleOutline(h.elements[0])).toBeNull();
    drag(screen.getByTestId("outline-edge-0"), [200, 200], [200, 350]);
    expect(getRectangleOutline(h.elements[0])).toBeNull();
    expect(
      screen.getByText("Edges cannot cross. Try a smaller movement."),
    ).toBeInTheDocument();
  });
  it("restores the original outline when an extrusion returns to its starting edge", () => {
    enter();
    fireEvent.click(screen.getByRole("radio", { name: "Extrude" }));
    const hit = screen.getByTestId("outline-edge-0");
    fireEvent.pointerDown(hit, {
      pointerId: 6,
      isPrimary: true,
      button: 0,
      clientX: 200,
      clientY: 200,
    });
    fireEvent.pointerMove(window, {
      pointerId: 6,
      isPrimary: true,
      clientX: 200,
      clientY: 150,
    });
    expect(h.elements[0].y).toBe(150);
    fireEvent.pointerMove(window, {
      pointerId: 6,
      isPrimary: true,
      clientX: 200,
      clientY: 200,
    });
    fireEvent.pointerUp(window, {
      pointerId: 6,
      isPrimary: true,
      clientX: 200,
      clientY: 200,
    });
    expect(h.elements[0].y).toBe(200);
    expect(getRectangleOutline(h.elements[0])).toBeNull();
  });
  it("keeps labels and arrows attached during edits and undo", () => {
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
      boundElements: [
        { id: text.id, type: "text" },
        { id: arrow.id, type: "arrow" },
      ],
    });
    API.setElements([rect, text, arrow]);
    API.setSelectedElements([rect]);
    fireEvent.click(screen.getByTestId("edit-rectangle-outline"));
    act(() => {
      const target = h.app.scene.getNonDeletedElement(rect.id)!;
      updateRectangleOutline(
        h.app,
        target,
        extrudeRectangleEdge(getEditableRectanglePoints(target), 1, 60),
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
  it("preserves editable outlines in saved files, rounded rendering, resizing, mirrors and SVG", async () => {
    const rect = rectangle();
    const outline = extrudeRectangleEdge(
      getEditableRectanglePoints(rect),
      0,
      40,
    );
    const custom = newElementWith(rect, {
      ...rebaseRectangleOutline(rect, outline)!,
      roundness: { type: 3, value: 10 },
    });
    const restored = restoreElements(
      JSON.parse(JSON.stringify([custom])),
      null,
    )[0];
    expect(getRectangleOutline(restored)).toHaveLength(8);
    const enlarged = newElementWith(restored, { width: 400, height: 280 });
    expect(getRectangleOutline(enlarged)![1][0]).toBeCloseTo(80);
    const mirrored = newElementWith(
      restored,
      mirrorRectangleOutline(restored, true, false),
    );
    expect(getRectangleOutline(mirrored)![0][0]).toBe(200);
    expect(deconstructRectanguloidElement(custom)[0]).toHaveLength(8);
    const standard = newElementWith(custom, { customData: {} });
    const ops = ShapeCache.generateElementShape(custom, null);
    expect(ops).not.toEqual(ShapeCache.generateElementShape(standard, null));
    const svg = await exportScene({
      type: "svg",
      data: {
        elements: getNonDeletedElements([restored]),
        appState: h.state,
        files: {},
      },
    });
    expect(svg.querySelectorAll("path").length).toBeGreaterThan(0);
    expect(svg.outerHTML).toContain("C");
  });
  it("mirrors a concave outline with the native flip actions", () => {
    const rect = enter();
    fireEvent.click(screen.getByRole("button", { name: "Step" }));
    const original = getRectangleOutline(h.elements[0])!;
    API.executeAction(actionFlipHorizontal);
    const horizontal = getRectangleOutline(h.elements[0])!;
    expect(horizontal[0][0]).toBe(rect.width - original[0][0]);
    expect(horizontal[1][0]).toBe(rect.width - original[1][0]);
    API.executeAction(actionFlipVertical);
    expect(getRectangleOutline(h.elements[0])![0][1]).toBe(
      rect.height - original[0][1],
    );
    Keyboard.undo();
    Keyboard.undo();
    expect(getRectangleOutline(h.elements[0])).toEqual(original);
  });
  it("resets the contour and exits editing without changing other styling", () => {
    enter();
    fireEvent.click(screen.getByRole("button", { name: "Notch" }));
    expect(getRectangleOutline(h.elements[0])).toHaveLength(8);
    fireEvent.click(screen.getByRole("button", { name: "Reset rectangle" }));
    expect(getRectangleOutline(h.elements[0])).toBeNull();
    Keyboard.undo();
    expect(getRectangleOutline(h.elements[0])).toHaveLength(8);
    Keyboard.keyPress("Escape");
    expect(h.state.editingRectangleOutline).toBeNull();
  });
});
