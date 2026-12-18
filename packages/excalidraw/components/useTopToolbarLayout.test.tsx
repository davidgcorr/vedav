import { renderHook, act } from "@testing-library/react";
import { useLayoutEffect } from "react";

import {
  getTopToolbarLayout,
  useTopToolbarLayout,
  shouldOverflowToolbar,
} from "./useTopToolbarLayout";

const measurements = {
  toolbar: 800,
  left: 260,
  right: 252,
  compactRail: 80,
  gap: 16,
};

describe("responsive top toolbar", () => {
  it("keeps full controls on wide screens, compacts the side rails before wrapping", () => {
    expect(getTopToolbarLayout({ ...measurements, available: 1536 })).toBe(
      "wide",
    );
    expect(getTopToolbarLayout({ ...measurements, available: 1366 })).toBe(
      "wide",
    );
    expect(getTopToolbarLayout({ ...measurements, available: 1280 })).toBe(
      "compact",
    );
    expect(getTopToolbarLayout({ ...measurements, available: 1024 })).toBe(
      "compact",
    );
    expect(getTopToolbarLayout({ ...measurements, available: 992 })).toBe(
      "compact",
    );
    expect(getTopToolbarLayout({ ...measurements, available: 991 })).toBe(
      "compact",
    );
    expect(getTopToolbarLayout({ ...measurements, available: 801 })).toBe(
      "compact",
    );
    expect(getTopToolbarLayout({ ...measurements, available: 800 })).toBe(
      "narrow",
    );
    expect(getTopToolbarLayout({ ...measurements, available: 768 })).toBe(
      "narrow",
    );
  });

  it("accounts for sidebar space, collaboration controls and larger text", () => {
    expect(
      getTopToolbarLayout({ ...measurements, available: 1440 - 302 }),
    ).toBe("compact");
    expect(
      getTopToolbarLayout({ ...measurements, available: 1024, toolbar: 852 }),
    ).toBe("compact");
    expect(shouldOverflowToolbar(801, 800, 80, 16)).toBe(true);
    expect(shouldOverflowToolbar(991, 800, 80, 16)).toBe(true);
    expect(shouldOverflowToolbar(992, 800, 80, 16)).toBe(false);
    expect(shouldOverflowToolbar(800, 800, 80, 16)).toBe(true);
    expect(shouldOverflowToolbar(600, 800, 80, 16)).toBe(true);
    expect(shouldOverflowToolbar(1024, 800, 100, 16)).toBe(true);
  });

  it("remeasures natural widths after compacting, expands again, and cleans up its observer", () => {
    let available = 1200;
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
    const menu = document.createElement("div");
    menu.style.columnGap = "16px";
    menu.innerHTML =
      '<div class="excalidraw-ui-top-left" style="column-gap:8px"><button></button><div></div></div><div class="App-toolbar-container"></div><div class="layer-ui__wrapper__top-right"><button></button></div>';
    menu.getBoundingClientRect = () => rect(available);
    const left = menu.firstElementChild!;
    left.children[0].getBoundingClientRect = () => rect(44);
    // The full brand/name width is only visible when compact mode is removed.
    left.children[1].getBoundingClientRect = () =>
      rect(menu.classList.contains("App-menu_top--compact") ? 24 : 208);
    menu.children[1].getBoundingClientRect = () =>
      rect(menu.classList.contains("App-menu_top--overflow") ? 560 : 800);
    menu.lastElementChild!.firstElementChild!.getBoundingClientRect = () =>
      rect(252);
    document.body.appendChild(menu);
    const { result, unmount } = renderHook(() => {
      const state = useTopToolbarLayout(window, "desktop");
      state.menuRef.current = menu;
      useLayoutEffect(() => {
        menu.classList.toggle(
          "App-menu_top--compact",
          state.layout === "compact",
        );
        menu.classList.toggle(
          "App-menu_top--narrow",
          state.layout === "narrow",
        );
        menu.classList.toggle("App-menu_top--overflow", state.overflowTools);
      }, [state.layout, state.overflowTools]);
      return { layout: state.layout, overflow: state.overflowTools };
    });
    expect(result.current.layout).toBe("compact");
    act(() => resize());
    expect(result.current.layout).toBe("compact");
    available = 1600;
    act(() => resize());
    expect(result.current.layout).toBe("wide");
    available = 900;
    act(() => resize());
    expect(result.current.layout).toBe("compact");
    expect(result.current.overflow).toBe(true);
    act(() => resize());
    expect(result.current.layout).toBe("compact");
    expect(result.current.overflow).toBe(true);
    available = 800;
    act(() => resize());
    expect(result.current.layout).toBe("narrow");
    expect(result.current.overflow).toBe(true);
    expect(menu.style.getPropertyValue("--top-toolbar-height")).toBe("44px");
    unmount();
    expect(disconnect).toHaveBeenCalledTimes(1);
    menu.remove();
    vi.unstubAllGlobals();
  });
});
