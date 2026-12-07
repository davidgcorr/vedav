import React from "react";

import { Excalidraw } from "../index";
import { getArrayGroup, parseArrayValues } from "../components/Array/data";
import { createUndoAction, createRedoAction } from "../actions/actionHistory";
import { actionDuplicateSelection } from "../actions/actionDuplicateSelection";

import { API } from "./helpers/api";
import { Keyboard, Pointer, UI } from "./helpers/ui";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  GlobalTestState,
} from "./test-utils";

const { h } = window;
const selectedArray = () =>
  getArrayGroup(
    h.elements,
    h.elements.filter((element) => h.state.selectedElementIds[element.id]),
  );

describe("rough arrays", () => {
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
      fireEvent.click(screen.getByTestId("toolbar-array"));
      fireEvent.change(screen.getByLabelText("Values"), {
        target: { value: source },
      });
      fireEvent.click(screen.getByRole("button", { name: "Apply array" }));
      expect(selectedArray()!.cells).toHaveLength(10);
      expect(selectedArray()!.settings.values.map(Number)).toEqual([
        0.151, -0.369, 0.102, 0.398, -0.125, 0.261, -0.048, 0.34, -0.195, 0.179,
      ]);
    },
  );

  it("renders the array icon at toolbar scale and inserts with Y", async () => {
    await render(<Excalidraw />);
    const button = screen.getByTestId("toolbar-array");
    const icon = button.querySelector("svg")!;
    expect(icon).toHaveAttribute("viewBox", "0 0 24 24");
    expect(icon).toHaveAttribute("stroke", "currentColor");
    expect(button).toHaveAttribute("title", "Insert array / vector (Y)");
    Keyboard.keyPress("y", GlobalTestState.interactiveCanvas);
    expect(selectedArray()?.settings.values).toEqual(["1", "2", "3", "4", "5"]);
    const count = h.elements.length;
    fireEvent.keyDown(screen.getByLabelText("Values"), { key: "y" });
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

  it("turns a phrase into individual cells when Apply is clicked", async () => {
    await render(<Excalidraw />);
    fireEvent.click(screen.getByTestId("toolbar-array"));
    fireEvent.change(screen.getByLabelText("Values"), {
      target: { value: "The cat is red" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply array" }));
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
    fireEvent.click(screen.getByRole("button", { name: "Apply array" }));
    expect(selectedArray()!.settings.values).toEqual([
      "The",
      "cat",
      "is",
      "red",
    ]);
    fireEvent.change(screen.getByLabelText("Values"), {
      target: { value: " ... " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply array" }));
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
    fireEvent.change(screen.getByLabelText("Layout"), {
      target: { value: "vertical" },
    });
    fireEvent.click(screen.getByLabelText("Show indices (from 0)"));
    fireEvent.click(screen.getByRole("button", { name: "Apply array" }));
    const vector = selectedArray()!;
    expect(vector.settings).toEqual({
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
    fireEvent.click(screen.getByTestId("toolbar-array"));
    const group = selectedArray()!;
    fireEvent.change(screen.getByLabelText("Values"), {
      target: { value: "a, b" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply array" }));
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
    fireEvent.click(screen.getByRole("button", { name: "Apply array" }));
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
    fireEvent.click(screen.getByTestId("toolbar-array"));
    const original = selectedArray()!;
    API.executeAction(actionDuplicateSelection);
    const duplicate = selectedArray()!;
    expect(duplicate.groupId).not.toBe(original.groupId);
    fireEvent.change(screen.getByLabelText("Values"), {
      target: { value: "[]" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply array" }));
    expect(screen.getByRole("alert")).toHaveTextContent("1–100 values");
    expect(selectedArray()!.settings.values).toHaveLength(5);
    fireEvent.change(screen.getByLabelText("Values"), {
      target: { value: "x, y" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply array" }));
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
