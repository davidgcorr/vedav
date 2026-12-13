import { getOutlineEdgeNormal, offsetOutlineEdge } from "./rectangleOutline";

import type { OutlinePoint } from "./rectangleOutline";

export type SculptConstraint =
  | "free"
  | "parallel"
  | "collinear"
  | "rightAngle"
  | "horizontal"
  | "vertical";
export type SculptConstraintTarget = "point" | "edge";
const sub = (a: OutlinePoint, b: OutlinePoint): OutlinePoint => [
  a[0] - b[0],
  a[1] - b[1],
];
const add = (a: OutlinePoint, b: OutlinePoint): OutlinePoint => [
  a[0] + b[0],
  a[1] + b[1],
];
const scale = (a: OutlinePoint, n: number): OutlinePoint => [
  a[0] * n,
  a[1] * n,
];
const dot = (a: OutlinePoint, b: OutlinePoint) => a[0] * b[0] + a[1] * b[1];
const unit = (a: OutlinePoint): OutlinePoint =>
  scale(a, 1 / (Math.hypot(...a) || 1));
const cross = (a: OutlinePoint, b: OutlinePoint) => a[0] * b[1] - a[1] * b[0];
const projection = (
  p: OutlinePoint,
  a: OutlinePoint,
  d: OutlinePoint,
): OutlinePoint => add(a, scale(d, dot(sub(p, a), d)));

export const getSculptReferenceEdge = (
  points: readonly OutlinePoint[],
  index: number,
  target: SculptConstraintTarget,
  mode: SculptConstraint,
): number | null => {
  const n = points.length;
  const start = target === "point" ? (index + n - 1) % n : index;
  const end = (start + 1) % n;
  const current = unit(sub(points[end], points[start]));
  let nearest: number | null = null;
  let best = -Infinity;
  points.forEach((p, i) => {
    const j = (i + 1) % n;
    if (i === start) {
      return;
    }
    if (
      mode === "parallel" &&
      (i === start || j === start || i === end || j === end)
    ) {
      return;
    }
    if (target === "point" && (i === index || j === index)) {
      return;
    }
    const edge = unit(sub(points[j], p));
    const direction =
      mode === "rightAngle" ? ([-edge[1], edge[0]] as OutlinePoint) : edge;
    const score = Math.abs(dot(current, direction));
    if (score > best + 1e-8) {
      best = score;
      nearest = i;
    }
  });
  return nearest;
};

export const getCollinearSculptEdges = (
  points: readonly OutlinePoint[],
  index: number,
): number[] => {
  const n = points.length;
  const direction = unit(sub(points[(index + 1) % n], points[index]));
  const same = (i: number) => {
    const d = unit(sub(points[(i + 1) % n], points[i]));
    return Math.abs(cross(direction, d)) < 1e-7 && dot(direction, d) > 0;
  };
  const result = [index];
  for (
    let i = (index + n - 1) % n;
    result.length < n && same(i) && !result.includes(i);
    i = (i + n - 1) % n
  ) {
    result.unshift(i);
  }
  for (
    let i = (index + 1) % n;
    result.length < n && same(i) && !result.includes(i);
    i = (i + 1) % n
  ) {
    result.push(i);
  }
  return result;
};

export const constrainSculptPoint = (
  points: readonly OutlinePoint[],
  index: number,
  proposed: OutlinePoint,
  mode: SculptConstraint,
  degrees = 90,
  rotation = 0,
): OutlinePoint => {
  const n = points.length;
  const a = points[(index + n - 1) % n];
  const b = points[(index + 1) % n];
  if (mode === "horizontal" || mode === "vertical") {
    const angle = (mode === "vertical" ? Math.PI / 2 : 0) - rotation;
    return projection(proposed, a, [Math.cos(angle), Math.sin(angle)]);
  }
  if (mode === "collinear") {
    return projection(proposed, a, unit(sub(b, a)));
  }
  if (mode === "parallel") {
    const reference = getSculptReferenceEdge(points, index, "point", mode);
    if (reference === null) {
      return proposed;
    }
    return projection(
      proposed,
      a,
      unit(sub(points[(reference + 1) % n], points[reference])),
    );
  }
  if (mode === "rightAngle") {
    if (degrees !== 90) {
      if (degrees === 180) {
        return projection(proposed, a, unit(sub(b, a)));
      }
      // A fixed angle subtended by the neighbours lies on two circular arcs.
      const theta = (Math.max(1, Math.min(179, degrees)) * Math.PI) / 180;
      const midpoint = scale(add(a, b), 0.5);
      const chord = sub(b, a);
      const half = Math.hypot(...chord) / 2;
      const normal = unit([-chord[1], chord[0]]);
      const radius = half / Math.sin(theta);
      const candidates: OutlinePoint[] = [];
      for (const sign of [-1, 1]) {
        const center = add(
          midpoint,
          scale(normal, (sign * half) / Math.tan(theta)),
        );
        let direction = sub(proposed, center);
        if (Math.hypot(...direction) < 1e-8) {
          direction = normal;
        }
        for (const side of [-1, 1]) {
          const p = add(center, scale(unit(direction), side * radius));
          const u = unit(sub(a, p));
          const v = unit(sub(b, p));
          if (
            Math.abs(Math.acos(Math.max(-1, Math.min(1, dot(u, v)))) - theta) <
            1e-6
          ) {
            candidates.push(p);
          }
        }
      }
      return (
        candidates.sort(
          (p, q) =>
            Math.hypot(...sub(p, proposed)) - Math.hypot(...sub(q, proposed)),
        )[0] ?? points[index]
      );
    }
    const center = scale(add(a, b), 0.5);
    const radius = Math.hypot(...sub(b, a)) / 2;
    let direction = sub(proposed, center);
    if (Math.hypot(...direction) < 1e-8) {
      direction = sub(points[index], center);
    }
    if (Math.hypot(...direction) < 1e-8) {
      direction = getOutlineEdgeNormal(points, (index + n - 1) % n);
    }
    return add(center, scale(unit(direction), radius));
  }
  return proposed;
};

