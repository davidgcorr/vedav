import { simplify } from "points-on-curve";

import {
  getStrokeWidthByKey,
  randomId,
  viewportCoordsToSceneCoords,
} from "@excalidraw/common";
import {
  CaptureUpdateAction,
  newElementWith,
  LinearElementEditor,
  getCommonBounds,
  getWallSegmentIndex,
} from "@excalidraw/element";
import {
  newArrowElement,
  newElement,
  newLinearElement,
  newTextElement,
} from "@excalidraw/element/newElement";
import { pointFrom } from "@excalidraw/math";

import type { ExcalidrawElement } from "@excalidraw/element/types";
import type { LocalPoint } from "@excalidraw/math";

import { t } from "../../i18n";

import { getDistributionPlot, distributionParameters } from "./distributions";

import { compilePlotExpression } from "./expression";
import { createWalls } from "./walls";

import type { Distribution } from "./distributions";

import type { AppClassProperties } from "../../types";

export type PresetKind =
  | "axes"
  | "function"
  | "distribution"
  | "wall"
  | "door"
  | "window";
export type PresetSettings = {
  kind: PresetKind;
  width: number;
  height: number;
  roughness: number;
  vertical: boolean;
  flip: boolean;
  expression: string;
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  axes: boolean;
  ticks: boolean;
  axisLabels?: boolean;
  distribution?: Distribution;
};

export const defaultPresetSettings: PresetSettings = {
  kind: "axes",
  width: 480,
  height: 320,
  roughness: 1,
  vertical: false,
  flip: false,
  expression: "sin(x)",
  xMin: -5,
  xMax: 5,
  yMin: -3,
  yMax: 3,
  axes: true,
  ticks: true,
  axisLabels: true,
};

type Point = readonly [number, number];

export type PresetData = {
  version: 1;
  kind: PresetKind;
  settings: PresetSettings;
  center?: { x: number; y: number };
  reference?: Point[];
  wallPoints?: Point[];
  closed?: boolean;
  segmentIndex?: number;
};

export const getPresetData = (
  element: ExcalidrawElement,
): PresetData | null => {
  const data = element.customData?.vedavPreset as PresetData | undefined;
  return data?.version === 1 &&
    ["axes", "function", "distribution", "wall", "door", "window"].includes(
      data.kind,
    ) &&
    data.settings
    ? data
    : null;
};

const referencePoints = (element: ExcalidrawElement): Point[] => {
  if (element.type === "line" || element.type === "arrow") {
    const closed =
      element.points.length > 3 &&
      element.points[0][0] === element.points.at(-1)![0] &&
      element.points[0][1] === element.points.at(-1)![1];
    return (
      closed
        ? [0, 1, 2]
        : [
            0,
            Math.floor((element.points.length - 1) / 2),
            element.points.length - 1,
          ]
    ).map((index) =>
      LinearElementEditor.getPointAtIndexGlobalCoordinates(
        element,
        index,
        new Map(),
      ),
    );
  }
  if (element.type === "rectangle") {
    const cx = element.x + element.width / 2;
    const cy = element.y + element.height / 2;
    return [
      [0, 0],
      [element.width, 0],
      [0, element.height],
    ].map(([x, y]) => {
      const dx = x - element.width / 2;
      const dy = y - element.height / 2;
      return [
        cx + dx * Math.cos(element.angle) - dy * Math.sin(element.angle),
        cy + dx * Math.sin(element.angle) + dy * Math.cos(element.angle),
      ];
    });
  }
  return [];
};

export const getPresetGroup = (
  elements: readonly ExcalidrawElement[],
  selected: readonly ExcalidrawElement[],
) => {
  const first = selected[0];
  if (!first || !getPresetData(first)) {
    return null;
  }
  const groupId = first.groupIds.find((id) =>
    selected.every((e) => e.groupIds.includes(id)),
  );
  if (!groupId) {
    return null;
  }
  const members = elements.filter(
    (e) => !e.isDeleted && e.groupIds.includes(groupId) && getPresetData(e),
  );
  const data = getPresetData(first)!;
  return members.length &&
    members.every((e) => getPresetData(e)?.kind === data.kind)
    ? { groupId, members, data }
    : null;
};

