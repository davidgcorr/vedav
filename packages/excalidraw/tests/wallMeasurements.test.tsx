import React from "react";
import { pointFrom } from "@excalidraw/math";
import {
  autoDimensionElement,
  CaptureUpdateAction,
  getMeasurementValue,
  getMeasurements,
  getNearestMeasurementSide,
  getWallGeometry,
  isMeasurableElement,
  newElementWith,
} from "@excalidraw/element";

import type { LocalPoint } from "@excalidraw/math";

import { Excalidraw } from "../index";
import { actionAutoDimension } from "../actions/actionAutoDimension";
import {
  addMeasurement,
  resizeFromMeasurement,
  updateMeasurementStyle,
} from "../components/Measurement/actions";
import { createWalls } from "../components/ShapePresets/walls";
import {
  getEditableWallRun,
  moveWallJoint,
} from "../components/ShapePresets/wallEditing";
import {
  saveShapePreset,
  getPresetData,
} from "../components/ShapePresets/data";

import { API } from "./helpers/api";
import { Keyboard } from "./helpers/ui";
import { act, fireEvent, render, screen } from "./test-utils";

const { h } = window;
const nodes = [
  [100, 200],
  [300, 200],
  [300, 320],
  [100, 320],
] as const;
const setup = (scale = 1) => {
  const { elements, groupId } = createWalls(h.app, nodes, 20, true);
  API.setElements(elements);
  API.setSelectedElements(elements);
  act(() =>
    h.app.syncActionResult({
      appState: {
        measurementScale: scale,
        openPopup: null,
        selectedGroupIds: { [groupId]: true },
      },
      captureUpdate: CaptureUpdateAction.NEVER,
    }),
  );
  return groupId;
};
const first = () =>
  h.app.scene
    .getNonDeletedElements()
    .find((e) => getPresetData(e)?.segmentIndex === 0)!;
const run = () => getEditableWallRun(h.app, first())!;
const down = (index: number) =>
  fireEvent.pointerDown(screen.getByTestId(`wall-joint-${index}`), {
    pointerId: 6,
    isPrimary: true,
    button: 0,
    clientX: nodes[index][0],
    clientY: nodes[index][1],
  });
const move = (x: number, y: number, altKey = false) =>
  fireEvent.pointerMove(window, {
    pointerId: 6,
    isPrimary: true,
    clientX: x,
    clientY: y,
    altKey,
  });
const up = (x: number, y: number) =>
  fireEvent.pointerUp(window, {
    pointerId: 6,
    isPrimary: true,
    clientX: x,
    clientY: y,
  });

