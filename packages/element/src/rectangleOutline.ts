import type { ExcalidrawElement } from "./types";
/** A local outline vertex, in canvas units. */
export type OutlinePoint = readonly [number, number];
export const MAX_OUTLINE_POINTS = 128;
/** Persist normalized coordinates so native rectangle resizing scales the contour. */
export const getRectangleOutline = (
  element: ExcalidrawElement,
): OutlinePoint[] | null => {
  const points =
    element.type === "rectangle" &&
    element.customData?.vedavRectangleOutline?.points;
  if (
    !Array.isArray(points) ||
    points.length < 3 ||
    points.length > MAX_OUTLINE_POINTS ||
    !points.every(
      (p) =>
        Array.isArray(p) &&
        p.length === 2 &&
        p.every(
          (v: unknown) =>
            typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1,
        ),
    )
  ) {
    return null;
  }
  return points.map((p) => [p[0] * element.width, p[1] * element.height]);
};
/** Sculpt is its own tool, stored as a native bindable shape with a custom contour. */
export const isSculptShape = (element: ExcalidrawElement) =>
  !!getRectangleOutline(element);

export type OutlinePointMode = "corner" | "point";
export const getOutlinePointModes = (
  element: ExcalidrawElement,
): OutlinePointMode[] =>
  getEditableRectanglePoints(element).map((_, i) =>
    element.customData?.vedavRectangleOutline?.pointModes?.[i] === "point"
      ? "point"
      : "corner",
  );

export const getOutlineCornerRadii = (
  element: ExcalidrawElement,
  fallback = 0,
): number[] => {
  const points = getRectangleOutline(element);
  if (!points) {
    return [];
  }
  const radii = element.customData?.vedavRectangleOutline?.cornerRadii;
  const scale = Math.min(element.width, element.height);
  return points.map((_, i) =>
    Array.isArray(radii) &&
    typeof radii[i] === "number" &&
    Number.isFinite(radii[i]) &&
    radii[i] >= 0
      ? radii[i] * scale
      : fallback,
  );
};

export const getOutlineCornerLimit = (
  points: readonly OutlinePoint[],
  index: number,
) => {
  const p = points[index];
  const a = points[(index + points.length - 1) % points.length];
  const b = points[(index + 1) % points.length];
  return (
    Math.min(
      Math.hypot(a[0] - p[0], a[1] - p[1]),
      Math.hypot(b[0] - p[0], b[1] - p[1]),
    ) / 2
  );
};

export const getEditableRectanglePoints = (
  element: ExcalidrawElement,
): OutlinePoint[] =>
  getRectangleOutline(element) ?? [
    [0, 0],
    [element.width, 0],
    [element.width, element.height],
    [0, element.height],
  ];
export const outlineArea = (points: readonly OutlinePoint[]) =>
  points.reduce((area, p, i) => {
    const q = points[(i + 1) % points.length];
    return area + p[0] * q[1] - q[0] * p[1];
  }, 0) / 2;
const cross = (a: OutlinePoint, b: OutlinePoint, c: OutlinePoint) =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const onSegment = (a: OutlinePoint, b: OutlinePoint, p: OutlinePoint) =>
  Math.abs(cross(a, b, p)) < 1e-7 &&
  p[0] >= Math.min(a[0], b[0]) - 1e-7 &&
  p[0] <= Math.max(a[0], b[0]) + 1e-7 &&
  p[1] >= Math.min(a[1], b[1]) - 1e-7 &&
  p[1] <= Math.max(a[1], b[1]) + 1e-7;
