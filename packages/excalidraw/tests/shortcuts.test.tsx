import React from "react";

import { KEYS } from "@excalidraw/common";

import { Excalidraw } from "../index";
import { getTableData } from "../components/DataTable/data";
import { getArrayGroup } from "../components/Array/data";
import { getLoopGroup } from "../components/Loop/data";
import { getMindMapNode } from "../components/MindMap/data";

import { API } from "./helpers/api";
import { Keyboard } from "./helpers/ui";
import { fireEvent, render, screen, waitFor } from "./test-utils";

describe("shortcuts", () => {
  it("Clear canvas shortcut should display confirm dialog", async () => {
    await render(
      <Excalidraw
        initialData={{ elements: [API.createElement({ type: "rectangle" })] }}
        handleKeyboardGlobally
      />,
    );

    expect(window.h.elements.length).toBe(1);

    Keyboard.withModifierKeys({ ctrl: true }, () => {
      Keyboard.keyDown(KEYS.DELETE);
    });
    const confirmDialog = document.querySelector(".confirm-dialog")!;
    expect(confirmDialog).not.toBe(null);

    fireEvent.click(confirmDialog.querySelector('[aria-label="Confirm"]')!);

    await waitFor(() => {
      expect(window.h.elements[0].isDeleted).toBe(true);
    });
  });
});

describe("knowledge tool shortcuts", () => {
  it.each(["v", "m", "t", "g", "i", "j", "V", "M", "T", "G", "I", "J"])(
    "inserts with %s",
    async (key) => {
      const onOpenDataChart = vi.fn();
      await render(
        <Excalidraw handleKeyboardGlobally onOpenDataChart={onOpenDataChart} />,
      );

      fireEvent.keyDown(document, { key });

      if (key.toLowerCase() === "t") {
        await waitFor(() =>
          expect(
            window.h.elements.some((element) => getTableData(element)),
          ).toBe(true),
        );
      } else if (key.toLowerCase() === "g") {
        expect(onOpenDataChart).toHaveBeenCalledTimes(1);
      } else if (key.toLowerCase() === "j") {
        expect(screen.getByLabelText("LaTeX source")).toHaveValue("E = mc^2");
      } else if (key.toLowerCase() === "m") {
        expect(window.h.state.openDialog?.name).toBe("matrix");
      } else {
        const getGroup =
          key.toLowerCase() === "v" ? getArrayGroup : getLoopGroup;
        expect(getGroup(window.h.elements, window.h.elements)).not.toBeNull();
        expect(window.h.state.openPopup).toBeNull();
      }
    },
  );

  it.each(["v", "m", "t", "g", "i", "j", "V", "M", "T", "G", "I", "J"])(
    "does not insert with %s in view mode",
    async (key) => {
      const onOpenDataChart = vi.fn();
      await render(
        <Excalidraw
          handleKeyboardGlobally
          viewModeEnabled
          onOpenDataChart={onOpenDataChart}
        />,
      );

      fireEvent.keyDown(document, { key });

      expect(window.h.elements).toHaveLength(0);
      expect(window.h.state.openDialog).toBeNull();
      expect(onOpenDataChart).not.toHaveBeenCalled();
    },
  );

  it.each(["v", "m", "t", "g", "i"])(
    "does not insert with modified or repeated %s",
    async (key) => {
      const onOpenDataChart = vi.fn();
      await render(
        <Excalidraw handleKeyboardGlobally onOpenDataChart={onOpenDataChart} />,
      );
      for (const modifiers of [
        { ctrlKey: true },
        { metaKey: true },
        { altKey: true },
        { repeat: true },
      ]) {
        fireEvent.keyDown(document, { key, ...modifiers });
      }
      expect(window.h.elements).toHaveLength(0);
      expect(window.h.state.openDialog).toBeNull();
      expect(onOpenDataChart).not.toHaveBeenCalled();
    },
  );

  it("inserts diagrams with D and keeps selection/text/diamond on numeric shortcuts", async () => {
    await render(<Excalidraw handleKeyboardGlobally />);
    fireEvent.keyDown(document, { key: "d" });
    expect(
      window.h.elements.filter((element) => getMindMapNode(element)),
    ).toHaveLength(5);
    fireEvent.keyDown(document, { key: "8" });
    expect(window.h.state.activeTool.type).toBe("text");
    fireEvent.keyDown(document, { key: "1" });
    expect(window.h.state.activeTool.type).toBe("selection");
    fireEvent.keyDown(document, { key: "3" });
    expect(window.h.state.activeTool.type).toBe("diamond");
  });

  it("keeps typing in the formula editor from triggering insert shortcuts", async () => {
    const onOpenDataChart = vi.fn();
    await render(
      <Excalidraw handleKeyboardGlobally onOpenDataChart={onOpenDataChart} />,
    );
    fireEvent.keyDown(document, { key: "j" });
    const input = screen.getByLabelText("LaTeX source");

    for (const key of [
      "v",
      "m",
      "t",
      "g",
      "i",
      "j",
      "V",
      "M",
      "T",
      "G",
      "I",
      "J",
    ]) {
      fireEvent.keyDown(input, { key });
    }

    expect(window.h.elements).toHaveLength(0);
    expect(onOpenDataChart).not.toHaveBeenCalled();
    expect(screen.getByLabelText("LaTeX source")).toBe(input);
  });
});
