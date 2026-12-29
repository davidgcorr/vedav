import { ShapeCache } from "@excalidraw/element";
import {
  getStickyNoteOutlineShape,
  getStickyNotePathCommands,
} from "@excalidraw/element/stickyNote";
import { pointFrom } from "@excalidraw/math";

import type {
  ExcalidrawElement,
  ExcalidrawRectangleElement,
} from "@excalidraw/element/types";
import type { LocalPoint } from "@excalidraw/math";

import { API } from "./helpers/api";

import type { Drawable } from "roughjs/bin/core";

const points = [
  [0, 0],
  [120, 0],
  [120, 100],
  [0, 0],
].map(([x, y]) => pointFrom<LocalPoint>(x, y));
const drawables = (
  shape: Drawable | Drawable[] | (string | Drawable)[] | null,
) =>
  (Array.isArray(shape) ? shape : [shape]).filter(
    (part): part is Drawable => !!part && typeof part !== "string",
  );

// RoughJS varies the control-point spacing even on exact straight segments.
// Compare their geometric line rather than that equivalent parameterization.
const geometry = (shapes: Drawable[]) =>
  shapes.map((shape) =>
    shape.sets.map((set) => {
      let start = [0, 0];
      return {
        ...set,
        ops: set.ops.map((op) => {
          const end = op.data.slice(-2);
          const straight =
            op.op === "bcurveTo" &&
            [0, 2].every(
              (index) =>
                Math.abs(
                  (op.data[index] - start[0]) * (end[1] - start[1]) -
                    (op.data[index + 1] - start[1]) * (end[0] - start[0]),
                ) < 1e-8,
            );
          start = end;
          return {
            op: straight ? "lineTo" : op.op,
            data: (straight ? end : op.data).map(
              (value) => Math.round(value * 1e9) / 1e9,
            ),
          };
        }),
      };
    }),
  );

describe("smooth rendering", () => {
  it.each([
    "rectangle",
    "ellipse",
    "diamond",
    "line",
    "arrow",
    "freedraw",
    "embeddable",
    "iframe",
  ] as const)(
    "renders %s with seed-independent geometry in the editor and exports",
    (type) => {
      const element = API.createElement({
        type,
        width: 120,
        height: 100,
        points,
        roughness: 0,
        backgroundColor: "#a5d8ff",
        fillStyle: "hachure",
      }) as Exclude<ExcalidrawElement, { type: "selection" }>;
      const shapes = drawables(ShapeCache.generateElementShape(element, null));
      expect(shapes.length).toBeGreaterThan(0);
      for (const shape of shapes) {
        expect(shape.options.roughness).toBe(0);
        expect(shape.options.disableMultiStroke).toBe(true);
        expect(shape.options.disableMultiStrokeFill).toBe(true);
      }
      const differentSeed = { ...element, seed: 42 };
      expect(
        geometry(
          drawables(ShapeCache.generateElementShape(differentSeed, null)),
        ),
      ).toEqual(geometry(shapes));
      expect(
        geometry(
          drawables(
            ShapeCache.generateElementShape(element, {
              isExporting: true,
              canvasBackgroundColor: "#ffffff",
              embedsValidationStatus: new Map(),
              theme: "light",
            }),
          ),
        ),
      ).toEqual(geometry(shapes));
    },
  );

  it("draws one straight path per rectangle edge", () => {
    const rectangle = API.createElement({
      type: "rectangle",
      width: 120,
      height: 100,
      roughness: 0,
      roundness: null,
    }) as ExcalidrawRectangleElement;
    const shape = ShapeCache.generateElementShape(rectangle, null)!;
    const outline = shape.sets.find((set) => set.type === "path")!;
    expect(outline.ops.filter((op) => op.op === "move")).toHaveLength(4);
    // All control points for each side stay on that side's axis.
    let start: number[] = [];
    for (const op of outline.ops) {
      if (op.op === "move") {
        start = op.data;
      } else if (op.op === "bcurveTo") {
        const horizontal = start[1] === op.data[5];
        const axis = horizontal ? 1 : 0;
        expect([op.data[axis], op.data[axis + 2], op.data[axis + 4]]).toEqual([
          start[axis],
          start[axis],
          start[axis],
        ]);
      }
    }
  });

  it("keeps smooth sticky notes straight and uses a single outline pass", () => {
    const note = API.createElement({
      type: "stickynote",
      width: 120,
      height: 100,
      roughness: 0,
      roundness: null,
    });
    const commands = getStickyNotePathCommands(note);
    expect(commands.map((command) => command.type)).toEqual([
      "move",
      "line",
      "line",
      "line",
    ]);
    const outline = getStickyNoteOutlineShape(note)!;
    expect(outline.options.disableMultiStroke).toBe(true);
    expect(
      geometry([getStickyNoteOutlineShape({ ...note, seed: note.seed + 1 })!]),
    ).toEqual(geometry([outline]));
  });
});