export const isValidRectangleOutline = (points: readonly OutlinePoint[]) => {
  if (
    points.length < 3 ||
    points.length > MAX_OUTLINE_POINTS ||
    points.some(
      (p) =>
        !Number.isFinite(p[0]) ||
        !Number.isFinite(p[1]) ||
        Math.abs(p[0]) > 1e7 ||
        Math.abs(p[1]) > 1e7,
    ) ||
    Math.abs(outlineArea(points)) < 0.01
  ) {
    return false;
  }
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.01) {
      return false;
    }
    for (let j = i + 1; j < points.length; j++) {
      if (j === i + 1 || (i === 0 && j === points.length - 1)) {
        continue;
      }
      const c = points[j];
      const d = points[(j + 1) % points.length];
      const abC = cross(a, b, c);
      const abD = cross(a, b, d);
      const cdA = cross(c, d, a);
      const cdB = cross(c, d, b);
      if (
        (abC * abD < 0 && cdA * cdB < 0) ||
        onSegment(a, b, c) ||
        onSegment(a, b, d) ||
        onSegment(c, d, a) ||
        onSegment(c, d, b)
      ) {
        return false;
      }
    }
  }
  return true;
};
export const rectangleOutlineToWorld = (
  element: ExcalidrawElement,
  p: OutlinePoint,
): OutlinePoint => {
  const x = p[0] - element.width / 2;
  const y = p[1] - element.height / 2;
  return [
    element.x +
      element.width / 2 +
      x * Math.cos(element.angle) -
      y * Math.sin(element.angle),
    element.y +
      element.height / 2 +
      x * Math.sin(element.angle) +
      y * Math.cos(element.angle),
  ];
};
export const rectangleOutlineToLocal = (
  element: ExcalidrawElement,
  p: OutlinePoint,
): OutlinePoint => {
  const x = p[0] - element.x - element.width / 2;
  const y = p[1] - element.y - element.height / 2;
  return [
    element.width / 2 +
      x * Math.cos(element.angle) +
      y * Math.sin(element.angle),
    element.height / 2 -
      x * Math.sin(element.angle) +
      y * Math.cos(element.angle),
  ];
};
/** Rebase around the rotated center so untouched vertices stay fixed in world space. */
export const rebaseRectangleOutline = (
  element: ExcalidrawElement,
  points: readonly OutlinePoint[],
  cornerRadii?: readonly number[],
  pointModes?: readonly OutlinePointMode[],
) => {
  if (!isValidRectangleOutline(points)) {
    return null;
  }
  const minX = Math.min(...points.map((p) => p[0]));
  const minY = Math.min(...points.map((p) => p[1]));
  const width = Math.max(...points.map((p) => p[0])) - minX;
  const height = Math.max(...points.map((p) => p[1])) - minY;
  if (width < 0.1 || height < 0.1) {
    return null;
  }
  const center = rectangleOutlineToWorld(element, [
    minX + width / 2,
    minY + height / 2,
  ]);
  const previous = getEditableRectanglePoints(element);
  const previousRadii = getOutlineCornerRadii(element);
  const previousModes = getOutlinePointModes(element);
  const explicitRadii =
    cornerRadii ??
    (Array.isArray(element.customData?.vedavRectangleOutline?.cornerRadii)
      ? points.map((p, i) => {
          const oldIndex =
            points.length === previous.length
              ? i
              : previous.findIndex(
                  (q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-6,
                );
          return previousRadii[oldIndex] ?? 0;
        })
      : undefined);
  return {
    x: center[0] - width / 2,
    y: center[1] - height / 2,
    width,
    height,
    customData: {
      ...element.customData,
      vedavRectangleOutline: {
        ...element.customData?.vedavRectangleOutline,
        version: 1,
        pointModes:
          pointModes ??
          points.map((p, i) => {
            const old =
              points.length === previous.length
                ? i
                : previous.findIndex(
                    (q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-6,
                  );
            return previousModes[old] ?? "corner";
          }),
        ...(explicitRadii
          ? {
              cornerRadii: explicitRadii.map(
                (r, i) =>
                  Math.min(Math.max(0, r), getOutlineCornerLimit(points, i)) /
                  Math.min(width, height),
              ),
            }
          : {}),
        points: points.map((p) => [
          (p[0] - minX) / width,
          (p[1] - minY) / height,
        ]),
      },
    },
  };
};
export const projectOnOutlineEdge = (
  p: OutlinePoint,
  a: OutlinePoint,
  b: OutlinePoint,
): OutlinePoint => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = dx * dx + dy * dy;
  const t = length
    ? Math.min(
        1,
        Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length),
      )
    : 0;
  return [a[0] + t * dx, a[1] + t * dy];
};
export const getOutlineEdgeNormal = (
  points: readonly OutlinePoint[],
  index: number,
): OutlinePoint => {
  const a = points[index];
  const b = points[(index + 1) % points.length];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = Math.hypot(dx, dy) || 1;
  const sign = outlineArea(points) >= 0 ? 1 : -1;
  return [(dy / length) * sign, (-dx / length) * sign];
};
export const getRectangleOutlineGeometry = (
  element: ExcalidrawElement,
  radius: number,
) => {
  const points = getRectangleOutline(element);
  if (!points) {
    return null;
  }
  const radii = getOutlineCornerRadii(element, radius);
  return points.map((point, index) => {
    const prev = points[(index + points.length - 1) % points.length];
    const next = points[(index + 1) % points.length];
    const a = Math.hypot(prev[0] - point[0], prev[1] - point[1]);
    const b = Math.hypot(next[0] - point[0], next[1] - point[1]);
    const cut = Math.min(radii[index], a / 2, b / 2);
    const incoming: OutlinePoint = [
      point[0] + ((prev[0] - point[0]) * cut) / (a || 1),
      point[1] + ((prev[1] - point[1]) * cut) / (a || 1),
    ];
    const outgoing: OutlinePoint = [
      point[0] + ((next[0] - point[0]) * cut) / (b || 1),
      point[1] + ((next[1] - point[1]) * cut) / (b || 1),
    ];
    return { point, incoming, outgoing };
  });
};
export const rectangleOutlinePath = (
  element: ExcalidrawElement,
  radius: number,
) => {
  const corners = getRectangleOutlineGeometry(element, radius);
  if (!corners) {
    return null;
  }
  return `M${corners[0].incoming[0]} ${corners[0].incoming[1]} ${corners
    .map(
      (corner, index) =>
        `${index ? `L${corner.incoming[0]} ${corner.incoming[1]} ` : ""}Q${
          corner.point[0]
        } ${corner.point[1]} ${corner.outgoing[0]} ${corner.outgoing[1]}`,
    )
    .join(" ")} Z`;
};

