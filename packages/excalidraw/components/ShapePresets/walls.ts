import { getStrokeWidthByKey, randomId } from "@excalidraw/common";
import { CaptureUpdateAction, newElementWith } from "@excalidraw/element";
import { newLinearElement } from "@excalidraw/element/newElement";
import { pointFrom } from "@excalidraw/math";

import type { LocalPoint } from "@excalidraw/math";

import { defaultPresetSettings } from "./data";

import type { AppClassProperties } from "../../types";

export type WallPoint = readonly [number, number];

export const createWalls = (
  app: AppClassProperties,
  points: readonly WallPoint[],
  thickness: number,
  closed = false,
  groupId = randomId(),
) => {
  if (
    !Number.isFinite(thickness) ||
    thickness < 1 ||
    thickness > 400 ||
    points.length < 2 ||
    points.length > 300 ||
    points.some((p) => !p.every(Number.isFinite))
  ) {
    throw new Error("Use a wall thickness between 1 and 400.");
  }
  const normal = (a: WallPoint, b: WallPoint): WallPoint => {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 0.01) {
      throw new Error("Wall corners must be distinct.");
    }
    return [-(b[1] - a[1]) / length, (b[0] - a[0]) / length];
  };
  const offsets = points.map((point, index): WallPoint => {
    const incoming =
      index || closed
        ? normal(points[(index + points.length - 1) % points.length], point)
        : normal(point, points[1]);
    const outgoing =
      index < points.length - 1 || closed
        ? normal(point, points[(index + 1) % points.length])
        : incoming;
    const sum = [incoming[0] + outgoing[0], incoming[1] + outgoing[1]];
    const denominator = sum[0] * outgoing[0] + sum[1] * outgoing[1];
    const factor =
      Math.abs(denominator) < 1e-6 ? 0 : thickness / 2 / denominator;
    const offset: WallPoint = factor
      ? [sum[0] * factor, sum[1] * factor]
      : [(outgoing[0] * thickness) / 2, (outgoing[1] * thickness) / 2];
    const limit = Math.min(1, (thickness * 2) / Math.hypot(...offset));
    return [offset[0] * limit, offset[1] * limit];
  });
  const state = app.state;
  const settings = {
    ...defaultPresetSettings,
    kind: "wall" as const,
    width: 240,
    height: thickness,
    roughness: state.currentItemRoughness,
  };
  const elements = Array.from(
    { length: closed ? points.length : points.length - 1 },
    (_, index) => {
      const next = (index + 1) % points.length;
      const vertices: WallPoint[] = [
        [
          points[index][0] + offsets[index][0],
          points[index][1] + offsets[index][1],
        ],
        [
          points[next][0] + offsets[next][0],
          points[next][1] + offsets[next][1],
        ],
        [
          points[next][0] - offsets[next][0],
          points[next][1] - offsets[next][1],
        ],
        [
          points[index][0] - offsets[index][0],
          points[index][1] - offsets[index][1],
        ],
      ];
      vertices.push(vertices[0]);
      const [x, y] = vertices[0];
      return newLinearElement({
        type: "line",
        polygon: true,
        x,
        y,
        points: vertices.map((p) => pointFrom<LocalPoint>(p[0] - x, p[1] - y)),
        width:
          Math.max(...vertices.map((p) => p[0])) -
          Math.min(...vertices.map((p) => p[0])),
        height:
          Math.max(...vertices.map((p) => p[1])) -
          Math.min(...vertices.map((p) => p[1])),
        groupIds: [groupId],
        strokeColor: state.currentItemStrokeColor,
        strokeWidth: getStrokeWidthByKey(
          "line",
          state.currentItemStrokeWidthKey,
        ),
        backgroundColor: state.currentItemBackgroundColor,
        fillStyle: state.currentItemFillStyle,
        roughness: state.currentItemRoughness,
        opacity: state.currentItemOpacity,
        customData: {
          vedavPreset: {
            version: 1,
            kind: "wall",
            settings,
            center: { x: 0, y: 0 },
            wallPoints: points,
            closed,
            segmentIndex: index,
            reference: [vertices[0], vertices[1], vertices[2]],
          },
        },
      });
    },
  );
  return { elements, groupId };
};

export const commitWalls = (
  app: AppClassProperties,
  points: readonly WallPoint[],
  closed: boolean,
  groupId: string,
) => {
  const { elements } = createWalls(
    app,
    points,
    app.state.wallThickness,
    closed,
    groupId,
  );
  const before = app.scene.getElementsIncludingDeleted();
  const members = before.filter(
    (e) => !e.isDeleted && e.groupIds.includes(groupId),
  );
  const updated = elements.map((e, i) => {
    if (!members[i]) {
      return e;
    }
    const {
      id: _id,
      created: _created,
      updated: _updated,
      version: _version,
      versionNonce: _versionNonce,
      seed: _seed,
      index: _index,
      ...updates
    } = e;
    return newElementWith(members[i], {
      ...updates,
      customData: { ...members[i].customData, ...updates.customData },
      seed: members[i].seed,
      index: members[i].index,
      boundElements: members[i].boundElements,
      frameId: members[i].frameId,
      link: members[i].link,
      locked: members[i].locked,
    });
  });
  const ids = new Set(members.map((e) => e.id));
  app.api.updateScene({
    elements: [
      ...before.map((e) =>
        ids.has(e.id)
          ? updated.find((n) => n.id === e.id) ??
            newElementWith(e, { isDeleted: true })
          : e,
      ),
      ...updated.filter((e) => !ids.has(e.id)),
    ],
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
};
