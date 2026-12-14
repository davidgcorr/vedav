import { SVG_NS } from "@excalidraw/common";
import {
  equationAnimationFrame,
  getEquationAnimation,
  getEquationAnimationSteps,
} from "@excalidraw/element";

import type { ExcalidrawElement } from "@excalidraw/element/types";

export const applyEquationAnimationToCanvas = (
  context: CanvasRenderingContext2D,
  element: ExcalidrawElement,
  time: number,
  x: number,
  y: number,
) => {
  const frame = equationAnimationFrame(element, time);
  if (frame.reveal < 1) {
    const cx = element.x + element.width / 2 + x;
    const cy = element.y + element.height / 2 + y;
    context.translate(cx, cy);
    context.rotate(element.angle);
    context.beginPath();
    context.rect(
      -element.width / 2,
      -element.height / 2,
      element.width * frame.reveal,
      element.height,
    );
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
) => {
  const animation = getEquationAnimation(element);
  if (!animation) {
    return content;
  }
  const root = document.createElementNS(SVG_NS, "g");
  root.setAttribute("class", "latex-equation-animation");
  root.setAttribute("data-effect", animation.type);
  const animate = document.createElementNS(SVG_NS, "animate");
  animate.setAttribute("dur", `${2 / animation.speed}s`);
  animate.setAttribute("repeatCount", "indefinite");
  if (animation.type.startsWith("type-")) {
    const clip = document.createElementNS(SVG_NS, "clipPath");
    clip.id = `latex-reveal-${element.id}`;
    clip.setAttribute("clipPathUnits", "userSpaceOnUse");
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
