import {
  FONT_FAMILY,
  getFontFamilyString,
  applyDarkModeFilter,
} from "@excalidraw/common";

import {
  getRectangleOutline,
  getOutlineCornerRadii,
  getOutlineEdgeNormal,
  outlineArea,
  projectOnOutlineEdge,
} from "./rectangleOutline";

import { isWallElement, getWallGeometry } from "./wallGeometry";

import { getCornerRadius } from "./utils";

import type { ExcalidrawElement } from "./types";

export type MeasurementSide =
  | "top"
  | "right"
  | "bottom"
  | "left"
  | "length"
  | "wall-thickness"
  | "radius"
  | "radius-x"
  | "radius-y"
  | `edge-${number}`
  | `angle-${number}`
  | `corner-radius-${number}`;
export type MeasurementMode = "linear" | "radius" | "angle" | "cornerRadius";
export type MeasurementEnd = "none" | "tick" | "arrow" | "triangle" | "dot";
export type MeasurementStyle = {
  offsetX: number;
  offsetY: number;
  start: MeasurementEnd;
  end: MeasurementEnd;
  fontFamily: number;
  fontSize: number;
  orientation: "horizontal" | "aligned" | "vertical";
  rotation: number;
  color: string;
  strokeWidth: number;
  sketch: boolean;
  sketchValue: string;
  radiusAngle: number;
};
export type MeasurementData = {
  mmPerUnit: number;
  auto?: boolean;
  autoSides?: MeasurementSide[];
  sides: MeasurementSide[];
  styles?: Partial<Record<MeasurementSide, Partial<MeasurementStyle>>>;
};
export type MeasurementPoint = readonly [number, number];
type Point = MeasurementPoint;
type Segment = readonly [Point, Point];
const SIDES: readonly MeasurementSide[] = [
  "top",
  "right",
  "bottom",
  "left",
  "length",
  "wall-thickness",
  "radius",
  "angle-0",
  "angle-1",
  "angle-2",
  "angle-3",
  "corner-radius-0",
  "corner-radius-1",
  "corner-radius-2",
  "corner-radius-3",
];
const ENDS: readonly MeasurementEnd[] = [
  "none",
  "tick",
  "arrow",
  "triangle",
  "dot",
];
const finite = (value: unknown, fallback: number, min: number, max: number) =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;
export const isTriangleMeasurementElement = (element: ExcalidrawElement) =>
  element.type === "line" &&
  "polygon" in element &&
  element.polygon === true &&
  element.points.length === 4;
const localCenter = (element: ExcalidrawElement): Point => {
  if (
    (isTriangleMeasurementElement(element) || isWallElement(element)) &&
    element.type === "line"
  ) {
    return [
      (Math.min(...element.points.map((p) => p[0])) +
        Math.max(...element.points.map((p) => p[0]))) /
        2,
      (Math.min(...element.points.map((p) => p[1])) +
        Math.max(...element.points.map((p) => p[1]))) /
        2,
    ];
  }
  return [element.width / 2, element.height / 2];
};
export const isMathElement = (element: ExcalidrawElement) => {
  const data = element.customData;
  return !!(
    data?.latex?.version === 1 ||
    data?.matrix?.version === 1 ||
    data?.arrayCell?.version === 1 ||
    data?.arrayDecoration !== undefined ||
    data?.arrayIndex !== undefined ||
    (data?.vedavPreset?.version === 1 &&
      ["axes", "function"].includes(data.vedavPreset.kind))
  );
};
export const isMeasurableElement = (element: ExcalidrawElement) =>
  !isMathElement(element) &&
  element.customData?.code?.version !== 1 &&
  !element.isDeleted &&
  !["text", "freedraw", "frame", "magicframe"].includes(element.type) &&
  (!(element.type === "line" || element.type === "arrow") ||
    isTriangleMeasurementElement(element) ||
    isWallElement(element) ||
    (element.points.length === 2 &&
      (!("elbowed" in element) || !element.elbowed)));
export const isAngleMeasurement = (side: MeasurementSide) =>
  side.startsWith("angle-");
export const getMeasurementMode = (side: MeasurementSide): MeasurementMode =>
  isAngleMeasurement(side)
    ? "angle"
    : side.startsWith("radius")
    ? "radius"
    : side.startsWith("corner-radius-")
    ? "cornerRadius"
    : "linear";
