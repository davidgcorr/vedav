import { pointFrom } from "@excalidraw/math";

import React from "react";
import {
  autoDimensionElement,
  CaptureUpdateAction,
  getMeasurementGeometry,
  getMeasurementLabel,
  getMeasurements,
  getMeasurementValue,
  getNonDeletedElements,
  getOutlineCornerRadii,
  newElementWith,
  getEditableRectanglePoints,
} from "@excalidraw/element";

import type { LocalPoint } from "@excalidraw/math";
import type { NonDeletedExcalidrawElement } from "@excalidraw/element/types";

import { Excalidraw } from "../index";
import {
  actionAutoDimension,
  actionClearDimensions,
} from "../actions/actionAutoDimension";
import {
  resizeFromMeasurement,
  updateMeasurementStyle,
  removeMeasurement,
} from "../components/Measurement/actions";
import { updateRectangleOutline } from "../components/RectangleOutline/actions";
import { restoreElements } from "../data/restore";
import { exportScene } from "../scene/export";

import { API } from "./helpers/api";
import { Keyboard, Pointer } from "./helpers/ui";
import { act, fireEvent, render, screen, GlobalTestState } from "./test-utils";

const { h } = window;
const rectangle = () =>
  API.createElement({
    type: "rectangle",
    x: 200,
    y: 200,
    width: 200,
    height: 100,
    roundness: null,
  });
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
const setup = (elements: NonDeletedExcalidrawElement[] = [rectangle()]) => {
  API.setElements(elements);
  API.setSelectedElements(elements);
  act(() =>
    h.app.syncActionResult({
      appState: { openPopup: null },
      captureUpdate: CaptureUpdateAction.NEVER,
    }),
  );
};
const auto = () => fireEvent.click(screen.getByTestId("auto-dimension"));
const active = () => h.app.scene.getNonDeletedElements()[0];
const withAuto = (element: NonDeletedExcalidrawElement, scale = 1) =>
  newElementWith(element, {
    customData: {
      ...element.customData,
      vedavMeasurements: autoDimensionElement(element, scale),
    },
  });

