import React from "react";

import { newElementWith } from "@excalidraw/element";

import { Excalidraw } from "../index";
import { actionChangeStrokeColor } from "../actions";
import {
  defaultLoopSettings,
  getLoopData,
  getLoopGroup,
  saveLoop,
} from "../components/Loop/data";

import { act, fireEvent, render, screen } from "./test-utils";
import { Keyboard, Pointer } from "./helpers/ui";

const { h } = window;
const nodes = () =>
  h.elements.filter(
    (element) => !element.isDeleted && getLoopData(element)?.role === "node",
  );

describe("Loop diagrams", () => {
  it("ungroups into ordinary elements and restores the loop with undo", async () => {
    await render(<Excalidraw handleKeyboardGlobally />);
    let groupId = "";
    act(() => {
      groupId = saveLoop(h.app, defaultLoopSettings)!;
    });
    const node = nodes()[1];
    const label = h.elements.find(
      (element) => element.type === "text" && element.containerId === node.id,
    )!;
    act(() => {
      h.app.scene.replaceAllElements(
        h.elements.map((element) =>
          element.id === node.id
            ? newElementWith(element, {
                customData: { ...element.customData, example: "keep" },
              })
            : element,
        ),
      );
    });
    fireEvent.click(screen.getByRole("button", { name: "Ungroup loop" }));
    expect(screen.queryByTestId("loop-properties")).toBeNull();
    expect(h.elements.filter((element) => !element.isDeleted)).toHaveLength(13);
    expect(
      h.elements.every(
        (element) =>
          !element.groupIds.includes(groupId) && !getLoopData(element),
      ),
    ).toBe(true);
    expect(
      h.elements.find((element) => element.id === node.id)?.customData?.example,
    ).toBe("keep");
    expect(h.elements.find((element) => element.id === label.id)).toMatchObject(
      { containerId: node.id },
    );
    Keyboard.undo();
    expect(
      getLoopGroup(h.elements, [
        h.elements.find((element) => element.id === node.id)!,
      ])?.groupId,
    ).toBe(groupId);
    Keyboard.redo();
    expect(h.elements.every((element) => !getLoopData(element))).toBe(true);
    const mouse = new Pointer("mouse");
    mouse.clickAt(node.x + 10, node.y + 10);
    expect(Object.keys(h.state.selectedElementIds)).toEqual([node.id]);
  });
  it("keeps a single shape selected after creation, count blur, and layout updates", async () => {
    await render(<Excalidraw handleKeyboardGlobally />);
    let groupId = "";
    act(() => {
      groupId = saveLoop(h.app, defaultLoopSettings)!;
    });
    expect(Object.keys(h.state.selectedElementIds)).toEqual([nodes()[0].id]);
    const node = nodes()[2];
    const mouse = new Pointer("mouse");
    mouse.clickAt(node.x + 10, node.y + 10);
    const count = screen.getByLabelText("Number of elements", {
      selector: 'input[type="number"]',
    });
    fireEvent.focus(count);
    fireEvent.blur(count);
    expect(Object.keys(h.state.selectedElementIds)).toEqual([node.id]);
    act(() => {
      saveLoop(h.app, { ...defaultLoopSettings, count: 6 }, groupId);
    });
    expect(Object.keys(h.state.selectedElementIds)).toEqual([node.id]);
    expect(h.state.selectedGroupIds).toEqual({});
    act(() => {
      h.app.actionManager.executeAction(actionChangeStrokeColor, "ui", {
        color: "#e03131",
      });
    });
    expect(
      h.elements.find((element) => element.id === node.id)?.strokeColor,
    ).toBe("#e03131");
    expect(
      nodes()
        .filter((element) => element.id !== node.id)
        .every((element) => element.strokeColor === "#1971c2"),
    ).toBe(true);
  });
  it("selects each member by its center after deselecting the loop", async () => {
    await render(<Excalidraw handleKeyboardGlobally />);
    act(() => {
      saveLoop(h.app, defaultLoopSettings);
    });
    const mouse = new Pointer("mouse");
    for (const node of nodes()) {
      mouse.clickAt(-1000, -1000);
      mouse.clickAt(node.x + node.width / 2, node.y + node.height / 2);
      expect(Object.keys(h.state.selectedElementIds)).toEqual([node.id]);
    }
  });
  it("selects and moves a single loop shape with a plain click and selects arrows for native editing", async () => {
    await render(<Excalidraw handleKeyboardGlobally />);
    act(() => {
      saveLoop(h.app, defaultLoopSettings);
    });
    const node = nodes()[1];
    const originalX = node.x;
    const others = nodes()
      .filter((element) => element.id !== node.id)
      .map((element) => ({ id: element.id, x: element.x, y: element.y }));
    const mouse = new Pointer("mouse");
    mouse.clickAt(node.x + 10, node.y + 10);
    expect(Object.keys(h.state.selectedElementIds)).toEqual([node.id]);
    expect(screen.getByTestId("loop-properties")).toBeTruthy();
    Keyboard.keyPress("ArrowRight");
    expect(
      h.elements.find((element) => element.id === node.id)!.x,
    ).toBeGreaterThan(originalX);
    others.forEach((element) =>
      expect(h.elements.find((item) => item.id === element.id)).toMatchObject(
        element,
      ),
    );
    const arrow = h.elements.find(
      (element) => !element.isDeleted && element.type === "arrow",
    )!;
    if (arrow.type !== "arrow") {
      throw new Error("Missing loop arrow");
    }
    mouse.clickAt(
      arrow.x + arrow.points[1][0] / 2,
      arrow.y + arrow.points[1][1] / 2,
    );
    expect(Object.keys(h.state.selectedElementIds)).toEqual([arrow.id]);
    expect(h.state.selectedLinearElement?.elementId).toBe(arrow.id);
    fireEvent.click(screen.getByRole("button", { name: "Select entire loop" }));
    expect(Object.keys(h.state.selectedElementIds)).toHaveLength(13);
  });

  it("creates from the toolbar and changes count through the properties panel", async () => {
    await render(<Excalidraw handleKeyboardGlobally />);
    fireEvent.click(screen.getByTestId("toolbar-flows"));
    fireEvent.click(screen.getByTestId("toolbar-loop"));
    expect(nodes()).toHaveLength(4);
    expect(screen.getByTestId("loop-properties")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "6 elements" }));
    expect(nodes()).toHaveLength(6);
    fireEvent.change(
      screen.getByLabelText("Number of elements", {
        selector: 'input[type="number"]',
      }),
      { target: { value: "12" } },
    );
    fireEvent.blur(
      screen.getByLabelText("Number of elements", {
        selector: 'input[type="number"]',
      }),
    );
    expect(nodes()).toHaveLength(12);
    Keyboard.undo();
    expect(nodes()).toHaveLength(6);
  });

  it("uses icon controls for shape and direction and validates custom counts", async () => {
    await render(<Excalidraw />);
    act(() => {
      saveLoop(h.app, defaultLoopSettings);
    });
    const panel = screen.getByTestId("loop-properties");
    expect(panel.firstElementChild).toBe(screen.getByTestId("loop-shape"));
    expect(panel.querySelector("select")).toBeNull();
    expect(panel.querySelector('input[type="checkbox"]')).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Ellipse" }));
    expect(nodes().every((element) => element.type === "ellipse")).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: "Counterclockwise" }));
    expect(getLoopGroup(h.elements, nodes())?.settings.clockwise).toBe(false);
    const count = screen.getByRole("spinbutton", {
      name: "Number of elements",
    });
    fireEvent.change(count, { target: { value: "0" } });
    fireEvent.blur(count);
    expect(nodes()).toHaveLength(4);
    expect((count as HTMLInputElement).value).toBe("4");
    fireEvent.change(
      screen.getByRole("slider", { name: "Number of elements" }),
      {
        target: { value: "8" },
      },
    );
    expect(nodes()).toHaveLength(8);
    expect((count as HTMLInputElement).value).toBe("8");
  });

  it("keeps labels, IDs and styling when adding items and changing shape", async () => {
    await render(<Excalidraw />);
    let groupId = "";
    act(() => {
      groupId = saveLoop(h.app, defaultLoopSettings)!;
    });
    const node = nodes()[0];
    const label = h.elements.find(
      (element) => element.type === "text" && element.containerId === node.id,
    )!;
    act(() => {
      h.app.scene.replaceAllElements(
        h.elements.map((element) =>
          element.id === node.id
            ? newElementWith(element, { backgroundColor: "#ffc9c9" })
            : element.id === label.id && element.type === "text"
            ? newElementWith(element, { text: "Plan", originalText: "Plan" })
            : element,
        ),
      );
      saveLoop(
        h.app,
        { ...defaultLoopSettings, count: 8, shape: "ellipse" },
        groupId,
      );
    });
    expect(nodes()).toHaveLength(8);
    expect(nodes()[0]).toMatchObject({
      id: node.id,
      type: "ellipse",
      backgroundColor: "#ffc9c9",
    });
    expect(h.elements.find((element) => element.id === label.id)).toMatchObject(
      { text: "Plan", containerId: node.id },
    );
    act(() => {
      saveLoop(h.app, { ...defaultLoopSettings, count: 3 }, groupId);
    });
    expect(nodes()).toHaveLength(3);
    expect(
      h.elements.filter(
        (element) => !element.isDeleted && element.type === "text",
      ),
    ).toHaveLength(3);
  });

  it("automatically spaces a large count and leaves other loops unchanged", async () => {
    await render(<Excalidraw />);
    let first = "";
    act(() => {
      first = saveLoop(h.app, defaultLoopSettings)!;
      saveLoop(h.app, { ...defaultLoopSettings, count: 40 });
    });
    const group = getLoopGroup(h.elements, [
      nodes().find((element) => !element.groupIds.includes(first))!,
    ])!;
    expect(group.ring.width).toBeGreaterThan(defaultLoopSettings.radius * 2);
    const items = group.members.filter(
      (element) => !element.isDeleted && getLoopData(element)?.role === "node",
    );
    for (let index = 0; index < items.length; index++) {
      const a = items[index];
      const b = items[(index + 1) % items.length];
      expect(
        Math.abs(a.x - b.x) >= a.width || Math.abs(a.y - b.y) >= a.height,
      ).toBe(true);
    }
    act(() => {
      saveLoop(h.app, { ...defaultLoopSettings, count: 6 }, group.groupId);
    });
    expect(
      nodes().filter((element) => element.groupIds.includes(first)),
    ).toHaveLength(4);
    expect(() =>
      saveLoop(h.app, { ...defaultLoopSettings, count: 1 }, first),
    ).toThrow();
  });
});