describe("wall dimensions and joints", () => {
  beforeEach(async () => {
    await render(<Excalidraw handleKeyboardGlobally />);
  });
  it("measures wall centreline length and thickness rather than mitred polygon edges", () => {
    setup();
    expect(isMeasurableElement(first())).toBe(true);
    expect(getWallGeometry(first())?.length).toBe(200);
    expect(getMeasurementValue(first(), "length")).toBe(200);
    expect(getMeasurementValue(first(), "wall-thickness")).toBe(20);
    expect(getNearestMeasurementSide(first(), 200, 190)).toBe("length");
    expect(getNearestMeasurementSide(first(), 100, 200)).toBe("wall-thickness");
    expect(autoDimensionElement(first(), 1).sides).toEqual([
      "length",
      "wall-thickness",
    ]);
  });
  it("adds manual measurements and automatically dimensions every wall", () => {
    setup(0.5);
    act(() => addMeasurement(h.app, first(), 200, 190));
    expect(getMeasurements(first())?.sides).toEqual(["length"]);
    API.executeAction(actionAutoDimension);
    expect(
      h.app.scene
        .getNonDeletedElements()
        .every((e) => getMeasurements(e)?.sides.length === 2),
    ).toBe(true);
    expect(getMeasurementValue(first(), "length")).toBe(100);
  });
  it("resizes a measured side while retaining connected right angles, scale, paint and annotations", () => {
    setup(0.5);
    API.executeAction(actionAutoDimension);
    act(() =>
      updateMeasurementStyle(h.app, first().id, "length", {
        fontSize: 18,
        start: "arrow",
        offsetY: -10,
      }),
    );
    act(() => {
      expect(resizeFromMeasurement(h.app, first(), "length", 150)).toBe(true);
    });
    expect(run().points).toEqual([
      [100, 200],
      [400, 200],
      [400, 320],
      [100, 320],
    ]);
    expect(getMeasurementValue(first(), "length")).toBe(150);
    expect(getMeasurements(first())?.styles?.length?.fontSize).toBe(18);
    expect(getMeasurements(first())?.styles?.length?.start).toBe("arrow");
    expect(
      h.app.scene
        .getNonDeletedElements()
        .every((e) => getMeasurements(e)?.sides.length === 2),
    ).toBe(true);
    Keyboard.undo();
    expect(getMeasurementValue(first(), "length")).toBe(100);
  });
  it("edits measured wall thickness for the entire connected run", () => {
    setup();
    API.executeAction(actionAutoDimension);
    const points = run().points;
    act(() => {
      expect(resizeFromMeasurement(h.app, first(), "wall-thickness", 32)).toBe(
        true,
      );
    });
    expect(run().points).toEqual(points);
    expect(
      h.app.scene
        .getNonDeletedElements()
        .map((e) => getMeasurementValue(e, "wall-thickness")),
    ).toEqual([32, 32, 32, 32]);
    act(() => {
      expect(
        resizeFromMeasurement(h.app, first(), "wall-thickness", 1000),
      ).toBe(false);
    });
    expect(getMeasurementValue(first(), "wall-thickness")).toBe(32);
  });
  it("keeps measurements when changing wall thickness from the ordinary properties panel", () => {
    const groupId = setup();
    API.executeAction(actionAutoDimension);
    const settings = getPresetData(first())!.settings;
    act(() => saveShapePreset(h.app, { ...settings, height: 28 }, groupId));
    expect(getMeasurementValue(first(), "wall-thickness")).toBe(28);
    expect(getMeasurements(first())?.sides).toEqual([
      "length",
      "wall-thickness",
    ]);
  });
  it("moves shared joints, refreshes dimensions and undoes the whole drag in one step", () => {
    setup();
    API.executeAction(actionAutoDimension);
    down(1);
    move(350, 170);
    up(350, 170);
    expect(run().points).toEqual([
      [100, 170],
      [350, 170],
      [350, 320],
      [100, 320],
    ]);
    expect(getMeasurementValue(first(), "length")).toBe(250);
    expect(getMeasurements(first())?.sides.length).toBe(2);
    Keyboard.undo();
    expect(run().points).toEqual(nodes);
  });
  it("supports free joint movement and cancels previews on Escape", () => {
    setup();
    down(1);
    move(350, 170, true);
    expect(run().points).toEqual([
      [100, 200],
      [350, 170],
      [300, 320],
      [100, 320],
    ]);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(run().points).toEqual(nodes);
    up(350, 170);
    expect(moveWallJoint(nodes, 1, [350, 170], true, true)[0]).toEqual(
      nodes[0],
    );
  });
  it("keeps repeated intersection nodes joined when moving a T junction", () => {
    const intersection = [
      [0, 0],
      [100, 0],
      [100, 100],
      [100, 0],
      [200, 0],
    ] as const;
    for (const free of [false, true]) {
      const points = moveWallJoint(intersection, 3, [120, -20], false, free);
      expect(points[1]).toEqual(points[3]);
      expect(points[3]).toEqual([120, -20]);
    }
  });
  it("keeps segment identity after reordering and supports older wall files", () => {
    setup();
    const id = first().id;
    act(() =>
      h.app.api.updateScene({
        elements: [...h.elements].reverse().map((e) => {
          const data = getPresetData(e)!;
          const { segmentIndex: _index, ...legacy } = data;
          return newElementWith(e, {
            customData: { ...e.customData, vedavPreset: legacy },
          });
        }),
      }),
    );
    const target = h.app.scene.getNonDeletedElement(id)!;
    act(() => addMeasurement(h.app, target, 200, 190));
    act(() => {
      expect(
        resizeFromMeasurement(
          h.app,
          h.app.scene.getNonDeletedElement(id)!,
          "length",
          260,
        ),
      ).toBe(true);
    });
    const current = h.app.scene.getNonDeletedElement(id)!;
    expect(getMeasurementValue(current, "length")).toBeCloseTo(260);
    expect(getEditableWallRun(h.app, current)!.points).toEqual([
      [100, 200],
      [360, 200],
      [360, 320],
      [100, 320],
    ]);
  });
  it("keeps fake measurements independent of geometry", () => {
    setup();
    API.executeAction(actionAutoDimension);
    const points = run().points;
    act(() =>
      updateMeasurementStyle(h.app, first().id, "length", { sketch: true }),
    );
    act(() => {
      expect(resizeFromMeasurement(h.app, first(), "length", 999)).toBe(true);
    });
    expect(run().points).toEqual(points);
    expect(getMeasurements(first())?.styles?.length?.sketchValue).toBe(
      "999 mm",
    );
  });
  it("resizes moved and rotated walls using their real geometry", () => {
    setup();
    const theta = Math.PI / 6;
    const transform = (x: number, y: number) => [
      120 + x * Math.cos(theta) - y * Math.sin(theta),
      80 + x * Math.sin(theta) + y * Math.cos(theta),
    ];
    act(() =>
      h.app.api.updateScene({
        elements: h.elements.map((e) => {
          if (e.type !== "line") {
            return e;
          }
          const points = e.points.map((p) => transform(e.x + p[0], e.y + p[1]));
          const [x, y] = points[0];
          return newElementWith(e, {
            x,
            y,
            points: points.map((p) =>
              pointFrom<LocalPoint>(p[0] - x, p[1] - y),
            ),
            width:
              Math.max(...points.map((p) => p[0])) -
              Math.min(...points.map((p) => p[0])),
            height:
              Math.max(...points.map((p) => p[1])) -
              Math.min(...points.map((p) => p[1])),
          });
        }),
      }),
    );
    API.executeAction(actionAutoDimension);
    const anchor = run().points[0];
    act(() => {
      expect(resizeFromMeasurement(h.app, first(), "length", 260)).toBe(true);
    });
    expect(getMeasurementValue(first(), "length")).toBeCloseTo(260);
    expect(run().points[0][0]).toBeCloseTo(anchor[0]);
    expect(run().points[0][1]).toBeCloseTo(anchor[1]);
  });
});