/** Recover the native group's move/resize/rotation from its saved reference vertices. */
export const presetTransform = (members: readonly ExcalidrawElement[]) => {
  const pairs = members.flatMap((element) => {
    const source = getPresetData(element)?.reference ?? [];
    const target = referencePoints(element);
    return source.flatMap((p, i) => (target[i] ? [{ p, q: target[i] }] : []));
  });
  if (pairs.every(({ p, q }) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-8)) {
    return (p: Point): Point => p;
  }
  const a = pairs[0];
  const b =
    a && pairs.find(({ p }) => Math.hypot(p[0] - a.p[0], p[1] - a.p[1]) > 1e-6);
  if (!a || !b) {
    return (p: Point): Point => p;
  }
  const u = [b.p[0] - a.p[0], b.p[1] - a.p[1]];
  const U = [b.q[0] - a.q[0], b.q[1] - a.q[1]];
  const c = pairs.find(
    ({ p }) => Math.abs(u[0] * (p[1] - a.p[1]) - u[1] * (p[0] - a.p[0])) > 1e-6,
  );
  const v = c ? [c.p[0] - a.p[0], c.p[1] - a.p[1]] : [-u[1], u[0]];
  const V = c ? [c.q[0] - a.q[0], c.q[1] - a.q[1]] : [-U[1], U[0]];
  const determinant = u[0] * v[1] - u[1] * v[0];
  return (p: Point): Point => {
    const dx = p[0] - a.p[0];
    const dy = p[1] - a.p[1];
    const x = (dx * v[1] - dy * v[0]) / determinant;
    const y = (u[0] * dy - u[1] * dx) / determinant;
    return [a.q[0] + x * U[0] + y * V[0], a.q[1] + x * U[1] + y * V[1]];
  };
};

