import React from "react";
import {
  getCommonBounds,
  newElementWith,
  CaptureUpdateAction,
} from "@excalidraw/element";

import { Excalidraw } from "../index";
import { createWalls } from "../components/ShapePresets/walls";
import { getPresetData } from "../components/ShapePresets/data";
import {
  getWallSnapTargets,
  snapWallPoint,
} from "../components/ShapePresets/wallSnapping";
import {
  createFurniture,
  furnitureKinds,
  insertFurniture,
} from "../components/ShapePresets/furniture";

import { API } from "./helpers/api";
import { Keyboard } from "./helpers/ui";
import { act, fireEvent, render, screen } from "./test-utils";

const { h } = window;

describe("architecture snapping and furniture", () => {
  beforeEach(async () => {
    await render(<Excalidraw handleKeyboardGlobally />);
  });
  it("snaps to exact joints before axis alignments and uses a screen-sized tolerance", () => {
    expect(snapWallPoint([207, 100], [[200, 100]], { zoom: 1 }).joint).toEqual([
      200, 100,
    ]);
    expect(
      snapWallPoint([207, 100], [[200, 100]], { zoom: 2 }).joint,
    ).toBeNull();
    const horizontal = snapWallPoint([300, 105], [], {
      zoom: 1,
      from: [100, 100],
    });
    expect(horizontal.point).toEqual([300, 100]);
    expect(horizontal.guides).toHaveLength(1);
    expect(
      snapWallPoint([104, 300], [], { zoom: 1, from: [100, 100] }).point,
    ).toEqual([100, 300]);
    expect(
      snapWallPoint([204, 103], [[200, 104]], { zoom: 1, from: [100, 100] })
        .point,
    ).toEqual([200, 104]);
    expect(
      snapWallPoint([204, 103], [[200, 104]], {
        zoom: 1,
        from: [100, 100],
        forceAxis: true,
      }).point,
    ).toEqual([200, 100]);
    expect(
      snapWallPoint([204, 103], [[200, 104]], { zoom: 1, disabled: true }),
    ).toEqual({ point: [204, 103], joint: null, guides: [] });
  });
  it("aligns against non-adjacent joints and uses actual moved wall geometry", () => {
    const { elements } = createWalls(
      h.app,
      [
        [100, 100],
        [300, 100],
        [300, 300],
      ],
      20,
    );
    API.setElements(elements);
    expect(getWallSnapTargets(h.app)).toHaveLength(3);
    act(() =>
      h.app.api.updateScene({
        elements: h.elements.map((e) =>
          newElementWith(e, { x: e.x + 50, y: e.y + 20 }),
        ),
      }),
    );
    const targets = getWallSnapTargets(h.app);
    expect(targets).toEqual([
      [150, 120],
      [350, 120],
      [350, 320],
    ]);
    const result = snapWallPoint([155, 316], targets, { zoom: 1 });
    expect(result.point).toEqual([150, 320]);
    expect(result.guides).toHaveLength(2);
    expect(
      getWallSnapTargets(h.app, new Set(h.elements.map((e) => e.id))),
    ).toEqual([]);
  });
  it("starts new walls on other joints and draws horizontal and vertical walls without precise clicks", () => {
    const { elements, groupId } = createWalls(
      h.app,
      [
        [100, 200],
        [300, 200],
      ],
      20,
    );
    API.setElements(elements);
    fireEvent.click(screen.getByTestId("toolbar-architecture"));
    fireEvent.click(screen.getByRole("button", { name: "Wall" }));
    const canvas = h.app.interactiveCanvas!;
    const click = (x: number, y: number, altKey = false) =>
      fireEvent.pointerDown(canvas, {
        pointerId: 7,
        isPrimary: true,
        button: 0,
        clientX: x,
        clientY: y,
        altKey,
      });
    fireEvent.pointerMove(canvas, { clientX: 305, clientY: 204 });
    expect(screen.getByTestId("wall-snap-joint")).toBeInTheDocument();
    click(305, 204);
    click(500, 205);
    click(504, 400);
    const member = h.elements.find(
      (e) => !e.isDeleted && !e.groupIds.includes(groupId),
    )!;
    expect(getPresetData(member)?.wallPoints).toEqual([
      [300, 200],
      [500, 200],
      [500, 400],
    ]);
    fireEvent.pointerMove(canvas, { clientX: 506, clientY: 500, altKey: true });
    expect(screen.queryByTestId("wall-snap-guides")).not.toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Enter" });
  });
  it("snaps dragged joints to another wall run while retaining undo", () => {
    const primary = createWalls(
      h.app,
      [
        [100, 200],
        [300, 200],
        [300, 320],
        [100, 320],
      ],
      20,
      true,
    );
    const other = createWalls(
      h.app,
      [
        [400, 180],
        [500, 180],
      ],
      20,
    );
    API.setElements([...primary.elements, ...other.elements]);
    API.setSelectedElements(
      [...h.app.scene.getNonDeletedElements()].filter((e) =>
        e.groupIds.includes(primary.groupId),
      ),
    );
    act(() =>
      h.app.syncActionResult({
        appState: { openPopup: null },
        captureUpdate: CaptureUpdateAction.NEVER,
      }),
    );
    fireEvent.pointerDown(screen.getByTestId("wall-joint-1"), {
      pointerId: 9,
      isPrimary: true,
      button: 0,
      clientX: 300,
      clientY: 200,
    });
    fireEvent.pointerMove(window, { pointerId: 9, clientX: 405, clientY: 184 });
    expect(screen.getByTestId("wall-snap-joint")).toBeInTheDocument();
    fireEvent.pointerUp(window, { pointerId: 9 });
    const first = () =>
      h.elements.find(
        (e) => !e.isDeleted && e.groupIds.includes(primary.groupId),
      )!;
    expect(getPresetData(first())?.wallPoints?.[1]).toEqual([400, 180]);
    Keyboard.undo();
    expect(getPresetData(first())?.wallPoints?.[1]).toEqual([300, 200]);
  });
  it.each(furnitureKinds)(
    "creates an editable rough %s symbol with finite native geometry",
    (kind) => {
      act(() =>
        h.app.setAppState({
          currentItemRoughness: 2,
          currentItemStrokeColor: "#1971c2",
        }),
      );
      const { elements, groupId } = createFurniture(h.app, kind);
      expect(elements.length).toBeGreaterThan(1);
      expect(
        elements.every(
          (e) =>
            ["rectangle", "ellipse", "line", "arrow"].includes(e.type) &&
            e.groupIds[0] === groupId &&
            e.roughness === 2 &&
            e.strokeColor === "#1971c2" &&
            [e.x, e.y, e.width, e.height].every(Number.isFinite),
        ),
      ).toBe(true);
      const bounds = getCommonBounds(elements);
      expect(bounds[2] - bounds[0]).toBeGreaterThan(20);
      expect(bounds[3] - bounds[1]).toBeGreaterThan(20);
    },
  );
  it("offers furniture from Architecture and inserts it as one undoable native group", () => {
    fireEvent.click(screen.getByTestId("toolbar-architecture"));
    for (const name of [
      "Bed",
      "Sofa",
      "Dining table",
      "Chair",
      "Desk",
      "Toilet",
      "Sink",
      "Bathtub",
      "Stairs",
    ]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
    fireEvent.click(screen.getByRole("button", { name: "Bed" }));
    expect(h.elements).toHaveLength(6);
    expect(
      h.elements.every((e) => e.customData?.architectureAsset?.kind === "bed"),
    ).toBe(true);
    Keyboard.undo();
    expect(h.elements.filter((e) => !e.isDeleted)).toHaveLength(0);
    act(() => insertFurniture(h.app, "sofa"));
    expect(
      h.elements
        .filter((e) => !e.isDeleted)
        .every((e) => e.customData?.architectureAsset?.kind === "sofa"),
    ).toBe(true);
  });
});
