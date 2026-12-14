import { useEffect, useRef, useState } from "react";
import {
  isWritableElement,
  randomId,
  sceneCoordsToViewportCoords,
  viewportCoordsToSceneCoords,
} from "@excalidraw/common";

import { useApp, useExcalidrawAppState } from "../App";

import { commitWalls } from "./walls";
import { getWallSnapTargets, snapWallPoint } from "./wallSnapping";
import { WallSnapGuides } from "./WallSnapGuides";

import type { WallSnapResult } from "./wallSnapping";

import type { WallPoint } from "./walls";

export const WallDrawingLayer = () => {
  const app = useApp();
  const state = useExcalidrawAppState();
  const active =
    state.activeTool.type === "custom" &&
    state.activeTool.customType === "wall" &&
    !state.viewModeEnabled &&
    app.isInteractionEnabled();
  const [points, setPoints] = useState<WallPoint[]>([]);
  const [snap, setSnap] = useState<WallSnapResult | null>(null);
  const [pointer, setPointer] = useState<WallPoint | null>(null);
  const current = useRef<WallPoint[]>([]);
  const group = useRef(randomId());
  useEffect(() => {
    if (active && current.current.length >= 2) {
      commitWalls(app, current.current, false, group.current);
    }
  }, [
    active,
    app,
    state.wallThickness,
    state.currentItemBackgroundColor,
    state.currentItemFillStyle,
    state.currentItemRoughness,
    state.currentItemStrokeColor,
    state.currentItemStrokeWidthKey,
  ]);
  useEffect(() => {
    current.current = [];
    setPoints([]);
    setPointer(null);
    setSnap(null);
    group.current = randomId();
    const canvas = app.interactiveCanvas;
    if (!active || !canvas) {
      return;
    }
    const previousCursor = canvas.style.cursor;
    canvas.style.cursor = "crosshair";
    const position = (event: PointerEvent) => {
      const p = viewportCoordsToSceneCoords(event, app.state);
      const excluded = new Set(
        app.scene
          .getNonDeletedElements()
          .filter((e) => e.groupIds.includes(group.current))
          .map((e) => e.id),
      );
      const targets = [
        ...current.current.slice(0, -1),
        ...getWallSnapTargets(app, excluded),
      ];
      return snapWallPoint([p.x, p.y], targets, {
        zoom: app.state.zoom.value,
        from: current.current.at(-1),
        forceAxis: event.shiftKey,
        disabled: event.altKey,
      });
    };
    const finish = (closed = false) => {
      if (closed && current.current.length >= 3) {
        commitWalls(app, current.current, true, group.current);
      }
      const members = app.scene
        .getNonDeletedElements()
        .filter((e) => e.groupIds.includes(group.current));
      app.setActiveTool({ type: "selection" });
      app.setAppState({
        selectedElementIds: Object.fromEntries(
          members.map((e) => [e.id, true]),
        ),
        selectedGroupIds: members.length ? { [group.current]: true } : {},
      });
    };
    const down = (event: PointerEvent) => {
      if (
        event.button !== 0 ||
        event.isPrimary === false ||
        event.ctrlKey ||
        event.metaKey
      ) {
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      const result = position(event);
      const point = result.point;
      setSnap(result);
      const previous = current.current.at(-1);
      if (
        previous &&
        Math.hypot(point[0] - previous[0], point[1] - previous[1]) <
          2 / app.state.zoom.value
      ) {
        return;
      }
      if (
        current.current.length > 2 &&
        Math.hypot(
          point[0] - current.current[0][0],
          point[1] - current.current[0][1],
        ) < 1e-5
      ) {
        finish(true);
        return;
      }
      if (current.current.length >= 300) {
        finish();
        return;
      }
      const next = [...current.current, point];
      if (next.length >= 2) {
        commitWalls(app, next, false, group.current);
      }
      current.current = next;
      setPoints(next);
      setPointer(point);
    };
    const move = (event: PointerEvent) => {
      if (event.buttons && event.buttons !== 1) {
        return;
      }
      event.stopImmediatePropagation();
      const result = position(event);
      setPointer(result.point);
      setSnap(result);
    };
    const double = (event: MouseEvent) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      finish();
    };
    const key = (event: KeyboardEvent) => {
      if (isWritableElement(event.target)) {
        return;
      }
      if (event.key === "Escape" || event.key === "Enter") {
        event.preventDefault();
        event.stopImmediatePropagation();
        finish();
      }
    };
    canvas.addEventListener("pointerdown", down, true);
    canvas.addEventListener("pointermove", move, true);
    canvas.addEventListener("dblclick", double, true);
    app.ownerWindow.addEventListener("keydown", key, true);
    return () => {
      canvas.style.cursor = previousCursor;
      canvas.removeEventListener("pointerdown", down, true);
      canvas.removeEventListener("pointermove", move, true);
      canvas.removeEventListener("dblclick", double, true);
      app.ownerWindow.removeEventListener("keydown", key, true);
    };
  }, [active, app]);
  if (!active) {
    return null;
  }
  const viewport = (p: WallPoint) => {
    const v = sceneCoordsToViewportCoords(
      { sceneX: p[0], sceneY: p[1] },
      state,
    );
    return [v.x - state.offsetLeft, v.y - state.offsetTop];
  };
  const last = points.length ? viewport(points.at(-1)!) : null;
  const next = pointer && viewport(pointer);
  const first = points.length ? viewport(points[0]) : null;
  return (
    <svg
      className="wall-drawing-preview"
      width={state.width}
      height={state.height}
      aria-hidden="true"
    >
      {last && next && (
        <line
          x1={last[0]}
          y1={last[1]}
          x2={next[0]}
          y2={next[1]}
          stroke={state.currentItemStrokeColor}
          strokeWidth={state.wallThickness * state.zoom.value}
          opacity={0.25}
        />
      )}
      {first && (
        <circle
          cx={first[0]}
          cy={first[1]}
          r={6}
          fill="var(--island-bg-color)"
          stroke="var(--color-primary)"
          strokeWidth={2}
        />
      )}
      {last && (
        <circle cx={last[0]} cy={last[1]} r={3} fill="var(--color-primary)" />
      )}
      <WallSnapGuides snap={snap} />
    </svg>
  );
};