export const createShapePreset = (
  app: AppClassProperties,
  settings: PresetSettings,
  placement?: { center: { x: number; y: number }; groupId: string },
) => {
  const { kind, width, height, roughness, xMin, xMax, yMin, yMax } = settings;
  const maths =
    kind === "axes" || kind === "function" || kind === "distribution";
  const distribution =
    kind === "distribution" && settings.distribution
      ? getDistributionPlot(settings.distribution)
      : null;
  if (kind === "distribution" && !distribution) {
    throw new Error("Choose a distribution.");
  }
  if (
    ![width, height].every((n) => Number.isFinite(n) && n >= 4 && n <= 4000) ||
    ![0, 1, 2, 5].includes(roughness)
  ) {
    throw new Error("Use sizes between 4 and 4000.");
  }
  if (
    maths &&
    (![xMin, xMax, yMin, yMax].every(
      (n) => Number.isFinite(n) && Math.abs(n) <= 1e9,
    ) ||
      xMax <= xMin ||
      yMax <= yMin)
  ) {
    throw new Error("Each maximum must be greater than its minimum.");
  }
  const evaluate =
    kind === "function"
      ? compilePlotExpression(settings.expression)
      : distribution &&
        !distribution.discrete &&
        settings.distribution?.kind !== "uniform"
      ? distribution.evaluate
      : null;
  const state = app.state;
  const center =
    placement?.center ??
    viewportCoordsToSceneCoords(
      {
        clientX: state.offsetLeft + state.width / 2,
        clientY: state.offsetTop + state.height / 2,
      },
      state,
    );
  const groupId = placement?.groupId ?? randomId();
  const generated: ExcalidrawElement[] = [];
  const common = {
    groupIds: [groupId],
    roughness,
    strokeColor: state.currentItemStrokeColor,
    strokeWidth: getStrokeWidthByKey("line", state.currentItemStrokeWidthKey),
    strokeStyle: state.currentItemStrokeStyle,
    opacity: state.currentItemOpacity,
    customData: { vedavPreset: { version: 1, kind, settings } },
  };
  const transform = ([x, y]: Point): Point => {
    const dx = x - width / 2;
    const dy =
      (y - (maths ? height / 2 : 0)) * (settings.flip && !maths ? -1 : 1);
    return settings.vertical && !maths
      ? [center.x - dy, center.y + dx]
      : [center.x + dx, center.y + dy];
  };
  const line = (vertices: readonly Point[], arrow = false) => {
    const world = vertices.map(transform);
    const first = world[0];
    const points = world.map(([x, y]) =>
      pointFrom<LocalPoint>(x - first[0], y - first[1]),
    );
    const options = {
      ...common,
      x: first[0],
      y: first[1],
      width:
        Math.max(...world.map((p) => p[0])) -
        Math.min(...world.map((p) => p[0])),
      height:
        Math.max(...world.map((p) => p[1])) -
        Math.min(...world.map((p) => p[1])),
      points,
    };
    generated.push(
      arrow
        ? newArrowElement({ ...options, type: "arrow", endArrowhead: "arrow" })
        : newLinearElement({ ...options, type: "line" }),
    );
  };
  const label = (text: string, x: number, y: number) => {
    const p = transform([x, y]);
    generated.push(
      newTextElement({
        ...common,
        x: p[0],
        y: p[1],
        text,
        fontSize: 16,
        fontFamily: state.currentItemFontFamily,
        renderEnvironment: app.renderEnvironment,
      }),
    );
  };
  const rectangle = (x: number, y: number, w: number, h: number) => {
    // Closed native line polygons also rotate/mirror without special element types.
    line([
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
      [x, y],
    ]);
  };
  if (maths) {
    const plotX = (x: number) => ((x - xMin) / (xMax - xMin)) * width;
    const plotY = (y: number) => height - ((y - yMin) / (yMax - yMin)) * height;
    const axisX = distribution ? 0 : Math.max(0, Math.min(width, plotX(0)));
    const axisY = Math.max(0, Math.min(height, plotY(0)));
    if (kind === "axes" || settings.axes) {
      line(
        [
          [0, axisY],
          [width + 16, axisY],
        ],
        true,
      );
      line(
        [
          [axisX, height],
          [axisX, -16],
        ],
        true,
      );
      if (settings.axisLabels !== false) {
        label(distribution?.discrete ? "k" : "x", width + 20, axisY - 12);
        label(
          distribution
            ? t(
                distribution.discrete
                  ? "mathGraphs.mass"
                  : "mathGraphs.density",
              )
            : "y",
          axisX + 10,
          -30,
        );
      }
      if (settings.ticks) {
        const tick = (
          min: number,
          max: number,
          pixels: number,
          vertical: boolean,
        ) => {
          const raw = (max - min) / Math.max(2, Math.floor(pixels / 65));
          const magnitude = 10 ** Math.floor(Math.log10(raw));
          const step =
            ([1, 2, 5, 10].find((n) => n * magnitude >= raw) ?? 10) * magnitude;
          if (!Number.isFinite(step) || step <= 0) {
            return;
          }
          const first = Math.ceil(min / step);
          for (let index = 0; index < 32; index++) {
            const value = (first + index) * step;
            if (value > max) {
              break;
            }
            if (value === 0) {
              continue;
            }
            if (vertical) {
              const y = plotY(value);
              line([
                [axisX - 4, y],
                [axisX + 4, y],
              ]);
              if (settings.axisLabels !== false) {
                const text = String(Number(value.toPrecision(10)));
                label(
                  text,
                  distribution ? -10 - text.length * 9 : axisX + 8,
                  y - 10,
                );
              }
            } else {
              const x = plotX(value);
              line([
                [x, axisY - 4],
                [x, axisY + 4],
              ]);
              if (settings.axisLabels !== false) {
                label(String(Number(value.toPrecision(10))), x - 5, axisY + 8);
              }
            }
          }
        };
        tick(xMin, xMax, width, false);
        tick(yMin, yMax, height, true);
        if (
          settings.axisLabels !== false &&
          xMin <= 0 &&
          xMax >= 0 &&
          yMin <= 0 &&
          yMax >= 0
        ) {
          label("0", distribution ? plotX(0) - 5 : axisX + 8, axisY + 8);
        }
      }
    }
    if (distribution && settings.distribution) {
      const config = settings.distribution;
      label(
        `${t(`mathGraphs.${config.kind}`)} (${distributionParameters[
          config.kind
        ]
          .map((field, i) => `${field.symbol}=${config.parameters[i]}`)
          .join(", ")})`,
        0,
        -65,
      );
      if (distribution.discrete) {
        for (
          let k = Math.max(0, Math.ceil(xMin));
          k <= Math.min(Math.floor(xMax), Math.floor(distribution.xMax));
          k++
        ) {
          const probability = distribution.evaluate(k);
          const top = Math.min(yMax, probability);
          const bottom = Math.max(0, yMin);
          if (top <= bottom) {
            continue;
          }
          const left = Math.max(xMin, k - 0.35);
          const right = Math.min(xMax, k + 0.35);
          rectangle(
            plotX(left),
            plotY(top),
            plotX(right) - plotX(left),
            plotY(bottom) - plotY(top),
          );
        }
      } else if (config.kind === "uniform") {
        const [a, b] = config.parameters;
        // Separate segments preserve the jumps at the support boundaries.
        for (const [left, right, value] of [
          [xMin, a, 0],
          [a, b, 1 / (b - a)],
          [b, xMax, 0],
        ]) {
          if (value >= yMin && value <= yMax && right > xMin && left < xMax) {
            line([
              [plotX(Math.max(xMin, left)), plotY(value)],
              [plotX(Math.min(xMax, right)), plotY(value)],
            ]);
          }
        }
      }
    }
    if (evaluate) {
      let segment: Point[] = [];
      let plotted = 0;
      const flush = () => {
        if (segment.length > 1) {
          // Keep the curve editable without hundreds of near-identical handles.
          line(
            simplify(
              segment.map(([x, y]) => [x, y]),
              0.35,
            ),
          );
          plotted++;
        }
        segment = [];
      };
      let samples = Array.from(
        { length: 801 },
        (_, i) => xMin + ((xMax - xMin) * i) / 800,
      );
      if (settings.distribution?.kind === "lognormal" && xMax > 0) {
        const [mu, sigma] = settings.distribution.parameters;
        const minPositive = Math.max(xMin, Math.exp(mu - 6 * sigma));
        if (minPositive < xMax) {
          const logMin = Math.log(minPositive);
          const logMax = Math.log(xMax);
          // Log spacing resolves a narrow peak and long tail without losing either.
          samples = [
            xMin,
            ...Array.from({ length: 801 }, (_, i) =>
              Math.exp(logMin + ((logMax - logMin) * i) / 800),
            ),
          ];
          const mode = Math.exp(mu - sigma * sigma);
          if (mode > xMin && mode < xMax) {
            samples.push(mode);
            samples.sort((a, b) => a - b);
          }
        }
      }
      for (const x of samples) {
        const y = evaluate(x);
        const p: Point = [plotX(x), plotY(y)];
        // Break curves at poles and outside the viewing range instead of bridging asymptotes.
        if (!Number.isFinite(y) || y < yMin || y > yMax) {
          flush();
          continue;
        }
        if (
          !distribution &&
          segment.length &&
          Math.abs(p[1] - segment[segment.length - 1][1]) > height * 0.65
        ) {
          flush();
        }
        segment.push(p);
      }
      flush();
      if (!plotted) {
        throw new Error(
          "The function has no visible curve in this range. Try different limits.",
        );
      }
    }
  } else if (kind === "wall") {
    // Native rectangle gives walls standard fill, resize and dimension controls.
    const a = transform([0, -height / 2]);
    const b = transform([width, height / 2]);
    generated.push(
      newElement({
        ...common,
        type: "rectangle",
        x: Math.min(a[0], b[0]),
        y: Math.min(a[1], b[1]),
        width: Math.abs(b[0] - a[0]),
        height: Math.abs(b[1] - a[1]),
        backgroundColor: state.currentItemBackgroundColor,
        fillStyle: state.currentItemFillStyle,
      }),
    );
  } else if (kind === "door") {
    rectangle(-4, -height / 2, 4, height);
    rectangle(width, -height / 2, 4, height);
    line([
      [0, 0],
      [0, -width],
    ]);
    line(
      Array.from({ length: 41 }, (_, i): Point => {
        const angle = ((i / 40) * Math.PI) / 2;
        return [width * Math.cos(angle), -width * Math.sin(angle)];
      }),
    );
  } else {
    rectangle(0, -height / 2, width, height);
    line([
      [0, -height / 6],
      [width, -height / 6],
    ]);
    line([
      [0, height / 6],
      [width, height / 6],
    ]);
    line([
      [width / 2, -height / 2],
      [width / 2, height / 2],
    ]);
  }
  return {
    elements: generated.map((element) =>
      newElementWith(element, {
        customData: {
          ...element.customData,
          vedavPreset: {
            version: 1,
            kind,
            settings,
            center,
            reference: referencePoints(element),
          },
        },
      }),
    ),
    groupId,
  };
};

