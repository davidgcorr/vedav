import { useLayoutEffect, useRef, useState } from "react";

import type { AppClassProperties } from "../types";

export type TopToolbarLayout = "wide" | "compact" | "narrow";

export const getTopToolbarLayout = ({
  available,
  toolbar,
  left,
  right,
  gap,
}: {
  available: number;
  toolbar: number;
  left: number;
  right: number;
  gap: number;
}): TopToolbarLayout => {
  // Equal side tracks keep the drawing tools centred in the available canvas.
  if (available >= toolbar + 2 * Math.max(left, right) + 2 * gap) {
    return "wide";
  }
  // Wrapping is tied to the full middle bar, not that bar plus side rails.
  // Before this point secondary tools move to its existing overflow menu.
  return available > toolbar ? "compact" : "narrow";
};

export const shouldOverflowToolbar = (
  available: number,
  toolbar: number,
  compactRail: number,
  gap: number,
) => available < toolbar + 2 * compactRail + 2 * gap;

export const useTopToolbarLayout = (
  ownerWindow: AppClassProperties["ownerWindow"],
  contentKey: string,
) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<TopToolbarLayout>("wide");
  const [overflowTools, setOverflowTools] = useState(false);

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) {
      return;
    }
    const toolbar = menu.querySelector<HTMLElement>(".App-toolbar-container");
    const left = menu.querySelector<HTMLElement>(".excalidraw-ui-top-left");
    const right = menu.querySelector<HTMLElement>(
      ".layer-ui__wrapper__top-right",
    );
    if (!toolbar || !left || !right) {
      setLayout("wide");
      setOverflowTools(false);
      return;
    }

    const contentsWidth = (node: HTMLElement): number => {
      const boxes = (parent: Element): Element[] =>
        Array.from(parent.children).flatMap((child) => {
          const display = ownerWindow.getComputedStyle(child).display;
          return display === "none"
            ? []
            : display === "contents"
            ? boxes(child)
            : [child];
        });
      const children = boxes(node);
      const gap = parseFloat(ownerWindow.getComputedStyle(node).columnGap) || 0;
      return (
        children.reduce(
          (width, child) =>
            width +
            (child.querySelector(".UserList") ?? child).getBoundingClientRect()
              .width,
          0,
        ) +
        Math.max(0, children.length - 1) * gap
      );
    };

    const measure = () => {
      const previous = [
        "App-menu_top--compact",
        "App-menu_top--narrow",
        "App-menu_top--overflow",
      ].filter((name) => menu.classList.contains(name));
      // Measure natural controls, not their already-collapsed widths. Restore
      // classes synchronously before paint to avoid feedback at breakpoints.
      menu.classList.remove(...previous);
      const adaptiveHidden = Array.from(
        menu.querySelectorAll<HTMLElement>("[data-toolbar-overflowed]"),
      );
      adaptiveHidden.forEach((node) => {
        node.hidden = false;
      });
      try {
        const available = menu.getBoundingClientRect().width;
        const toolbarWidth = toolbar.getBoundingClientRect().width;
        if (!available || !toolbarWidth) {
          return;
        }
        const style = ownerWindow.getComputedStyle(menu);
        const rem =
          parseFloat(
            ownerWindow.getComputedStyle(menu.ownerDocument.documentElement)
              .fontSize,
          ) || 16;
        setLayout(
          getTopToolbarLayout({
            available,
            toolbar: toolbarWidth,
            left: contentsWidth(left),
            right: contentsWidth(right),
            gap: parseFloat(style.columnGap) || 16,
          }),
        );
        setOverflowTools(
          shouldOverflowToolbar(
            available,
            toolbarWidth,
            5 * rem,
            parseFloat(style.columnGap) || 16,
          ),
        );
        menu.style.setProperty(
          "--top-toolbar-height",
          `${toolbar.getBoundingClientRect().height}px`,
        );
      } finally {
        menu.classList.add(...previous);
        adaptiveHidden.forEach((node) => {
          node.hidden = true;
        });
      }
    };

    measure();
    if (typeof ownerWindow.ResizeObserver === "function") {
      const observer = new ownerWindow.ResizeObserver(measure);
      [menu, toolbar, left, right].forEach((node) => observer.observe(node));
      return () => observer.disconnect();
    }
    ownerWindow.addEventListener("resize", measure);
    return () => ownerWindow.removeEventListener("resize", measure);
  }, [ownerWindow, contentKey]);

  return { menuRef, layout, overflowTools };
};
