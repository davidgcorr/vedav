import React from "react";

import { isLineElement } from "@excalidraw/element/typeChecks";
import { newElementWith, ShapeCache } from "@excalidraw/element";

import { Excalidraw } from "../index";
import { createRedoAction, createUndoAction } from "../actions/actionHistory";

import { API } from "./helpers/api";
import { Keyboard } from "./helpers/ui";
import { fireEvent, render, screen, GlobalTestState } from "./test-utils";

const { h } = window;

describe("triangle insertion", () => {
  it("inserts a closed, rough polygon with the current styles and supports undo/redo", async () => {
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

  it("inserts with Z while keeping T for text and Ctrl+Z for undo", async () => {
    await render(<Excalidraw />);
    Keyboard.keyPress("t", GlobalTestState.interactiveCanvas);
    expect(h.state.activeTool.type).toBe("text");
    expect(h.elements).toHaveLength(0);
    Keyboard.keyPress("z", GlobalTestState.interactiveCanvas);
    expect(h.elements).toHaveLength(1);
    expect(h.elements[0].type).toBe("line");
    expect(screen.getByTestId("toolbar-triangle")).toHaveAttribute(
      "title",
      "Insert triangle (Z)",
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
});
