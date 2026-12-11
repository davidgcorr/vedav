import type { ExcalidrawElement } from "./types";

export type MeasurementSide = "top" | "right" | "bottom" | "left" | "length";
export type MeasurementData = { mmPerUnit: number; sides: MeasurementSide[] };
type Point = readonly [number, number];
const SIDES = ["top", "right", "bottom", "left", "length"] as const;
export const isMeasurableElement = (element: ExcalidrawElement) =>
  !element.isDeleted &&
  !["text", "freedraw", "frame", "magicframe"].includes(element.type) &&
  (!(element.type === "line" || element.type === "arrow") ||
    (element.points.length === 2 &&
      (!("elbowed" in element) || !element.elbowed)));

export const getMeasurements = (
  element: ExcalidrawElement,
): MeasurementData | null => {
  const data = element.customData?.vedavMeasurements;
  if (
    !isMeasurableElement(element) ||
    !data ||
    typeof data.mmPerUnit !== "number" ||
    !Number.isFinite(data.mmPerUnit) ||
    data.mmPerUnit <= 0 ||
    !Array.isArray(data.sides)
  ) {
    return null;
  }
  const linear = element.type === "line" || element.type === "arrow";
  const sides = SIDES.filter(
    (side) =>
      data.sides.includes(side) &&
      (linear ? side === "length" : side !== "length"),
  );
  return { mmPerUnit: data.mmPerUnit, sides };
};

export const getMeasurementGeometry = (
  element: ExcalidrawElement,
  side: MeasurementSide,
) => {
  const w = element.width;
  const h = element.height;
  let start: Point;
  let end: Point;
  let normal: Point;
  let center: Point = [element.x + w / 2, element.y + h / 2];
  if (
    side === "length" &&
    (element.type === "line" || element.type === "arrow")
  ) {
    start = element.points[0];
    end = element.points[1];
    center = [
      element.x + (start[0] + end[0]) / 2,
      element.y + (start[1] + end[1]) / 2,
    ];
    const length = Math.hypot(end[0] - start[0], end[1] - start[1]) || 1;
    normal = [(end[1] - start[1]) / length, -(end[0] - start[0]) / length];
  } else {
    const horizontal = side === "top" || side === "bottom";
    start = horizontal
      ? [0, side === "top" ? 0 : h]
      : [side === "left" ? 0 : w, 0];
    end = horizontal ? [w, start[1]] : [start[0], h];
    normal =
      side === "top"
        ? [0, -1]
        : side === "bottom"
        ? [0, 1]
        : side === "left"
        ? [-1, 0]
        : [1, 0];
  }
  const rotate = (p: Point): Point => {
    const x = element.x + p[0] - center[0];
    const y = element.y + p[1] - center[1];
    return [
      center[0] + x * Math.cos(element.angle) - y * Math.sin(element.angle),
      center[1] + x * Math.sin(element.angle) + y * Math.cos(element.angle),
    ];
  };
  const offset = (p: Point, amount: number): Point => [
    p[0] + normal[0] * amount,
    p[1] + normal[1] * amount,
  ];
  const a = rotate(offset(start, 28));
  const b = rotate(offset(end, 28));
  const label: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const lines: readonly (readonly [Point, Point])[] = [
    [rotate(offset(start, 5)), rotate(offset(start, 34))],
    [rotate(offset(end, 5)), rotate(offset(end, 34))],
    [a, b],
    [
      [a[0] - 4, a[1] + 4],
      [a[0] + 4, a[1] - 4],
    ],
    [
      [b[0] - 4, b[1] + 4],
      [b[0] + 4, b[1] - 4],
    ],
  ];
  return {
    lines,
    label,
    length: Math.hypot(end[0] - start[0], end[1] - start[1]),
  };
};
export const formatMeasurement = (value: number) =>
  `${Number(value.toFixed(2))} mm`;
export const getMeasurementLabel = (
  element: ExcalidrawElement,
  side: MeasurementSide,
) =>
  formatMeasurement(
    getMeasurementGeometry(element, side).length *
      (getMeasurements(element)?.mmPerUnit ?? 1),
  );
