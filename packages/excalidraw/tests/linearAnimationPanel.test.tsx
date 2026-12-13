import React from "react";
import { within } from "@testing-library/react";

import { isLinearElement } from "@excalidraw/element";

import { animationSliderPosition } from "../components/AnimationParameterSlider";

import { Excalidraw } from "../index";
import { restoreElements } from "../data/restore";
import { animationMarkers } from "../renderer/animationMarkers";
import { exportScene } from "../scene/export";
import { blobToArrayBuffer } from "../data/blob";

import { API } from "./helpers/api";
import { Keyboard } from "./helpers/ui";
import { render, screen, fireEvent } from "./test-utils";

const selectAnimation = (testId: string, value: string) => {
  const radio = within(screen.getByTestId(testId))
    .getAllByRole("radio")
    .find((node) => (node as HTMLInputElement).value === value);
  expect(radio).toBeDefined();
  fireEvent.click(radio!);
};
const { h } = window;
const getArrow = (id: string) => {
  const element = h.elements.find((element) => element.id === id)!;
  if (!isLinearElement(element)) {
    throw new Error("Expected a linear element");
  }
  return element;
};

describe("selected arrow animation controls", () => {
  it.each(animationMarkers)(
    "configures, saves, undoes, and exports the %s marker",
    async (marker) => {
      await render(<Excalidraw handleKeyboardGlobally />);
      const arrow = API.createElement({ type: "arrow" });
      API.setElements([arrow]);
      API.setSelectedElements([arrow]);
      expect(screen.queryByTestId("selection-animation-marker")).toBeNull();
      selectAnimation("selection-animation-type", "arrows");
      expect(
        within(screen.getByTestId("selection-animation-marker")).getByRole(
          "radio",
          { checked: true },
        ),
      ).toHaveAttribute("value", "triangle");
      if (marker === "triangle") {
        selectAnimation("selection-animation-marker", "circle");
      }
      selectAnimation("selection-animation-marker", marker);
      const configured = getArrow(arrow.id);
      expect(configured.animation?.marker).toBe(marker);
      expect(
        restoreElements([configured], null).filter(isLinearElement)[0]
          .animation,
      ).toEqual(configured.animation);
      Keyboard.undo();
      expect(getArrow(arrow.id).animation?.marker).toBe(
        marker === "triangle" ? "circle" : undefined,
      );
      Keyboard.redo();
      expect(getArrow(arrow.id).animation?.marker).toBe(marker);
      const blob = await exportScene({
        type: "html",
        data: { elements: [{ ...configured, isDeleted: false }] },
      });
      const html = new TextDecoder().decode(await blobToArrayBuffer(blob));
      expect(html).toContain("animateMotion");
      selectAnimation("selection-animation-type", "dots");
      expect(screen.queryByTestId("selection-animation-marker")).toBeNull();
      expect(getArrow(arrow.id).animation?.marker).toBe(marker);
    },
  );

  it("drops unknown marker shapes from imported scenes", () => {
    const arrow = API.createElement({ type: "arrow" });
    const raw = JSON.parse(
      JSON.stringify({
        ...arrow,
        animation: {
          type: "arrows",
          speed: 3,
          direction: "forward",
          marker: "unknown",
        },
      }),
    );
    expect(
      restoreElements([raw], null).filter(isLinearElement)[0].animation,
    ).toEqual({ type: "arrows", speed: 3, direction: "forward" });
  });

  beforeEach(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });
  afterEach(() => vi.unstubAllGlobals());
  it("enables, configures, undoes, and disables animation from the side panel", async () => {
    await render(<Excalidraw handleKeyboardGlobally />);
    const arrow = API.createElement({ type: "arrow" });
    API.setElements([arrow]);
    API.setSelectedElements([arrow]);
    expect(
      screen.getByTestId("selected-animation-controls"),
    ).toBeInTheDocument();
    expect(screen.getByTestId("selection-animation-speed")).toBeDisabled();
    selectAnimation("selection-animation-type", "dots");
    expect(getArrow(arrow.id).animation).toEqual({
      type: "dots",
      speed: 3,
      direction: "forward",
    });
    fireEvent.change(screen.getByTestId("selection-animation-speed"), {
      target: { value: "5" },
    });
    selectAnimation("selection-animation-direction", "reverse");
    expect(getArrow(arrow.id).animation).toEqual({
      type: "dots",
      speed: 5,
      direction: "reverse",
    });
    Keyboard.undo();
    expect(getArrow(arrow.id).animation?.direction).toBe("forward");
    Keyboard.redo();
    expect(getArrow(arrow.id).animation?.direction).toBe("reverse");
    selectAnimation("selection-animation-type", "none");
    expect(getArrow(arrow.id).animation).toBeNull();
  });
  it("updates multiple arrows while preserving unrelated animation parameters", async () => {
    await render(<Excalidraw handleKeyboardGlobally />);
    const first = {
      ...API.createElement({ type: "arrow" }),
      animation: {
        type: "dots" as const,
        speed: 2,
        direction: "forward" as const,
      },
    };
    const second = {
      ...API.createElement({ type: "arrow" }),
      animation: {
        type: "pulse" as const,
        speed: 4,
        direction: "reverse" as const,
      },
    };
    const third = API.createElement({ type: "line" });
    API.setElements([first, second, third]);
    API.setSelectedElements([first, second, third]);
    expect(
      within(screen.getByTestId("selection-animation-type")).queryByRole(
        "radio",
        { checked: true },
      ),
    ).toBeNull();
    fireEvent.change(screen.getByTestId("selection-animation-speed"), {
      target: { value: "3" },
    });
    expect(getArrow(first.id).animation).toEqual({
      type: "dots",
      speed: 3,
      direction: "forward",
    });
    expect(getArrow(second.id).animation).toEqual({
      type: "pulse",
      speed: 3,
      direction: "reverse",
    });
    expect(getArrow(third.id).animation).toBeFalsy();
    selectAnimation("selection-animation-type", "dashes");
    expect(getArrow(first.id).animation?.type).toBe("dashes");
    expect(getArrow(second.id).animation?.direction).toBe("reverse");
    expect(getArrow(third.id).animation).toEqual({
      type: "dashes",
      speed: 3,
      direction: "forward",
    });
  });
  it("configures marker color, amount, and size, and restores flowing arrows", async () => {
    await render(<Excalidraw handleKeyboardGlobally />);
    const arrow = API.createElement({ type: "arrow" });
    API.setElements([arrow]);
    API.setSelectedElements([arrow]);
    selectAnimation("selection-animation-type", "arrows");
    fireEvent.click(
      within(screen.getByTestId("selection-animation-color")).getByTestId(
        "color-top-pick-#e03131",
      ),
    );
    expect(getArrow(arrow.id).strokeColor).toBe(arrow.strokeColor);
    for (const [parameter, value] of [
      ["amount", "8"],
      ["size", "2.5"],
    ]) {
      fireEvent.change(screen.getByTestId(`selection-animation-${parameter}`), {
        target: {
          value: String(
            animationSliderPosition(
              parameter as "amount" | "size",
              Number(value),
            ),
          ),
        },
      });
    }
    const configured = getArrow(arrow.id);
    expect(configured.animation).toEqual({
      type: "arrows",
      speed: 3,
      direction: "forward",
      color: "#e03131",
      amount: 8,
      size: 2.5,
    });
    expect(
      restoreElements([configured], null).filter(isLinearElement)[0].animation,
    ).toEqual(configured.animation);
    Keyboard.undo();
    expect(getArrow(arrow.id).animation?.size).toBeUndefined();
    Keyboard.redo();
    expect(getArrow(arrow.id).animation?.size).toBe(2.5);
    const invalid = {
      ...configured,
      animation: {
        ...configured.animation!,
        amount: 1000,
        size: -1,
        color: "url(unsafe)",
      },
    };
    expect(
      restoreElements([invalid], null).filter(isLinearElement)[0].animation,
    ).toEqual({
      type: "arrows",
      speed: 3,
      direction: "forward",
      amount: 50,
      size: 0.1,
    });
  });
  it("opens a separate standard palette and edits animation colors without changing stroke", async () => {
    await render(<Excalidraw handleKeyboardGlobally />);
    const arrow = API.createElement({ type: "arrow", strokeColor: "#1971c2" });
    API.setElements([arrow]);
    API.setSelectedElements([arrow]);
    selectAnimation("selection-animation-type", "dots");
    const picker = within(screen.getByTestId("selection-animation-color"));
    expect(picker.getAllByTestId(/^color-top-pick-/)).toHaveLength(5);
    fireEvent.click(picker.getByRole("button", { name: "Animation color" }));
    expect(h.state.openPopup).toBe("animationColor");
    const hex = screen.getByRole("textbox", { name: "Animation color" });
    fireEvent.change(hex, { target: { value: "aabbcc" } });
    expect(getArrow(arrow.id).animation?.color).toBe("#aabbcc");
    expect(getArrow(arrow.id).strokeColor).toBe("#1971c2");
    fireEvent.click(picker.getByRole("button", { name: "Animation color" }));
    expect(h.state.openPopup).toBeNull();
  });
  it("hides animation controls for text and locked arrows", async () => {
    await render(<Excalidraw handleKeyboardGlobally />);
    const text = API.createElement({ type: "text" });
    API.setElements([text]);
    API.setSelectedElements([text]);
    expect(screen.queryByTestId("selected-animation-controls")).toBeNull();
    const arrow = API.createElement({ type: "arrow", locked: true });
    API.setElements([arrow]);
    API.setSelectedElements([arrow]);
    expect(screen.queryByTestId("selected-animation-controls")).toBeNull();
  });
});
