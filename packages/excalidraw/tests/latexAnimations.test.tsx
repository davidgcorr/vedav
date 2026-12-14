import React from "react";
import { within } from "@testing-library/react";
import {
  equationAnimationFrame,
  getEquationAnimation,
  getEquationAnimationSteps,
  isMeasurableElement,
  newElementWith,
} from "@excalidraw/element";

import { Excalidraw } from "../index";
import { sampleLatex, saveLatex, getLatexData } from "../components/Latex/data";
import {
  createShapePreset,
  defaultPresetSettings,
} from "../components/ShapePresets/data";
import {
  applyEquationAnimationToCanvas,
  createEquationAnimationSvg,
} from "../renderer/equationAnimation";
import { hasElementAnimation } from "../renderer/shapeAnimation";
import { exportScene } from "../scene/export";
import { blobToArrayBuffer } from "../data/blob";

import { API } from "./helpers/api";
import { Keyboard } from "./helpers/ui";
import { act, fireEvent, render, screen, waitFor } from "./test-utils";

const { h } = window;
const animated = (type: string, speed = 1) =>
  newElementWith(
    API.createElement({
      type: "image",
      x: 100,
      y: 120,
      width: 200,
      height: 60,
    }),
    {
      customData: {
        latex: { ...sampleLatex(), glyphCount: 4 },
        latexAnimation: { type, speed },
      },
    },
  );