describe("automatic dimensions", () => {
  beforeEach(async () => {
    await render(<Excalidraw handleKeyboardGlobally />);
  });
  it("activates Sculpt with S and shows its shortcut in the toolbar", () => {
    const button = screen.getByTestId("toolbar-sculpt");
    expect(button).toHaveAttribute("aria-keyshortcuts", "S");
    Keyboard.keyPress("s", GlobalTestState.interactiveCanvas);
    expect(h.state.activeTool.type).toBe("sculpt");
    expect(button).toHaveAttribute("aria-pressed", "true");
  });
  it("groups three icon actions under Dimensions and activates manual measurement", () => {
    setup();
    const group = screen.getByTestId("dimensions-actions");
    expect(group.querySelector("legend")).toHaveTextContent("Dimensions");
    expect(group.querySelectorAll("button")).toHaveLength(3);
    const clear = screen.getByRole("button", { name: "Remove dimensions" });
    expect(clear).toBeDisabled();
    auto();
    expect(clear).toBeEnabled();
    fireEvent.click(clear);
    expect(getMeasurements(active())?.sides).toEqual([]);
    fireEvent.click(screen.getByTestId("add-dimension"));
    expect(h.state.activeTool).toMatchObject({
      type: "custom",
      customType: "measurement",
    });
    const mouse = new Pointer("mouse");
    mouse.clickAt(300, 200);
    expect(getMeasurements(active())?.sides).toEqual(["top"]);
  });
  it("adds all rectangle dimensions using the drawing scale, with undo, repeat and clear", () => {
    setup();
    act(() => h.setState({ measurementScale: 2 }));
    auto();
    expect(getMeasurements(active())?.sides).toHaveLength(8);
    expect(getMeasurementLabel(active(), "top")).toBe("400 mm");
    expect(getMeasurementLabel(active(), "angle-0")).toBe("90°");
    const original = getMeasurements(active());
    auto();
    expect(getMeasurements(active())).toEqual(original);
    expect(active().width).toBe(200);
    fireEvent.click(screen.getByRole("button", { name: "Remove dimensions" }));
    expect(getMeasurements(active())?.sides).toEqual([]);
    Keyboard.undo();
    expect(getMeasurements(active())?.sides).toHaveLength(8);
    Keyboard.undo();
    expect(getMeasurements(active())).toBeNull();
  });
  it("preserves custom dimension styling and manual annotations when run again", () => {
    setup();
    auto();
    act(() =>
      updateMeasurementStyle(h.app, active().id, "top", {
        offsetX: 17,
        offsetY: -30,
        fontSize: 18,
        start: "dot",
        sketch: true,
        sketchValue: "Sketch",
      }),
    );
    const style = getMeasurements(active())?.styles?.top;
    auto();
    expect(getMeasurements(active())?.styles?.top).toEqual(style);
    expect(getMeasurementLabel(active(), "top")).toBe("Sketch");
  });
  it("measures real Sculpt edges and concave angles and updates when topology changes", () => {
    const shape = sculpt();
    setup([shape]);
    act(() =>
      updateRectangleOutline(h.app, active(), [
        [0, 0],
        [100, 0],
        [100, 40],
        [200, 40],
        [200, 100],
        [0, 100],
      ]),
    );
    auto();
    expect(getMeasurementLabel(active(), "angle-2")).toBe("270°");
    expect(getMeasurementLabel(active(), "edge-1")).toBe("40 mm");
    expect(
      getMeasurements(active())?.sides.filter((s) => s.startsWith("edge-")),
    ).toHaveLength(6);
    act(() => {
      const points = getEditableRectanglePoints(active());
      points.splice(1, 0, [50, 0]);
      updateRectangleOutline(h.app, active(), points);
    });
    expect(
      getMeasurements(active())?.sides.filter((s) => s.startsWith("edge-")),
    ).toHaveLength(7);
    expect(getMeasurements(active())?.sides).not.toContain("angle-1");
    expect(getMeasurementValue(active(), "edge-0")).toBe(50);
  });
  it("supports corners beyond index nine and keeps every generated coordinate finite", () => {
    const outline = [
      [0.33, 0],
      [0.67, 0],
      [0.67, 0.33],
      [1, 0.33],
      [1, 0.67],
      [0.67, 0.67],
      [0.67, 1],
      [0.33, 1],
      [0.33, 0.67],
      [0, 0.67],
      [0, 0.33],
      [0.33, 0.33],
    ];
    const shape = newElementWith(sculpt(), {
      customData: {
        vedavRectangleOutline: {
          version: 1,
          kind: "sculpt",
          points: outline,
          cornerRadii: outline.map((_, i) => (i === 10 ? 0.05 : 0)),
        },
      },
    });
    const measured = withAuto(shape);
    expect(getMeasurements(measured)?.sides).toContain("corner-radius-10");
    expect(getMeasurementLabel(measured, "corner-radius-10")).toBe("R 5 mm");
    expect(getMeasurements(measured)?.sides).toContain("edge-11");
    for (const side of getMeasurements(measured)!.sides) {
      const geometry = getMeasurementGeometry(measured, side);
      expect(
        [...geometry.lines.flat(2), ...geometry.label, geometry.length].every(
          Number.isFinite,
        ),
      ).toBe(true);
    }
  });
  it("edits linked Sculpt edge lengths, corner radii and angles", () => {
    setup([sculpt()]);
    auto();
    act(() =>
      expect(resizeFromMeasurement(h.app, active(), "edge-0", 250)).toBe(true),
    );
    expect(getMeasurementValue(active(), "edge-0")).toBeCloseTo(250);
    Keyboard.undo();
    act(() =>
      expect(resizeFromMeasurement(h.app, active(), "angle-0", 60)).toBe(true),
    );
    expect(getMeasurementValue(active(), "angle-0")).toBeCloseTo(60);
    Keyboard.undo();
    act(() => {
      const radii = [20, 0, 0, 0];
      updateRectangleOutline(
        h.app,
        active(),
        getEditableRectanglePoints(active()),
        true,
        active(),
        radii,
      );
    });
    expect(getMeasurements(active())?.sides).toContain("corner-radius-0");
    act(() =>
      expect(
        resizeFromMeasurement(h.app, active(), "corner-radius-0", 30),
      ).toBe(true),
    );
    expect(getOutlineCornerRadii(active())[0]).toBe(30);
    expect(getMeasurementValue(active(), "corner-radius-0")).toBe(30);
  });
  it("measures both ellipse radii and real triangle sides, and respects linked values", () => {
    const ellipse = withAuto(
      API.createElement({ type: "ellipse", width: 200, height: 100 }),
    );
    setup([ellipse]);
    expect(getMeasurementLabel(active(), "radius-x")).toBe("R 100 mm");
    expect(getMeasurementLabel(active(), "radius-y")).toBe("R 50 mm");
    act(() => resizeFromMeasurement(h.app, active(), "radius-y", 75));
    expect(active().height).toBe(150);
    expect(active().width).toBe(200);
    const triangle = API.createElement({
      type: "line",
      polygon: true,
      points: [
        pointFrom<LocalPoint>(0, 0),
        pointFrom<LocalPoint>(100, 0),
        pointFrom<LocalPoint>(0, 100),
        pointFrom<LocalPoint>(0, 0),
      ],
      width: 100,
      height: 100,
    });
    const measured = withAuto(triangle);
    expect(getMeasurements(measured)?.sides).toHaveLength(6);
    expect(getMeasurementValue(measured, "edge-1")).toBeCloseTo(
      Math.sqrt(20000),
    );
  });
  it("supports multiple selected elements and skips locked or unsupported elements", () => {
    const rect = rectangle();
    const locked = newElementWith(rectangle(), { locked: true });
    const text = API.createElement({ type: "text", text: "Label" });
    API.setElements([rect, locked, text]);
    API.setSelectedElements([rect, locked, text]);
    act(() =>
      h.app.syncActionResult({
        appState: { openPopup: null },
        captureUpdate: CaptureUpdateAction.NEVER,
      }),
    );
    API.executeAction(actionAutoDimension);
    expect(getMeasurements(h.elements[0])?.sides).toHaveLength(8);
    expect(getMeasurements(h.elements[1])).toBeNull();
    expect(getMeasurements(h.elements[2])).toBeNull();
    API.executeAction(actionClearDimensions);
    expect(getMeasurements(h.elements[0])?.sides).toHaveLength(0);
  });
  it("persists auto dimensions and exports all labels to SVG; individual labels remain removable", async () => {
    setup([sculpt()]);
    auto();
    const restored = restoreElements(
      JSON.parse(JSON.stringify(h.elements)),
      null,
    );
    expect(getMeasurements(restored[0])?.auto).toBe(true);
    const svg = await exportScene({
      type: "svg",
      data: {
        elements: getNonDeletedElements(restored),
        appState: h.state,
        files: {},
      },
    });
    expect(svg.textContent).toContain("200 mm");
    expect(svg.textContent).toContain("90°");
    const first = getMeasurements(active())!.sides[0];
    act(() => removeMeasurement(h.app, active().id, first));
    expect(getMeasurements(active())?.sides).not.toContain(first);
    expect(getMeasurements(active())?.auto).not.toBe(true);
  });
});