export const getMeasurementBounds = (element: ExcalidrawElement) => {
  const data = getMeasurements(element);
  if (!data?.sides.length) {
    return null;
  }
  const points = data.sides.flatMap((side) => {
    const geometry = getMeasurementGeometry(element, side);
    // Reserve room for horizontal labels, including long numeric values.
    const halfWidth = getMeasurementLabel(element, side).length * 4 + 8;
    return [
      ...geometry.lines.flatMap((line) => [...line]),
      [geometry.label[0] - halfWidth, geometry.label[1] - 12] as Point,
      [geometry.label[0] + halfWidth, geometry.label[1] + 12] as Point,
    ];
  });
  return [
    Math.min(...points.map((p) => p[0])),
    Math.min(...points.map((p) => p[1])),
    Math.max(...points.map((p) => p[0])),
    Math.max(...points.map((p) => p[1])),
  ] as const;
};
export const getNearestMeasurementSide = (
  element: ExcalidrawElement,
  x: number,
  y: number,
): MeasurementSide => {
  if (element.type === "line" || element.type === "arrow") {
    return "length";
  }
  const cx = element.x + element.width / 2;
  const cy = element.y + element.height / 2;
  const localX =
    (x - cx) * Math.cos(element.angle) +
    (y - cy) * Math.sin(element.angle) +
    element.width / 2;
  const localY =
    -(x - cx) * Math.sin(element.angle) +
    (y - cy) * Math.cos(element.angle) +
    element.height / 2;
  return (
    [
      ["top", Math.abs(localY)],
      ["right", Math.abs(localX - element.width)],
      ["bottom", Math.abs(localY - element.height)],
      ["left", Math.abs(localX)],
    ] as [MeasurementSide, number][]
  ).sort((a, b) => a[1] - b[1])[0][0];
};

export const drawMeasurements = (
  context: CanvasRenderingContext2D,
  element: ExcalidrawElement,
  scrollX: number,
  scrollY: number,
  dark: boolean,
) => {
  const data = getMeasurements(element);
  if (!data?.sides.length) {
    return;
  }
  context.save();
  context.translate(scrollX, scrollY);
  context.strokeStyle = dark ? "#a8a5ff" : "#6965db";
  context.lineWidth = 1;
  context.setLineDash([]);
  context.font = "12px sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  for (const side of data.sides) {
    const { lines, label } = getMeasurementGeometry(element, side);
    context.beginPath();
    for (const [a, b] of lines) {
      context.moveTo(...a);
      context.lineTo(...b);
    }
    context.stroke();
    const text = getMeasurementLabel(element, side);
    const width = context.measureText(text).width + 10;
    context.fillStyle = dark ? "#121212" : "#fff";
    context.fillRect(label[0] - width / 2, label[1] - 9, width, 18);
    context.fillStyle = dark ? "#a8a5ff" : "#6965db";
    context.fillText(text, ...label);
  }
  context.restore();
};

export const renderMeasurementsToSvg = (
  root: SVGElement,
  element: ExcalidrawElement,
  offsetX: number,
  offsetY: number,
  dark: boolean,
) => {
  const data = getMeasurements(element);
  if (!data?.sides.length) {
    return;
  }
  const doc = root.ownerDocument;
  const ns = "http://www.w3.org/2000/svg";
  const group = doc.createElementNS(ns, "g");
  group.setAttribute("transform", `translate(${offsetX} ${offsetY})`);
  group.setAttribute("opacity", String(element.opacity / 100));
  group.setAttribute("data-measurement-for", element.id);
  for (const side of data.sides) {
    const { lines, label } = getMeasurementGeometry(element, side);
    const path = doc.createElementNS(ns, "path");
    const color = dark ? "#a8a5ff" : "#6965db";
    path.setAttribute(
      "d",
      lines.map(([a, b]) => `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`).join(" "),
    );
    path.setAttribute("stroke", color);
    path.setAttribute("stroke-width", "1");
    path.setAttribute("fill", "none");
    group.appendChild(path);
    const text = doc.createElementNS(ns, "text");
    text.textContent = getMeasurementLabel(element, side);
    text.setAttribute("x", String(label[0]));
    text.setAttribute("y", String(label[1]));
    text.setAttribute("text-anchor", "middle");
    text.setAttribute("dominant-baseline", "central");
    text.setAttribute("font-family", "sans-serif");
    text.setAttribute("font-size", "12");
    text.setAttribute("fill", color);
    text.setAttribute("stroke", dark ? "#121212" : "#fff");
    text.setAttribute("stroke-width", "5");
    text.setAttribute("paint-order", "stroke");
    group.appendChild(text);
  }
  root.appendChild(group);
  return group;
};