export const insertShapePreset = (
  app: AppClassProperties,
  settings: PresetSettings,
) => {
  if (
    !app.isInteractionEnabled() ||
    app.state.viewModeEnabled ||
    app.props.activeTool != null
  ) {
    return;
  }
  const { elements, groupId } = createShapePreset(app, settings);
  app.setActiveTool({ type: "selection" });
  app.api.updateScene({
    elements: [...app.api.getSceneElementsIncludingDeleted(), ...elements],
    appState: {
      selectedElementIds: Object.fromEntries(
        elements.map((element) => [element.id, true]),
      ),
      selectedGroupIds: { [groupId]: true },
      editingGroupId: null,
    },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
};

export const saveShapePreset = (
  app: AppClassProperties,
  settings: PresetSettings,
  groupId: string,
  isCurrent = () => true,
) => {
  const all = app.scene.getElementsIncludingDeleted();
  const members = all.filter(
    (e) => !e.isDeleted && e.groupIds.includes(groupId) && getPresetData(e),
  );
  if (
    !members.length ||
    members.some((e) => e.locked) ||
    app.state.viewModeEnabled ||
    !isCurrent()
  ) {
    return;
  }
  const data = getPresetData(members[0])!;
  if (data.wallPoints) {
    members.sort(
      (a, b) => (getWallSegmentIndex(a) ?? 0) - (getWallSegmentIndex(b) ?? 0),
    );
  }
  const bounds = getCommonBounds(members);
  const center = data.center ?? {
    x: (bounds[0] + bounds[2]) / 2,
    y: (bounds[1] + bounds[3]) / 2,
  };
  const generated = data.wallPoints
    ? createWalls(app, data.wallPoints, settings.height, data.closed, groupId)
        .elements
    : createShapePreset(app, settings, { center, groupId }).elements;
  const transform = presetTransform(members);
  const zero = transform([0, 0]);
  const ex = transform([1, 0]);
  const ey = transform([0, 1]);
  const angle = Math.atan2(ex[1] - zero[1], ex[0] - zero[0]);
  const sx = Math.hypot(ex[0] - zero[0], ex[1] - zero[1]);
  const sy = Math.hypot(ey[0] - zero[0], ey[1] - zero[1]);
  const updated = generated.map((element, index) => {
    const before =
      members[index]?.type === element.type
        ? members[index]
        : members.find((e) => e.type === element.type);
    let result = element;
    if (element.type === "line" || element.type === "arrow") {
      const vertices = element.points.map((p) =>
        transform([element.x + p[0], element.y + p[1]]),
      );
      const [x, y] = vertices[0];
      result = newElementWith(element, {
        x,
        y,
        angle: 0 as typeof element.angle,
        points: vertices.map((p) => pointFrom<LocalPoint>(p[0] - x, p[1] - y)),
        width:
          Math.max(...vertices.map((p) => p[0])) -
          Math.min(...vertices.map((p) => p[0])),
        height:
          Math.max(...vertices.map((p) => p[1])) -
          Math.min(...vertices.map((p) => p[1])),
      });
    } else {
      const p = transform([
        element.x + element.width / 2,
        element.y + element.height / 2,
      ]);
      result = newElementWith(element, {
        x: p[0] - (element.width * sx) / 2,
        y: p[1] - (element.height * sy) / 2,
        width: element.width * sx,
        height: element.height * sy,
        angle: angle as typeof element.angle,
        ...(element.type === "text"
          ? { fontSize: element.fontSize * Math.sqrt(sx * sy) }
          : {}),
      });
    }
    if (before) {
      result = newElementWith(result, {
        strokeColor: before.strokeColor,
        backgroundColor: before.backgroundColor,
        fillStyle: before.fillStyle,
        strokeWidth: before.strokeWidth,
        strokeStyle: before.strokeStyle,
        opacity: before.opacity,
        roughness: before.roughness,
        groupIds: before.groupIds,
      });
    }
    if (members[index]?.type === result.type) {
      const {
        id: _id,
        created: _created,
        updated: _updated,
        version: _version,
        versionNonce: _versionNonce,
        seed: _seed,
        index: _index,
        ...updates
      } = result;
      return newElementWith(members[index], {
        ...updates,
        customData: { ...members[index].customData, ...updates.customData },
        seed: members[index].seed,
        index: members[index].index,
        boundElements: members[index].boundElements,
        frameId: members[index].frameId,
        link: members[index].link,
        locked: members[index].locked,
      });
    }
    return result;
  });
  if (!isCurrent()) {
    return;
  }
  const oldIds = new Set(members.map((e) => e.id));
  const selectedGroup = app.state.selectedGroupIds[groupId];
  app.api.updateScene({
    elements: [
      ...all.map((e) =>
        oldIds.has(e.id)
          ? updated.find((n) => n.id === e.id) ??
            newElementWith(e, { isDeleted: true })
          : e,
      ),
      ...updated.filter((e) => !oldIds.has(e.id)),
    ],
    appState: {
      selectedElementIds: Object.fromEntries(
        updated
          .filter((e) => selectedGroup || app.state.selectedElementIds[e.id])
          .map((e) => [e.id, true]),
      ),
    },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
};
