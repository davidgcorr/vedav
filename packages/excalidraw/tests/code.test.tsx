import React from "react";
import { within } from "@testing-library/react";

import {
  codeLayout,
  codeRevealWidth,
  equationAnimationFrame,
  getCodeRevealRows,
  getEquationAnimation,
  getEquationAnimationDuration,
  isMeasurableElement,
  newElementWith,
} from "@excalidraw/element";

import { Excalidraw } from "../index";
import {
  codePalette,
  getCodeData,
  renderCode,
  sampleCode,
  saveCode,
  validateCode,
} from "../components/Code/data";
import { highlightCode } from "../components/Code/highlight";
import {
  createEquationAnimationSvg,
  applyEquationAnimationToCanvas,
} from "../renderer/equationAnimation";
import { exportScene } from "../scene/export";
import { blobToArrayBuffer } from "../data/blob";

import { act, fireEvent, render, screen, waitFor } from "./test-utils";
import { Keyboard } from "./helpers/ui";

const { h } = window;

describe("Code blocks", () => {
  it.each([
    ["javascript", 'const a = "//safe"; // comment\nreturn 42;'],
    ["typescript", "interface User { name: string }\nconst value = 2;"],
    ["python", 'def greet():\n    return "#safe" # comment'],
    ["sql", "SELECT name FROM users WHERE id = 42 -- comment"],
    ["css", "a { color: #fff; width: 12px; /* comment */ }"],
    ["html", '<div title="safe">Hello</div><!-- comment -->'],
    ["json", '{"name": "VeDav", "count": 42, "ok": true}'],
    ["bash", 'echo "#safe"\n# comment'],
  ] as const)(
    "preserves all %s source while assigning syntax colours",
    (language, source) => {
      const tokens = highlightCode(source, language);
      expect(tokens.map((token) => token.text).join("")).toBe(source);
      expect(tokens.some((token) => token.kind !== "text")).toBe(true);
      expect(
        tokens
          .filter((token) => token.kind === "string")
          .every((token) => !token.text.includes("comment")),
      ).toBe(true);
    },
  );

  it.each([false, true])(
    "changes block backgrounds through the standard picker (terminal: %s)",
    async (terminal) => {
      await render(<Excalidraw handleKeyboardGlobally />);
      await act(async () => {
        await saveCode(h.app, sampleCode(terminal));
      });
      const id = h.elements[0].id;
      const picker = within(screen.getByTestId("code-background"));
      fireEvent.click(picker.getByTestId("color-top-pick-#b2f2bb"));
      await waitFor(() =>
        expect(getCodeData(h.elements[0])?.backgroundColor).toBe("#b2f2bb"),
      );
      const data = getCodeData(h.elements[0])!;
      expect(
        (await renderCode(data, document)).svg
          .querySelector("rect")
          ?.getAttribute("fill"),
      ).toBe("#b2f2bb");
      expect(h.elements[0].backgroundColor).toBe("#b2f2bb");
      await act(async () => {
        await saveCode(
          h.app,
          { ...data, font: "Caveat", theme: terminal ? "light" : "dark" },
          id,
        );
      });
      expect(getCodeData(h.elements[0])?.backgroundColor).toBe("#b2f2bb");
      fireEvent.click(picker.getByTestId("color-top-pick-transparent"));
      await waitFor(() =>
        expect(getCodeData(h.elements[0])?.backgroundColor).toBe("transparent"),
      );
      expect(
        (await renderCode(getCodeData(h.elements[0])!, document)).svg
          .querySelector("rect")
          ?.getAttribute("fill"),
      ).toBe("none");
      expect(getCodeData(h.elements[0])?.font).toBe("Caveat");
      Keyboard.undo();
      expect(getCodeData(h.elements[0])?.backgroundColor).toBe("#b2f2bb");
      expect(h.elements[0].id).toBe(id);
      expect(() =>
        validateCode({
          ...data,
          backgroundColor: "url(https://example.com/image)",
        }),
      ).toThrow();
    },
  );

  it("creates safe portable artwork with syntax colours and distinct font outlines", async () => {
    const source = 'const value = "<script>alert(1)</script>";\n// example';
    const normal = await renderCode({ ...sampleCode(), source }, document);
    const hand = await renderCode(
      { ...sampleCode(), source, font: "Patrick Hand" },
      document,
    );
    const caveat = await renderCode(
      { ...sampleCode(), source, font: "Caveat" },
      document,
    );
    expect(
      normal.svg.querySelector("script, foreignObject, text, style"),
    ).toBeNull();
    expect(
      normal.svg.querySelector(`[fill="${codePalette.light.keyword}"]`),
    ).not.toBeNull();
    expect(
      normal.svg.querySelector(`[fill="${codePalette.light.string}"]`),
    ).not.toBeNull();
    expect(normal.svg.querySelector("path")?.getAttribute("d")).not.toBe(
      hand.svg.querySelector("path")?.getAttribute("d"),
    );
    expect(hand.svg.querySelector("path")?.getAttribute("d")).not.toBe(
      caveat.svg.querySelector("path")?.getAttribute("d"),
    );
    expect(normal.width).toBe(hand.width);
    expect(normal.height).toBe(hand.height);
    expect(
      validateCode({ ...sampleCode(), source: "\treturn 1;\r\n" }).source,
    ).toBe("    return 1;\n");
    expect(() =>
      validateCode({ ...sampleCode(), source: "a".repeat(12001) }),
    ).toThrow();
  });

  it("inserts from Code and reactively edits code, fonts, themes and animation with undo", async () => {
    await render(<Excalidraw handleKeyboardGlobally />);
    fireEvent.click(screen.getByTestId("toolbar-code"));
    fireEvent.click(screen.getByRole("button", { name: "Code block" }));
    await waitFor(() => expect(h.elements).toHaveLength(1));
    const id = h.elements[0].id;
    Keyboard.keyPress("Enter");
    expect(h.state.croppingElementId).toBeNull();
    expect(screen.getByRole("textbox", { name: "Code" })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Code" }), {
      key: "Escape",
    });
    expect(isMeasurableElement(h.elements[0])).toBe(false);
    act(() =>
      h.app.api.updateScene({
        elements: h.elements.map((element) =>
          newElementWith(element, {
            width: element.width * 2,
            height: element.height * 2,
          }),
        ),
      }),
    );
    const panel = within(screen.getByTestId("code-properties"));
    fireEvent.change(panel.getByRole("textbox", { name: "Code" }), {
      target: { value: 'print("hello")\nprint(42)' },
    });
    fireEvent.blur(panel.getByRole("textbox", { name: "Code" }));
    await waitFor(() =>
      expect(getCodeData(h.elements[0])?.source).toBe(
        'print("hello")\nprint(42)',
      ),
    );
    expect(
      h.elements[0].width / getCodeData(h.elements[0])!.naturalWidth!,
    ).toBeCloseTo(2);
    fireEvent.change(panel.getByRole("combobox", { name: "Language" }), {
      target: { value: "python" },
    });
    fireEvent.click(panel.getByRole("radio", { name: "Caveat" }));
    fireEvent.click(panel.getByRole("radio", { name: /^Dark$/ }));
    await waitFor(() =>
      expect(getCodeData(h.elements[0])).toMatchObject({
        language: "python",
        font: "Caveat",
        theme: "dark",
      }),
    );
    expect(h.elements[0].id).toBe(id);
    const types = within(screen.getByTestId("code-animation-type"));
    expect(types.getAllByRole("radio")).toHaveLength(5);
    fireEvent.click(types.getByRole("radio", { name: "Type in" }));
    expect(getEquationAnimation(h.elements[0])?.type).toBe("type-in");
    fireEvent.change(screen.getByTestId("code-animation-speed"), {
      target: { value: "3" },
    });
    expect(getEquationAnimation(h.elements[0])?.speed).toBe(3);
    Keyboard.undo();
    expect(getEquationAnimation(h.elements[0])?.speed).toBe(1);
    fireEvent.click(types.getByRole("radio", { name: "Fade out" }));
    expect(
      equationAnimationFrame(
        h.elements[0],
        getEquationAnimationDuration(h.elements[0]) * 0.8,
      ).opacity,
    ).toBe(0);
  });

  it("reveals multiline code in reading order in Canvas and animated SVG", async () => {
    await render(<Excalidraw />);
    await act(async () => {
      await saveCode(h.app, {
        ...sampleCode(),
        source: "ab\ncd",
        lineNumbers: false,
      });
    });
    const element = newElementWith(h.app.scene.getNonDeletedElements()[0], {
      customData: {
        ...h.elements[0].customData,
        codeAnimation: { type: "type-in", speed: 1 },
      },
    });
    const rows = getCodeRevealRows(element)!;
    expect(rows).toHaveLength(2);
    const first = equationAnimationFrame(
      element,
      getEquationAnimationDuration(element) * 0.3,
    );
    expect(codeRevealWidth(rows[0], first.reveal)).toBe(element.width);
    expect(codeRevealWidth(rows[1], first.reveal)).toBe(0);
    const second = equationAnimationFrame(
      element,
      getEquationAnimationDuration(element) * 0.6,
    );
    expect(codeRevealWidth(rows[1], second.reveal)).toBeGreaterThan(0);
    expect(codeRevealWidth(rows[1], second.reveal)).toBeLessThan(element.width);
    const context = {
      translate: vi.fn(),
      rotate: vi.fn(),
      beginPath: vi.fn(),
      rect: vi.fn(),
      clip: vi.fn(),
    };
    applyEquationAnimationToCanvas(
      context as unknown as CanvasRenderingContext2D,
      element,
      getEquationAnimationDuration(element) * 0.3,
      0,
      0,
    );
    expect(context.rect).toHaveBeenCalledTimes(2);
    expect(context.clip).toHaveBeenCalledTimes(1);
    const svg = createEquationAnimationSvg(
      element,
      document,
      document.createElementNS("http://www.w3.org/2000/svg", "use"),
    );
    expect(svg.querySelectorAll("clipPath rect animate")).toHaveLength(2);
    const exported = await exportScene({
      type: "html",
      data: { elements: [element], files: h.app.api.getFiles() },
    });
    expect(
      new TextDecoder().decode(await blobToArrayBuffer(exported)),
    ).toContain('data-effect="type-in"');
    const staticSvg = await exportScene({
      type: "svg",
      data: { elements: [element], files: h.app.api.getFiles() },
    });
    expect(staticSvg.querySelector("animate")).toBeNull();
    expect(staticSvg.querySelector("image")).not.toBeNull();
    expect(codeLayout("ab\ncd", false).height).toBe(element.height);
  });

  it.each(["type-in", "type-out"])(
    "keeps %s export frames consistent with Canvas, including blank lines",
    async (type) => {
      await render(<Excalidraw />);
      await act(async () => {
        await saveCode(h.app, { ...sampleCode(), source: "ab\n\ncd\n" });
      });
      const element = newElementWith(h.app.scene.getNonDeletedElements()[0], {
        customData: {
          ...h.elements[0].customData,
          codeAnimation: { type, speed: 1 },
        },
      });
      const rows = getCodeRevealRows(element)!;
      const svg = createEquationAnimationSvg(
        element,
        document,
        document.createElementNS("http://www.w3.org/2000/svg", "use"),
      );
      const animations = [...svg.querySelectorAll("clipPath animate")];
      for (let tick = 0; tick <= 14; tick++) {
        const time = (tick / 14) * getEquationAnimationDuration(element) * 0.8;
        const frame = equationAnimationFrame(element, time);
        animations.forEach((effect, rowIndex) => {
          const times = effect.getAttribute("keyTimes")!.split(";").map(Number);
          const values = effect.getAttribute("values")!.split(";").map(Number);
          const index = times.findLastIndex(
            (value) =>
              value <= time / getEquationAnimationDuration(element) + 1e-8,
          );
          expect(values[index]).toBeCloseTo(
            codeRevealWidth(rows[rowIndex], frame.reveal),
          );
        });
      }
    },
  );

  it("inserts terminal presets and refuses to edit locked or deleted blocks", async () => {
    await render(<Excalidraw />);
    fireEvent.click(screen.getByTestId("toolbar-code"));
    fireEvent.click(screen.getByRole("button", { name: "Terminal" }));
    await waitFor(() =>
      expect(getCodeData(h.elements[0])?.language).toBe("bash"),
    );
    const original = getCodeData(h.elements[0])!;
    const id = h.elements[0].id;
    act(() =>
      h.app.api.updateScene({
        elements: h.elements.map((element) =>
          newElementWith(element, { locked: true }),
        ),
      }),
    );
    await act(async () => {
      await saveCode(h.app, { ...original, source: "changed" }, id);
    });
    expect(getCodeData(h.elements[0])?.source).toBe(original.source);
    expect(screen.queryByTestId("code-properties")).toBeNull();
    act(() =>
      h.app.api.updateScene({
        elements: h.elements.map((element) =>
          newElementWith(element, { locked: false, isDeleted: true }),
        ),
      }),
    );
    await act(async () => {
      await saveCode(h.app, { ...original, source: "changed" }, id);
    });
    expect(h.elements[0].isDeleted).toBe(true);
    expect(getCodeData(h.elements[0])?.source).toBe(original.source);
  });
});
