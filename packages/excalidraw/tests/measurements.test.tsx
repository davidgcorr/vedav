import React from "react";
import {
  getMeasurementGeometry,
  getMeasurementLabel,
  getMeasurements,
  getNonDeletedElements,
  newElementWith,
  getNearestMeasurementSide,
} from "@excalidraw/element";
import { pointFrom } from "@excalidraw/math";

import type { Radians, LocalPoint } from "@excalidraw/math";

import { Excalidraw } from "../index";
import { exportScene } from "../scene/export";
import { restoreElements } from "../data/restore";
import {
  addMeasurement,
  resizeFromMeasurement,
} from "../components/Measurement/actions";

import { API } from "./helpers/api";
import { Pointer, Keyboard } from "./helpers/ui";
import { act, fireEvent, render, screen } from "./test-utils";

const { h } = window;
const mouse = new Pointer("mouse");
const rectangle = () =>
  API.createElement({
    type: "rectangle",
    x: 100,
    y: 100,
    width: 200,
    height: 100,
  });

describe("side measurements", () => {
  beforeEach(async () => {
    await render(<Excalidraw handleKeyboardGlobally />);
  });

  it("adds a side dimension with a click and resizes only that axis on edit, with undo", () => {
    const rect = rectangle();
    API.setElements([rect]);
    act(() =>
      h.app.setActiveTool({ type: "custom", customType: "measurement" }),
    );
    mouse.clickAt(180, 100);
    expect(getMeasurements(h.elements[0])?.sides).toEqual(["top"]);
    fireEvent.click(
      screen.getByRole("button", { name: "Edit dimension: 200 mm" }),
    );
    const input = screen.getByRole("textbox", {
      name: "Dimension in millimetres",
    });
    fireEvent.change(input, { target: { value: "350.5" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(h.elements[0].width).toBeCloseTo(350.5);
    expect(h.elements[0].height).toBe(100);
    expect(getMeasurementLabel(h.elements[0], "top")).toBe("350.5 mm");
    Keyboard.undo();
    expect(h.elements[0].width).toBe(200);
  });

  it("calibrates all measurements without resizing and applies that scale to edits", () => {
    const rect = rectangle();
    API.setElements([rect]);
    act(() => {
      h.app.setActiveTool({ type: "custom", customType: "measurement" });
      addMeasurement(h.app, rect, 180, 100);
      h.setState({ openDialog: null });
    });
    const scale = screen.getByRole("textbox", { name: "Drawing scale" });
    fireEvent.change(scale, { target: { value: "2.5" } });
    fireEvent.blur(scale);
    expect(h.state.measurementScale).toBe(2.5);
    expect(h.elements[0].width).toBe(200);
    expect(getMeasurementLabel(h.elements[0], "top")).toBe("500 mm");
    act(() =>
      resizeFromMeasurement(
        h.app,
        h.app.scene.getNonDeletedElements()[0],
        "top",
        750,
      ),
    );
    expect(h.elements[0].width).toBe(300);
  });

  it("rejects invalid numbers and cancels without changing the shape", () => {
    const rect = rectangle();
    API.setElements([rect]);
    act(() => {
      h.app.setActiveTool({ type: "custom", customType: "measurement" });
      addMeasurement(h.app, rect, 180, 100);
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Edit dimension: 200 mm" }),
    );
    const input = screen.getByRole("textbox", {
      name: "Dimension in millimetres",
    });
    fireEvent.change(input, { target: { value: "-5" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(h.elements[0].width).toBe(200);
    fireEvent.keyDown(input, { key: "Escape" });
    expect(
      screen.queryByRole("textbox", { name: "Dimension in millimetres" }),
    ).toBeNull();
    expect(h.elements[0].width).toBe(200);
  });

  it("identifies local sides on rotated shapes and uses actual line length", () => {
    const rect = API.createElement({
      type: "rectangle",
      x: 100,
      y: 100,
      width: 200,
      height: 100,
      angle: (Math.PI / 2) as Radians,
    });
    expect(getNearestMeasurementSide(rect, 250, 150)).toBe("top");
    expect(getMeasurementGeometry(rect, "top").length).toBe(200);
    let line = API.createElement({
      type: "line",
      x: 0,
      y: 0,
      width: 30,
      height: 40,
      points: [pointFrom<LocalPoint>(0, 0), pointFrom<LocalPoint>(30, 40)],
    });
    line = newElementWith(line, {
      customData: { vedavMeasurements: { mmPerUnit: 2, sides: ["length"] } },
    });
    expect(getMeasurementLabel(line, "length")).toBe("100 mm");
    API.setElements([line]);
    act(() =>
      resizeFromMeasurement(
        h.app,
        h.app.scene.getNonDeletedElements()[0],
        "length",
        200,
      ),
    );
    expect(h.elements[0].width).toBeCloseTo(60);
    expect(h.elements[0].height).toBeCloseTo(80);
  });

  it("keeps bound labels and arrows attached when a measured shape is resized", () => {
    const [shape, text] = API.createTextContainer({ label: { text: "Label" } });
    const arrow = API.createElement({
      type: "arrow",
      x: 600,
      y: 150,
      width: 300,
      height: 0,
      points: [pointFrom<LocalPoint>(0, 0), pointFrom<LocalPoint>(-300, 0)],
      endBinding: { elementId: shape.id, fixedPoint: [1, 0.5], mode: "orbit" },
    });
    const rect = newElementWith(shape, {
      x: 100,
      y: 100,
      width: 200,
      height: 100,
      boundElements: [
        { id: text.id, type: "text" },
        { id: arrow.id, type: "arrow" },
      ],
      customData: { vedavMeasurements: { mmPerUnit: 1, sides: ["top"] } },
    });
    API.setElements([rect, text, arrow]);
    act(() =>
      resizeFromMeasurement(
        h.app,
        h.app.scene.getNonDeletedElements()[0],
        "top",
        400,
      ),
    );
    const label = h.app.scene.getNonDeletedElement(text.id)!;
    const resizedArrow = h.app.scene.getNonDeletedElement(arrow.id)!;
    expect(label.type === "text" && label.containerId).toBe(rect.id);
    expect(label.x).toBeGreaterThan(rect.x);
    expect(
      resizedArrow.type === "arrow" && resizedArrow.endBinding?.elementId,
    ).toBe(rect.id);
    if (resizedArrow.type === "arrow") {
      expect(resizedArrow.x + resizedArrow.points[1][0]).toBeGreaterThan(300);
    }
  });

  it("cancels scale edits and removes a dimension without deleting its shape", () => {
    const rect = rectangle();
    API.setElements([rect]);
    act(() => {
      h.app.setActiveTool({ type: "custom", customType: "measurement" });
      addMeasurement(h.app, rect, 180, 100);
      h.setState({ openDialog: null });
    });
    const scale = screen.getByRole("textbox", { name: "Drawing scale" });
    fireEvent.focus(scale);
    fireEvent.change(scale, { target: { value: "20" } });
    fireEvent.keyDown(scale, { key: "Escape" });
    fireEvent.blur(scale);
    expect(h.state.measurementScale).toBe(1);
    fireEvent.click(
      screen.getByRole("button", { name: "Edit dimension: 200 mm" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove dimension" }));
    expect(h.elements[0].isDeleted).toBe(false);
    expect(getMeasurements(h.elements[0])?.sides).toEqual([]);
    expect(h.elements[0].width).toBe(200);
  });

  it("keeps dimensions in restored drawings and includes them within SVG export bounds", async () => {
    let rect = API.createElement({
      type: "rectangle",
      x: 100,
      y: 100,
      width: 200,
      height: 100,
    });
    rect = newElementWith(rect, {
      customData: {
        vedavMeasurements: { mmPerUnit: 2, sides: ["top", "right"] },
      },
    });
    const restored = restoreElements(JSON.parse(JSON.stringify([rect])), null);
    expect(getMeasurements(restored[0])?.sides).toEqual(["top", "right"]);
    const svg = await exportScene({
      type: "svg",
      data: {
        elements: getNonDeletedElements(restored),
        appState: h.state,
        files: {},
      },
    });
    expect(svg.querySelectorAll("[data-measurement-for]")).toHaveLength(1);
    expect(svg.textContent).toContain("400 mm");
    expect(Number(svg.getAttribute("width"))).toBeGreaterThan(240);
    expect(Number(svg.getAttribute("height"))).toBeGreaterThan(130);
  });
});
