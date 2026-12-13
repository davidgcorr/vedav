import React from "react";
import { within } from "@testing-library/react";
import { pointFrom } from "@excalidraw/math";

import {
  CaptureUpdateAction,
  getMeasurementDragDelta,
  getMeasurementGeometry,
  getMeasurementStyle,
  getMeasurementValue,
  newElementWith,
  ShapeCache,
} from "@excalidraw/element";

import type {
  ExcalidrawRectangleElement,
  NonDeleted,
} from "@excalidraw/element/types";

import type { LocalPoint, Radians } from "@excalidraw/math";

import { sampleTable, validateTable } from "../components/DataTable/data";

import { Excalidraw } from "../index";
import { restoreElements } from "../data/restore";
import { DataElementRoughnessControls } from "../components/DataElementStyleControls";

import { API } from "./helpers/api";
import { Keyboard } from "./helpers/ui";
import { act, fireEvent, render, screen } from "./test-utils";

const { h } = window;
const observe = () =>
  act(() =>
    h.app.syncActionResult({
      appState: { openPopup: null },
      captureUpdate: CaptureUpdateAction.NEVER,
    }),
  );
const drag = (target: Element, x: number, y: number) => {
  fireEvent.pointerDown(target, {
    pointerId: 5,
    isPrimary: true,
    button: 0,
    clientX: 500,
    clientY: 500,
  });
  fireEvent.pointerMove(window, {
    pointerId: 5,
    isPrimary: true,
    clientX: 500 + x,
    clientY: 500 + y,
  });
  fireEvent.pointerUp(window, {
    pointerId: 5,
    isPrimary: true,
    clientX: 500 + x,
    clientY: 500 + y,
  });
};

