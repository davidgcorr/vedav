import {
  CaptureUpdateAction,
  deepCopyElement,
  getWallGeometry,
  getWallSegmentIndex,
  isWallElement,
  updateBoundElements,
} from "@excalidraw/element";

import type { NonDeletedExcalidrawElement } from "@excalidraw/element/types";

import { getPresetGroup, presetTransform } from "./data";
import { createWalls } from "./walls";

import type { WallPoint } from "./walls";
import type { AppClassProperties } from "../../types";

export const getEditableWallRun = (
  app: AppClassProperties,
  element: NonDeletedExcalidrawElement,
) => {
  if (!isWallElement(element)) {
    return null;
  }
  const group = getPresetGroup(app.scene.getNonDeletedElements(), [element]);
  if (
    !group ||
    !group.data.wallPoints ||
    group.members.some((e) => !isWallElement(e) || e.locked)
  ) {
    return null;
  }
  const transform = presetTransform(group.members);
  const members = [...group.members]
    .sort(
      (a, b) =>
        (getWallSegmentIndex(a) ?? group.members.indexOf(a)) -
        (getWallSegmentIndex(b) ?? group.members.indexOf(b)),
    )
    .map((e) => app.scene.getNonDeletedElement(e.id)!);
  const geometry = getWallGeometry(members[0])!;
  return {
    groupId: group.groupId,
    points: group.data.wallPoints.map(transform),
    closed: group.data.closed === true,
    thickness: geometry.thickness,
    members,
  };
};

export type WallRun = NonNullable<ReturnType<typeof getEditableWallRun>>;

/** Preserve existing straight/orthogonal wall chains; Alt-drag can move just one joint. */
export const moveWallJoint = (
  points: readonly WallPoint[],
  index: number,
  proposed: WallPoint,
  closed: boolean,
  free = false,
): WallPoint[] => {
  if (free) {
    return points.map((p) =>
      Math.hypot(p[0] - points[index][0], p[1] - points[index][1]) < 1e-5
        ? proposed
        : p,
    );
  }
  const first = points[0];
  const second = points[1];
  const length = Math.hypot(second[0] - first[0], second[1] - first[1]) || 1;
  const u = [(second[0] - first[0]) / length, (second[1] - first[1]) / length];
  const v = [-u[1], u[0]];
  const project = (p: WallPoint): WallPoint => [
    p[0] * u[0] + p[1] * u[1],
    p[0] * v[0] + p[1] * v[1],
  ];
  const local = points.map(project);
  const target = project(proposed);
  const result = local.map((p): [number, number] => [p[0], p[1]]);
  for (const axis of [0, 1] as const) {
    const connected = new Set([index]);
    const queue = [index];
    while (queue.length) {
      const current = queue.pop()!;
      const coincident = local.flatMap((p, i) =>
        Math.hypot(p[0] - local[current][0], p[1] - local[current][1]) < 1e-5
          ? [i]
          : [],
      );
      for (const adjacent of [current - 1, current + 1, ...coincident]) {
        if (!closed && (adjacent < 0 || adjacent >= points.length)) {
          continue;
        }
        const next = (adjacent + points.length) % points.length;
        if (
          !connected.has(next) &&
          Math.abs(local[current][axis] - local[next][axis]) < 1e-5
        ) {
          connected.add(next);
          queue.push(next);
        }
      }
    }
    const delta = target[axis] - local[index][axis];
    connected.forEach((i) => {
      result[i][axis] += delta;
    });
  }
  return result.map(([x, y]) => [x * u[0] + y * v[0], x * u[1] + y * v[1]]);
};

export const snapshotWallRun = (run: WallRun): WallRun => ({
  ...run,
  members: run.members.map(deepCopyElement),
});

export const updateWallRun = (
  app: AppClassProperties,
  source: WallRun,
  points: readonly WallPoint[],
  thickness = source.thickness,
  commit = true,
) => {
  if (
    !app.isInteractionEnabled() ||
    app.state.viewModeEnabled ||
    source.members.some(
      (e) => app.scene.getNonDeletedElement(e.id)?.locked !== false,
    )
  ) {
    return false;
  }
  let generated;
  try {
    generated = createWalls(
      app,
      points,
      thickness,
      source.closed,
      source.groupId,
    ).elements;
  } catch {
    return false;
  }
  if (generated.length !== source.members.length) {
    return false;
  }
  generated.forEach((element, index) => {
    const before = source.members[index];
    const current = app.scene.getNonDeletedElement(before.id)!;
    app.scene.mutateElement(current, {
      x: element.x,
      y: element.y,
      width: element.width,
      height: element.height,
      angle: element.angle,
      ...(element.type === "line" ? { points: element.points } : {}),
      customData: { ...before.customData, ...element.customData },
    });
    updateBoundElements(current, app.scene, {
      renderEnvironment: app.renderEnvironment,
    });
  });
  if (commit) {
    app.syncActionResult({ captureUpdate: CaptureUpdateAction.IMMEDIATELY });
  }
  return true;
};

export const resizeWallFromMeasurement = (
  app: AppClassProperties,
  element: NonDeletedExcalidrawElement,
  side: "length" | "wall-thickness",
  target: number,
) => {
  const run = getEditableWallRun(app, element);
  if (!run) {
    return false;
  }
  if (side === "wall-thickness") {
    return updateWallRun(app, run, run.points, target);
  }
  // Older saved walls predate segmentIndex; scene order is the original run order.
  const index =
    getWallSegmentIndex(element) ??
    run.members.findIndex((e) => e.id === element.id);
  const next = (index + 1) % run.points.length;
  const a = run.points[index];
  const b = run.points[next];
  if (!a || !b) {
    return false;
  }
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (length < 0.01) {
    return false;
  }
  const proposed: WallPoint = [
    a[0] + ((b[0] - a[0]) * target) / length,
    a[1] + ((b[1] - a[1]) * target) / length,
  ];
  return updateWallRun(
    app,
    run,
    moveWallJoint(run.points, next, proposed, run.closed),
  );
};
