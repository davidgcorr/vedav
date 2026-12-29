import React from "react";
import { within } from "@testing-library/react";

import { Excalidraw } from "../index";
import {
  getArrayGroup,
  parseArrayValues,
  saveArray,
} from "../components/Array/data";
import { restoreElements } from "../data/restore";
import { createUndoAction, createRedoAction } from "../actions/actionHistory";
import { actionDuplicateSelection } from "../actions/actionDuplicateSelection";

import { API } from "./helpers/api";
import { Keyboard, Pointer, UI } from "./helpers/ui";
import {
  act,
  render,
  screen,
  fireEvent,
  waitFor,
  GlobalTestState,
} from "./test-utils";

const { h } = window;
const waitForArrayUpdate = () =>
  waitFor(() =>
    expect(screen.getByTestId("array-properties")).toHaveAttribute(
      "aria-busy",
      "false",
    ),
  );

const selectedArray = () =>
  getArrayGroup(
    h.elements,
    h.elements.filter((element) => h.state.selectedElementIds[element.id]),
  );

describe("rough arrays", () => {
  it("inherits smooth strokes for new cells and delimiters", async () => {
    await render(<Excalidraw />);
    API.setAppState({ currentItemRoughness: 0 });
    act(() =>
      saveArray(h.app, {
        values: ["1", "2"],
        vertical: false,
        indices: false,
        style: "brackets",
      }),
    );
    const group = selectedArray()!;
    expect(group.cells.every((cell) => cell.roughness === 0)).toBe(true);
    expect(
      group.members
        .filter((element) => element.type === "line")
        .every((element) => element.roughness === 0),
    ).toBe(true);
  });

  it("keeps explanations in hover help and custom delimiter controls on one row", async () => {
    await render(<Excalidraw />);
    fireEvent.click(screen.getByTestId("toolbar-maths"));
    fireEvent.click(screen.getByTestId("toolbar-array"));
    const panel = screen.getByTestId("array-properties");
    expect(within(panel).getAllByRole("textbox")[0]).toHaveAccessibleName(
      "Values",
    );
    expect(
      within(panel).queryByRole("button", { name: "Vector color" }),
    ).toBeNull();
    expect(
      within(panel).queryByRole("button", { name: "Cell background color" }),
    ).toBeNull();
    expect(within(panel).queryByText(/Separate values with spaces/)).toBeNull();
    const help = screen.getByRole("button", { name: "Vector help" });
    fireEvent.pointerEnter(help.closest(".diagram-help")!);
    expect(
      help.ownerDocument.querySelector(".excalidraw-tooltip"),
    ).toHaveTextContent("Separate values with spaces or commas");
    fireEvent.pointerLeave(help.closest(".diagram-help")!);
    fireEvent.click(screen.getByRole("radio", { name: "Custom delimiters" }));
    const delimiters = screen.getByRole("group", { name: "Delimiters" });
    const layout = screen.getByRole("group", { name: "Layout" });
    expect(
      delimiters.compareDocumentPosition(layout) &
        delimiters.ownerDocument.defaultView!.Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(within(delimiters).getAllByRole("radio")).toHaveLength(5);
    fireEvent.click(within(delimiters).getByRole("radio", { name: "[ ]" }));
    await waitForArrayUpdate();
    expect(selectedArray()!.settings).toMatchObject({
      openingDelimiter: "[",
      closingDelimiter: "]",
    });
    const opening = screen.getByLabelText("Opening delimiter");
    expect(opening.closest(".array-properties__delimiter-fields")).toHaveClass(
      "array-properties__delimiter-fields",
    );
    expect(
      screen
        .getByLabelText("Closing delimiter")
        .closest(".array-properties__delimiter-fields"),
    ).toBe(opening.closest(".array-properties__delimiter-fields"));
    const indices = screen.getByRole("button", {
      name: "Show indices (from 0)",
    });
    expect(indices).toHaveAttribute("aria-pressed", "true");
    expect(within(panel).queryByText("Show indices (from 0)")).toBeNull();
    const stroke = screen.getByRole("button", { name: "Stroke" });
    expect(
      indices.compareDocumentPosition(stroke) &
        indices.ownerDocument.defaultView!.Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      screen
        .getByLabelText("Value separator (horizontal)")
        .closest(".array-properties__delimiter-fields"),
    ).toBe(opening.closest(".array-properties__delimiter-fields"));
  });
  it("uses the native color palette without revealing square cells in a bracketed vector", async () => {
    await render(<Excalidraw />);
    fireEvent.click(screen.getByTestId("toolbar-maths"));
    fireEvent.click(screen.getByTestId("toolbar-array"));
    fireEvent.click(
      screen.getByRole("radio", { name: "Parentheses (values)" }),
    );
    await waitForArrayUpdate();
    const palette = screen
      .getByRole("button", { name: "Stroke" })
      .closest(".color-picker-container")!;
    fireEvent.click(
      within(palette as HTMLElement).getByRole("button", { name: "#e03131" }),
    );
    await waitForArrayUpdate();
    const group = selectedArray()!;
    expect(
      group.cells.every((cell) => cell.strokeColor === "transparent"),
    ).toBe(true);
    expect(
      group.members
        .filter((element) => element.type === "text" || element.type === "line")
        .every((element) => element.strokeColor === "#e03131"),
    ).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: "Square cells" }));
    await waitForArrayUpdate();
    expect(
      selectedArray()!.cells.every((cell) => cell.strokeColor === "#e03131"),
    ).toBe(true);
  });
  it("switches between editable cells, parentheses, and arbitrary custom delimiters without losing values or cell styling", async () => {
    await render(<Excalidraw />);
    fireEvent.click(screen.getByTestId("toolbar-maths"));
    fireEvent.click(screen.getByTestId("toolbar-array"));
    const original = selectedArray()!;
    const cell = original.cells[0];
    API.updateElement(cell, {
      strokeColor: "#e03131",
      backgroundColor: "#ffc9c9",
    });
    fireEvent.click(
      screen.getByRole("radio", { name: "Parentheses (values)" }),
    );
    await waitForArrayUpdate();
    expect(selectedArray()!.settings.style).toBe("brackets");
    expect(selectedArray()!.cells[0]).toMatchObject({
      id: cell.id,
      strokeColor: "transparent",
      backgroundColor: "transparent",
    });
    const decorations = () =>
      selectedArray()!.members.filter(
        (element) => element.customData?.arrayDecoration !== undefined,
      );
    expect(
      decorations().filter((element) => element.type === "line"),
    ).toHaveLength(2);
    expect(
      decorations().filter((element) => element.type === "text"),
    ).toHaveLength(4);
    fireEvent.click(screen.getByRole("radio", { name: "Custom delimiters" }));
    fireEvent.change(screen.getByLabelText("Opening delimiter"), {
      target: { value: "BEGIN" },
    });
    fireEvent.change(screen.getByLabelText("Closing delimiter"), {
      target: { value: "END" },
    });
    fireEvent.change(screen.getByLabelText("Value separator (horizontal)"), {
      target: { value: ";" },
    });
    await waitForArrayUpdate();
    expect(
      decorations()
        .filter((element) => element.type === "text")
        .map((element) => element.type === "text" && element.originalText),
    ).toEqual([";", ";", ";", ";", "BEGIN", "END"]);
    fireEvent.change(screen.getByLabelText("Values"), {
      target: { value: '["-0.340", "0.125"]' },
    });
    await waitForArrayUpdate();
    expect(selectedArray()!.settings.values).toEqual(["-0.340", "0.125"]);
    const restored = restoreElements(h.elements, null);
    expect(getArrayGroup(restored, restored)!.settings).toMatchObject({
      style: "custom",
      openingDelimiter: "BEGIN",
      closingDelimiter: "END",
      separator: ";",
    });
    fireEvent.click(screen.getByRole("radio", { name: "Square cells" }));
    await waitForArrayUpdate();
    expect(selectedArray()!.cells[0]).toMatchObject({
      id: cell.id,
      strokeColor: "#e03131",
      backgroundColor: "#ffc9c9",
    });
    expect(decorations()).toHaveLength(0);
    expect(selectedArray()!.settings.values).toEqual(["-0.340", "0.125"]);
  });

  it("stretches parentheses around vertical values and supports undo of custom delimiter changes", async () => {
    await render(<Excalidraw />);
    fireEvent.click(screen.getByTestId("toolbar-maths"));
    fireEvent.click(screen.getByTestId("toolbar-array"));
    fireEvent.click(
      screen.getByRole("radio", { name: "Parentheses (values)" }),
    );
    fireEvent.click(screen.getByRole("radio", { name: "Vertical vector" }));
    await waitForArrayUpdate();
    const group = selectedArray()!;
    const opening = group.members.find(
      (element) => element.customData?.arrayDecoration === "opening",
    )!;
    expect(opening.height).toBe(group.cells.length * group.cells[0].height);
    expect(
      group.members.some((element) =>
        String(element.customData?.arrayDecoration).startsWith("separator:"),
      ),
    ).toBe(false);
    fireEvent.click(screen.getByRole("radio", { name: "Custom delimiters" }));
    await waitForArrayUpdate();
    API.executeAction(createUndoAction(h.history));
    await waitForArrayUpdate();
    expect(selectedArray()!.settings.style).toBe("brackets");
    expect(
      screen.getByRole("radio", { name: "Parentheses (values)" }),
    ).toBeChecked();
    expect(() =>
      saveArray(
        h.app,
        {
          ...group.settings,
          style: "custom",
          openingDelimiter: "x".repeat(17),
        },
        group.groupId,
      ),
    ).toThrow("16 characters");
  });
  it("keeps typing focus and source formatting, and follows undo without reapplying the edit", async () => {
    await render(<Excalidraw />);
    fireEvent.click(screen.getByTestId("toolbar-maths"));
    fireEvent.click(screen.getByTestId("toolbar-array"));
    expect(screen.queryByRole("button", { name: "Apply array" })).toBeNull();
    const editor = screen.getByLabelText("Values");
    act(() => editor.focus());
    const source = '["0.340", "-1.0"]';
    fireEvent.change(editor, { target: { value: source } });
    await waitForArrayUpdate();
    expect(screen.getByLabelText("Values")).toBe(editor);
    expect(editor.ownerDocument.activeElement).toBe(editor);
    expect(editor).toHaveValue(source);
    API.executeAction(createUndoAction(h.history));
    await waitForArrayUpdate();
    expect(selectedArray()!.settings.values).toEqual(["1", "2", "3", "4", "5"]);
    expect(screen.getByLabelText("Values")).toHaveValue(
      '["1","2","3","4","5"]',
    );
  });
  it("keeps signed decimals and scientific notation in plain and quoted input", () => {
    expect(
      parseArrayValues(
        '"0.151", "-0.369", "0.102", "0.398", "-0.125", "0.261", "-0.048", "0.340", "-0.195", "0.179"',
      ),
    ).toEqual([
      "0.151",
      "-0.369",
      "0.102",
      "0.398",
      "-0.125",
      "0.261",
      "-0.048",
      "0.340",
      "-0.195",
      "0.179",
    ]);
    expect(
      parseArrayValues("0.151, -0.369; +0.102 | -.5 .25 1e-3 -2.5E+4"),
    ).toEqual(["0.151", "-0.369", "+0.102", "-.5", ".25", "1e-3", "-2.5E+4"]);
    expect(parseArrayValues('"-0.369"')).toEqual(["-0.369"]);
    expect(parseArrayValues("3D, v2, item123, 123abc")).toEqual([
      "3D",
      "v2",
      "item123",
      "123abc",
    ]);
  });

  it.each([
    '"0.151", "-0.369", "0.102", "0.398", "-0.125", "0.261", "-0.048", "0.340", "-0.195", "0.179"',
    "[0.151, -0.369, 0.102, 0.398, -0.125, 0.261, -0.048, 0.340, -0.195, 0.179]",
  ])(
    "applies a floating point vector without splitting numbers: %s",
    async (source) => {
      await render(<Excalidraw />);
      fireEvent.click(screen.getByTestId("toolbar-maths"));
      fireEvent.click(screen.getByTestId("toolbar-array"));
      fireEvent.change(screen.getByLabelText("Values"), {
        target: { value: source },
      });
      await waitForArrayUpdate();
      expect(selectedArray()!.cells).toHaveLength(10);
      expect(selectedArray()!.settings.values.map(Number)).toEqual([
        0.151, -0.369, 0.102, 0.398, -0.125, 0.261, -0.048, 0.34, -0.195, 0.179,
      ]);
    },
  );

  it("renders the array icon at toolbar scale and inserts with V", async () => {
    await render(<Excalidraw />);
    fireEvent.click(screen.getByTestId("toolbar-maths"));
    const button = screen.getByTestId("toolbar-array");
    const icon = button.querySelector("svg")!;
    expect(icon).toHaveAttribute("viewBox", "0 0 24 24");
    expect(icon).toHaveAttribute("stroke", "currentColor");
    expect(button).toHaveAttribute("title", "Insert array / vector (V)");
    Keyboard.keyPress("v", GlobalTestState.interactiveCanvas);
    expect(selectedArray()?.settings.values).toEqual(["1", "2", "3", "4", "5"]);
    const count = h.elements.length;
    fireEvent.keyDown(screen.getByLabelText("Values"), { key: "v" });
    expect(h.elements).toHaveLength(count);
  });

  it("splits phrases on whitespace and punctuation while preserving explicit JSON cells", () => {
    expect(parseArrayValues("42")).toEqual(["42"]);
    expect(parseArrayValues("The cat is red")).toEqual([
      "The",
      "cat",
      "is",
      "red",
    ]);
    expect(parseArrayValues('"The cat is red"')).toEqual([
      "The",
      "cat",
      "is",
      "red",
    ]);
    expect(parseArrayValues("  The, cat. is; red!?  ")).toEqual([
      "The",
      "cat",
      "is",
      "red",
    ]);
    expect(parseArrayValues("café—猫…rojo / blue | green + violet")).toEqual([
      "café",
      "猫",
      "rojo",
      "blue",
      "green",
      "violet",
    ]);
    expect(parseArrayValues('["The cat", "a,b", "", -1.5]')).toEqual([
      "The cat",
      "a,b",
      "",
      "-1.5",
    ]);
    expect(() => parseArrayValues(" , . ; ")).toThrow();
    expect(() => parseArrayValues(" ")).toThrow();
    expect(() => parseArrayValues(Array(101).fill("word").join(" "))).toThrow();
    expect(parseArrayValues("1, 2, , 4")).toEqual(["1", "2", "4"]);
    expect(parseArrayValues("a\tb\nc")).toEqual(["a", "b", "c"]);
    expect(parseArrayValues('["a,b", 0, false, null]')).toEqual([
      "a,b",
      "0",
      "false",
      "null",
    ]);
    expect(() => parseArrayValues("[]")).toThrow();
    expect(() => parseArrayValues('[{"nested":1}]')).toThrow();
    expect(() =>
      parseArrayValues(JSON.stringify(Array(101).fill(1))),
    ).toThrow();
  });

  it("updates phrase cells automatically while typing", async () => {
    await render(<Excalidraw />);
    fireEvent.click(screen.getByTestId("toolbar-maths"));
    fireEvent.click(screen.getByTestId("toolbar-array"));
    fireEvent.change(screen.getByLabelText("Values"), {
      target: { value: "The cat is red" },
    });
    await waitForArrayUpdate();
    expect(selectedArray()!.settings.values).toEqual([
      "The",
      "cat",
      "is",
      "red",
    ]);
    expect(selectedArray()!.cells).toHaveLength(4);
    fireEvent.change(screen.getByLabelText("Values"), {
      target: { value: "The, cat. is; red!" },
    });
    await waitForArrayUpdate();
    expect(selectedArray()!.settings.values).toEqual([
      "The",
      "cat",
      "is",
      "red",
    ]);
    fireEvent.change(screen.getByLabelText("Values"), {
      target: { value: " ... " },
    });
    await waitForArrayUpdate();
    expect(screen.getByRole("alert")).toHaveTextContent("1–100 values");
    expect(selectedArray()!.settings.values).toEqual([
      "The",
      "cat",
      "is",
      "red",
    ]);
  });

  it("inserts editable bound cells and applies vector layout and indices", async () => {
    await render(<Excalidraw />);
    fireEvent.click(screen.getByTestId("toolbar-maths"));
    fireEvent.click(screen.getByTestId("toolbar-array"));
    const group = selectedArray()!;
    expect(group.cells).toHaveLength(5);
    expect(group.cells.every((cell) => cell.roughness === 1)).toBe(true);
    expect(
      group.members.filter(
        (element) => element.type === "text" && element.containerId,
      ),
    ).toHaveLength(5);
    expect(group.cells[1].x).toBeGreaterThan(group.cells[0].x);
    fireEvent.change(screen.getByLabelText("Values"), {
      target: { value: "[10, 20, 30]" },
    });
    fireEvent.click(screen.getByRole("radio", { name: "Vertical vector" }));
    fireEvent.click(screen.getByLabelText("Show indices (from 0)"));
    await waitForArrayUpdate();
    const vector = selectedArray()!;
    expect(vector.settings).toMatchObject({
      values: ["10", "20", "30"],
      vertical: true,
      indices: false,
    });
    expect(vector.cells[1].x).toBe(vector.cells[0].x);
    expect(vector.cells[1].y).toBeGreaterThan(vector.cells[0].y);
    expect(vector.members).toHaveLength(6);
    expect(h.elements.filter((element) => !element.isDeleted)).toHaveLength(6);
  });

  it("undoes and redoes array edits as a single operation", async () => {
    await render(<Excalidraw />);
    fireEvent.click(screen.getByTestId("toolbar-maths"));
    fireEvent.click(screen.getByTestId("toolbar-array"));
    const group = selectedArray()!;
    fireEvent.change(screen.getByLabelText("Values"), {
      target: { value: "a, b" },
    });
    await waitForArrayUpdate();
    expect(selectedArray()!.settings.values).toEqual(["a", "b"]);
    API.executeAction(createUndoAction(h.history));
    expect(
      getArrayGroup(h.elements, [
        h.elements.find((element) => element.id === group.cells[0].id)!,
      ])?.settings.values,
    ).toEqual(["1", "2", "3", "4", "5"]);
    API.executeAction(createRedoAction(h.history));
    expect(selectedArray()!.settings.values).toEqual(["a", "b"]);
  });

  it("retains cell identity, individual styles, size, rotation and canvas text edits", async () => {
    await render(<Excalidraw />);
    fireEvent.click(screen.getByTestId("toolbar-maths"));
    fireEvent.click(screen.getByTestId("toolbar-array"));
    const group = selectedArray()!;
    const cell = group.cells[0];
    const text = group.members.find(
      (element) => element.type === "text" && element.containerId === cell.id,
    )!;
    API.updateElement(cell, {
      strokeColor: "#e03131",
      roughness: 2,
      width: 120,
      angle: (Math.PI / 4) as typeof cell.angle,
    });
    if (text.type === "text") {
      new Pointer("mouse").doubleClickOn(text);
      await UI.editText(text, "edited");
      API.setSelectedElements(group.cells);
    }
    await waitFor(() =>
      expect(screen.getByLabelText("Values")).toHaveValue(
        '["edited","2","3","4","5"]',
      ),
    );
    fireEvent.change(screen.getByLabelText("Values"), {
      target: { value: "x, y" },
    });
    await waitForArrayUpdate();
    const saved = selectedArray()!;
    expect(saved.cells[0].id).toBe(cell.id);
    expect(saved.cells[0].strokeColor).toBe("#e03131");
    expect(saved.cells[1].strokeColor).toBe(group.cells[1].strokeColor);
    expect(saved.cells[0].roughness).toBe(2);
    expect(saved.cells[0].width).toBeGreaterThanOrEqual(120);
    expect(saved.cells[0].angle).toBe(Math.PI / 4);
    expect(saved.members.find((element) => element.id === text.id)?.type).toBe(
      "text",
    );
    expect(new Set(h.elements.map((element) => element.id)).size).toBe(
      h.elements.length,
    );
  });

  it("keeps duplicate arrays independent and rejects invalid input without changing the scene", async () => {
    await render(<Excalidraw />);
    fireEvent.click(screen.getByTestId("toolbar-maths"));
    fireEvent.click(screen.getByTestId("toolbar-array"));
    const original = selectedArray()!;
    API.executeAction(actionDuplicateSelection);
    const duplicate = selectedArray()!;
    expect(duplicate.groupId).not.toBe(original.groupId);
    fireEvent.change(screen.getByLabelText("Values"), {
      target: { value: "[]" },
    });
    await waitForArrayUpdate();
    expect(screen.getByRole("alert")).toHaveTextContent("1–100 values");
    expect(selectedArray()!.settings.values).toHaveLength(5);
    fireEvent.change(screen.getByLabelText("Values"), {
      target: { value: "x, y" },
    });
    await waitForArrayUpdate();
    expect(selectedArray()!.settings.values).toEqual(["x", "y"]);
    expect(getArrayGroup(h.elements, original.cells)?.settings.values).toEqual([
      "1",
      "2",
      "3",
      "4",
      "5",
    ]);
  });
});
