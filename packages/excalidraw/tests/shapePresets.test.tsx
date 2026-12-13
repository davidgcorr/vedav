import React from "react";
import {
  CaptureUpdateAction,
  newElementWith,
  getCommonBounds,
  isLineElement,
} from "@excalidraw/element";

import { Excalidraw } from "../index";
import { compilePlotExpression } from "../components/ShapePresets/expression";
import {
  createShapePreset,
  defaultPresetSettings,
  insertShapePreset,
  saveShapePreset,
  getPresetData,
} from "../components/ShapePresets/data";

import { createWalls } from "../components/ShapePresets/walls";

import { act, fireEvent, render, screen, waitFor } from "./test-utils";
import { Keyboard } from "./helpers/ui";

const { h } = window;

describe("Maths and architecture presets", () => {
  beforeEach(async () => {
    await render(<Excalidraw handleKeyboardGlobally />);
    act(() =>
      h.app.syncActionResult({
        appState: { openPopup: null },
        captureUpdate: CaptureUpdateAction.NEVER,
      }),
    );
  });
  it("parses arithmetic, powers, implicit multiplication and mathematical functions", () => {
    expect(compilePlotExpression("y = 2x + sin(pi/2)")(3)).toBeCloseTo(7);
    expect(compilePlotExpression("-x^2 + 2^3^2")(3)).toBe(503);
    expect(
      compilePlotExpression("sqrt(abs(x)) + ln(e) + log(100)")(-4),
    ).toBeCloseTo(5);
    expect(compilePlotExpression("(x+1)(x-1)")(4)).toBe(15);
    expect(compilePlotExpression("1e-3 * x")(1000)).toBe(1);
    for (const expression of [
      "window.alert(1)",
      "constructor(x)",
      "x; fetch('x')",
      "sin(",
      "x +",
      "x)",
      "",
    ]) {
      expect(() => compilePlotExpression(expression)).toThrow();
    }
  });
  it("splits reciprocal plots at their asymptote and clips all points to the chosen range", () => {
    const { elements } = createShapePreset(h.app, {
      ...defaultPresetSettings,
      kind: "function",
      expression: "1/x",
      axes: false,
    });
    expect(elements).toHaveLength(2);
    for (const element of elements) {
      expect(element.type).toBe("line");
      if (element.type === "line") {
        const x = element.points.map((p) => p[0] + element.x);
        const y = element.points.map((p) => p[1] + element.y);
        expect(Math.max(...x) - Math.min(...x)).toBeLessThan(
          defaultPresetSettings.width / 2,
        );
        expect(Math.max(...y) - Math.min(...y)).toBeLessThanOrEqual(
          defaultPresetSettings.height,
        );
      }
    }
  });
  it("inserts editable rough axes as one undoable group", () => {
    act(() =>
      insertShapePreset(h.app, { ...defaultPresetSettings, roughness: 5 }),
    );
    expect(
      h.elements.filter((element) => element.type === "arrow"),
    ).toHaveLength(2);
    expect(
      h.elements.some(
        (element) => element.type === "text" && element.text === "x",
      ),
    ).toBe(true);
    expect(h.elements.every((element) => element.roughness === 5)).toBe(true);
    expect(new Set(h.elements.map((element) => element.groupIds[0])).size).toBe(
      1,
    );
    expect(Object.keys(h.state.selectedElementIds)).toHaveLength(
      h.elements.length,
    );
    Keyboard.undo();
    expect(h.elements.filter((element) => !element.isDeleted)).toHaveLength(0);
  });
  it("generates native walls, reversible door swings and window frames in either orientation", () => {
    const base = {
      ...defaultPresetSettings,
      width: 240,
      height: 20,
      roughness: 2,
    };
    const wall = createShapePreset(h.app, {
      ...base,
      kind: "wall",
      vertical: true,
    }).elements[0];
    expect(wall.type).toBe("rectangle");
    expect(wall.width).toBe(20);
    expect(wall.height).toBe(240);
    const door = createShapePreset(h.app, { ...base, kind: "door" }).elements;
    const flipped = createShapePreset(h.app, {
      ...base,
      kind: "door",
      flip: true,
    }).elements;
    expect(door).toHaveLength(4);
    expect(door[2].type === "line" && door[2].points[1][1]).toBe(-240);
    expect(flipped[2].type === "line" && flipped[2].points[1][1]).toBe(240);
    const windows = createShapePreset(h.app, {
      ...base,
      kind: "window",
    }).elements;
    expect(windows).toHaveLength(4);
    expect(
      [...door, ...windows].every(
        (element) => element.type === "line" && element.roughness === 2,
      ),
    ).toBe(true);
  });
  it("bounds tick generation for very narrow ranges at large coordinates", () => {
    const { elements } = createShapePreset(h.app, {
      ...defaultPresetSettings,
      xMin: 1e9 - 0.000001,
      xMax: 1e9,
    });
    expect(elements.length).toBeLessThan(150);
    expect(
      elements.every(
        (element) => Number.isFinite(element.x) && Number.isFinite(element.y),
      ),
    ).toBe(true);
  });
  it("keeps invalid expressions and ranges from changing the scene", () => {
    for (const patch of [
      { width: -1 },
      { xMax: -10 },
      { expression: "sqrt(-1)" },
      { expression: "x; alert(1)" },
    ]) {
      expect(() =>
        insertShapePreset(h.app, {
          ...defaultPresetSettings,
          kind: "function",
          ...patch,
        }),
      ).toThrow();
      expect(h.elements).toHaveLength(0);
    }
  });
  it("keeps menus as element pickers and edits plots reactively in the side panel", async () => {
    fireEvent.click(screen.getByTestId("toolbar-maths"));
    const picker = screen
      .getByRole("button", { name: "Function plot" })
      .closest(".shape-presets")!;
    expect(picker.querySelectorAll("input")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Function plot" }));
    const panel = screen.getByTestId("shape-preset-properties");
    expect(panel).toBeInTheDocument();
    expect(
      screen.queryByRole("spinbutton", { name: "Width" }),
    ).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "y = f(x)" }), {
      target: { value: "x^2" },
    });
    fireEvent.blur(screen.getByRole("textbox", { name: "y = f(x)" }));
    await waitFor(() =>
      expect(
        getPresetData(h.elements.find((e) => !e.isDeleted)!)?.settings
          .expression,
      ).toBe("x^2"),
    );
    fireEvent.change(screen.getByRole("spinbutton", { name: "X minimum" }), {
      target: { value: "-10" },
    });
    fireEvent.blur(screen.getByRole("spinbutton", { name: "X minimum" }));
    await waitFor(() =>
      expect(
        getPresetData(h.elements.find((e) => !e.isDeleted)!)?.settings.xMin,
      ).toBe(-10),
    );
    fireEvent.click(screen.getByRole("checkbox", { name: "Axis labels" }));
    await waitFor(() =>
      expect(
        h.elements.filter((e) => !e.isDeleted && e.type === "text"),
      ).toHaveLength(0),
    );
    fireEvent.click(screen.getByTestId("toolbar-architecture"));
    fireEvent.click(screen.getByRole("button", { name: "Window" }));
    expect(
      screen.getByRole("spinbutton", { name: "Thickness" }),
    ).toBeInTheDocument();
  });
  it("preserves moved plot geometry and colors when the limits change", () => {
    act(() =>
      insertShapePreset(h.app, { ...defaultPresetSettings, kind: "axes" }),
    );
    act(() =>
      h.app.api.updateScene({
        elements: h.elements.map((e) =>
          newElementWith(e, {
            x: e.x + 120,
            y: e.y + 70,
            strokeColor: "#e03131",
          }),
        ),
      }),
    );
    const before = h.elements.filter((e) => e.type === "arrow");
    const bounds = getCommonBounds(before);
    act(() =>
      saveShapePreset(
        h.app,
        { ...defaultPresetSettings, xMin: -10, xMax: 10 },
        before[0].groupIds[0],
      ),
    );
    expect(
      getCommonBounds(
        h.elements.filter((e) => !e.isDeleted && e.type === "arrow"),
      ),
    ).toEqual(bounds);
    expect(
      h.elements
        .filter((e) => !e.isDeleted)
        .every((e) => e.strokeColor === "#e03131"),
    ).toBe(true);
  });
  it("builds filled joined walls, including a closed house outline", () => {
    act(() =>
      h.app.setAppState({
        currentItemBackgroundColor: "#ced4da",
        currentItemFillStyle: "cross-hatch",
      }),
    );
    const { elements } = createWalls(
      h.app,
      [
        [0, 0],
        [200, 0],
        [200, 120],
        [0, 120],
      ],
      20,
      true,
    );
    expect(elements).toHaveLength(4);
    expect(
      elements.every(
        (e) =>
          isLineElement(e) &&
          e.polygon &&
          e.backgroundColor === "#ced4da" &&
          e.fillStyle === "cross-hatch",
      ),
    ).toBe(true);
    expect(elements[0].x).toBe(10);
    expect(elements[0].y).toBe(10);
    expect(elements[1].x).toBe(190);
    expect(elements[1].y).toBe(10);
  });
  it("draws multiple walls after selecting the tool once and closes at the start", () => {
    fireEvent.click(screen.getByTestId("toolbar-architecture"));
    fireEvent.click(screen.getByRole("button", { name: "Wall" }));
    expect(screen.getByTestId("wall-tool-properties")).toBeInTheDocument();
    const canvas = h.app.interactiveCanvas!;
    const click = (x: number, y: number) =>
      fireEvent.pointerDown(canvas, {
        button: 0,
        pointerId: 7,
        isPrimary: true,
        clientX: x,
        clientY: y,
      });
    click(400, 300);
    click(600, 300);
    click(600, 450);
    click(400, 450);
    expect(h.state.activeTool.customType).toBe("wall");
    expect(h.elements.filter((e) => !e.isDeleted)).toHaveLength(3);
    click(401, 301);
    expect(h.state.activeTool.type).toBe("selection");
    const walls = h.elements.filter((e) => !e.isDeleted);
    expect(walls).toHaveLength(4);
    expect(getPresetData(walls[0])?.closed).toBe(true);
    expect(screen.getByTestId("shape-preset-properties")).toBeInTheDocument();
  });
});
