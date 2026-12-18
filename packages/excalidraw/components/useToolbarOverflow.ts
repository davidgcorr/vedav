import { useLayoutEffect, useMemo, useRef, useState } from "react";

import type { AppClassProperties } from "../types";

export const adaptiveToolPriority = [
  "line",
  "diamond",
  "ellipse",
  "freedraw",
  "text",
  "rectangle",
  "code",
  "flows",
  "architecture",
  "maths",
  "arrow",
] as const;

export const fitToolbarItems = (
  available: number,
  items: { id?: string; width: number }[],
  gap: number,
): string[] => {
  const visible = items.filter((item) => item.width > 0);
  let width =
    visible.reduce((total, item) => total + item.width, 0) +
    Math.max(0, visible.length - 1) * gap;
  const hidden: string[] = [];
  for (const id of adaptiveToolPriority) {
    if (width <= available) {
      break;
    }
    const item = visible.find((item) => item.id === id);
    if (item) {
      hidden.push(id);
      width -= item.width + gap;
    }
  }
  return hidden;
};

export const useToolbarOverflow = (
  ownerWindow: AppClassProperties["ownerWindow"],
  enabled: boolean,
  contentKey: string,
) => {
  const islandRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const [hiddenIds, setHiddenIds] = useState<string[]>([]);

  useLayoutEffect(() => {
    const island = islandRef.current;
    const row = rowRef.current;
    const container = island?.closest<HTMLElement>(
      ".App-toolbar-fit-container",
    );
    if (!enabled || !island || !row || !container) {
      setHiddenIds((previous) => (previous.length ? [] : previous));
      return;
    }
    const px = (value: string) => parseFloat(value) || 0;
    const flowChildren = (parent: Element): HTMLElement[] =>
      Array.from(parent.children).flatMap((node) => {
        const style = ownerWindow.getComputedStyle(node);
        if (
          style.display === "none" ||
          style.position === "absolute" ||
          style.position === "fixed"
        ) {
          return [];
        }
        return style.display === "contents"
          ? flowChildren(node)
          : [node as HTMLElement];
      });
    const measure = () => {
      const available = container.getBoundingClientRect().width;
      if (!available) {
        return;
      }
      const hidden = Array.from(
        row.querySelectorAll<HTMLElement>("[data-toolbar-overflowed]"),
      );
      hidden.forEach((node) => {
        node.hidden = false;
      });
      try {
        const outerRow = island.parentElement!;
        const siblings = flowChildren(outerRow).filter(
          (node) => node !== island,
        );
        const siblingWidth = siblings.reduce((total, node) => {
          const style = ownerWindow.getComputedStyle(node);
          return (
            total +
            node.getBoundingClientRect().width +
            px(style.marginLeft) +
            px(style.marginRight)
          );
        }, 0);
        const style = ownerWindow.getComputedStyle(island);
        const containerStyle = ownerWindow.getComputedStyle(container);
        const budget =
          available -
          px(containerStyle.paddingLeft) -
          px(containerStyle.paddingRight) -
          siblingWidth -
          siblings.length *
            px(ownerWindow.getComputedStyle(outerRow).columnGap) -
          px(style.paddingLeft) -
          px(style.paddingRight);
        const items = flowChildren(row).map((node) => {
          const style = ownerWindow.getComputedStyle(node);
          return {
            id: (node as HTMLElement).dataset.overflowTool,
            width:
              style.display === "none"
                ? 0
                : node.getBoundingClientRect().width +
                  px(style.marginLeft) +
                  px(style.marginRight),
          };
        });
        const next = fitToolbarItems(
          budget,
          items,
          px(ownerWindow.getComputedStyle(row).columnGap),
        );
        setHiddenIds((previous) =>
          previous.join(",") === next.join(",") ? previous : next,
        );
      } finally {
        hidden.forEach((node) => {
          node.hidden = true;
        });
      }
    };
    measure();
    if (typeof ownerWindow.ResizeObserver === "function") {
      const observer = new ownerWindow.ResizeObserver(measure);
      [container, island, row].forEach((node) => observer.observe(node));
      return () => observer.disconnect();
    }
    ownerWindow.addEventListener("resize", measure);
    return () => ownerWindow.removeEventListener("resize", measure);
  }, [ownerWindow, enabled, contentKey]);

  return {
    islandRef,
    rowRef,
    hiddenTools: useMemo(() => new Set(hiddenIds), [hiddenIds]),
  };
};