describe("equation animations and the Flows menu", () => {
  it("uses stepped reveal for typing and directional opacity for fades", () => {
    expect(equationAnimationFrame(animated("type-in"), 0).reveal).toBe(0);
    expect(equationAnimationFrame(animated("type-in"), 500).reveal).toBe(0.25);
    expect(equationAnimationFrame(animated("type-in"), 1600).reveal).toBe(1);
    expect(equationAnimationFrame(animated("type-out"), 500).reveal).toBe(0.75);
    expect(equationAnimationFrame(animated("type-out"), 1600).reveal).toBe(0);
    expect(
      equationAnimationFrame(animated("fade-in"), 750).opacity,
    ).toBeCloseTo(0.5);
    expect(
      equationAnimationFrame(animated("fade-out"), 750).opacity,
    ).toBeCloseTo(0.5);
    expect(equationAnimationFrame(animated("fade-in"), 1600).opacity).toBe(1);
    expect(equationAnimationFrame(animated("fade-out"), 1600).opacity).toBe(0);
    expect(getEquationAnimation(animated("bad-effect"))).toBeNull();
    expect(getEquationAnimation(animated("fade-in", Infinity))?.speed).toBe(1);
    expect(getEquationAnimationSteps(animated("type-in"))).toBe(4);
  });
  it("clips typing in the rotated equation coordinate system without changing document geometry", () => {
    const element = animated("type-in");
    const context = {
      translate: vi.fn(),
      rotate: vi.fn(),
      beginPath: vi.fn(),
      rect: vi.fn(),
      clip: vi.fn(),
    };
    expect(
      applyEquationAnimationToCanvas(
        context as unknown as CanvasRenderingContext2D,
        element,
        750,
        10,
        20,
      ),
    ).toBe(1);
    expect(context.rect).toHaveBeenCalledWith(-100, -30, 100, 60);
    expect(context.clip).toHaveBeenCalledTimes(1);
    expect(element.width).toBe(200);
    const svg = createEquationAnimationSvg(
      element,
      document,
      document.createElementNS("http://www.w3.org/2000/svg", "use"),
    );
    expect(
      svg.querySelector("clipPath animate")?.getAttribute("calcMode"),
    ).toBe("discrete");
    expect(svg.querySelector("animate")?.getAttribute("values")).toBe(
      "0;50;100;150;200;200",
    );
    expect(svg.querySelector("animate")?.getAttribute("dur")).toBe("2s");
  });
  it("edits source in the properties panel, preserves canvas scale and provides icon-only animation choices", async () => {
    await render(<Excalidraw handleKeyboardGlobally />);
    await act(async () => {
      await saveLatex(h.app, sampleLatex());
    });
    const id = h.elements[0].id;
    const original = getLatexData(h.elements[0])!;
    act(() =>
      h.app.api.updateScene({
        elements: h.elements.map((e) =>
          newElementWith(e, { width: e.width * 2, height: e.height * 2 }),
        ),
      }),
    );
    const panel = within(screen.getByTestId("latex-properties"));
    expect(panel.queryByLabelText("Font size")).toBeNull();
    expect(screen.queryByTestId("dimensions-actions")).toBeNull();
    fireEvent.change(panel.getByLabelText("LaTeX source"), {
      target: { value: "x^2 + y^2 = r^2" },
    });
    fireEvent.blur(panel.getByLabelText("LaTeX source"));
    await waitFor(() =>
      expect(getLatexData(h.elements[0])?.source).toBe("x^2 + y^2 = r^2"),
    );
    const metadata = getLatexData(h.elements[0])!;
    expect(h.elements[0].id).toBe(id);
    expect(h.elements[0].width / metadata.naturalWidth!).toBeCloseTo(2);
    expect(metadata.fontSize).toBe(original.fontSize);
    const types = within(screen.getByTestId("latex-animation-type"));
    expect(types.getAllByRole("radio")).toHaveLength(5);
    expect(types.queryByRole("combobox")).toBeNull();
    fireEvent.click(types.getByRole("radio", { name: "Type in" }));
    expect(getEquationAnimation(h.elements[0])?.type).toBe("type-in");
    expect(hasElementAnimation(h.elements[0])).toBe(true);
    fireEvent.change(screen.getByTestId("latex-animation-speed"), {
      target: { value: "3" },
    });
    expect(getEquationAnimation(h.elements[0])?.speed).toBe(3);
    Keyboard.undo();
    expect(getEquationAnimation(h.elements[0])?.speed).toBe(1);
    fireEvent.click(types.getByRole("radio", { name: "None" }));
    expect(hasElementAnimation(h.elements[0])).toBe(false);
  });
  it("shows a reactive source field at the top of the right sidebar", async () => {
    await render(<Excalidraw />);
    await act(async () => {
      await saveLatex(h.app, sampleLatex());
    });
    act(() =>
      h.app.api.updateScene({
        appState: { openSidebar: { name: "default", tab: "library" } },
      }),
    );
    const right = document.querySelector(".sidebar-latex-source")!;
    expect(right).not.toBeNull();
    const field = within(right as HTMLElement).getByLabelText("LaTeX source");
    fireEvent.change(field, { target: { value: "a^2 + b^2 = c^2" } });
    fireEvent.blur(field);
    await waitFor(() =>
      expect(getLatexData(h.elements[0])?.source).toBe("a^2 + b^2 = c^2"),
    );
    expect(
      within(screen.getByTestId("latex-properties")).getByLabelText(
        "LaTeX source",
      ),
    ).toHaveValue("a^2 + b^2 = c^2");
  });
  it("exports animation in HTML while keeping ordinary SVG fully visible", async () => {
    await render(<Excalidraw />);
    await act(async () => {
      await saveLatex(h.app, sampleLatex());
    });
    const element = newElementWith(h.app.scene.getNonDeletedElements()[0], {
      customData: {
        ...h.elements[0].customData,
        latexAnimation: { type: "fade-out", speed: 2 },
      },
    });
    const html = await exportScene({
      type: "html",
      data: { elements: [element], files: h.app.api.getFiles() },
    });
    const text = new TextDecoder().decode(await blobToArrayBuffer(html));
    expect(text).toContain("latex-equation-animation");
    expect(text).toContain('values="1;0;0"');
    expect(text).toContain('dur="1s"');
    const svg = await exportScene({
      type: "svg",
      data: { elements: [element], files: h.app.api.getFiles() },
    });
    expect(svg.querySelector("animate")).toBeNull();
    expect(svg.querySelector("image")).not.toBeNull();
  });
  it("keeps Maths elements dimension-free and groups flow tools in their own submenu", async () => {
    await render(<Excalidraw handleKeyboardGlobally />);
    const { elements } = createShapePreset(h.app, defaultPresetSettings);
    expect(elements.every((e) => !isMeasurableElement(e))).toBe(true);
    API.setElements(elements);
    API.setSelectedElements([...h.app.scene.getNonDeletedElements()]);
    expect(screen.queryByTestId("dimensions-actions")).toBeNull();
    fireEvent.click(screen.getByTestId("toolbar-maths"));
    expect(
      screen
        .getByTestId("toolbar-maths")
        .querySelector(".shape-presets__chevron"),
    ).not.toBeNull();
    expect(screen.queryByTestId("toolbar-loop")).toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByTestId("toolbar-flows"));
    expect(screen.getByTestId("toolbar-loop")).toBeInTheDocument();
    expect(screen.getByTestId("toolbar-mind-map")).toBeInTheDocument();
    const previous = h.elements.length;
    fireEvent.click(screen.getByRole("button", { name: "Flowchart" }));
    const inserted = h.elements.slice(previous);
    expect(inserted.filter((e) => e.type === "arrow")).toHaveLength(3);
    expect(inserted.filter((e) => e.type === "text")).toHaveLength(4);
    expect(inserted.every((e) => e.groupIds.length)).toBe(true);
    expect(
      inserted
        .filter((e) => e.type === "arrow")
        .every((e) => e.type === "arrow" && e.startBinding && e.endBinding),
    ).toBe(true);
  });
});
