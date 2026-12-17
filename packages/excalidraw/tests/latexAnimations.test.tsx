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
import {
  sampleLatex,
  saveLatex,
  getLatexData,
  renderLatex,
} from "../components/Latex/data";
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
import { getLatexArtwork } from "../components/Latex/glyphs";
import { drawLatexTypingToCanvas } from "../renderer/latexGlyphAnimation";
import { blobToArrayBuffer, getDataURL_sync } from "../data/blob";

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
  it.each(["type-in", "type-out"])(
    "renders %s as whole vector glyphs, including superscripts and fraction rules",
    async (type) => {
      await render(<Excalidraw />);
      await act(async () => {
        await saveLatex(h.app, {
          ...sampleLatex(),
          source: String.raw`W_i^2 + \frac{a}{b}`,
        });
      });
      const original = h.app.scene.getNonDeletedElements()[0];
      if (original.type !== "image") {
        throw new Error("Missing formula");
      }
      const element = newElementWith(original, {
        customData: {
          ...h.elements[0].customData,
          latexAnimation: { type, speed: 1 },
        },
        scale: [-1, 1],
      });
      const image = document.createElement("img");
      image.src = h.app.api.getFiles()[element.fileId!].dataURL;
      const artwork = getLatexArtwork(image.src, document)!;
      expect(artwork.glyphs).toHaveLength(7);
      expect(getLatexData(element)?.glyphCount).toBe(7);
      const createPath = vi.fn((d: string) => ({ d } as unknown as Path2D));
      const context = {
        canvas: document.createElement("canvas"),
        save: vi.fn(),
        restore: vi.fn(),
        translate: vi.fn(),
        rotate: vi.fn(),
        scale: vi.fn(),
        transform: vi.fn(),
        beginPath: vi.fn(),
        rect: vi.fn(),
        clip: vi.fn(),
        fill: vi.fn(),
        stroke: vi.fn(),
      };
      for (let step = 0; step <= artwork.glyphs.length; step++) {
        context.fill.mockClear();
        const time = (step / artwork.glyphs.length) * 1500;
        expect(
          drawLatexTypingToCanvas(
            context as unknown as CanvasRenderingContext2D,
            element,
            time,
            10,
            20,
            0.6,
            {
              imageCache: new Map([
                [element.fileId!, { image, mimeType: "image/svg+xml" }],
              ]),
              theme: "light",
              renderEnvironment: {
                document,
                createPath,
                createCanvas: () => document.createElement("canvas"),
                createImage: () => document.createElement("img"),
              },
            },
          ),
        ).toBe(true);
        const visible =
          type === "type-in" ? step : artwork.glyphs.length - step;
        expect(context.fill).toHaveBeenCalledTimes(visible);
      }
      expect(createPath).toHaveBeenCalledTimes(artwork.glyphs.length);
      expect(context.rect).toHaveBeenCalledWith(
        0,
        0,
        element.width,
        element.height,
      );
      expect(context.scale).toHaveBeenCalledWith(-1, 1);
      expect(element.width).toBe(h.elements[0].width);
      const svg = createEquationAnimationSvg(
        element,
        document,
        document.createElementNS("http://www.w3.org/2000/svg", "use"),
        0,
        0,
        image.src,
      );
      const glyphs = [...svg.querySelectorAll("[data-latex-glyph]")];
      expect(glyphs).toHaveLength(7);
      expect(svg.querySelector("clipPath, image, use")).toBeNull();
      glyphs.forEach((glyph, index) => {
        const effect = glyph.querySelector("animate")!;
        expect(effect.getAttribute("attributeName")).toBe("opacity");
        expect(effect.getAttribute("calcMode")).toBe("discrete");
        expect(effect.getAttribute("values")).toBe(
          type === "type-in" ? "0;1;1" : "1;0;0",
        );
        const tick = type === "type-in" ? index + 1 : glyphs.length - index;
        expect(
          Number(effect.getAttribute("keyTimes")!.split(";")[1]),
        ).toBeCloseTo((tick / glyphs.length) * 0.75);
      });
      const html = await exportScene({
        type: "html",
        data: { elements: [element], files: h.app.api.getFiles() },
      });
      const markup = new TextDecoder().decode(await blobToArrayBuffer(html));
      expect(markup).toContain('data-latex-glyph="0"');
      expect(markup).not.toContain('attributeName="width"');
      const clip = {
        translate: vi.fn(),
        rotate: vi.fn(),
        beginPath: vi.fn(),
        rect: vi.fn(),
        clip: vi.fn(),
      };
      applyEquationAnimationToCanvas(
        clip as unknown as CanvasRenderingContext2D,
        element,
        750,
        0,
        0,
      );
      expect(clip.clip).not.toHaveBeenCalled();
    },
  );

  it.each(["Caveat", "Patrick Hand"] as const)(
    "keeps both %s ink impressions in each character and preserves its transforms",
    async (handFont) => {
      const result = await renderLatex(
        {
          ...sampleLatex(),
          source: String.raw`x^2 + \frac{a}{b}`,
          style: "handdrawn",
          handFont,
        },
        document,
      );
      const uri = getDataURL_sync(
        new XMLSerializer().serializeToString(result.svg),
        "image/svg+xml",
      );
      const artwork = getLatexArtwork(uri, document)!;
      expect(artwork.glyphs).toHaveLength(6);
      expect(
        artwork.glyphs.slice(0, 5).every((glyph) => glyph.length === 2),
      ).toBe(true);
      expect(artwork.glyphs[0][1].opacity).toBe(0.12);
      expect(artwork.glyphs[0][0].matrix).not.toEqual(
        artwork.glyphs[1][0].matrix,
      );
      expect(artwork.glyphs.at(-1)![0].strokeWidth).toBeGreaterThan(0);
    },
  );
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