export const isRadiusMeasurement = (side: MeasurementSide) =>
  side.startsWith("radius") || side.startsWith("corner-radius-");
const linear = (element: ExcalidrawElement) =>
  (element.type === "line" || element.type === "arrow") &&
  !isTriangleMeasurementElement(element);
export const supportsMeasurement = (
  element: ExcalidrawElement,
  side: MeasurementSide,
) => {
  if (!isMeasurableElement(element)) {
    return false;
  }
  if (side === "wall-thickness") {
    return isWallElement(element);
  }
  const vertices = getMeasurementVertices(element);
  const index = Number(side.slice(side.lastIndexOf("-") + 1));
  const validIndex =
    Number.isInteger(index) && index >= 0 && index < vertices.length;
  if (side.startsWith("edge-")) {
    return (
      validIndex &&
      (element.type === "diamond" ||
        !!getRectangleOutline(element) ||
        isTriangleMeasurementElement(element))
    );
  }
  if (side.startsWith("radius")) {
    return (
      element.type === "ellipse" &&
      ["radius", "radius-x", "radius-y"].includes(side)
    );
  }
  if (side.startsWith("corner-radius-")) {
    return validIndex && element.type === "rectangle";
  }
  if (isAngleMeasurement(side)) {
    return validIndex && !linear(element) && element.type !== "ellipse";
  }
  if (isTriangleMeasurementElement(element)) {
    return false;
  }
  return linear(element) ? side === "length" : side !== "length";
};
// Contoured shapes may carry hundreds of dimensions; share their validated plan per version.
const measurementCache = new WeakMap<
  ExcalidrawElement,
  { version: number; source: unknown; value: MeasurementData }
