import React from "react";
import {
  alignSculptEdge,
  constrainSculptPoint,
  getCollinearSculptEdges,
  getMeasurementValue,
  getNonDeletedElements,
  getOutlinePointModes,
  getRectangleOutline,
  getSculptReferenceEdge,
  isValidRectangleOutline,
  newElementWith,
  offsetConstrainedSculptEdge,
  rectangleOutlineToWorld,
  CaptureUpdateAction,
} from "@excalidraw/element";

import type { OutlinePoint } from "@excalidraw/element";

import { Excalidraw } from "../index";
import { restoreElements } from "../data/restore";

import { API } from "./helpers/api";
import { Keyboard } from "./helpers/ui";
import { act, fireEvent, render, screen } from "./test-utils";

const { h } = window;
const initial: OutlinePoint[] = [
  [0, 0],
  [100, 0],
  [200, 0],
  [200, 100],
  [0, 100],
];
const shape = () =>
  newElementWith(
    API.createElement({
      type: "rectangle",
      x: 100,
      y: 200,
      width: 200,
      height: 100,
    }),
    {
      customData: {
        vedavRectangleOutline: {
          version: 1,
          kind: "sculpt",
          points: [
            [0, 0],
            [0.5, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ],
          pointModes: ["corner", "point", "corner", "corner", "corner"],
          cornerRadii: [0, 0, 0, 0, 0],
        },
      },
    },
  );
const setup = () => {
  const element = shape();
  API.setElements([element]);
  API.setSelectedElements([element]);
  act(() =>
    h.app.syncActionResult({
      appState: { openPopup: null },
      captureUpdate: CaptureUpdateAction.NEVER,
    }),
  );
};
const worldPoint = (index: number) =>
  rectangleOutlineToWorld(
    h.elements[0],
    getRectangleOutline(h.elements[0])![index],
  );
const down = (target: Element, x: number, y: number) =>
  fireEvent.pointerDown(target, {
    pointerId: 8,
    isPrimary: true,
    button: 0,
    clientX: x,
    clientY: y,
  });
const move = (x: number, y: number) =>
  fireEvent.pointerMove(window, {
    pointerId: 8,
    isPrimary: true,
    clientX: x,
    clientY: y,
  });
const up = (x: number, y: number) =>
  fireEvent.pointerUp(window, {
    pointerId: 8,
    isPrimary: true,
    clientX: x,
    clientY: y,
  });
const drag = (
  target: Element,
  x: number,
  y: number,
  dx: number,
  dy: number,
) => {
  down(target, x, y);
  move(x + dx, y + dy);
  up(x + dx, y + dy);
};
const constraint = (
  kind:
    | "parallel"
    | "collinear"
    | "rightAngle"
    | "free"
    | "horizontal"
    | "vertical",
  edge = false,
) => {
  fireEvent.pointerMove(
    screen.getByTestId(edge ? "sculpt-edge-0" : "sculpt-corner-1"),
    { clientX: edge ? 125 : 200, clientY: 200 },
  );
  const handle = screen.getByTestId(edge ? "sculpt-edge-0" : "sculpt-corner-1");
  down(handle, edge ? 125 : 200, 200);
  up(edge ? 125 : 200, 200);
  fireEvent.click(screen.getByTestId(`sculpt-constraint-${kind}`));
};

describe("Sculpt editing constraints", () => {
  beforeEach(async () => {
    await render(<Excalidraw handleKeyboardGlobally />);
  });
  it("keeps parallel and collinear point drags on the intended guide", () => {
    const parallel = constrainSculptPoint(initial, 1, [130, -60], "parallel");
    expect(parallel[0]).toBeCloseTo(130);
    expect(parallel[1]).toBeCloseTo(0);
    expect(constrainSculptPoint(initial, 1, [130, -60], "collinear")).toEqual([
      130, 0,
    ]);
    expect(getSculptReferenceEdge(initial, 1, "point", "parallel")).toBe(3);
    const rectangle: OutlinePoint[] = [
      [0, 0],
      [200, 0],
      [200, 100],
      [0, 100],
    ];
    const locked = constrainSculptPoint(rectangle, 0, [30, -20], "parallel");
    expect(locked[0]).toBeCloseTo(0);
    expect(locked[1]).toBeCloseTo(-20);
  });
  it("constrains a point to a right angle, including a proposed point at the circle centre", () => {
    for (const proposed of [
      [100, -20],
      [130, -60],
      [100, 0],
    ] as OutlinePoint[]) {
      const p = constrainSculptPoint(initial, 1, proposed, "rightAngle");
      const a = initial[0];
      const b = initial[2];
      expect(
        (a[0] - p[0]) * (b[0] - p[0]) + (a[1] - p[1]) * (b[1] - p[1]),
      ).toBeCloseTo(0);
      expect(p.every(Number.isFinite)).toBe(true);
    }
  });
  it("aligns points and edges to canvas axes even when the shape is rotated", () => {
    const polygon: OutlinePoint[] = [
      [0, 0],
      [140, 20],
      [200, 110],
      [0, 100],
    ];
    for (const rotation of [0, Math.PI / 6]) {
      for (const mode of ["horizontal", "vertical"] as const) {
        const aligned = alignSculptEdge(polygon, 0, mode, rotation);
        const dx = aligned[1][0] - aligned[0][0];
        const dy = aligned[1][1] - aligned[0][1];
        expect(
          mode === "horizontal"
            ? dx * Math.sin(rotation) + dy * Math.cos(rotation)
            : dx * Math.cos(rotation) - dy * Math.sin(rotation),
        ).toBeCloseTo(0);
        const p = constrainSculptPoint(
          polygon,
          1,
          [150, -30],
          mode,
          90,
          rotation,
        );
        expect(
          mode === "horizontal"
            ? p[0] * Math.sin(rotation) + p[1] * Math.cos(rotation)
            : p[0] * Math.cos(rotation) - p[1] * Math.sin(rotation),
        ).toBeCloseTo(0);
      }
    }
  });
  it("applies horizontal alignment immediately and keeps it during a later point drag", () => {
    setup();
    drag(screen.getByTestId("sculpt-corner-1"), 200, 200, 0, -30);
    constraint("horizontal");
    expect(worldPoint(1)).toEqual([200, 200]);
    drag(screen.getByTestId("sculpt-corner-1"), 200, 200, 20, -40);
    expect(worldPoint(1)).toEqual([220, 200]);
  });
  it("keeps numeric angles exact across acute, obtuse and straight constraints", () => {
    for (const degrees of [15, 60, 120.5, 175, 180]) {
      for (const proposed of [
        [100, -20],
        [130, -60],
        [100, 0],
      ] as OutlinePoint[]) {
        const p = constrainSculptPoint(
          initial,
          1,
          proposed,
          "rightAngle",
          degrees,
        );
        const a = [initial[0][0] - p[0], initial[0][1] - p[1]];
        const b = [initial[2][0] - p[0], initial[2][1] - p[1]];
        const cosine =
          (a[0] * b[0] + a[1] * b[1]) / (Math.hypot(...a) * Math.hypot(...b));
        expect(
          (Math.acos(Math.max(-1, Math.min(1, cosine))) * 180) / Math.PI,
        ).toBeCloseTo(degrees);
      }
    }
  });
  it("applies edge parallelism and collinearity immediately without a drag", () => {
    setup();
    drag(screen.getByTestId("sculpt-corner-1"), 200, 200, 0, -30);
    constraint("parallel", true);
    let p = getRectangleOutline(h.elements[0])!;
    expect(p[0][1]).toBeCloseTo(p[1][1]);
    Keyboard.undo();
    expect(worldPoint(1)).toEqual([200, 170]);
    constraint("collinear", true);
    p = getRectangleOutline(h.elements[0])!;
    expect(p[0][1]).toBeCloseTo(p[1][1]);
    expect(p[1][1]).toBeCloseTo(p[2][1]);
    Keyboard.undo();
    expect(worldPoint(1)).toEqual([200, 170]);
  });
  it("moves collinear split segments as a single wall while preserving the breakpoint", () => {
    expect(getCollinearSculptEdges(initial, 0)).toEqual([0, 1]);
    const moved = offsetConstrainedSculptEdge(initial, 0, 40, "collinear");
    expect(moved).toHaveLength(5);
    expect(moved.slice(0, 3).map((p) => p[1])).toEqual([-40, -40, -40]);
    expect(isValidRectangleOutline(moved)).toBe(true);
    const stepped = offsetConstrainedSculptEdge(initial, 0, 40, "free");
    expect(stepped).toHaveLength(6);
    expect(isValidRectangleOutline(stepped)).toBe(true);
  });
  it("aligns dragged edges with parallel and perpendicular references", () => {
    const polygon: OutlinePoint[] = [
      [0, 0],
      [140, 20],
      [200, 110],
      [0, 100],
    ];
    for (const mode of ["parallel", "rightAngle"] as const) {
      const ref = getSculptReferenceEdge(polygon, 0, "edge", mode)!;
      const aligned = alignSculptEdge(polygon, 0, mode);
      const moved = offsetConstrainedSculptEdge(polygon, 0, 15, mode);
      expect(isValidRectangleOutline(aligned)).toBe(true);
      expect(isValidRectangleOutline(moved)).toBe(true);
      const a = [moved[1][0] - moved[0][0], moved[1][1] - moved[0][1]];
      const b = [
        moved[(ref + 1) % 4][0] - moved[ref][0],
        moved[(ref + 1) % 4][1] - moved[ref][1],
      ];
      expect(
        mode === "parallel"
          ? a[0] * b[1] - a[1] * b[0]
          : a[0] * b[0] + a[1] * b[1],
      ).toBeCloseTo(0);
    }
  });
  it("enforces point constraints through the hover toolbar and keyboard, with undo", () => {
    setup();
    constraint("collinear");
    expect(screen.getByTestId("sculpt-constraint-collinear")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByTestId("sculpt-constraint-guide")).toBeInTheDocument();
    drag(screen.getByTestId("sculpt-corner-1"), 200, 200, 30, -40);
    expect(worldPoint(1)).toEqual([230, 200]);
    Keyboard.keyPress("ArrowUp");
    expect(worldPoint(1)[1]).toBe(200);
    Keyboard.keyPress("ArrowRight");
    expect(worldPoint(1)[0]).toBe(231);
    Keyboard.undo();
    expect(worldPoint(1)[0]).toBe(230);
  });
  it("allows free repeated drags of inserted points after they become corners and after save/restore", () => {
    setup();
    drag(screen.getByTestId("sculpt-corner-1"), 200, 200, 0, -30);
    expect(worldPoint(1)).toEqual([200, 170]);
    drag(screen.getByTestId("sculpt-corner-1"), 200, 170, 20, -20);
    expect(worldPoint(1)).toEqual([220, 150]);
    const restored = restoreElements(
      JSON.parse(JSON.stringify(h.elements)),
      null,
    )[0];
    expect(getOutlinePointModes(restored)[1]).toBe("point");
    expect(getMeasurementValue(h.elements[0], "angle-1")).not.toBe(180);
  });
  it("applies a 90° point lock and a collinear edge lock from the toolbar", () => {
    setup();
    constraint("rightAngle");
    expect(getMeasurementValue(h.elements[0], "angle-1")).toBeCloseTo(90);
    drag(screen.getByTestId("sculpt-corner-1"), 200, 200, 0, -30);
    expect(getMeasurementValue(h.elements[0], "angle-1")).toBeCloseTo(90);
    Keyboard.undo();
    Keyboard.undo();
    constraint("collinear", true);
    drag(screen.getByTestId("sculpt-edge-0"), 125, 200, 0, -40);
    expect(getRectangleOutline(h.elements[0])).toHaveLength(5);
    expect([worldPoint(0)[1], worldPoint(1)[1], worldPoint(2)[1]]).toEqual([
      160, 160, 160,
    ]);
  });
  it("pins the faint hover panel on click-release and retains it after leaving", () => {
    vi.useFakeTimers();
    setup();
    const edge = screen.getByTestId("sculpt-edge-0");
    fireEvent.pointerMove(edge, { clientX: 125, clientY: 200 });
    expect(
      screen.getByRole("toolbar", { name: "Geometric constraints" }),
    ).not.toHaveClass("is-pinned");
    down(edge, 125, 200);
    expect(
      screen.queryByRole("toolbar", { name: "Geometric constraints" }),
    ).not.toBeInTheDocument();
    up(125, 200);
    const panel = screen.getByRole("toolbar", {
      name: "Geometric constraints",
    });
    expect(panel).toHaveClass("is-pinned");
    fireEvent.pointerLeave(panel);
    act(() => vi.advanceTimersByTime(500));
    expect(panel).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(
      screen.queryByRole("toolbar", { name: "Geometric constraints" }),
    ).not.toBeInTheDocument();
    vi.useRealTimers();
  });
  it("straightens a bent point immediately on click and supports undo", () => {
    setup();
    drag(screen.getByTestId("sculpt-corner-1"), 200, 200, 0, -30);
    constraint("collinear");
    expect(worldPoint(1)).toEqual([200, 200]);
    Keyboard.undo();
    expect(worldPoint(1)).toEqual([200, 170]);
  });
  it("applies numeric corner angles on Enter and retains the angle during movement", () => {
    setup();
    down(screen.getByTestId("sculpt-corner-1"), 200, 200);
    up(200, 200);
    const input = screen.getByRole("spinbutton", { name: "Angle" });
    fireEvent.change(input, { target: { value: "120.5" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(getMeasurementValue(h.elements[0], "angle-1")).toBeCloseTo(120.5);
    const p = worldPoint(1);
    drag(screen.getByTestId("sculpt-corner-1"), p[0], p[1], 20, -20);
    expect(getMeasurementValue(h.elements[0], "angle-1")).toBeCloseTo(120.5);
    Keyboard.keyPress("ArrowRight");
    expect(getMeasurementValue(h.elements[0], "angle-1")).toBeCloseTo(120.5);
    fireEvent.change(input, { target: { value: "999" } });
    fireEvent.blur(input);
    expect(getMeasurementValue(h.elements[0], "angle-1")).toBeCloseTo(120.5);
  });
  it("hides the cursor during a wall drag and restores it on release, cancel and Escape", () => {
    setup();
    const root = screen.getByTestId("sculpt-edge-0").closest(".excalidraw")!;
    down(screen.getByTestId("sculpt-edge-0"), 125, 200);
    move(125, 170);
    expect(root).toHaveClass("sculpt-edge-dragging");
    up(125, 170);
    expect(root).not.toHaveClass("sculpt-edge-dragging");
    Keyboard.undo();
    down(screen.getByTestId("sculpt-edge-0"), 125, 200);
    move(125, 170);
    fireEvent.pointerCancel(window, { pointerId: 8 });
    expect(root).not.toHaveClass("sculpt-edge-dragging");
    expect(worldPoint(0)[1]).toBe(200);
    down(screen.getByTestId("sculpt-edge-0"), 125, 200);
    move(125, 170);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(root).not.toHaveClass("sculpt-edge-dragging");
    expect(worldPoint(0)[1]).toBe(200);
  });
  it("opens the existing clear confirmation from the canvas and supports undo", () => {
    setup();
    const button = screen.getByTestId("canvas-clear-button");
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(
      screen.getByRole("dialog", { name: "Clear canvas" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(getNonDeletedElements(h.elements)).toHaveLength(1);
    fireEvent.click(button);
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(getNonDeletedElements(h.elements)).toHaveLength(0);
    expect(screen.getByTestId("canvas-clear-button")).toBeDisabled();
    Keyboard.undo();
    expect(getNonDeletedElements(h.elements)).toHaveLength(1);
  });
});
