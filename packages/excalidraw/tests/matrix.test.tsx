import React from "react";
import { within } from "@testing-library/react";

import { getCommonBounds } from "@excalidraw/element";

import { Excalidraw } from "../index";
import {
  getMatrixGroup,
  matrixLatex,
  saveMatrix,
  validateMatrixSettings,
} from "../components/Matrix/data";
import { createRedoAction, createUndoAction } from "../actions/actionHistory";
import { actionDuplicateSelection } from "../actions/actionDuplicateSelection";
import { restoreElements } from "../data/restore";
import { renderLatex, sampleLatex } from "../components/Latex/data";
import { dataURLToString } from "../data/blob";
import { renderSummarizedMatrix } from "../components/Matrix/renderSummarizedMatrix";

import { API } from "./helpers/api";
import { mockMultipleHTMLImageElements } from "./helpers/mocks";
import { Keyboard, Pointer, UI } from "./helpers/ui";
import { act, fireEvent, render, screen, waitFor } from "./test-utils";

const matrixFormatLabels = {
  cells: "Square cells",
  brackets: "Bracketed entries",
  summarized: "Summarized brackets",
  dimensions: "Dimensional notation",
} as const;

const { h } = window;
const chooseMatrixColor = async (label: string, value: string) => {
  const sharedLabel =
    label === "Matrix color"
      ? "Stroke"
      : label === "Cell background color"
      ? "Background"
      : label;
  fireEvent.click(screen.getByRole("button", { name: sharedLabel }));
  const input = await screen.findByRole("textbox", {
    name: sharedLabel,
  });
  fireEvent.change(input, { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: sharedLabel }));
};

const waitForMatrixUpdate = () =>
  waitFor(() =>
    expect(screen.getByTestId("matrix-properties")).toHaveAttribute(
      "aria-busy",
      "false",
    ),
  );

const selectedMatrix = () =>
  getMatrixGroup(
    h.elements,
    h.elements.filter((element) => h.state.selectedElementIds[element.id]),
  );

const selectedMatrixSvg = () => {
  const element = selectedMatrix()!.members[0];
  if (element.type !== "image") {
    throw new Error("Expected a matrix image");
  }
  return new h.app.ownerWindow.DOMParser().parseFromString(
    dataURLToString(h.app.api.getFiles()[element.fileId!].dataURL),
    "image/svg+xml",
  ).documentElement;
};

