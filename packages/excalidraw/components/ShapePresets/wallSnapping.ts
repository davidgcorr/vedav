import { getWallGeometry, isWallElement } from "@excalidraw/element";

import type { ExcalidrawElement } from "@excalidraw/element/types";

import type { WallPoint } from "./walls";
import type { AppClassProperties } from "../../types";

export type WallSnapResult = {
  point: WallPoint;
  joint: WallPoint | null;
  guides: (readonly [WallPoint, WallPoint])[];
};

const endpointCache = new WeakMap<
  ExcalidrawElement,
  { version: number; points: WallPoint[] }
>();

/** Use displayed geometry, so moved, resized and rotated walls remain snap targets. */
export const getWallSnapTargets = (
  app: AppClassProperties,
  excluded: ReadonlySet<string> = new Set(),
): WallPoint[] => {
  const unique = new Map<string, WallPoint>();
  app.scene.getNonDeletedElements().forEach((element) => {
    if (excluded.has(element.id)) {
      return;
    }
    let cached = endpointCache.get(element);
    if (cached?.version !== element.version) {
      const points: WallPoint[] = [];
      if (isWallElement(element)) {
        const geometry = getWallGeometry(element)!;
        const cx =
          (Math.min(...element.points.map((p) => p[0])) +
            Math.max(...element.points.map((p) => p[0]))) /
          2;
        const cy =
          (Math.min(...element.points.map((p) => p[1])) +
            Math.max(...element.points.map((p) => p[1]))) /
          2;
        for (const p of [geometry.start, geometry.end]) {
          points.push([
            element.x +
              cx +
              (p[0] - cx) * Math.cos(element.angle) -
              (p[1] - cy) * Math.sin(element.angle),
            element.y +
              cy +
              (p[0] - cx) * Math.sin(element.angle) +
              (p[1] - cy) * Math.cos(element.angle),
          ]);
        }
      }
      cached = { version: element.version, points };
      endpointCache.set(element, cached);
    }
    cached.points.forEach((point) =>
      unique.set(`${point[0].toFixed(5)},${point[1].toFixed(5)}`, point),
    );
  });
  return [...unique.values()];
};

export const snapWallPoint = (
  point: WallPoint,
  joints: readonly WallPoint[],
  {
    zoom,
    from,
    forceAxis = false,
    disabled = false,
    alignments = joints,
  }: {
    zoom: number;
    from?: WallPoint;
    forceAxis?: boolean;
    disabled?: boolean;
    alignments?: readonly WallPoint[];
  },
): WallSnapResult => {
  if (disabled) {
    return { point, joint: null, guides: [] };
  }
  const tolerance = 8 / Math.max(0.01, zoom);
  const horizontal =
    !!from && Math.abs(point[0] - from[0]) >= Math.abs(point[1] - from[1]);
  const nearest = joints
    .filter(
      (p) =>
        Math.hypot(p[0] - point[0], p[1] - point[1]) <= tolerance &&
        (!forceAxis ||
          !from ||
          Math.abs(horizontal ? p[1] - from[1] : p[0] - from[0]) < 1e-5),
    )
    .sort(
      (a, b) =>
        Math.hypot(a[0] - point[0], a[1] - point[1]) -
        Math.hypot(b[0] - point[0], b[1] - point[1]),
    )[0];
  if (nearest) {
    const guides: WallSnapResult["guides"] = [];
    if (
      from &&
      (Math.abs(from[0] - nearest[0]) < 1e-5 ||
        Math.abs(from[1] - nearest[1]) < 1e-5)
    ) {
      guides.push([from, nearest]);
    }
    return { point: nearest, joint: nearest, guides };
  }
  const anchors = from ? [from, ...alignments] : alignments;
  const closest = (axis: 0 | 1) => {
    if (
      from &&
      ((forceAxis && (horizontal ? axis === 1 : axis === 0)) ||
        Math.abs(point[axis] - from[axis]) <= tolerance)
    ) {
      return from;
    }
    return anchors
      .filter((p) => Math.abs(point[axis] - p[axis]) <= tolerance)
      .sort(
        (a, b) =>
          Math.abs(a[axis] - point[axis]) - Math.abs(b[axis] - point[axis]),
      )[0];
  };
  const x = closest(0);
  const y = closest(1);
  const snapped: WallPoint = [x?.[0] ?? point[0], y?.[1] ?? point[1]];
  const joint =
    joints.find(
      (p) => Math.hypot(p[0] - snapped[0], p[1] - snapped[1]) < 1e-5,
    ) ?? null;
  return {
    point: joint ?? snapped,
    joint,
    guides: [x && ([x, snapped] as const), y && ([y, snapped] as const)].filter(
      (line): line is readonly [WallPoint, WallPoint] =>
        !!line &&
        Math.hypot(line[0][0] - line[1][0], line[0][1] - line[1][1]) > 1e-5,
    ),
  };
};
