import React from "react";

import { isLineElement } from "@excalidraw/element/typeChecks";
import { newElementWith, ShapeCache } from "@excalidraw/element";

import { Excalidraw } from "../index";
import { createRedoAction, createUndoAction } from "../actions/actionHistory";

import { API } from "./helpers/api";
import { Keyboard, Pointer } from "./helpers/ui";
import { fireEvent, render, screen, GlobalTestState } from "./test-utils";

const { h } = window;

const drawTriangle = (width = 160, height = 140) => {
  const mouse = new Pointer("mouse");
  mouse.down(100, 100);
  mouse.move(width, height);
  mouse.up();
};

describe("triangle drawing", () => {
  it("draws a closed, rough polygon with the current styles and supports undo/redo", async () => {
    await render(<Excalidraw />);
    API.setAppState({
      currentItemStrokeColor: "#e03131",
      currentItemBackgroundColor: "#ffc9c9",
      currentItemFillStyle: "hachure",
      currentItemRoughness: 2,
    });
    const button = screen.getByTestId("toolbar-triangle");
    expect(button.querySelector("svg")).toHaveAttribute("viewBox", "0 0 24 24");
    fireEvent.click(button);
    expect(h.elements).toHaveLength(0);
    expect(h.state.activeTool.type).toBe("triangle");
    expect(button).toHaveAttribute("aria-pressed", "true");
    drawTriangle();
    const triangle = h.elements[0];
    expect(triangle.type).toBe("line");
    if (!isLineElement(triangle)) {
      throw new Error("Expected a triangle polygon");
    }
    expect(triangle.polygon).toBe(true);
    expect(triangle.points).toHaveLength(4);
    expect(triangle.points[0]).toEqual([0, 0]);
    expect(triangle.points[3]).toEqual(triangle.points[0]);
    expect(triangle.points[1][0]).toBeCloseTo(-triangle.points[2][0]);
    expect(triangle.points[1][1]).toBeCloseTo(triangle.height);
    expect(triangle.roundness).toBeNull();
    expect(triangle.strokeColor).toBe("#e03131");
    expect(triangle.backgroundColor).toBe("#ffc9c9");
    expect(triangle.fillStyle).toBe("hachure");
    expect(triangle.roughness).toBe(2);
    expect(h.state.selectedElementIds).toEqual({ [triangle.id]: true });
    expect(h.state.activeTool.type).toBe(h.state.preferredSelectionTool.type);
    API.executeAction(createUndoAction(h.history));
    expect(h.elements.filter((element) => !element.isDeleted)).toHaveLength(0);
    API.executeAction(createRedoAction(h.history));
    expect(h.elements.filter((element) => !element.isDeleted)).toHaveLength(1);
  });

  it("rounds the corner joins without curving the sides, for filled and unfilled triangles", async () => {
    await render(<Excalidraw />);
    fireEvent.click(screen.getByTestId("toolbar-triangle"));
    drawTriangle();
    const triangle = h.elements[0];
    if (!isLineElement(triangle)) {
      throw new Error("Expected a triangle polygon");
    }
    for (const backgroundColor of ["transparent", "#ffc9c9"]) {
      const shape = ShapeCache.generateElementShape(
        newElementWith(triangle, {
          roughness: 0,
          backgroundColor,
        }),
        null,
      )[0];
      expect(shape.shape).toBe("path");
      const outline = shape.sets.find((set) => set.type === "path")!;
      // Three edges meet three short corner curves. Rough's two passes
      // share these six endpoints instead of overshooting the vertices.
      const ends = outline.ops
        .filter((op) => op.op === "bcurveTo")
        .map((op) => op.data.slice(-2));
      const endpoints = [
        ...new Map(
          ends.map((point) => [
            point.map((value) => value.toFixed(5)).join(","),
            point,
          ]),
        ).values(),
      ];
      expect(endpoints).toHaveLength(6);
      for (const [x, y] of endpoints) {
        const distance = Math.min(
          ...triangle.points
            .slice(0, 3)
            .map((vertex) => Math.hypot(vertex[0] - x, vertex[1] - y)),
        );
        expect(distance).toBeCloseTo(12);
      }
      expect(shape.options.preserveVertices).toBe(true);
    }
  });

  it("activates with Z and draws to the requested size, with a live preview", async () => {
    await render(<Excalidraw />);
    Keyboard.keyPress("t", GlobalTestState.interactiveCanvas);
    expect(h.state.activeTool.type).toBe("text");
    expect(h.elements).toHaveLength(0);
    Keyboard.keyPress("z", GlobalTestState.interactiveCanvas);
    expect(h.elements).toHaveLength(0);
    expect(h.state.activeTool.type).toBe("triangle");
    const mouse = new Pointer("mouse");
    mouse.down(100, 100);
    mouse.move(240, 120);
    expect(h.state.newElement?.width).toBeCloseTo(240);
    expect(h.state.newElement?.height).toBeCloseTo(120);
    expect(h.state.multiElement).toBeNull();
    mouse.move(60, 80);
    mouse.up();
    expect(h.elements).toHaveLength(1);
    expect(h.elements[0].width).toBeCloseTo(300);
    expect(h.elements[0].height).toBeCloseTo(200);
    expect(h.state.newElement).toBeNull();
    expect(h.state.multiElement).toBeNull();
    expect(h.state.activeTool.type).toBe("selection");
    expect(screen.getByTestId("toolbar-triangle")).toHaveAttribute(
      "title",
      "Triangle — Z",
    );
    Keyboard.withModifierKeys({ ctrl: true }, () =>
      Keyboard.keyPress("z", GlobalTestState.interactiveCanvas),
    );
    expect(h.elements.filter((element) => !element.isDeleted)).toHaveLength(0);
    API.executeAction(createRedoAction(h.history));
    API.setAppState({ viewModeEnabled: true });
    Keyboard.keyPress("z", GlobalTestState.interactiveCanvas);
    expect(h.elements).toHaveLength(1);
  });
  it.each([
    [200, 80],
    [-200, 80],
    [200, -80],
    [-200, -80],
  ])("draws a %s by %s drag in either direction", async (dx, dy) => {
    await render(<Excalidraw />);
    Keyboard.keyPress("z", GlobalTestState.interactiveCanvas);
    drawTriangle(dx, dy);
    const triangle = h.elements[0];
    expect(triangle.width).toBeCloseTo(Math.abs(dx));
    expect(triangle.height).toBeCloseTo(Math.abs(dy));
    expect(triangle.y).toBeCloseTo(Math.min(100, 100 + dy));
    expect(triangle.x).toBeCloseTo(Math.min(100, 100 + dx) + Math.abs(dx) / 2);
  });

  it("supports Shift for an equilateral triangle, Alt for drawing from center, and tool lock", async () => {
    await render(<Excalidraw />);
    Keyboard.keyPress("z", GlobalTestState.interactiveCanvas);
    API.setAppState({ activeTool: { ...h.state.activeTool, locked: true } });
    Keyboard.withModifierKeys({ shift: true, alt: true }, () =>
      drawTriangle(120, 80),
    );
    const triangle = h.elements[0];
    expect(triangle.width).toBeCloseTo(240);
    expect(triangle.height).toBeCloseTo((240 * Math.sqrt(3)) / 2);
    expect(triangle.x).toBeCloseTo(100);
    expect(triangle.y + triangle.height / 2).toBeCloseTo(100);
    expect(h.state.activeTool.type).toBe("triangle");
    expect(h.state.selectedElementIds).toEqual({});
  });

  it("does not create a triangle on a click and Escape exits the tool", async () => {
    await render(<Excalidraw />);
    Keyboard.keyPress("z", GlobalTestState.interactiveCanvas);
    const mouse = new Pointer("mouse");
    mouse.down(100, 100);
    mouse.up();
    expect(h.elements.filter((element) => !element.isDeleted)).toHaveLength(0);
    expect(h.state.multiElement).toBeNull();
    Keyboard.keyPress("Escape", GlobalTestState.interactiveCanvas);
    expect(h.state.activeTool.type).toBe("selection");
  });
});