>();
export const getMeasurements = (
  element: ExcalidrawElement,
): MeasurementData | null => {
  const data = element.customData?.vedavMeasurements;
  const cached = measurementCache.get(element);
  if (cached?.version === element.version && cached.source === data) {
    return cached.value;
  }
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
  let sides = [
    ...new Set(
      data.sides.filter(
        (side: unknown): side is MeasurementSide =>
          typeof side === "string" &&
          (SIDES.includes(side as MeasurementSide) ||
            /^(?:edge|angle|corner-radius)-(?:0|[1-9]\d{0,2})$/.test(side) ||
            side === "radius-x" ||
            side === "radius-y") &&
          supportsMeasurement(element, side as MeasurementSide),
      ),
    ),
  ].slice(0, 400) as MeasurementSide[];
  const automatic =
    data.auto === true ? getAutoMeasurementSides(element) : undefined;
  if (automatic) {
    const managed = Array.isArray(data.autoSides) ? data.autoSides : [];
    sides = [
      ...new Set([
        ...sides.filter((side) => !managed.includes(side)),
        ...automatic,
      ]),
    ].slice(0, 400);
  }
  const value: MeasurementData = {
    mmPerUnit: data.mmPerUnit,
    ...(automatic ? { auto: true, autoSides: automatic } : {}),
    sides,
    styles:
      data.styles &&
      typeof data.styles === "object" &&
      !Array.isArray(data.styles)
        ? data.styles
        : undefined,
  };
  measurementCache.set(element, {
    version: element.version,
    source: data,
    value,
  });
  return value;
};
export const getMeasurementStyle = (
  element: ExcalidrawElement,
  side: MeasurementSide,
): MeasurementStyle => {
  const raw = getMeasurements(element)?.styles?.[side];
  const value = raw && typeof raw === "object" ? raw : {};
  return {
    offsetX: finite(value.offsetX, 0, -1e6, 1e6),
    offsetY: finite(value.offsetY, 0, -1e6, 1e6),
    start: ENDS.includes(value.start as MeasurementEnd)
      ? value.start!
      : isAngleMeasurement(side) || isRadiusMeasurement(side)
      ? "arrow"
      : "tick",
    end: ENDS.includes(value.end as MeasurementEnd)
      ? value.end!
      : isRadiusMeasurement(side)
      ? "none"
      : isAngleMeasurement(side)
      ? "arrow"
      : "tick",
    fontFamily: [
      FONT_FAMILY.Helvetica,
      FONT_FAMILY.Excalifont,
      FONT_FAMILY.Cascadia,
    ].includes(value.fontFamily!)
      ? value.fontFamily!
      : FONT_FAMILY.Helvetica,
    fontSize: finite(value.fontSize, 12, 8, 96),
    orientation:
      value.orientation === "aligned" || value.orientation === "vertical"
        ? value.orientation
        : value.orientation === "horizontal"
        ? "horizontal"
        : isWallElement(element)
        ? "aligned"
        : "horizontal",
    rotation: finite(value.rotation, 0, -360, 360),
    color:
      typeof value.color === "string" &&
      value.color.length <= 64 &&
      /^(?:#[\da-f]{3,8}|[a-z]{1,24}|(?:rgba?|hsla?)\([\d.,%+\s-]+\))$/i.test(
        value.color,
      )
        ? value.color
        : "#6965db",
    strokeWidth: finite(value.strokeWidth, 1, 0.5, 8),
    sketch: value.sketch === true,
    sketchValue:
      typeof value.sketchValue === "string"
        ? value.sketchValue.replace(/[\r\n]/g, " ").slice(0, 120)
        : "",
    radiusAngle: finite(value.radiusAngle, -Math.PI / 4, -Math.PI, Math.PI),
  };
};
export const getMeasurementVertices = (element: ExcalidrawElement): Point[] => {
  const w = element.width;
  const h = element.height;
  const outline = getRectangleOutline(element);
  if (outline) {
    return outline;
  }
  if (isTriangleMeasurementElement(element) && element.type === "line") {
    return element.points.slice(0, 3);
  }
  return element.type === "diamond"
    ? [
        [w / 2, 0],
        [w, h / 2],
        [w / 2, h],
        [0, h / 2],
      ]
    : [
        [0, 0],
        [w, 0],
        [w, h],
        [0, h],
      ];
};
export const measurementLocalPoint = (
  element: ExcalidrawElement,
  x: number,
  y: number,
): Point => {
  const local = localCenter(element);
  const cx = element.x + local[0];
  const cy = element.y + local[1];
  return [
    (x - cx) * Math.cos(element.angle) +
      (y - cy) * Math.sin(element.angle) +
      local[0],
    -(x - cx) * Math.sin(element.angle) +
      (y - cy) * Math.cos(element.angle) +
      local[1],
  ];
};
export const getNearestMeasurementSide = (
  element: ExcalidrawElement,
  x: number,
  y: number,
  mode: MeasurementMode = "linear",
): MeasurementSide => {
  const [lx, ly] = measurementLocalPoint(element, x, y);
  if (mode === "radius") {
    return "radius";
  }
  if (mode === "angle" || mode === "cornerRadius") {
    const vertices =
      mode === "cornerRadius" && !getRectangleOutline(element)
        ? [
            [0, 0],
            [element.width, 0],
            [element.width, element.height],
            [0, element.height],
          ]
        : getMeasurementVertices(element);
    let index = 0;
    vertices.forEach((v, i) => {
      if (
        Math.hypot(lx - v[0], ly - v[1]) <
        Math.hypot(lx - vertices[index][0], ly - vertices[index][1])
      ) {
        index = i;
      }
    });
    return `${
      mode === "angle" ? "angle" : "corner-radius"
    }-${index}` as MeasurementSide;
  }
  if (isWallElement(element)) {
    const [a, b, c, d] = element.points;
    const distance = (p: Point, q: Point) => {
      const v = projectOnOutlineEdge([lx, ly], p, q);
      return Math.hypot(lx - v[0], ly - v[1]);
    };
    return Math.min(distance(a, d), distance(b, c)) <
      Math.min(distance(a, b), distance(c, d))
      ? "wall-thickness"
      : "length";
  }
  if (linear(element)) {
    return "length";
  }
  if (
    getRectangleOutline(element) ||
    element.type === "diamond" ||
    isTriangleMeasurementElement(element)
  ) {
    const vertices = getMeasurementVertices(element);
    let nearest = 0;
    let distance = Infinity;
    vertices.forEach((v, i) => {
      const p = projectOnOutlineEdge(
        [lx, ly],
        v,
        vertices[(i + 1) % vertices.length],
      );
      const d = Math.hypot(lx - p[0], ly - p[1]);
      if (d < distance) {
        distance = d;
        nearest = i;
      }
    });
    return `edge-${nearest}`;
  }

  return (
    [
      ["top", Math.abs(ly)],
      ["right", Math.abs(lx - element.width)],
      ["bottom", Math.abs(ly - element.height)],
      ["left", Math.abs(lx)],
    ] as [MeasurementSide, number][]
  ).sort((a, b) => a[1] - b[1])[0][0];
};
const add = (a: Point, b: Point): Point => [a[0] + b[0], a[1] + b[1]];
const mul = (a: Point, n: number): Point => [a[0] * n, a[1] * n];
const unit = (a: Point): Point => mul(a, 1 / (Math.hypot(...a) || 1));
const direction = (a: Point, b: Point): Point =>
  unit([b[0] - a[0], b[1] - a[1]]);

