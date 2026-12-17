import { SVG_NS } from "@excalidraw/common";

import { base64ToString } from "../../data/encode";

type Matrix = [number, number, number, number, number, number];
const identity = (): Matrix => [1, 0, 0, 1, 0, 0];
const multiply = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
];
const matrixOf = (value: string): Matrix => {
  let result = identity();
  for (const match of value.matchAll(/([a-zA-Z]+)\s*\(([^)]*)\)/g)) {
    const n = match[2]
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (!n.every(Number.isFinite)) {
      continue;
    }
    let next = identity();
    switch (match[1]) {
      case "matrix":
        if (n.length === 6) {
          next = n as Matrix;
        }
        break;
      case "translate":
        next[4] = n[0];
        next[5] = n[1] ?? 0;
        break;
      case "scale":
        next[0] = n[0];
        next[3] = n[1] ?? n[0];
        break;
      case "rotate": {
        const angle = (n[0] * Math.PI) / 180;
        const rotation: Matrix = [
          Math.cos(angle),
          Math.sin(angle),
          -Math.sin(angle),
          Math.cos(angle),
          0,
          0,
        ];
        next = multiply(
          multiply([1, 0, 0, 1, n[1] ?? 0, n[2] ?? 0], rotation),
          [1, 0, 0, 1, -(n[1] ?? 0), -(n[2] ?? 0)],
        );
        break;
      }
      case "skewX":
        next[2] = Math.tan((n[0] * Math.PI) / 180);
        break;
      case "skewY":
        next[1] = Math.tan((n[0] * Math.PI) / 180);
        break;
    }
    result = multiply(result, next);
  }
  return result;
};

/** Keep ink duplicates and assembled stretchy delimiters together as one glyph. */
export const getLatexGlyphNodes = (svg: SVGSVGElement) => {
  const nodes: SVGElement[] = [];
  const seen = new Set<Element>();
  for (const item of svg.querySelectorAll<SVGElement>(
    "path[data-c], rect, path[data-handwriting-rule]",
  )) {
    if (
      item.closest(
        '[visibility="hidden"], [display="none"], [data-mml-node="mphantom"]',
      )
    ) {
      continue;
    }
    const operator = item.closest<SVGElement>('[data-mml-node="mo"]');
    const ink = item.parentElement;
    const node =
      operator ??
      (item.hasAttribute("data-c") &&
      ink?.children.length === 2 &&
      ink.querySelector('path[opacity="0.12"]')
        ? (ink as unknown as SVGElement)
        : item);
    if (!seen.has(node)) {
      seen.add(node);
      nodes.push(node);
    }
  }
  return nodes;
};

export type LatexPrimitive = {
  d: string;
  matrix: Matrix;
  fill: string;
  stroke: string;
  strokeWidth: number;
  lineJoin: CanvasLineJoin;
  lineCap: CanvasLineCap;
  opacity: number;
};
export type LatexArtwork = {
  viewBox: [number, number, number, number];
  glyphs: LatexPrimitive[][];
};
const cache = new WeakMap<Document, Map<string, LatexArtwork | null>>();

/** Read only generated vector primitives; never insert source SVG into the document. */
export const getLatexArtwork = (
  dataURL: string,
  document: Document,
): LatexArtwork | null => {
  let entries = cache.get(document);
  if (!entries) {
    entries = new Map();
    cache.set(document, entries);
  }
  if (entries.has(dataURL)) {
    return entries.get(dataURL)!;
  }
  let artwork: LatexArtwork | null = null;
  try {
    const comma = dataURL.indexOf(",");
    const source = dataURL.slice(0, comma).includes(";base64")
      ? base64ToString(dataURL.slice(comma + 1))
      : decodeURIComponent(dataURL.slice(comma + 1));
    const holder = document.createElement("template");
    holder.innerHTML = source;
    const svg = holder.content.querySelector("svg");
    const viewBox = svg
      ?.getAttribute("viewBox")
      ?.trim()
      .split(/[\s,]+/)
      .map(Number);
    if (
      svg &&
      viewBox?.length === 4 &&
      viewBox.every(Number.isFinite) &&
      viewBox[2] > 0 &&
      viewBox[3] > 0
    ) {
      const glyphs = getLatexGlyphNodes(svg)
        .map((node) => {
          const shapes = node.matches("path, rect")
            ? [node]
            : [...node.querySelectorAll<SVGElement>("path, rect")];
          return shapes.map((shape) => {
            const ancestors: SVGElement[] = [];
            for (
              let parent: Element | null = shape;
              parent;
              parent = parent.parentElement
            ) {
              ancestors.unshift(parent as SVGElement);
              if (parent === svg) {
                break;
              }
            }
            let matrix = identity();
            let fill = "currentColor";
            let stroke = "none";
            let color = "#000000";
            let strokeWidth = 1;
            let opacity = 1;
            let lineJoin: CanvasLineJoin = "miter";
            let lineCap: CanvasLineCap = "butt";
            for (const ancestor of ancestors) {
              matrix = multiply(
                matrix,
                matrixOf(ancestor.getAttribute("transform") ?? ""),
              );
              const attr = (name: string) =>
                ancestor.style?.getPropertyValue(name) ||
                ancestor.getAttribute(name);
              color = attr("color") || color;
              fill = attr("fill") || fill;
              stroke = attr("stroke") || stroke;
              strokeWidth = Number(attr("stroke-width") ?? strokeWidth);
              opacity *= Number(attr("opacity") ?? 1);
              lineJoin = (attr("stroke-linejoin") ??
                lineJoin) as CanvasLineJoin;
              lineCap = (attr("stroke-linecap") ?? lineCap) as CanvasLineCap;
            }
            let d = shape.getAttribute("d") ?? "";
            if (shape.tagName.toLowerCase() === "rect") {
              const x = Number(shape.getAttribute("x") ?? 0);
              const y = Number(shape.getAttribute("y") ?? 0);
              const width = Number(shape.getAttribute("width"));
              const height = Number(shape.getAttribute("height"));
              d = `M${x} ${y}h${width}v${height}h${-width}Z`;
            }
            return {
              d,
              matrix,
              fill: fill === "currentColor" ? color : fill,
              stroke: stroke === "currentColor" ? color : stroke,
              strokeWidth,
              opacity,
              lineJoin,
              lineCap,
            };
          });
        })
        .filter((glyph) => glyph.length > 0);
      if (glyphs.length) {
        artwork = { viewBox: viewBox as LatexArtwork["viewBox"], glyphs };
      }
    }
  } catch {
    /* Older or unsupported artwork remains visible as its original image. */
  }
  if (entries.size >= 32) {
    entries.delete(entries.keys().next().value!);
  }
  entries.set(dataURL, artwork);
  return artwork;
};

export const createLatexPrimitiveSvg = (
  primitive: LatexPrimitive,
  document: Document,
) => {
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", primitive.d);
  path.setAttribute("transform", `matrix(${primitive.matrix.join(" ")})`);
  path.setAttribute("fill", primitive.fill);
  path.setAttribute("stroke", primitive.stroke);
  path.setAttribute("stroke-width", String(primitive.strokeWidth));
  path.setAttribute("stroke-linejoin", primitive.lineJoin);
  path.setAttribute("stroke-linecap", primitive.lineCap);
  path.setAttribute("opacity", String(primitive.opacity));
  return path;
};