/** A rectangle's custom contour must mirror along with its bounding box. */
export const mirrorRectangleOutline = (
  element: ExcalidrawElement,
  flipX: boolean,
  flipY: boolean,
) => {
  const points = getRectangleOutline(element);
  return points
    ? {
        customData: {
          ...element.customData,
          vedavRectangleOutline: {
            ...element.customData?.vedavRectangleOutline,
            version: 1,
            points: element.customData!.vedavRectangleOutline.points.map(
              (p: OutlinePoint) => [
                flipX ? 1 - p[0] : p[0],
                flipY ? 1 - p[1] : p[1],
              ],
            ),
          },
        },
      }
    : {};
};

/** Offset an edge, preserving its neighbouring edge directions. Collinear joins form a step. */
export const offsetOutlineEdge = (
  points: readonly OutlinePoint[],
  index: number,
  distance: number,
): OutlinePoint[] => {
  const nextIndex = (index + 1) % points.length;
  const a = points[index];
  const b = points[nextIndex];
  const prev = points[(index + points.length - 1) % points.length];
  const next = points[(index + 2) % points.length];
  const normal = getOutlineEdgeNormal(points, index);
  const shiftedA: OutlinePoint = [
    a[0] + normal[0] * distance,
    a[1] + normal[1] * distance,
  ];
  const shiftedB: OutlinePoint = [
    b[0] + normal[0] * distance,
    b[1] + normal[1] * distance,
  ];
  const intersect = (p: OutlinePoint, q: OutlinePoint): OutlinePoint | null => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const ex = q[0] - p[0];
    const ey = q[1] - p[1];
    const denominator = dx * ey - dy * ex;
    if (Math.abs(denominator) < 1e-8) {
      return null;
    }
    const t =
      ((p[0] - shiftedA[0]) * ey - (p[1] - shiftedA[1]) * ex) / denominator;
    return [shiftedA[0] + t * dx, shiftedA[1] + t * dy];
  };
  const start = intersect(prev, a);
  const end = intersect(b, next);
  return points.flatMap((p, i) =>
    i === index
      ? start
        ? [start]
        : [p, shiftedA]
      : i === nextIndex
      ? end
        ? [end]
        : [shiftedB, p]
      : [p],
  );
};
