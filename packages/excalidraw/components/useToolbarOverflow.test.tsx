import { render, renderHook, act } from "@testing-library/react";
import { useLayoutEffect } from "react";

import { fitToolbarItems, useToolbarOverflow } from "./useToolbarOverflow";

it("reserves room for the menu and progressively moves tools into it at every width", () => {
  const items: { id?: string; width: number }[] = [
    { width: 36 }, // Selection cannot disappear.
    ...[
      "rectangle",
      "diamond",
      "ellipse",
      "arrow",
      "line",
      "freedraw",
      "text",
      "maths",
      "architecture",
      "flows",
      "code",
    ].map((id) => ({ id, width: 36 })),
    { width: 36 }, // More tools must remain visible.
  ];
  for (let available = 80; available <= 700; available++) {
    const hidden = fitToolbarItems(available, items, 4);
    const visible = items.filter(
      (item) => !item.id || !hidden.includes(item.id),
    );
    const width =
      visible.reduce((total, item) => total + item.width, 0) +
      (visible.length - 1) * 4;
    expect(width).toBeLessThanOrEqual(available);
    expect(visible.filter((item) => !item.id)).toHaveLength(2);
  }
  expect(fitToolbarItems(700, items, 4)).toEqual([]);
});

it("counts the menu inside display:contents, ignores popovers and restores tools after expansion", () => {
  let available = 100;
  let resize: () => void = () => {};
  const disconnect = vi.fn();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        resize = callback;
      }
      observe() {}
      disconnect = disconnect;
    },
  );
  const rect = (width: number) => ({ width, height: 44 } as DOMRect);
  const { container: mount, unmount: unmountHost } = render(<div />);
  const ownerDocument = mount.ownerDocument;
  const ownerWindow = ownerDocument.defaultView!;
  const container = ownerDocument.createElement("div");
  container.className = "App-toolbar-fit-container";
  container.innerHTML =
    '<div><div class="Island"><div style="column-gap:4px"><button></button><span data-overflow-tool="line"></span><span data-overflow-tool="ellipse"></span><div style="display:contents"><button></button><div style="position:fixed"></div></div></div></div></div>';
  container.getBoundingClientRect = () => rect(available);
  const island = container.firstElementChild!
    .firstElementChild as HTMLDivElement;
  const row = island.firstElementChild as HTMLDivElement;
  const candidates = Array.from(
    row.querySelectorAll<HTMLElement>("[data-overflow-tool]"),
  );
  for (const node of [
    row.children[0],
    ...candidates,
    row.lastElementChild!.firstElementChild!,
  ]) {
    node.getBoundingClientRect = () => rect(36);
  }
  row.lastElementChild!.lastElementChild!.getBoundingClientRect = () =>
    rect(800);
  mount.appendChild(container);
  const { result, unmount } = renderHook(() => {
    const state = useToolbarOverflow(ownerWindow, true, "test");
    state.islandRef.current = island;
    state.rowRef.current = row;
    useLayoutEffect(() => {
      for (const candidate of candidates) {
        candidate.hidden = state.hiddenTools.has(
          candidate.dataset.overflowTool!,
        );
        candidate.toggleAttribute("data-toolbar-overflowed", candidate.hidden);
      }
    }, [state.hiddenTools]);
    return state.hiddenTools;
  });
  expect([...result.current]).toEqual(["line", "ellipse"]);
  act(() => resize());
  expect([...result.current]).toEqual(["line", "ellipse"]);
  available = 160;
  act(() => resize());
  expect([...result.current]).toEqual([]);
  unmount();
  expect(disconnect).toHaveBeenCalledTimes(1);
  container.remove();
  unmountHost();
  vi.unstubAllGlobals();
});
