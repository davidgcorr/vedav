import { SVG_NS } from "@excalidraw/common";
import {
  equationAnimationFrame,
  getCodeRevealRows,
  codeRevealWidth,
  getEquationAnimation,
  getEquationAnimationDuration,
  getEquationAnimationSteps,
} from "@excalidraw/element";

import type { ExcalidrawElement } from "@excalidraw/element/types";

import { createLatexTypingSvg, isLatexTyping } from "./latexGlyphAnimation";

export const applyEquationAnimationToCanvas = (
  context: CanvasRenderingContext2D,
  element: ExcalidrawElement,
  time: number,
  x: number,
  y: number,
) => {
  const frame = equationAnimationFrame(element, time);
  if (frame.reveal < 1 && !isLatexTyping(element)) {
    const cx = element.x + element.width / 2 + x;
    const cy = element.y + element.height / 2 + y;
    context.translate(cx, cy);
    context.rotate(element.angle);
    context.beginPath();
    const rows = getCodeRevealRows(element);
    if (rows) {
      rows.forEach((row) =>
        context.rect(
          row.x - element.width / 2,
          row.y - element.height / 2,
          codeRevealWidth(row, frame.reveal),
          row.height,
        ),
      );
    } else {
      context.rect(
        -element.width / 2,
        -element.height / 2,
        element.width * frame.reveal,
        element.height,
      );
    }
    context.clip();
    context.rotate(-element.angle);
    context.translate(-cx, -cy);
  }
  return frame.opacity;
};

/** The same reveal/fade timeline is used for animated SVG/HTML and Canvas/GIF. */
export const createEquationAnimationSvg = (
  element: ExcalidrawElement,
  document: Document,
  content: SVGElement,
  offsetX = 0,
  offsetY = 0,
  source?: string,
) => {
  const animation = getEquationAnimation(element);
  if (!animation) {
    return content;
  }
  if (isLatexTyping(element)) {
    return (
      createLatexTypingSvg(
        element,
        document,
        content,
        source,
        offsetX,
        offsetY,
      ) ?? content
    );
  }
  const root = document.createElementNS(SVG_NS, "g");
  root.setAttribute(
    "class",
    element.customData?.code
      ? "code-block-animation"
      : "latex-equation-animation",
  );
  root.setAttribute("data-effect", animation.type);
  const animate = document.createElementNS(SVG_NS, "animate");
  animate.setAttribute(
    "dur",
    `${getEquationAnimationDuration(element) / 1000}s`,
  );
  animate.setAttribute("repeatCount", "indefinite");
  if (animation.type.startsWith("type-")) {
    const clip = document.createElementNS(SVG_NS, "clipPath");
    clip.id = `${element.customData?.code ? "code" : "latex"}-reveal-${
      element.id
    }`;
    clip.setAttribute("clipPathUnits", "userSpaceOnUse");
    const rows = getCodeRevealRows(element);
    if (rows) {
      rows.forEach((row) => {
        const rect = document.createElementNS(SVG_NS, "rect");
        rect.setAttribute("x", String(offsetX + row.x));
        rect.setAttribute("y", String(offsetY + row.y));
        rect.setAttribute("height", String(row.height));
        const reverse = animation.type === "type-out";
        const frames = new Set([
          0,
          1,
          (row.count - 1) / row.count,
          ...Array.from({ length: Math.max(1, row.length) + 1 }, (_, index) =>
            Math.min(1, (row.offset + index) / row.count),
          ),
        ]);
        const progress = [...frames]
          .map((value) => (reverse ? 1 - value : value))
          .sort((a, b) => a - b);
        const values = progress.map((value) =>
          codeRevealWidth(row, reverse ? 1 - value : value),
        );
        rect.setAttribute("width", String(values[0]));
        const effect = animate.cloneNode() as SVGAnimateElement;
        effect.setAttribute("attributeName", "width");
        effect.setAttribute("values", [...values, values.at(-1)!].join(";"));
        effect.setAttribute(
          "keyTimes",
          [...progress.map((value) => value * 0.75), 1].join(";"),
        );
        effect.setAttribute("calcMode", "discrete");
        rect.append(effect);
        clip.append(rect);
      });
    } else {
      const rect = document.createElementNS(SVG_NS, "rect");
      rect.setAttribute("x", String(offsetX));
      rect.setAttribute("y", String(offsetY));
      rect.setAttribute("height", String(element.height));
      rect.setAttribute(
        "width",
        animation.type === "type-in" ? "0" : String(element.width),
      );
      const steps = getEquationAnimationSteps(element);
      const values = Array.from(
        { length: steps + 1 },
        (_, i) =>
          (animation.type === "type-in" ? i / steps : 1 - i / steps) *
          element.width,
      );
      const times = Array.from(
        { length: steps + 1 },
        (_, i) => (i / steps) * 0.75,
      );
      animate.setAttribute("attributeName", "width");
      animate.setAttribute("values", [...values, values.at(-1)!].join(";"));
      animate.setAttribute("keyTimes", [...times, 1].join(";"));
      animate.setAttribute("calcMode", "discrete");
      rect.append(animate);
      clip.append(rect);
    }
    const defs = document.createElementNS(SVG_NS, "defs");
    defs.append(clip);
    const group = document.createElementNS(SVG_NS, "g");
    group.setAttribute("clip-path", `url(#${clip.id})`);
    group.append(content);
    root.append(defs, group);
  } else {
    const fadeIn = animation.type === "fade-in";
    root.setAttribute("opacity", fadeIn ? "0" : "1");
    animate.setAttribute("attributeName", "opacity");
    animate.setAttribute("values", fadeIn ? "0;1;1" : "1;0;0");
    animate.setAttribute("keyTimes", "0;0.75;1");
    root.append(animate, content);
  }
  return root;
};