export const alignSculptEdge = (
  points: readonly OutlinePoint[],
  index: number,
  mode: SculptConstraint,
  rotation = 0,
): OutlinePoint[] => {
  if (mode === "collinear") {
    if (getCollinearSculptEdges(points, index).length > 1) {
      return points.slice();
    }
    const n = points.length;
    // Straighten the nearer joint between this edge and an adjacent edge.
    const joints = [index, (index + 1) % n];
    const candidates = joints
      .map((joint) => {
        const a = points[(joint + n - 1) % n];
        const b = points[(joint + 1) % n];
        const point = projection(points[joint], a, unit(sub(b, a)));
        return {
          joint,
          point,
          distance: Math.hypot(...sub(point, points[joint])),
        };
      })
      .sort((a, b) => a.distance - b.distance);
    const result = points.slice();
    result[candidates[0].joint] = candidates[0].point;
    return result;
  }
  const axis = mode === "horizontal" || mode === "vertical";
  if (mode !== "parallel" && mode !== "rightAngle" && !axis) {
    return points.slice();
  }
  const n = points.length;
  const reference = getSculptReferenceEdge(points, index, "edge", mode);
  if (reference === null && !axis) {
    return points.slice();
  }
  const next = (index + 1) % n;
  const a = points[index];
  const b = points[next];
  const center = scale(add(a, b), 0.5);
  const ref =
    reference === null
      ? ([1, 0] as OutlinePoint)
      : unit(sub(points[(reference + 1) % n], points[reference]));
  const angle = (mode === "vertical" ? Math.PI / 2 : 0) - rotation;
  let direction: OutlinePoint = axis
    ? [Math.cos(angle), Math.sin(angle)]
    : mode === "rightAngle"
    ? [-ref[1], ref[0]]
    : ref;
  if (dot(direction, sub(b, a)) < 0) {
    direction = scale(direction, -1);
  }
  const intersection = (
    p: OutlinePoint,
    q: OutlinePoint,
  ): OutlinePoint | null => {
    const edge = sub(q, p);
    const denominator = cross(direction, edge);
    if (Math.abs(denominator) < 1e-8) {
      return null;
    }
    return add(
      center,
      scale(direction, cross(sub(p, center), edge) / denominator),
    );
  };
  const half = Math.hypot(...sub(b, a)) / 2;
  const result = points.slice();
  result[index] =
    intersection(points[(index + n - 1) % n], a) ??
    add(center, scale(direction, -half));
  result[next] =
    intersection(b, points[(index + 2) % n]) ??
    add(center, scale(direction, half));
  return result;
};

export const offsetConstrainedSculptEdge = (
  points: readonly OutlinePoint[],
  index: number,
  distance: number,
  mode: SculptConstraint,
  rotation = 0,
): OutlinePoint[] => {
  if (mode === "collinear") {
    const edges = getCollinearSculptEdges(points, index);
    const vertices = new Set(
      edges.flatMap((i) => [i, (i + 1) % points.length]),
    );
    const normal = getOutlineEdgeNormal(points, index);
    return points.map((p, i) =>
      vertices.has(i) ? add(p, scale(normal, distance)) : p,
    );
  }
  return offsetOutlineEdge(
    alignSculptEdge(points, index, mode, rotation),
    index,
    distance,
  );
};

export const getSculptConstraintGuide = (
  points: readonly OutlinePoint[],
  index: number,
  target: SculptConstraintTarget,
  mode: SculptConstraint,
  degrees = 90,
  rotation = 0,
): {
  lines: (readonly [OutlinePoint, OutlinePoint])[];
  circle?: { center: OutlinePoint; radius: number };
} => {
  const n = points.length;
  if (mode === "free") {
    return { lines: [] };
  }
  if (target === "point") {
    const a = points[(index + n - 1) % n];
    const b = points[(index + 1) % n];
    if (mode === "horizontal" || mode === "vertical") {
      const p = constrainSculptPoint(
        points,
        index,
        points[index],
        mode,
        degrees,
        rotation,
      );
      return { lines: [[a, p]] };
    }
    if (mode === "rightAngle") {
      if (degrees !== 90) {
        return {
          lines: [
            [a, points[index]],
            [points[index], b],
          ],
        };
      }
      return {
        lines: [[a, b]],
        circle: {
          center: scale(add(a, b), 0.5),
          radius: Math.hypot(...sub(b, a)) / 2,
        },
      };
    }
    if (mode === "collinear") {
      return { lines: [[a, b]] };
    }
    const ref = getSculptReferenceEdge(points, index, target, mode);
    if (ref === null) {
      return { lines: [] };
    }
    const p = points[ref];
    const q = points[(ref + 1) % n];
    const d = sub(q, p);
    return {
      lines: [
        [p, q],
        [add(a, scale(d, -1)), add(a, d)],
      ],
    };
  }
  if (mode === "collinear") {
    return {
      lines: getCollinearSculptEdges(points, index).map(
        (i) => [points[i], points[(i + 1) % n]] as const,
      ),
    };
  }
  const ref = getSculptReferenceEdge(points, index, target, mode);
  const aligned = alignSculptEdge(points, index, mode, rotation);
  return {
    lines: [
      ...(ref === null || mode === "horizontal" || mode === "vertical"
        ? []
        : [[points[ref], points[(ref + 1) % n]] as const]),
      [aligned[index], aligned[(index + 1) % n]],
    ],
  };
};
