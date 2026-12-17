import { applyDarkModeFilter, SVG_NS, THEME } from "@excalidraw/common";
import {
  equationAnimationFrame,
  getEquationAnimation,
  getEquationAnimationDuration,
} from "@excalidraw/element";
import {
  getCreatePath,
  getRenderEnvironment,
} from "@excalidraw/element/renderEnvironment";

import type {
  ExcalidrawElement,
  ExcalidrawImageElement,
} from "@excalidraw/element/types";

import {
  createLatexPrimitiveSvg,
  getLatexArtwork,
} from "../components/Latex/glyphs";

import type { LatexArtwork, LatexPrimitive } from "../components/Latex/glyphs";
import type { StaticCanvasRenderConfig } from "../scene/types";

const paths = new WeakMap<
  LatexPrimitive,
  WeakMap<(d: string) => Path2D, Path2D>
>();
const viewport = (element: ExcalidrawImageElement, artwork: LatexArtwork) => {
  const [x, y, width, height] = artwork.viewBox;
  const crop = element.crop;
  return crop
    ? [
        x + (width * crop.x) / crop.naturalWidth,
        y + (height * crop.y) / crop.naturalHeight,
        (width * crop.width) / crop.naturalWidth,
        (height * crop.height) / crop.naturalHeight,
      ]
    : artwork.viewBox;
};
export const isLatexTyping = (element: ExcalidrawElement) =>
  !!element.customData?.latex &&
  getEquationAnimation(element)?.type.startsWith("type-");

/** Paint complete vector glyphs, rather than clipping a formula bitmap. */
export const drawLatexTypingToCanvas = (
  context: CanvasRenderingContext2D,
  element: ExcalidrawElement,
  time: number,
  x: number,
  y: number,
  opacity: number,
  config: Pick<
    StaticCanvasRenderConfig,
    "imageCache" | "renderEnvironment" | "theme"
  >,
) => {
  if (element.type !== "image" || !element.fileId || !isLatexTyping(element)) {
    return false;
  }
  const image = config.imageCache.get(element.fileId)?.image;
  const document =
    getRenderEnvironment(config.renderEnvironment).document ??
    context.canvas.ownerDocument;
  if (
    !image ||
    image instanceof Promise ||
    typeof image.src !== "string" ||
    !document
  ) {
    return false;
  }
  const artwork = getLatexArtwork(image.src, document);
  if (!artwork) {
    return false;
  }
  const frame = equationAnimationFrame(element, time, artwork.glyphs.length);
  const count = Math.round(frame.reveal * artwork.glyphs.length);
  const createPath = getCreatePath(config.renderEnvironment);
  const [vx, vy, width, height] = viewport(element, artwork);
  context.save();
  context.translate(
    element.x + element.width / 2 + x,
    element.y + element.height / 2 + y,
  );
  context.rotate(element.angle);
  context.scale(element.scale[0], element.scale[1]);
  context.translate(-element.width / 2, -element.height / 2);
  context.beginPath();
  context.rect(0, 0, element.width, element.height);
  context.clip();
  context.scale(element.width / width, element.height / height);
  context.translate(-vx, -vy);
  for (const glyph of artwork.glyphs.slice(0, count)) {
    for (const primitive of glyph) {
      let factories = paths.get(primitive);
      if (!factories) {
        factories = new WeakMap();
        paths.set(primitive, factories);
      }
      let path = factories.get(createPath);
      if (!path) {
        path = createPath(primitive.d);
        factories.set(createPath, path);
      }
      context.save();
      context.transform(...primitive.matrix);
      context.globalAlpha = opacity * primitive.opacity;
      const color = (value: string) =>
        config.theme === THEME.DARK ? applyDarkModeFilter(value) : value;
      if (primitive.fill !== "none") {
        context.fillStyle = color(primitive.fill);
        context.fill(path);
      }
      if (primitive.stroke !== "none" && primitive.strokeWidth > 0) {
        context.strokeStyle = color(primitive.stroke);
        context.lineWidth = primitive.strokeWidth;
        context.lineJoin = primitive.lineJoin;
        context.lineCap = primitive.lineCap;
        context.stroke(path);
      }
      context.restore();
    }
  }
  context.restore();
  return true;
};

export const createLatexTypingSvg = (
  element: ExcalidrawElement,
  document: Document,
  content: SVGElement,
  source: string | undefined,
  offsetX: number,
  offsetY: number,
) => {
  if (element.type !== "image" || !isLatexTyping(element) || !source) {
    return null;
  }
  const artwork = getLatexArtwork(source, document);
  if (!artwork) {
    return null;
  }
  const animation = getEquationAnimation(element)!;
  const root = document.createElementNS(SVG_NS, "g");
  root.setAttribute("class", "latex-equation-animation");
  root.setAttribute("data-effect", animation.type);
  for (const attribute of ["opacity", "transform"]) {
    const value = content.getAttribute(attribute);
    if (value) {
      root.setAttribute(attribute, value);
    }
  }
  const svg = document.createElementNS(SVG_NS, "g");
  const [vx, vy, width, height] = viewport(element, artwork);
  svg.setAttribute(
    "transform",
    `translate(${offsetX} ${offsetY}) scale(${element.width / width} ${
      element.height / height
    }) translate(${-vx} ${-vy})`,
  );
  if (element.crop) {
    const clip = document.createElementNS(SVG_NS, "clipPath");
    clip.id = `latex-glyph-crop-${element.id}`;
    clip.setAttribute("clipPathUnits", "userSpaceOnUse");
    const rect = document.createElementNS(SVG_NS, "rect");
    rect.setAttribute("x", String(vx));
    rect.setAttribute("y", String(vy));
    rect.setAttribute("width", String(width));
    rect.setAttribute("height", String(height));
    clip.append(rect);
    const defs = document.createElementNS(SVG_NS, "defs");
    defs.append(clip);
    root.append(defs);
    svg.setAttribute("clip-path", `url(#${clip.id})`);
  }
  artwork.glyphs.forEach((glyph, index) => {
    const group = document.createElementNS(SVG_NS, "g");
    group.setAttribute("data-latex-glyph", String(index));
    const typeIn = animation.type === "type-in";
    group.setAttribute("opacity", typeIn ? "0" : "1");
    const effect = document.createElementNS(SVG_NS, "animate");
    const tick = typeIn ? index + 1 : artwork.glyphs.length - index;
    const time = (tick / artwork.glyphs.length) * 0.75;
    effect.setAttribute("attributeName", "opacity");
    effect.setAttribute("values", typeIn ? "0;1;1" : "1;0;0");
    effect.setAttribute("keyTimes", `0;${time};1`);
    effect.setAttribute("calcMode", "discrete");
    effect.setAttribute(
      "dur",
      `${getEquationAnimationDuration(element) / 1000}s`,
    );
    effect.setAttribute("repeatCount", "indefinite");
    group.append(
      effect,
      ...glyph.map((primitive) => createLatexPrimitiveSvg(primitive, document)),
    );
    svg.append(group);
  });
  root.append(svg);
  return root;
};