export const getMeasurementGeometry = (
  element: ExcalidrawElement,
  side: MeasurementSide,
) => {
  const style = getMeasurementStyle(element, side);
  const w = element.width;
  const h = element.height;
  const lc = localCenter(element);
  let center: Point = [element.x + lc[0], element.y + lc[1]];
  let length = 0;
  let a: Point = [0, 0];
  let b: Point = [w, 0];
  let label: Point = [w / 2, -28];
  const lines: Segment[] = [];
  const fills: Point[][] = [];
  const shift: Point = [style.offsetX, style.offsetY];
  let startDirection: Point = [1, 0];
  let endDirection: Point = [-1, 0];
  if (isAngleMeasurement(side)) {
    const vertices = getMeasurementVertices(element);
    const index = Number(side.slice(side.lastIndexOf("-") + 1));
    const v = vertices[index % vertices.length];
    const prev = vertices[(index + vertices.length - 1) % vertices.length];
    const next = vertices[(index + 1) % vertices.length];
    const u = direction(v, prev);
    const z = direction(v, next);
    const radius = Math.max(
      8,
      Math.min(
        42,
        Math.hypot(prev[0] - v[0], prev[1] - v[1]) / 3,
        Math.hypot(next[0] - v[0], next[1] - v[1]) / 3,
      ),
    );
    const from = Math.atan2(u[1], u[0]);
    let sweep = Math.atan2(z[1], z[0]) - from;
    if (sweep > Math.PI) {
      sweep -= 2 * Math.PI;
    }
    if (sweep < -Math.PI) {
      sweep += 2 * Math.PI;
    }
    const winding = outlineArea(vertices) >= 0 ? 1 : -1;
    if (winding * sweep > 0) {
      sweep -= winding * 2 * Math.PI;
    }
    length = (Math.abs(sweep) * 180) / Math.PI;
    const points = Array.from(
      { length: 25 },
      (_, i): Point =>
        add(v, [
          Math.cos(from + (sweep * i) / 24) * radius,
          Math.sin(from + (sweep * i) / 24) * radius,
        ]),
    );
    a = points[0];
    b = points[24];
    for (let i = 1; i < points.length; i++) {
      lines.push([points[i - 1], points[i]]);
    }
    lines.push(
      [v, add(v, mul(u, radius + 8))],
      [v, add(v, mul(z, radius + 8))],
    );
    startDirection = direction(a, points[1]);
    endDirection = direction(b, points[23]);
    const midpoint = add(v, [
      Math.cos(from + sweep / 2) * (radius + 16),
      Math.sin(from + sweep / 2) * (radius + 16),
    ]);
    label = add(midpoint, shift);
    if (Math.hypot(...shift) > 1) {
      lines.push([points[12], label]);
    }
  } else if (isRadiusMeasurement(side)) {
    let c: Point;
    let edge: Point;
    if (side.startsWith("radius")) {
      const theta =
        side === "radius-x"
          ? 0
          : side === "radius-y"
          ? Math.PI / 2
          : style.radiusAngle;
      c = [w / 2, h / 2];
      edge = add(c, [(Math.cos(theta) * w) / 2, (Math.sin(theta) * h) / 2]);
      length = Math.hypot(edge[0] - c[0], edge[1] - c[1]);
    } else {
      const index = Number(side.slice(side.lastIndexOf("-") + 1));
      const fallback = getCornerRadius(Math.min(w, h), element);
      const r = getRectangleOutline(element)
        ? getOutlineCornerRadii(element, fallback)[index]
        : fallback;
      length = r;
      const outline = getRectangleOutline(element);
      if (outline) {
        const v = outline[index];
        const prev = outline[(index + outline.length - 1) % outline.length];
        const next = outline[(index + 1) % outline.length];
        const u = direction(v, prev);
        const z = direction(v, next);
        c = add(v, mul(add(u, z), r));
        // RoughJS uses a quadratic fillet; point the radius leader at that visible curve.
        edge = add(v, mul(add(u, z), r / 4));
      } else {
        c =
          index === 0
            ? [r, r]
            : index === 1
            ? [w - r, r]
            : index === 2
            ? [w - r, h - r]
            : [r, h - r];
        const theta = [
          (-3 * Math.PI) / 4,
          -Math.PI / 4,
          Math.PI / 4,
          (3 * Math.PI) / 4,
        ][index];
        edge = add(c, [Math.cos(theta) * r, Math.sin(theta) * r]);
      }
    }
    const theta = side.startsWith("radius")
      ? side === "radius-x"
        ? 0
        : side === "radius-y"
        ? Math.PI / 2
        : style.radiusAngle
      : Math.atan2(edge[1] - c[1], edge[0] - c[0]);
    const outward = length
      ? direction(c, edge)
      : ([Math.cos(theta), Math.sin(theta)] as Point);
    label = add(add(edge, mul(outward, 24)), shift);
    // The arrow tip stays on the measured curve. Only the leader and label move.
    a = edge;
    const leader = direction(edge, label);
    b = add(label, mul(leader, -10));
    lines.push([c, edge], [a, b]);
    startDirection = leader;
    endDirection = mul(leader, -1);
  } else {
    let start: Point;
    let end: Point;
    let normal: Point;
    const wall = getWallGeometry(element);
    if (wall && (side === "length" || side === "wall-thickness")) {
      if (side === "length") {
        start = wall.start;
        end = wall.end;
        normal = wall.outward;
      } else {
        start = add(wall.midpoint, mul(wall.normal, wall.thickness / 2));
        end = add(wall.midpoint, mul(wall.normal, -wall.thickness / 2));
        normal = direction(wall.start, wall.end);
      }
    } else if (side.startsWith("edge-")) {
      const vertices = getMeasurementVertices(element);
      const index = Number(side.slice(5));
      start = vertices[index];
      end = vertices[(index + 1) % vertices.length];
      normal = getOutlineEdgeNormal(vertices, index);
    } else if (
      side === "length" &&
      (element.type === "line" || element.type === "arrow")
    ) {
      start = element.points[0];
      end = element.points[1];
      center = [
        element.x + (start[0] + end[0]) / 2,
        element.y + (start[1] + end[1]) / 2,
      ];
      const u = direction(start, end);
      normal = [u[1], -u[0]];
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
    length = Math.hypot(end[0] - start[0], end[1] - start[1]);
    const offset = wall && side === "length" ? wall.thickness / 2 + 28 : 28;
    a = add(add(start, mul(normal, offset)), shift);
    b = add(add(end, mul(normal, offset)), shift);
    lines.push(
      [add(start, mul(normal, 5)), add(a, mul(normal, 6))],
      [add(end, mul(normal, 5)), add(b, mul(normal, 6))],
      [a, b],
    );
    label = mul(add(a, b), 0.5);
    startDirection = direction(a, b);
    endDirection = mul(startDirection, -1);
  }
  const endpoint = (p: Point, u: Point, type: MeasurementEnd) => {
    const n: Point = [-u[1], u[0]];
    const base = add(p, mul(u, 7));
    if (type === "tick") {
      lines.push([add(p, mul(add(u, n), -3.5)), add(p, mul(add(u, n), 3.5))]);
    }
    if (type === "arrow" || type === "triangle") {
      const points: Point[] = [add(base, mul(n, 3)), p, add(base, mul(n, -3))];
      if (type === "triangle") {
        fills.push(points);
      } else {
        lines.push([points[0], points[1]], [points[1], points[2]]);
      }
    }
    if (type === "dot") {
      fills.push(
        Array.from(
          { length: 16 },
          (_, i): Point =>
            add(p, [
              Math.cos((i * Math.PI) / 8) * 2.8,
              Math.sin((i * Math.PI) / 8) * 2.8,
            ]),
        ),
      );
    }
  };
  endpoint(a, startDirection, style.start);
  endpoint(b, endDirection, style.end);
  const rotate = (p: Point): Point => {
    const x = element.x + p[0] - center[0];
    const y = element.y + p[1] - center[1];
    return [
      center[0] + x * Math.cos(element.angle) - y * Math.sin(element.angle),
      center[1] + x * Math.sin(element.angle) + y * Math.cos(element.angle),
    ];
  };
  const worldA = rotate(a);
  const worldB = rotate(b);
  let textAngle =
    style.orientation === "vertical"
      ? Math.PI / 2
      : style.orientation === "aligned"
      ? Math.atan2(worldB[1] - worldA[1], worldB[0] - worldA[0])
      : 0;
  if (
    style.orientation === "aligned" &&
    (textAngle > Math.PI / 2 || textAngle < -Math.PI / 2)
  ) {
    textAngle += Math.PI;
  }
  textAngle += (style.rotation * Math.PI) / 180;
  return {
    lines: lines.map(([p, q]): Segment => [rotate(p), rotate(q)]),
    fills: fills.map((points) => points.map(rotate)),
    label: rotate(label),
    length,
    textAngle,
    dragDirection:
      isAngleMeasurement(side) || isRadiusMeasurement(side)
        ? null
        : direction([0, 0], [-(worldB[1] - worldA[1]), worldB[0] - worldA[0]]),
  };
};
/** Restrict linear quotes to their normal, then convert the movement into element coordinates. */
export const getMeasurementDragDelta = (
  element: ExcalidrawElement,
  side: MeasurementSide,
  x: number,
  y: number,
): Point => {
  const normal = getMeasurementGeometry(element, side).dragDirection;
  if (normal) {
    const distance = x * normal[0] + y * normal[1];
    x = normal[0] * distance;
    y = normal[1] * distance;
  }
  return [
    x * Math.cos(element.angle) + y * Math.sin(element.angle),
    -x * Math.sin(element.angle) + y * Math.cos(element.angle),
  ];
};
export const getMeasurementValue = (
  element: ExcalidrawElement,
  side: MeasurementSide,
) =>
  getMeasurementGeometry(element, side).length *
  (isAngleMeasurement(side) ? 1 : getMeasurements(element)?.mmPerUnit ?? 1);
export const formatMeasurement = (value: number) =>
  `${Number(value.toFixed(2))} mm`;
export const getMeasurementLabel = (
  element: ExcalidrawElement,
  side: MeasurementSide,
) => {
  const style = getMeasurementStyle(element, side);
  if (style.sketch && style.sketchValue) {
    return style.sketchValue;
  }
  return `${isRadiusMeasurement(side) ? "R " : ""}${Number(
    getMeasurementValue(element, side).toFixed(2),
  )}${isAngleMeasurement(side) ? "°" : " mm"}`;
};
export const getMeasurementItemBounds = (
  element: ExcalidrawElement,
  side: MeasurementSide,
) => {
  const geometry = getMeasurementGeometry(element, side);
  const style = getMeasurementStyle(element, side);
  const halfWidth =
    (getMeasurementLabel(element, side).length * style.fontSize) / 2 + 8;
  const halfHeight = style.fontSize / 2 + 5;
  const labelPoints = ([-1, 1] as const).flatMap((x) =>
    ([-1, 1] as const).map(
      (y) =>
        [
          geometry.label[0] +
            x * halfWidth * Math.cos(geometry.textAngle) -
            y * halfHeight * Math.sin(geometry.textAngle),
          geometry.label[1] +
            x * halfWidth * Math.sin(geometry.textAngle) +
            y * halfHeight * Math.cos(geometry.textAngle),
        ] as Point,
    ),
  );
  const points = [
    ...geometry.lines.flatMap((line) => [...line]),
    ...geometry.fills.flat(),
    ...labelPoints,
  ];
  return [
    Math.min(...points.map((p) => p[0])) - style.strokeWidth,
    Math.min(...points.map((p) => p[1])) - style.strokeWidth,
    Math.max(...points.map((p) => p[0])) + style.strokeWidth,
    Math.max(...points.map((p) => p[1])) + style.strokeWidth,
  ] as const;
};
export const getMeasurementBounds = (element: ExcalidrawElement) => {
  const bounds = getMeasurements(element)?.sides.map((side) =>
    getMeasurementItemBounds(element, side),
  );
  return bounds?.length
    ? ([
        Math.min(...bounds.map((b) => b[0])),
        Math.min(...bounds.map((b) => b[1])),
        Math.max(...bounds.map((b) => b[2])),
        Math.max(...bounds.map((b) => b[3])),
      ] as const)
    : null;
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
  context.setLineDash([]);
  for (const side of data.sides) {
    const style = getMeasurementStyle(element, side);
    const geometry = getMeasurementGeometry(element, side);
    const color = applyDarkModeFilter(style.color, dark);
    context.strokeStyle = color;
    context.fillStyle = color;
    context.lineWidth = style.strokeWidth;
    context.beginPath();
    for (const [a, b] of geometry.lines) {
      context.moveTo(...a);
      context.lineTo(...b);
    }
    context.stroke();
    for (const points of geometry.fills) {
      context.beginPath();
      points.forEach((p, i) =>
        i ? context.lineTo(...p) : context.moveTo(...p),
      );
      context.closePath();
      context.fill();
    }
    context.save();
    context.translate(...geometry.label);
    context.rotate(geometry.textAngle);
    context.font = `${style.fontSize}px ${getFontFamilyString({
      fontFamily: style.fontFamily,
    })}`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    const text = getMeasurementLabel(element, side);
    const width = context.measureText(text).width + 10;
    context.fillStyle = dark ? "#121212" : "#fff";
    context.fillRect(
      -width / 2,
      -style.fontSize / 2 - 3,
      width,
      style.fontSize + 6,
    );
    context.fillStyle = color;
    context.fillText(text, 0, 0);
    context.restore();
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
    const style = getMeasurementStyle(element, side);
    const geometry = getMeasurementGeometry(element, side);
    const color = applyDarkModeFilter(style.color, dark);
    const path = doc.createElementNS(ns, "path");
    path.setAttribute(
      "d",
      geometry.lines
        .map(([a, b]) => `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`)
        .join(" "),
    );
    path.setAttribute("stroke", color);
    path.setAttribute("stroke-width", String(style.strokeWidth));
    path.setAttribute("fill", "none");
    group.appendChild(path);
    for (const points of geometry.fills) {
      const filled = doc.createElementNS(ns, "path");
      filled.setAttribute(
        "d",
        `${points.map((p, i) => `${i ? "L" : "M"}${p[0]} ${p[1]}`).join(" ")}Z`,
      );
      filled.setAttribute("fill", color);
      group.appendChild(filled);
    }
    const text = doc.createElementNS(ns, "text");
    text.textContent = getMeasurementLabel(element, side);
    text.setAttribute(
      "transform",
      `translate(${geometry.label[0]} ${geometry.label[1]}) rotate(${
        (geometry.textAngle * 180) / Math.PI
      })`,
    );
    text.setAttribute("text-anchor", "middle");
    text.setAttribute("dominant-baseline", "central");
    text.setAttribute(
      "font-family",
      getFontFamilyString({ fontFamily: style.fontFamily }),
    );
    text.setAttribute("font-size", String(style.fontSize));
    text.setAttribute("fill", color);
    text.setAttribute("stroke", dark ? "#121212" : "#fff");
    text.setAttribute("stroke-width", "5");
    text.setAttribute("paint-order", "stroke");
    group.appendChild(text);
  }
  root.appendChild(group);
  return group;
};

/** All supported dimensions, based on the real contour rather than a bounding box. */
export const getAutoMeasurementSides = (
  element: ExcalidrawElement,
): MeasurementSide[] => {
  if (!isMeasurableElement(element)) {
    return [];
  }
  if (isWallElement(element)) {
    return ["length", "wall-thickness"];
  }
  if (linear(element)) {
    return ["length"];
  }
  if (element.type === "ellipse") {
    return ["top", "right", "bottom", "left", "radius-x", "radius-y"];
  }
  const vertices = getMeasurementVertices(element);
  const outline = getRectangleOutline(element);
  const contour =
    !!outline ||
    element.type === "diamond" ||
    isTriangleMeasurementElement(element);
  const sides: MeasurementSide[] = contour
    ? vertices.map((_, i): MeasurementSide => `edge-${i}`)
    : ["top", "right", "bottom", "left"];
  vertices.forEach((_, i) => {
    const prev = vertices[(i + vertices.length - 1) % vertices.length];
    const v = vertices[i];
    const next = vertices[(i + 1) % vertices.length];
    const cross =
      (prev[0] - v[0]) * (next[1] - v[1]) - (prev[1] - v[1]) * (next[0] - v[0]);
    if (Math.abs(cross) > 1e-6) {
      sides.push(`angle-${i}`);
    }
  });
  const radii = outline
    ? getOutlineCornerRadii(
        element,
        getCornerRadius(Math.min(element.width, element.height), element),
      )
    : vertices.map(() =>
        getCornerRadius(Math.min(element.width, element.height), element),
      );
  radii.forEach((radius, i) => {
    if (radius > 0 && supportsMeasurement(element, `corner-radius-${i}`)) {
      sides.push(`corner-radius-${i}`);
    }
  });
  return sides.filter((side) => supportsMeasurement(element, side));
};

/** Add missing dimensions while preserving existing annotations and their styling. */
export const autoDimensionElement = (
  element: ExcalidrawElement,
  mmPerUnit: number,
): MeasurementData => {
  const previous = getMeasurements(element);
  const sides = [
    ...new Set([
      ...(previous?.sides ?? []),
      ...getAutoMeasurementSides(element),
    ]),
  ];
  const styles: NonNullable<MeasurementData["styles"]> = {
    ...previous?.styles,
  };
  const data: MeasurementData = {
    mmPerUnit: previous?.mmPerUnit ?? mmPerUnit,
    auto: true,
    autoSides: getAutoMeasurementSides(element),
    sides,
    styles,
  };
  const staged = {
    ...element,
    customData: { ...element.customData, vedavMeasurements: data },
  };
  const occupied: { x: number; y: number; w: number; h: number }[] = [];
  const bounds = (side: MeasurementSide) => {
    const geometry = getMeasurementGeometry(staged, side);
    const style = getMeasurementStyle(staged, side);
    const width =
      getMeasurementLabel(staged, side).length * style.fontSize * 0.6 + 10;
    const height = style.fontSize + 8;
    return {
      x: geometry.label[0],
      y: geometry.label[1],
      w:
        Math.abs(Math.cos(geometry.textAngle)) * width +
        Math.abs(Math.sin(geometry.textAngle)) * height,
      h:
        Math.abs(Math.sin(geometry.textAngle)) * width +
        Math.abs(Math.cos(geometry.textAngle)) * height,
    };
  };
  const overlaps = (box: { x: number; y: number; w: number; h: number }) =>
    occupied.some(
      (other) =>
        Math.abs(box.x - other.x) < (box.w + other.w) / 2 + 4 &&
        Math.abs(box.y - other.y) < (box.h + other.h) / 2 + 4,
    );
  // Existing manually positioned annotations have priority in the layout.
  previous?.sides.forEach((side) => occupied.push(bounds(side)));
  for (const side of sides) {
    if (previous?.sides.includes(side)) {
      continue;
    }
    styles[side] = {
      ...styles[side],
      orientation:
        side.startsWith("edge-") || isWallElement(element)
          ? "aligned"
          : "horizontal",
      ...(isAngleMeasurement(side) ? { fontSize: 10 } : {}),
    };
    let box = bounds(side);
    const geometry = getMeasurementGeometry(staged, side);
    const worldCenter = [
      element.x + element.width / 2,
      element.y + element.height / 2,
    ];
    const dx = geometry.label[0] - worldCenter[0];
    const dy = geometry.label[1] - worldCenter[1];
    const length = Math.hypot(dx, dy) || 1;
    const localX =
      (dx * Math.cos(element.angle) + dy * Math.sin(element.angle)) / length;
    const localY =
      (-dx * Math.sin(element.angle) + dy * Math.cos(element.angle)) / length;
    for (let attempt = 0; attempt < 12 && overlaps(box); attempt++) {
      styles[side] = {
        ...styles[side],
        offsetX:
          (styles[side]?.offsetX ?? 0) + (localX || (!localY ? 1 : 0)) * 16,
        offsetY: (styles[side]?.offsetY ?? 0) + localY * 16,
      };
      box = bounds(side);
    }
    occupied.push(box);
  }
  return data;
};