describe("matrices", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    mockMultipleHTMLImageElements(
      Array.from({ length: 30 }, () => [100, 100] as const),
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("inherits smooth strokes for matrix cells and keeps them when adding cells", async () => {
    await render(<Excalidraw />);
    API.setAppState({ currentItemRoughness: 0 });
    await act(() =>
      saveMatrix(h.app, { rows: 2, columns: 2, format: "cells" }),
    );
    const group = selectedMatrix()!;
    expect(
      group.members
        .filter((element) => element.type === "rectangle")
        .every((element) => element.roughness === 0),
    ).toBe(true);
    API.setAppState({ currentItemRoughness: 2 });
    await act(() =>
      saveMatrix(h.app, { ...group.settings, rows: 3 }, group.groupId),
    );
    const cells = selectedMatrix()!.members.filter(
      (element) => element.type === "rectangle",
    );
    expect(cells).toHaveLength(6);
    expect(cells.every((element) => element.roughness === 0)).toBe(true);
  });

  it.each(["brackets", "summarized", "dimensions"] as const)(
    "keeps standard features available for a reselected %s matrix",
    async (format) => {
      await render(<Excalidraw />);
      await act(async () => {
        await saveMatrix(h.app, { rows: 2, columns: 3, format });
      });
      API.clearSelection();
      API.setSelectedElements([...h.app.scene.getNonDeletedElements()]);
      expect(screen.getByRole("button", { name: "Stroke" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Background" })).toBeTruthy();
      expect(screen.getByRole("group", { name: "Stroke width" })).toBeTruthy();
      fireEvent.change(screen.getByRole("slider", { name: /^Opacity/ }), {
        target: { value: "50" },
      });
      await chooseMatrixColor("Background", "#a5d8ff");
      await waitFor(() =>
        expect(
          selectedMatrixSvg()
            .querySelector("[data-matrix-background]")
            ?.getAttribute("fill"),
        ).toBe("#a5d8ff"),
      );
      fireEvent.change(screen.getByLabelText("Columns"), {
        target: { value: "4" },
      });
      await waitForMatrixUpdate();
      expect(
        selectedMatrixSvg()
          .querySelector("[data-matrix-background]")
          ?.getAttribute("fill"),
      ).toBe("#a5d8ff");
      expect(selectedMatrix()!.members[0].opacity).toBe(50);
    },
  );

  it("keeps pending matrix values when a native color pick arrives during rendering", async () => {
    await render(<Excalidraw />);
    await act(async () => {
      await saveMatrix(h.app, { rows: 2, columns: 2, format: "brackets" });
    });
    let delayed: HTMLImageElement | undefined;
    vi.spyOn(h.app.renderEnvironment, "createImage").mockImplementationOnce(
      () => {
        delayed = h.app.ownerDocument.createElement("img");
        Object.defineProperty(delayed, "naturalWidth", { value: 100 });
        Object.defineProperty(delayed, "naturalHeight", { value: 100 });
        return delayed;
      },
    );
    fireEvent.change(screen.getByLabelText("Entry character"), {
      target: { value: "b" },
    });
    await waitFor(() => expect(delayed).toBeDefined());
    const palette = screen
      .getByRole("button", { name: "Stroke" })
      .closest(".color-picker-container")!;
    fireEvent.click(
      within(palette as HTMLElement).getByRole("button", { name: "#e03131" }),
    );
    await act(async () => {
      delayed!.onload?.(new h.app.ownerWindow.Event("load"));
    });
    await waitFor(() =>
      expect(selectedMatrix()!.settings).toMatchObject({
        entrySymbol: "b",
        color: "#e03131",
      }),
    );
  });

  it("uses shared styling controls without duplicate matrix controls", async () => {
    await render(<Excalidraw />);
    await act(async () => {
      await saveMatrix(h.app, { rows: 2, columns: 2, format: "cells" });
    });
    const panel = screen.getByTestId("matrix-properties");
    expect(within(panel).queryByText(/Square cells can be edited/)).toBeNull();
    expect(
      within(panel).queryByRole("button", { name: "Fill all cells" }),
    ).toBeNull();
    expect(
      within(panel).queryByRole("button", { name: "Transparent background" }),
    ).toBeNull();
    expect(
      within(panel).queryByRole("spinbutton", { name: "Matrix stroke width" }),
    ).toBeNull();
    expect(screen.getByRole("button", { name: "Matrix help" })).toBeTruthy();
    for (const name of [
      "Matrix stroke width",
      "Matrix color",
      "Cell background color",
    ]) {
      expect(within(panel).queryByRole("group", { name })).toBeNull();
      expect(within(panel).queryByRole("button", { name })).toBeNull();
    }
    const widths = screen.getByRole("group", { name: "Stroke width" });
    expect(within(widths).getAllByRole("radio")).toHaveLength(3);
    fireEvent.click(within(widths).getByTestId("strokeWidth-bold"));
    await waitForMatrixUpdate();
    expect(selectedMatrix()!.settings.strokeWidth).toBe(4);
  });

  it("commits a superscript name on blur even when the panel closes, without stealing selection", async () => {
    await render(<Excalidraw />);
    await act(async () => {
      await saveMatrix(h.app, { rows: 3, columns: 4, format: "dimensions" });
    });
    const group = selectedMatrix()!;
    const name = screen.getByLabelText("Matrix name");
    fireEvent.change(name, { target: { value: "T_q^{*}" } });
    fireEvent.blur(name);
    API.clearSelection();
    await waitFor(() =>
      expect(
        getMatrixGroup(
          h.elements,
          h.elements.filter(
            (element) =>
              !element.isDeleted && element.groupIds.includes(group.groupId),
          ),
        )?.settings.matrixName,
      ).toBe("T_q^{*}"),
    );
    expect(Object.keys(h.state.selectedElementIds)).toHaveLength(0);
    expect(screen.queryByTestId("matrix-properties")).toBeNull();
    expect(matrixLatex({ ...group.settings, matrixName: "T_q^2" })).toContain(
      "T_{q}^{2}",
    );
    for (const matrixName of ["T^^2", "T_q_q", "T^", "T^{", "T^\\alpha"]) {
      expect(() =>
        validateMatrixSettings({ ...group.settings, matrixName }),
      ).toThrow();
    }
  });

  it("presents row and column fields in one size control", async () => {
    await render(<Excalidraw />);
    fireEvent.click(screen.getByTestId("toolbar-maths"));
    fireEvent.click(screen.getByTestId("toolbar-matrix"));
    expect(
      within(screen.getByTestId("matrix-properties")).getAllByRole(
        "textbox",
      )[0],
    ).toHaveAccessibleName("Values");
    const dimensions = screen.getByRole("group", { name: "Matrix size" });
    expect(within(dimensions).getByLabelText("Rows")).toHaveValue(3);
    expect(within(dimensions).getByLabelText("Columns")).toHaveValue(3);
    expect(dimensions).toHaveClass("matrix-properties__dimensions");
  });

  it("renders dimensional notation in handwriting and retains style through editing, formats, and reload", async () => {
    await render(<Excalidraw />);
    await act(async () => {
      await saveMatrix(h.app, {
        rows: 12,
        columns: 64,
        format: "dimensions",
        matrixName: "T_q",
      });
    });
    const notationStyles = screen.getByRole("group", {
      name: "Notation style",
    });
    expect(
      within(notationStyles)
        .getAllByRole("radio")
        .map((input) => input.getAttribute("aria-label")),
    ).toEqual(["LaTeX", "Patrick Hand", "Caveat"]);
    expect(screen.queryByLabelText("Handwritten variation")).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Patrick Hand" }));
    await waitForMatrixUpdate();
    expect(selectedMatrixSvg().getAttribute("data-latex-style")).toBe(
      "handdrawn",
    );
    expect(
      selectedMatrixSvg().querySelectorAll("[data-handwriting-glyph]").length,
    ).toBeGreaterThan(3);
    expect(selectedMatrixSvg().getAttribute("aria-label")).toContain("T_{q}");
    for (const handFont of ["Caveat", "Patrick Hand"]) {
      fireEvent.click(screen.getByRole("radio", { name: handFont }));
      fireEvent.change(screen.getByLabelText("Columns"), {
        target: { value: "128" },
      });
      await waitForMatrixUpdate();
      expect(selectedMatrix()!.settings).toMatchObject({
        notationStyle: "handdrawn",
        handFont,
        variation: 1,
        columns: 128,
      });
    }
    const restored = restoreElements(h.elements, null);
    expect(getMatrixGroup(restored, restored)!.settings).toMatchObject({
      notationStyle: "handdrawn",
      handFont: "Patrick Hand",
      variation: 1,
    });
    for (const format of ["brackets", "summarized", "dimensions"] as const) {
      fireEvent.click(
        screen.getByRole("radio", { name: matrixFormatLabels[format] }),
      );
      await waitForMatrixUpdate();
      expect(selectedMatrix()!.settings.notationStyle).toBe("handdrawn");
      expect(screen.getByRole("radio", { name: "Patrick Hand" })).toBeChecked();
      expect(
        selectedMatrixSvg().querySelector("[data-handwriting-glyph]"),
      ).not.toBeNull();
    }
    expect(selectedMatrixSvg().getAttribute("data-latex-style")).toBe(
      "handdrawn",
    );
    fireEvent.click(screen.getByRole("radio", { name: "LaTeX" }));
    await waitForMatrixUpdate();
    expect(
      selectedMatrixSvg().querySelector("[data-handwriting-glyph]"),
    ).toBeNull();
    API.executeAction(createUndoAction(h.history));
    expect(selectedMatrix()!.settings.notationStyle).toBe("handdrawn");
  });

  it("keeps inputs editable and discards an older matrix render after a newer edit", async () => {
    await render(<Excalidraw />);
    await act(async () => {
      await saveMatrix(h.app, { rows: 2, columns: 2, format: "brackets" });
    });
    expect(screen.queryByRole("button", { name: "Apply matrix" })).toBeNull();
    let delayed: HTMLImageElement | undefined;
    vi.spyOn(h.app.renderEnvironment, "createImage").mockImplementationOnce(
      () => {
        delayed = h.app.ownerDocument.createElement("img");
        Object.defineProperty(delayed, "naturalWidth", { value: 100 });
        Object.defineProperty(delayed, "naturalHeight", { value: 100 });
        return delayed;
      },
    );
    const input = screen.getByLabelText("Entry character");
    act(() => input.focus());
    fireEvent.change(input, { target: { value: "b" } });
    await waitFor(() => expect(delayed).toBeDefined());
    expect(input).toBeEnabled();
    fireEvent.change(input, { target: { value: "c" } });
    await waitForMatrixUpdate();
    expect(selectedMatrix()!.settings.entrySymbol).toBe("c");
    await act(async () => {
      delayed!.onload?.(new h.app.ownerWindow.Event("load"));
    });
    expect(selectedMatrix()!.settings.entrySymbol).toBe("c");
    expect(screen.getByLabelText("Entry character")).toBe(input);
    expect(input.ownerDocument.activeElement).toBe(input);
  });

  it("shows compact format icons with hover labels in the dialog and left panel", async () => {
    await render(<Excalidraw />);
    fireEvent.click(screen.getByTestId("toolbar-maths"));
    fireEvent.click(screen.getByTestId("toolbar-matrix"));
    const dialog = within(screen.getByTestId("matrix-properties"));
    const picker = dialog.getByRole("group", { name: "Matrix format" });
    for (const name of Object.values(matrixFormatLabels)) {
      const option = within(picker).getByRole("radio", { name });
      expect(option.closest("label")!.querySelector("svg")).toHaveAttribute(
        "viewBox",
        "0 0 24 24",
      );
      expect(option.closest("label")).toHaveAttribute("title", name);
    }
    fireEvent.click(dialog.getByRole("radio", { name: "Bracketed entries" }));
    fireEvent.click(dialog.getByRole("button", { name: "Insert matrix" }));
    await waitFor(() => expect(h.state.openDialog).toBeNull());
    const sidebar = screen.getByRole("group", { name: "Matrix format" });
    expect(
      within(sidebar).getByRole("radio", { name: "Bracketed entries" }),
    ).toBeChecked();
    expect(sidebar.querySelector(".diagram-options__choices")).toBeTruthy();
    expect(sidebar.querySelectorAll("svg")).toHaveLength(4);
    expect(within(sidebar).queryByText("Bracketed entries")).toBeNull();
  });

  it("customizes stroke width for cells and every mathematical format, preserving it on edits and reload", async () => {
    await render(<Excalidraw />);
    fireEvent.click(screen.getByTestId("toolbar-maths"));
    fireEvent.click(screen.getByTestId("toolbar-matrix"));
    const dialog = within(screen.getByTestId("matrix-properties"));
    fireEvent.click(dialog.getByRole("button", { name: "Insert matrix" }));
    await waitFor(() => expect(h.state.openDialog).toBeNull());
    const cells = () =>
      selectedMatrix()!.members.filter(
        (element) => element.type === "rectangle",
      );
    expect(cells().every((cell) => cell.strokeWidth === 2)).toBe(true);
    const firstId = cells()[0].id;
    fireEvent.click(
      within(screen.getByRole("group", { name: "Stroke width" })).getByRole(
        "radio",
        { name: "Bold" },
      ),
    );
    await waitForMatrixUpdate();
    await waitFor(() => expect(selectedMatrix()!.settings.strokeWidth).toBe(4));
    expect(cells()[0].id).toBe(firstId);
    expect(cells().every((cell) => cell.strokeWidth === 4)).toBe(true);
    for (const format of ["brackets", "summarized", "dimensions"] as const) {
      fireEvent.click(
        screen.getByRole("radio", { name: matrixFormatLabels[format] }),
      );
      await waitForMatrixUpdate();
      await waitFor(() =>
        expect(selectedMatrix()!.settings.format).toBe(format),
      );
      const svg = selectedMatrixSvg();
      expect(svg.getAttribute("data-matrix-stroke-width")).toBe("4");
      const glyph = svg.querySelector("path:not([data-matrix-brackets])")!;
      expect(glyph.getAttribute("stroke-width")).toBe("1.5");
      expect(glyph.getAttribute("vector-effect")).toBe("non-scaling-stroke");
      if (format === "summarized") {
        expect(
          svg
            .querySelector("[data-matrix-brackets]")!
            .getAttribute("stroke-width"),
        ).toBe("4");
      }
    }
    fireEvent.click(
      within(screen.getByRole("group", { name: "Stroke width" })).getByRole(
        "radio",
        { name: "Thin" },
      ),
    );
    await waitForMatrixUpdate();
    await waitFor(() => expect(selectedMatrix()!.settings.strokeWidth).toBe(1));
    expect(
      selectedMatrixSvg().querySelector("path")!.getAttribute("stroke-width"),
    ).toBe("0");
    const restored = restoreElements(h.elements, null);
    expect(getMatrixGroup(restored, restored)!.settings.strokeWidth).toBe(1);
    API.executeAction(createUndoAction(h.history));
    expect(selectedMatrix()!.settings.strokeWidth).toBe(4);
    for (const strokeWidth of [0, -1, 9, NaN, Infinity]) {
      expect(() =>
        validateMatrixSettings({
          rows: 2,
          columns: 2,
          format: "cells",
          strokeWidth,
        }),
      ).toThrow("1 to 8");
    }
  });

  it.each(["brackets", "summarized", "dimensions"] as const)(
    "resizes %s from edges independently and preserves resizing on Apply",
    async (format) => {
      await render(<Excalidraw />);
      await act(async () => {
        await saveMatrix(h.app, { rows: 4, columns: 4, format });
      });
      const original = selectedMatrix()!.members[0];
      const originalWidth = original.width;
      const originalHeight = original.height;
      const resizeEdge = (edge: "e" | "s", amount: number) => {
        const element = selectedMatrix()!.members[0];
        const mouse = new Pointer("mouse");
        mouse.moveTo(
          edge === "e"
            ? element.x + element.width
            : element.x + element.width / 2,
          edge === "s"
            ? element.y + element.height
            : element.y + element.height / 2,
        );
        mouse.down();
        mouse.move(edge === "e" ? amount : 0, edge === "s" ? amount : 0);
        mouse.up();
      };
      resizeEdge("e", -30);
      expect(selectedMatrix()!.members[0].width).toBeCloseTo(
        originalWidth - 30,
      );
      expect(selectedMatrix()!.members[0].height).toBeCloseTo(originalHeight);
      const heightReduction = Math.min(20, originalHeight / 4);
      resizeEdge("s", -heightReduction);
      const resized = selectedMatrix()!.members[0];
      expect(resized.width).toBeCloseTo(originalWidth - 30);
      expect(resized.height).toBeCloseTo(originalHeight - heightReduction);
      const width = resized.width;
      const height = resized.height;
      await chooseMatrixColor("Matrix color", "#1971c2");
      await waitForMatrixUpdate();
      await waitFor(() =>
        expect(selectedMatrix()!.settings.color).toBe("#1971c2"),
      );
      expect(selectedMatrix()!.members[0].width).toBeCloseTo(width);
      expect(selectedMatrix()!.members[0].height).toBeCloseTo(height);
      const restored = restoreElements(h.elements, null);
      const restoredMatrix = getMatrixGroup(restored, restored)!;
      expect(restoredMatrix.members[0].width).toBeCloseTo(width);
      expect(restoredMatrix.members[0].height).toBeCloseTo(height);
      Keyboard.withModifierKeys({ shift: true }, () => resizeEdge("e", -10));
      const constrained = selectedMatrix()!.members[0];
      expect(constrained.width / constrained.height).toBeCloseTo(
        width / height,
      );
      API.executeAction(createUndoAction(h.history));
      expect(selectedMatrix()!.members[0].width).toBeCloseTo(width);
      expect(selectedMatrix()!.members[0].height).toBeCloseTo(height);
    },
  );

  it("resizes square-cell matrix edges independently, and keeps normal image edges proportional", async () => {
    await render(<Excalidraw />);
    await act(async () => {
      await saveMatrix(h.app, { rows: 2, columns: 2, format: "cells" });
    });
    const mouse = new Pointer("mouse");
    const bounds = () => getCommonBounds(selectedMatrix()!.members);
    const [x1, y1, x2, y2] = bounds();
    mouse.moveTo(x2 + 3, (y1 + y2) / 2);
    mouse.down();
    mouse.move(-24, 0);
    mouse.up();
    let [nx1, ny1, nx2, ny2] = bounds();
    expect(nx2 - nx1).toBeCloseTo(x2 - x1 - 24);
    expect(ny2 - ny1).toBeCloseTo(y2 - y1);
    mouse.moveTo((nx1 + nx2) / 2, ny2 + 3);
    mouse.down();
    mouse.move(0, -16);
    mouse.up();
    [nx1, ny1, nx2, ny2] = bounds();
    expect(nx2 - nx1).toBeCloseTo(x2 - x1 - 24);
    expect(ny2 - ny1).toBeCloseTo(y2 - y1 - 16);
    await waitForMatrixUpdate();
    await waitFor(() => expect(screen.getByLabelText("Rows")).toBeEnabled());
    const [ax1, ay1, ax2, ay2] = bounds();
    expect(ax2 - ax1).toBeCloseTo(nx2 - nx1);
    expect(ay2 - ay1).toBeCloseTo(ny2 - ny1);
    const image = API.createElement({
      type: "image",
      x: 200,
      y: 200,
      width: 120,
      height: 100,
    });
    API.setElements([image]);
    UI.resize(image, "e", [-20, 0]);
    expect(h.elements[0].width / h.elements[0].height).toBeCloseTo(1.2);
  });

  it.each([
    [100, 100, "square"],
    [1000, 100, "tall"],
    [100, 1000, "wide"],
    [101, 100, "tall"],
    [100, 101, "wide"],
    [10000, 1, "tall"],
    [1, 10000, "wide"],
    [1, 1, "square"],
    [2, 2, "square"],
  ] as const)(
    "draws %s × %s summarized matrices %s without stretching the entries",
    async (rows, columns, shape) => {
      await render(<Excalidraw />);
      const settings = { rows, columns, format: "summarized" as const };
      const data = { ...sampleLatex(), source: matrixLatex(settings) };
      const { svg } = await renderSummarizedMatrix(
        data,
        h.app.ownerDocument,
        settings,
      );
      const matrix = svg.querySelector("[data-matrix-width]")!;
      const matrixWidth = Number(matrix.getAttribute("data-matrix-width"));
      const matrixHeight = Number(matrix.getAttribute("data-matrix-height"));
      if (shape === "square") {
        expect(matrixWidth).toBeCloseTo(matrixHeight);
      } else if (shape === "tall") {
        expect(matrixHeight).toBeGreaterThan(matrixWidth);
      } else {
        expect(matrixWidth).toBeGreaterThan(matrixHeight);
      }
      expect(
        Math.max(matrixWidth / matrixHeight, matrixHeight / matrixWidth),
      ).toBeLessThanOrEqual(2.5);
      const caption = svg.querySelector("[data-matrix-dimensions]")!;
      expect(Number(caption.getAttribute("y"))).toBeGreaterThan(matrixHeight);
      expect(
        Number(caption.getAttribute("x")) +
          Number(caption.getAttribute("width")) / 2,
      ).toBeCloseTo(Number(svg.getAttribute("width")) / 2);
      const first = matrix.querySelector("svg")!;
      const naturalEntry = await renderLatex(
        { ...data, source: "a_{1,1}" },
        h.app.ownerDocument,
      );
      expect(first.getAttribute("width")).toBe(
        naturalEntry.svg.getAttribute("width"),
      );
      expect(first.getAttribute("height")).toBe(
        naturalEntry.svg.getAttribute("height"),
      );
      expect(first.getAttribute("transform")).toBeNull();
    },
  );

  it("inserts large summarized brackets with diagonal dots and dimensions below, then edits the entry and color", async () => {
    await render(<Excalidraw />);
    fireEvent.click(screen.getByTestId("toolbar-maths"));
    fireEvent.click(screen.getByTestId("toolbar-matrix"));
    const dialog = within(screen.getByTestId("matrix-properties"));
    fireEvent.click(
      dialog.getByRole("radio", { name: matrixFormatLabels.summarized }),
    );
    fireEvent.change(dialog.getByLabelText("Rows"), {
      target: { value: "1000" },
    });
    fireEvent.change(dialog.getByLabelText("Columns"), {
      target: { value: "10000" },
    });
    fireEvent.change(dialog.getByLabelText("Entry character"), {
      target: { value: "W" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Insert matrix" }));
    await waitFor(() => expect(h.state.openDialog).toBeNull());
    const source = selectedMatrixSvg().getAttribute("aria-label")!;
    expect(source).toContain("W_{1,1}");
    expect(source).toContain("W_{1000,10000}");
    expect(source).toContain(String.raw`\ddots`);
    expect(source).toContain(
      String.raw`\end{bmatrix}\\\scriptstyle 1000\times 10000`,
    );
    expect(
      selectedMatrixSvg().querySelectorAll('[data-mml-node="msub"]'),
    ).toHaveLength(2);
    expect(selectedMatrix()!.members).toHaveLength(1);
    const bounds = selectedMatrixSvg().querySelector("[data-matrix-width]")!;
    expect(Number(bounds.getAttribute("data-matrix-width"))).toBeGreaterThan(
      Number(bounds.getAttribute("data-matrix-height")),
    );
    const elementId = selectedMatrix()!.members[0].id;
    fireEvent.change(screen.getByLabelText("Entry character"), {
      target: { value: "d" },
    });
    await chooseMatrixColor("Matrix color", "#1971c2");
    await waitForMatrixUpdate();
    await waitFor(() =>
      expect(selectedMatrix()!.settings.entrySymbol).toBe("d"),
    );
    expect(selectedMatrixSvg().getAttribute("color")).toBe("#1971c2");
    expect(selectedMatrixSvg().getAttribute("aria-label")).toContain(
      "d_{1000,10000}",
    );
    expect(selectedMatrix()!.members[0].id).toBe(elementId);
    const restored = restoreElements(h.elements, null);
    expect(getMatrixGroup(restored, restored)!.settings).toMatchObject({
      rows: 1000,
      columns: 10000,
      format: "summarized",
      entrySymbol: "d",
      color: "#1971c2",
    });
    API.executeAction(createUndoAction(h.history));
    expect(selectedMatrix()!.settings.entrySymbol).toBe("d");
    API.executeAction(createUndoAction(h.history));
    expect(selectedMatrix()!.settings.entrySymbol).toBe("W");
  });

  it.each([
    [1, 1],
    [1, 10000],
    [10000, 1],
    [2, 10000],
    [10000, 2],
  ])("summarizes %s × %s without inventing indices", async (rows, columns) => {
    await render(<Excalidraw />);
    const settings = { rows, columns, format: "summarized" as const };
    expect(validateMatrixSettings(settings)).toMatchObject(settings);
    const { svg } = await renderLatex(
      { ...sampleLatex(), source: matrixLatex(settings) },
      h.app.ownerDocument,
    );
    expect(svg.querySelector('[data-mml-node="merror"]')).toBeNull();
    const expectedEntries = Math.min(rows, 2) * Math.min(columns, 2);
    expect(svg.querySelectorAll('[data-mml-node="msub"]')).toHaveLength(
      expectedEntries,
    );
  });

  it.each([
    ["AB", "AB"],
    ["T*", "T*"],
    ["T_q", "T_{q}"],
    ["T_{12}", "T_{12}"],
    ["AB_q", "AB_{q}"],
    ["T^*", "T^{*}"],
    ["T_q^2", "T_{q}^{2}"],
    ["AB^{12}_q", "AB^{12}_{q}"],
  ])(
    "renders the dimensional name %s and keeps it editable after reload",
    async (matrixName, latexName) => {
      await render(<Excalidraw />);
      fireEvent.click(screen.getByTestId("toolbar-maths"));
      fireEvent.click(screen.getByTestId("toolbar-matrix"));
      const dialog = within(screen.getByTestId("matrix-properties"));
      fireEvent.click(
        dialog.getByRole("radio", { name: matrixFormatLabels.dimensions }),
      );
      fireEvent.change(dialog.getByLabelText("Matrix name"), {
        target: { value: matrixName },
      });
      fireEvent.click(dialog.getByRole("button", { name: "Insert matrix" }));
      await waitFor(() => expect(h.state.openDialog).toBeNull());
      expect(selectedMatrixSvg().getAttribute("aria-label")).toBe(
        String.raw`${latexName} \in \mathbb{R}^{3 \times 3}`,
      );
      expect(
        selectedMatrixSvg().querySelectorAll("path").length,
      ).toBeGreaterThan(0);
      expect(screen.getByLabelText("Matrix name")).toHaveValue(matrixName);
      const restored = restoreElements(h.elements, null);
      expect(getMatrixGroup(restored, restored)!.settings.matrixName).toBe(
        matrixName,
      );
      fireEvent.change(screen.getByLabelText("Columns"), {
        target: { value: "4" },
      });
      await waitForMatrixUpdate();
      await waitFor(() => expect(selectedMatrix()!.settings.columns).toBe(4));
      expect(selectedMatrixSvg().getAttribute("aria-label")).toBe(
        String.raw`${latexName} \in \mathbb{R}^{3 \times 4}`,
      );
    },
  );

  it("renames dimensional notation and retains the letter through resizing, format changes, and reload", async () => {
    await render(<Excalidraw />);
    fireEvent.click(screen.getByTestId("toolbar-maths"));
    fireEvent.click(screen.getByTestId("toolbar-matrix"));
    const dialog = within(screen.getByTestId("matrix-properties"));
    fireEvent.click(
      dialog.getByRole("radio", { name: matrixFormatLabels.dimensions }),
    );
    expect(dialog.getByLabelText("Matrix name")).toHaveValue("A");
    fireEvent.change(dialog.getByLabelText("Matrix name"), {
      target: { value: "W" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Insert matrix" }));
    await waitFor(() => expect(h.state.openDialog).toBeNull());
    expect(selectedMatrixSvg().getAttribute("aria-label")).toBe(
      String.raw`W \in \mathbb{R}^{3 \times 3}`,
    );
    fireEvent.change(screen.getByLabelText("Columns"), {
      target: { value: "4" },
    });
    await waitForMatrixUpdate();
    await waitFor(() => expect(selectedMatrix()!.settings.columns).toBe(4));
    for (const format of ["cells", "brackets", "dimensions"] as const) {
      fireEvent.click(
        screen.getByRole("radio", { name: matrixFormatLabels[format] }),
      );
      await waitForMatrixUpdate();
      await waitFor(() =>
        expect(selectedMatrix()!.settings.format).toBe(format),
      );
      expect(selectedMatrix()!.settings.matrixName).toBe("W");
    }
    expect(selectedMatrixSvg().getAttribute("aria-label")).toBe(
      String.raw`W \in \mathbb{R}^{3 \times 4}`,
    );
    const restored = restoreElements(h.elements, null);
    expect(getMatrixGroup(restored, restored)!.settings.matrixName).toBe("W");
    act(() => {
      h.app.api.updateScene({ elements: restored });
    });
    await act(async () => {
      await saveMatrix(
        h.app,
        { rows: 4, columns: 4, format: "dimensions" },
        selectedMatrix()!.groupId,
      );
    });
    expect(selectedMatrixSvg().getAttribute("aria-label")).toBe(
      String.raw`W \in \mathbb{R}^{4 \times 4}`,
    );
    fireEvent.change(screen.getByLabelText("Matrix name"), {
      target: { value: "θ" },
    });
    await waitForMatrixUpdate();
    await waitFor(() =>
      expect(selectedMatrix()!.settings.matrixName).toBe("θ"),
    );
    expect(selectedMatrixSvg().getAttribute("aria-label")).toContain("θ");
    API.executeAction(createUndoAction(h.history));
    expect(selectedMatrix()!.settings.matrixName).toBe("W");
    const original = selectedMatrix()!;
    for (const matrixName of [
      "",
      "ABC",
      "1",
      "\\alpha",
      "&",
      "T_",
      "T_{q",
      "T__q",
    ]) {
      await expect(
        saveMatrix(
          h.app,
          { ...original.settings, matrixName },
          original.groupId,
        ),
      ).rejects.toThrow("one or two characters");
      expect(selectedMatrix()!.members).toEqual(original.members);
    }
  });

  it("customizes native matrix colors and preserves them through value edits and format changes", async () => {
    await render(<Excalidraw />);
    fireEvent.click(screen.getByTestId("toolbar-maths"));
    fireEvent.click(screen.getByTestId("toolbar-matrix"));
    const dialog = within(screen.getByTestId("matrix-properties"));
    await chooseMatrixColor("Matrix color", "#1971c2");
    await chooseMatrixColor("Cell background color", "#a5d8ff");
    fireEvent.click(dialog.getByRole("button", { name: "Insert matrix" }));
    await waitFor(() => expect(h.state.openDialog).toBeNull());
    const assertCells = (color: string, backgroundColor: string) => {
      expect(
        selectedMatrix()!.members.every(
          (element) => element.strokeColor === color,
        ),
      ).toBe(true);
      expect(
        selectedMatrix()!
          .members.filter((element) => element.type === "rectangle")
          .every((element) => element.backgroundColor === backgroundColor),
      ).toBe(true);
    };
    assertCells("#1971c2", "#a5d8ff");
    const cellId = selectedMatrix()!.members[0].id;
    await chooseMatrixColor("Matrix color", "#e03131");
    await chooseMatrixColor("Cell background color", "#ffc9c9");
    fireEvent.change(screen.getByLabelText("Values"), {
      target: { value: "x" },
    });
    await waitForMatrixUpdate();
    await waitFor(() =>
      expect(selectedMatrix()!.settings.color).toBe("#e03131"),
    );
    expect(selectedMatrix()!.members[0].id).toBe(cellId);
    assertCells("#e03131", "#ffc9c9");
    for (const format of [
      "brackets",
      "summarized",
      "dimensions",
      "cells",
    ] as const) {
      fireEvent.click(
        screen.getByRole("radio", { name: matrixFormatLabels[format] }),
      );
      await waitForMatrixUpdate();
      await waitFor(() =>
        expect(selectedMatrix()!.settings.format).toBe(format),
      );
      if (format !== "cells") {
        expect(selectedMatrixSvg().getAttribute("color")).toBe("#e03131");
      }
    }
    assertCells("#e03131", "#ffc9c9");
    const restored = restoreElements(h.elements, null);
    expect(getMatrixGroup(restored, restored)!.settings).toMatchObject({
      color: "#e03131",
      backgroundColor: "#ffc9c9",
    });
    fireEvent.click(
      within(
        screen
          .getByRole("button", { name: "Background" })
          .closest(".color-picker-container") as HTMLElement,
      ).getByRole("button", { name: "transparent" }),
    );
    await waitForMatrixUpdate();
    await waitFor(() =>
      expect(selectedMatrix()!.settings.backgroundColor).toBe("transparent"),
    );
    assertCells("#e03131", "transparent");
    API.executeAction(createUndoAction(h.history));
    assertCells("#e03131", "#ffc9c9");
  });

  it("changes bracketed ink with the picker and rejects invisible or invalid matrix colors", async () => {
    await render(<Excalidraw />);
    await act(async () => {
      await saveMatrix(h.app, { rows: 2, columns: 2, format: "brackets" });
    });
    await chooseMatrixColor("Matrix color", "#2f9e44");
    await waitForMatrixUpdate();
    await waitFor(() =>
      expect(selectedMatrix()!.settings.color).toBe("#2f9e44"),
    );
    expect(selectedMatrixSvg().getAttribute("color")).toBe("#2f9e44");
    const original = selectedMatrix()!;
    for (const color of ["transparent", "#00000000", "not-a-color"]) {
      await expect(
        saveMatrix(h.app, { ...original.settings, color }, original.groupId),
      ).rejects.toThrow();
      expect(selectedMatrix()!.members).toEqual(original.members);
    }
    expect(() =>
      validateMatrixSettings({
        ...original.settings,
        backgroundColor: "invalid",
      }),
    ).toThrow("valid matrix color");
  });

  it("keeps SVG ink visible when changing the entry character on an older matrix", async () => {
    await render(<Excalidraw />);
    await act(async () => {
      await saveMatrix(h.app, { rows: 3, columns: 3, format: "brackets" });
    });
    const element = selectedMatrix()!.members[0];
    // Image borders are transparent; legacy matrix metadata did not store ink.
    expect(element.strokeColor).toBe("transparent");
    API.updateElement(element, {
      customData: {
        matrix: { ...element.customData!.matrix, color: undefined },
      },
    });
    for (const entrySymbol of ["d", "W", "a"]) {
      fireEvent.change(screen.getByLabelText("Entry character"), {
        target: { value: entrySymbol },
      });
      await waitForMatrixUpdate();
      await waitFor(() =>
        expect(selectedMatrix()!.settings.entrySymbol).toBe(entrySymbol),
      );
      const svg = selectedMatrixSvg();
      expect(svg.getAttribute("color")).toBe("#1e1e1e");
      expect(svg.querySelectorAll("path").length).toBeGreaterThan(0);
      expect(svg.querySelectorAll('[data-mml-node="msub"]')).toHaveLength(9);
    }
  });

  it("preserves matrix ink through image edits, reloads, and conversion back to square cells", async () => {
    await render(<Excalidraw />);
    await act(async () => {
      await saveMatrix(h.app, { rows: 1, columns: 2, format: "cells" });
    });
    const groupId = selectedMatrix()!.groupId;
    API.updateElement(selectedMatrix()!.members[0], { strokeColor: "#e03131" });
    for (const format of ["brackets", "dimensions", "brackets"] as const) {
      await act(async () => {
        await saveMatrix(
          h.app,
          { rows: 1, columns: 2, format, entrySymbol: "d" },
          groupId,
        );
      });
      expect(selectedMatrixSvg().getAttribute("color")).toBe("#e03131");
      act(() => {
        h.app.api.updateScene({ elements: restoreElements(h.elements, null) });
      });
    }
    await act(async () => {
      await saveMatrix(
        h.app,
        { rows: 1, columns: 2, format: "cells" },
        groupId,
      );
    });
    expect(
      selectedMatrix()!.members.every(
        (element) => element.strokeColor === "#e03131",
      ),
    ).toBe(true);
  });

  it("keeps the existing values and shows an error when the replacement image fails to load", async () => {
    await render(<Excalidraw />);
    await act(async () => {
      await saveMatrix(h.app, {
        rows: 2,
        columns: 2,
        format: "brackets",
        entrySymbol: "a",
      });
    });
    const original = selectedMatrix()!;
    const originalFileCount = Object.keys(h.app.api.getFiles()).length;
    vi.spyOn(h.app.renderEnvironment, "createImage").mockImplementation(() => {
      const image = h.app.ownerDocument.createElement("img");
      queueMicrotask(() =>
        image.onerror?.(new h.app.ownerWindow.Event("error")),
      );
      return image;
    });
    fireEvent.change(screen.getByLabelText("Entry character"), {
      target: { value: "b" },
    });
    await waitForMatrixUpdate();
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "previous matrix has been kept",
      ),
    );
    expect(selectedMatrix()!.members).toEqual(original.members);
    expect(selectedMatrix()!.settings.entrySymbol).toBe("a");
    expect(Object.keys(h.app.api.getFiles())).toHaveLength(originalFileCount);
    expect(screen.getByLabelText("Rows")).toBeEnabled();
  });

  it("keeps an immediately drawable image through repeated value changes and undo", async () => {
    await render(<Excalidraw />);
    await act(async () => {
      await saveMatrix(h.app, { rows: 2, columns: 2, format: "brackets" });
    });
    const groupId = selectedMatrix()!.groupId;
    const imageId = selectedMatrix()!.members[0].id;
    const assertDrawable = () => {
      const element = selectedMatrix()!.members[0];
      expect(element.id).toBe(imageId);
      if (element.type !== "image") {
        throw new Error("Expected a matrix image");
      }
      const image = h.app.imageCache.get(element.fileId!)?.image;
      expect(image).toBeInstanceOf(h.app.ownerWindow.HTMLImageElement);
      expect((image as HTMLImageElement).naturalWidth).toBeGreaterThan(0);
    };
    for (const entrySymbol of ["b", "W", "a", "&"]) {
      await act(async () => {
        await saveMatrix(
          h.app,
          { rows: 2, columns: 2, format: "brackets", entrySymbol },
          groupId,
        );
      });
      assertDrawable();
    }
    API.executeAction(createUndoAction(h.history));
    expect(selectedMatrix()!.settings.entrySymbol).toBe("a");
    assertDrawable();
  });

  it("keeps the previous matrix visible until the replacement image is decoded", async () => {
    await render(<Excalidraw />);
    await act(async () => {
      await saveMatrix(h.app, { rows: 2, columns: 2, format: "cells" });
    });
    const original = selectedMatrix()!;
    const images: HTMLImageElement[] = [];
    vi.spyOn(h.app.renderEnvironment, "createImage").mockImplementation(() => {
      const image = h.app.ownerDocument.createElement("img");
      Object.defineProperty(image, "naturalWidth", { value: 100 });
      Object.defineProperty(image, "naturalHeight", { value: 100 });
      images.push(image);
      return image;
    });
    let pending: Promise<void>;
    act(() => {
      pending = saveMatrix(
        h.app,
        { rows: 2, columns: 2, format: "brackets", entrySymbol: "b" },
        original.groupId,
      );
    });
    await waitFor(() => expect(images.length).toBeGreaterThan(0));
    expect(selectedMatrix()!.settings.format).toBe("cells");
    await act(async () => {
      images[0].onload?.(new h.app.ownerWindow.Event("load"));
      await pending;
    });
    const image = selectedMatrix()!.members[0];
    expect(image.type).toBe("image");
    if (image.type === "image") {
      expect(h.app.imageCache.get(image.fileId!)?.image).toBe(images[0]);
    }
  });

  it("fills square cells automatically and preserves individual edits on resize", async () => {
    await render(<Excalidraw />);
    fireEvent.click(screen.getByTestId("toolbar-maths"));
    fireEvent.click(screen.getByTestId("toolbar-matrix"));
    const dialog = within(screen.getByTestId("matrix-properties"));
    fireEvent.change(dialog.getByLabelText("Values"), {
      target: { value: "x" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Insert matrix" }));
    await waitFor(() => expect(h.state.openDialog).toBeNull());
    const labels = () =>
      selectedMatrix()!.members.filter((element) => element.type === "text");
    expect(labels().map((label) => label.originalText)).toEqual(
      Array(9).fill("x"),
    );
    const first = labels()[0];
    API.updateElement(first, { text: "edited", originalText: "edited" });
    fireEvent.change(screen.getByLabelText("Columns"), {
      target: { value: "4" },
    });
    await waitForMatrixUpdate();
    await waitFor(() => expect(labels()).toHaveLength(12));
    expect(labels()[0].originalText).toBe("edited");
    expect(labels()[3].originalText).toBe("x");
    fireEvent.change(screen.getByLabelText("Values"), {
      target: { value: "hello" },
    });
    await waitForMatrixUpdate();
    await waitFor(() =>
      expect(labels().every((label) => label.originalText === "hello")).toBe(
        true,
      ),
    );
    const restored = restoreElements(h.elements, null);
    expect(getMatrixGroup(restored, restored)?.settings.cellFill).toBe("hello");
  });

  it("changes the bracketed character while retaining every row and column suffix", async () => {
    await render(<Excalidraw />);
    await act(async () => {
      await saveMatrix(h.app, { rows: 2, columns: 2, format: "brackets" });
    });
    fireEvent.change(screen.getByLabelText("Entry character"), {
      target: { value: "W" },
    });
    await waitForMatrixUpdate();
    await waitFor(() =>
      expect(selectedMatrix()?.settings.entrySymbol).toBe("W"),
    );
    const source = matrixLatex(selectedMatrix()!.settings);
    for (const suffix of ["1,1", "1,2", "2,1", "2,2"]) {
      expect(source).toContain(`W_{${suffix}}`);
    }
    const { svg } = await renderLatex(
      { ...sampleLatex(), source },
      h.app.ownerDocument,
    );
    expect(svg.querySelectorAll('[data-mml-node="msub"]')).toHaveLength(4);
    const restored = restoreElements(h.elements, null);
    expect(getMatrixGroup(restored, restored)?.settings.entrySymbol).toBe("W");
    for (const entrySymbol of ["&", "\\", "_", "^", "~", "α"]) {
      const { svg } = await renderLatex(
        {
          ...sampleLatex(),
          source: matrixLatex({
            rows: 1,
            columns: 2,
            format: "brackets",
            entrySymbol,
          }),
        },
        h.app.ownerDocument,
      );
      expect(svg.querySelectorAll('[data-mml-node="msub"]')).toHaveLength(2);
    }
    const count = h.elements.length;
    await expect(
      saveMatrix(
        h.app,
        { rows: 2, columns: 2, format: "brackets", entrySymbol: "ab" },
        selectedMatrix()!.groupId,
      ),
    ).rejects.toThrow("one non-space");
    expect(h.elements).toHaveLength(count);
  });

  it("asks for dimensions and format before inserting square, editable cells", async () => {
    await render(<Excalidraw />);
    fireEvent.click(screen.getByTestId("toolbar-maths"));
    fireEvent.click(screen.getByTestId("toolbar-matrix"));
    expect(h.elements).toHaveLength(0);
    const dialog = within(screen.getByTestId("matrix-properties"));
    fireEvent.change(dialog.getByLabelText("Rows"), { target: { value: "2" } });
    fireEvent.change(dialog.getByLabelText("Columns"), {
      target: { value: "4" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Insert matrix" }));
    await waitFor(() => expect(h.state.openDialog).toBeNull());
    const group = selectedMatrix()!;
    expect(group.settings).toMatchObject({
      rows: 2,
      columns: 4,
      format: "cells",
    });
    const cells = group.members.filter(
      (element) => element.type === "rectangle",
    );
    expect(cells).toHaveLength(8);
    expect(cells.every((cell) => cell.width === cell.height)).toBe(true);
    expect(cells[4].x).toBe(cells[0].x);
    expect(cells[4].y).toBe(cells[0].y + cells[0].height);
    expect(
      group.members.filter(
        (element) => element.type === "text" && element.containerId,
      ),
    ).toHaveLength(8);
    const restored = restoreElements(h.elements, null);
    expect(getMatrixGroup(restored, restored)?.settings).toEqual(
      group.settings,
    );
  });

  it("resizes while retaining values and identities, and undoes/redoes in one step", async () => {
    await render(<Excalidraw />);
    await act(async () => {
      await saveMatrix(h.app, { rows: 2, columns: 2, format: "cells" });
    });
    const group = selectedMatrix()!;
    const cell = group.members[0];
    const label = group.members[1];
    if (label.type !== "text") {
      throw new Error("Expected a bound cell label");
    }
    API.updateElement(label, { text: "42", originalText: "42" });
    API.updateElement(cell, { strokeColor: "#e03131" });
    fireEvent.change(screen.getByLabelText("Columns"), {
      target: { value: "3" },
    });
    await waitForMatrixUpdate();
    await waitFor(() => expect(selectedMatrix()?.settings.columns).toBe(3));
    expect(selectedMatrix()!.members[0]).toMatchObject({
      id: cell.id,
      strokeColor: "#e03131",
    });
    expect(selectedMatrix()!.members[1]).toMatchObject({
      id: label.id,
      originalText: "42",
      containerId: cell.id,
    });
    API.executeAction(createUndoAction(h.history));
    expect(
      getMatrixGroup(h.elements, [
        h.elements.find((element) => element.id === cell.id)!,
      ])?.settings.columns,
    ).toBe(2);
    API.executeAction(createRedoAction(h.history));
    expect(selectedMatrix()?.settings.columns).toBe(3);
  });

  it("renders proper math and changes between all three formats", async () => {
    await render(<Excalidraw />);
    await act(async () => {
      await saveMatrix(h.app, { rows: 2, columns: 3, format: "cells" });
    });
    const groupId = selectedMatrix()!.groupId;
    for (const format of ["brackets", "dimensions", "cells"] as const) {
      fireEvent.click(
        screen.getByRole("radio", { name: matrixFormatLabels[format] }),
      );
      await waitForMatrixUpdate();
      await waitFor(() =>
        expect(selectedMatrix()?.settings.format).toBe(format),
      );
      const group = selectedMatrix()!;
      expect(group.groupId).toBe(groupId);
      if (format !== "cells") {
        expect(group.members).toHaveLength(1);
        const image = group.members[0];
        expect(image.type).toBe("image");
        if (image.type === "image") {
          expect(h.app.api.getFiles()[image.fileId!].mimeType).toBe(
            "image/svg+xml",
          );
        }
      }
    }
    expect(matrixLatex({ rows: 2, columns: 3, format: "brackets" })).toContain(
      "a_{2,3}",
    );
    expect(matrixLatex({ rows: 2, columns: 3, format: "dimensions" })).toBe(
      String.raw`A \in \mathbb{R}^{2 \times 3}`,
    );
  });

  it("keeps duplicates independent and rejects invalid or locked edits", async () => {
    await render(<Excalidraw />);
    await act(async () => {
      await saveMatrix(h.app, { rows: 1, columns: 3, format: "cells" });
    });
    const original = selectedMatrix()!;
    API.executeAction(actionDuplicateSelection);
    const duplicate = selectedMatrix()!;
    expect(duplicate.groupId).not.toBe(original.groupId);
    await act(async () => {
      await saveMatrix(
        h.app,
        { rows: 3, columns: 1, format: "cells" },
        duplicate.groupId,
      );
    });
    expect(getMatrixGroup(h.elements, original.members)?.settings.rows).toBe(1);
    const count = h.elements.length;
    await expect(
      saveMatrix(
        h.app,
        { rows: 21, columns: 20, format: "cells" },
        duplicate.groupId,
      ),
    ).rejects.toThrow("400");
    expect(h.elements).toHaveLength(count);
    API.updateElement(selectedMatrix()!.members[0], { locked: true });
    await expect(
      saveMatrix(
        h.app,
        { rows: 2, columns: 2, format: "cells" },
        duplicate.groupId,
      ),
    ).rejects.toThrow("no longer editable");
    for (const rows of [0, -1, 1.5, NaN, Infinity, 10001]) {
      expect(() =>
        validateMatrixSettings({ rows, columns: 2, format: "cells" }),
      ).toThrow();
    }
    expect(
      validateMatrixSettings({
        rows: 10000,
        columns: 10000,
        format: "dimensions",
      }).rows,
    ).toBe(10000);
  });
});