describe("dimension movement and style controls", () => {
  it("keeps vertical dimension drags horizontal, with undo and keyboard constraints", async () => {
    await render(<Excalidraw handleKeyboardGlobally />);
    const rect = newElementWith(
      API.createElement({
        type: "rectangle",
        x: 100,
        y: 100,
        width: 200,
        height: 100,
      }),
      { customData: { vedavMeasurements: { mmPerUnit: 1, sides: ["right"] } } },
    );
    API.setElements([rect]);
    observe();
    drag(
      screen.getByRole("button", { name: "Edit dimension: 100 mm" }),
      60,
      70,
    );
    expect(getMeasurementStyle(h.elements[0], "right")).toMatchObject({
      offsetX: 60,
      offsetY: 0,
    });
    expect(h.elements[0].x).toBe(100);
    expect(h.elements[0].height).toBe(100);
    Keyboard.keyPress("ArrowDown");
    expect(getMeasurementStyle(h.elements[0], "right").offsetY).toBe(0);
    Keyboard.keyPress("ArrowRight");
    expect(getMeasurementStyle(h.elements[0], "right").offsetX).toBe(61);
    Keyboard.undo();
    Keyboard.undo();
    expect(getMeasurementStyle(h.elements[0], "right").offsetX).toBe(0);
  });
  it("uses the true measurement normal for rotated and diagonal lines", () => {
    const rotated = API.createElement({
      type: "rectangle",
      width: 200,
      height: 100,
      angle: (Math.PI / 2) as Radians,
    });
    const delta = getMeasurementDragDelta(rotated, "top", 60, 70);
    expect(delta[0]).toBeCloseTo(0);
    expect(delta[1]).toBeCloseTo(-60);
    const line = API.createElement({
      type: "line",
      points: [pointFrom<LocalPoint>(0, 0), pointFrom<LocalPoint>(100, 100)],
      width: 100,
      height: 100,
    });
    const along = getMeasurementDragDelta(line, "length", 40, 40);
    expect(Math.hypot(...along)).toBeCloseTo(0);
    const normal = getMeasurementDragDelta(line, "length", -20, 20);
    expect(normal[0]).toBeCloseTo(-20);
    expect(normal[1]).toBeCloseTo(20);
  });
  it("keeps a radius arrow on the curve while its label is dragged freely", async () => {
    await render(<Excalidraw handleKeyboardGlobally />);
    const ellipse = newElementWith(
      API.createElement({
        type: "ellipse",
        x: 100,
        y: 100,
        width: 200,
        height: 100,
      }),
      {
        customData: {
          vedavMeasurements: {
            mmPerUnit: 1,
            sides: ["radius"],
            styles: { radius: { radiusAngle: 0 } },
          },
        },
      },
    );
    API.setElements([ellipse]);
    observe();
    const before = getMeasurementGeometry(h.elements[0], "radius");
    drag(
      screen.getByRole("button", { name: "Edit dimension: R 100 mm" }),
      70,
      -35,
    );
    const after = getMeasurementGeometry(h.elements[0], "radius");
    expect(after.lines[0]).toEqual(before.lines[0]);
    expect(after.lines[1][0]).toEqual([300, 150]);
    expect(after.label[0] - before.label[0]).toBe(70);
    expect(after.label[1] - before.label[1]).toBe(-35);
    expect(getMeasurementStyle(h.elements[0], "radius").end).toBe("none");
    expect(getMeasurementValue(h.elements[0], "radius")).toBe(100);
    Keyboard.undo();
    expect(getMeasurementGeometry(h.elements[0], "radius").label).toEqual(
      before.label,
    );
  });
  it("keeps corner radius leaders anchored, including Sculpt corners", () => {
    const shape = newElementWith(
      API.createElement({ type: "rectangle", width: 200, height: 100 }),
      {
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
            cornerRadii: [0.2, 0, 0, 0],
          },
          vedavMeasurements: { mmPerUnit: 1, sides: ["corner-radius-0"] },
        },
      },
    );
    const before = getMeasurementGeometry(shape, "corner-radius-0");
    const moved = newElementWith(shape, {
      customData: {
        ...shape.customData,
        vedavMeasurements: {
          mmPerUnit: 1,
          sides: ["corner-radius-0"],
          styles: { "corner-radius-0": { offsetX: -100, offsetY: 20 } },
        },
      },
    });
    const after = getMeasurementGeometry(moved, "corner-radius-0");
    expect(after.lines[1][0]).toEqual(before.lines[1][0]);
    expect(after.label[0] - before.label[0]).toBe(-100);
    expect(after.label[1] - before.label[1]).toBe(20);
  });
  it("centres marker count at five and size at 1×, with fine small-size control and persistence", async () => {
    await render(<Excalidraw handleKeyboardGlobally />);
    const arrow = API.createElement({ type: "arrow" });
    API.setElements([arrow]);
    API.setSelectedElements([arrow]);
    const types = screen.getByTestId("selection-animation-type");
    expect(types.querySelector("select")).toBeNull();
    expect(within(types).getAllByRole("radio")).toHaveLength(5);
    fireEvent.click(
      within(types).getByRole("radio", { name: "Flowing arrows" }),
    );
    const amount = screen.getByTestId("selection-animation-amount");
    const size = screen.getByTestId("selection-animation-size");
    expect(amount).toHaveValue("50");
    expect(size).toHaveValue("50");
    fireEvent.pointerUp(amount);
    fireEvent.change(size, { target: { value: "25" } });
    expect(
      h.elements[0].type === "arrow" && h.elements[0].animation?.amount,
    ).toBe(5);
    expect(
      h.elements[0].type === "arrow" && h.elements[0].animation?.size,
    ).toBe(0.55);
    fireEvent.keyDown(size, { key: "ArrowRight" });
    expect(
      h.elements[0].type === "arrow" && h.elements[0].animation?.size,
    ).toBe(0.56);
    fireEvent.change(size, { target: { value: "0" } });
    const restored = restoreElements(
      JSON.parse(JSON.stringify(h.elements)),
      null,
    )[0];
    expect(restored.type === "arrow" && restored.animation?.size).toBe(0.1);
    expect(
      within(screen.getByTestId("selection-animation-marker")).getAllByRole(
        "radio",
      ),
    ).toHaveLength(8);
  });
  it("adds a substantially rougher fourth preset to normal shapes, with undo", async () => {
    await render(<Excalidraw handleKeyboardGlobally />);
    const rect = API.createElement({
      type: "rectangle",
      width: 200,
      height: 100,
    }) as NonDeleted<ExcalidrawRectangleElement>;
    API.setElements([rect]);
    API.setSelectedElements([rect]);
    observe();
    const artist = screen.getByRole("radio", { name: "Cartoonist" });
    const extra = screen.getByRole("radio", { name: "Extra rough" });
    expect(
      artist.closest("fieldset")?.querySelectorAll('input[type="radio"]'),
    ).toHaveLength(4);
    fireEvent.click(extra);
    expect(h.elements[0].roughness).toBe(5);
    const rough = ShapeCache.generateElementShape(
      h.elements[0] as typeof rect,
      null,
    );
    expect(rough).not.toEqual(
      ShapeCache.generateElementShape(
        newElementWith(rect, { roughness: 2, seed: h.elements[0].seed }),
        null,
      ),
    );
    expect(
      restoreElements(JSON.parse(JSON.stringify(h.elements)), null)[0]
        .roughness,
    ).toBe(5);
    Keyboard.undo();
    expect(h.elements[0].roughness).toBe(
      rect.roughness === 5 ? 1 : rect.roughness,
    );
  });
  it("adds the same fourth preset to data element controls", async () => {
    const changed = vi.fn();
    await render(
      <>
        <Excalidraw />
        <DataElementRoughnessControls value={1} onChange={changed} />
      </>,
    );
    const controls = screen.getByTestId("data-element-roughness");
    expect(within(controls).getAllByRole("radio")).toHaveLength(4);
    fireEvent.click(
      within(controls).getByRole("radio", { name: "Extra rough" }),
    );
    expect(changed).toHaveBeenCalledWith(5);
    expect(validateTable({ ...sampleTable(), roughness: 5 }).roughness).toBe(5);
  });
});
