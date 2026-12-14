import { useEffect, useRef, useState } from "react";
import {
  sceneCoordsToViewportCoords,
  viewportCoordsToSceneCoords,
} from "@excalidraw/common";
import {
  CaptureUpdateAction,
  deepCopyElement,
  isWallElement,
} from "@excalidraw/element";

import type { NonDeletedExcalidrawElement } from "@excalidraw/element/types";

import { t } from "../../i18n";
import { useApp, useExcalidrawAppState, useExcalidrawElements } from "../App";

import {
  getEditableWallRun,
  moveWallJoint,
  snapshotWallRun,
  updateWallRun,
} from "./wallEditing";

import { WallSnapGuides } from "./WallSnapGuides";
import { getWallSnapTargets, snapWallPoint } from "./wallSnapping";

import type { WallSnapResult } from "./wallSnapping";

import type { WallRun } from "./wallEditing";
import type { WallPoint } from "./walls";

const WallRunHandles = ({ run }: { run: WallRun }) => {
  const app = useApp();
  const state = useExcalidrawAppState();
  const gesture = useRef<{ cancel: () => void } | null>(null);
  const [snap, setSnap] = useState<WallSnapResult | null>(null);
  const [active, setActive] = useState<number | null>(null);
  useEffect(() => () => gesture.current?.cancel(), []);
  const begin = (event: React.PointerEvent, index: number) => {
    if (
      event.button !== 0 ||
      event.isPrimary === false ||
      event.ctrlKey ||
      event.metaKey
    ) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    gesture.current?.cancel();
    const source = snapshotWallRun(run);
    const originals = new Map<string, NonDeletedExcalidrawElement>(
      source.members.map((e) => [e.id, e]),
    );
    const queue = [...source.members];
    for (let i = 0; i < queue.length; i++) {
      queue[i].boundElements?.forEach(({ id }) => {
        const element = app.scene.getNonDeletedElement(id);
        if (element && !originals.has(id)) {
          const copy = deepCopyElement(element);
          originals.set(id, copy);
          queue.push(copy);
        }
      });
    }
    const start = viewportCoordsToSceneCoords(event, app.state);
    const excluded = new Set(source.members.map((e) => e.id));
    const external = getWallSnapTargets(app, excluded);
    const alignments = [
      ...source.points.filter((_, i) => i !== index),
      ...external,
    ];
    const targets = [
      ...source.points.filter(
        (point, i) =>
          i !== index &&
          Math.abs(i - index) !== 1 &&
          !(
            source.closed && Math.abs(i - index) === source.points.length - 1
          ) &&
          Math.hypot(
            point[0] - source.points[index][0],
            point[1] - source.points[index][1],
          ) > 1e-5,
      ),
      ...external,
    ];
    let changed = false;
    let valid = true;
    let finished = false;
    setActive(index);
    app.setAppState({ selectedMeasurement: null, selectedLinearElement: null });
    const restore = () =>
      originals.forEach((saved) => {
        const current = app.scene.getNonDeletedElement(saved.id);
        if (current) {
          app.scene.mutateElement(current, {
            ...saved,
            version: current.version,
            customData: saved.customData ?? {},
          });
        }
      });
    const move = (next: PointerEvent) => {
      if (next.pointerId !== event.pointerId) {
        return;
      }
      const p = viewportCoordsToSceneCoords(next, app.state);
      let dx = p.x - start.x;
      let dy = p.y - start.y;
      if (Math.hypot(dx, dy) * app.state.zoom.value < 2) {
        if (changed) {
          restore();
          changed = false;
          valid = true;
          setSnap(null);
        }
        return;
      }
      if (next.shiftKey) {
        if (Math.abs(dx) > Math.abs(dy)) {
          dy = 0;
        } else {
          dx = 0;
        }
      }
      const point: WallPoint = [
        source.points[index][0] + dx,
        source.points[index][1] + dy,
      ];
      const result = snapWallPoint(point, targets, {
        zoom: app.state.zoom.value,
        from: next.shiftKey ? source.points[index] : undefined,
        forceAxis: next.shiftKey,
        disabled: next.altKey,
        alignments,
      });
      const points = moveWallJoint(
        source.points,
        index,
        result.point,
        source.closed,
        next.altKey,
      );
      valid = updateWallRun(app, source, points, source.thickness, false);
      setSnap(valid ? result : null);
      if (valid) {
        changed = true;
      }
    };
    const finish = (cancel = false) => {
      if (finished) {
        return;
      }
      finished = true;
      app.ownerWindow.removeEventListener("pointermove", move);
      app.ownerWindow.removeEventListener("pointerup", up);
      app.ownerWindow.removeEventListener("pointercancel", cancelPointer);
      app.ownerWindow.removeEventListener("keydown", key, true);
      gesture.current = null;
      if (changed && (cancel || !valid)) {
        restore();
      } else if (changed) {
        app.syncActionResult({
          captureUpdate: CaptureUpdateAction.IMMEDIATELY,
        });
      }
      setActive(null);
      setSnap(null);
    };
    const up = (next: PointerEvent) => {
      if (next.pointerId === event.pointerId) {
        finish();
      }
    };
    const cancelPointer = (next: PointerEvent) => {
      if (next.pointerId === event.pointerId) {
        finish(true);
      }
    };
    const key = (next: KeyboardEvent) => {
      if (next.key === "Escape") {
        next.preventDefault();
        next.stopImmediatePropagation();
        finish(true);
      }
    };
    gesture.current = { cancel: () => finish(true) };
    app.ownerWindow.addEventListener("pointermove", move);
    app.ownerWindow.addEventListener("pointerup", up);
    app.ownerWindow.addEventListener("pointercancel", cancelPointer);
    app.ownerWindow.addEventListener("keydown", key, true);
  };
  return (
    <g>
      <WallSnapGuides snap={snap} />
      {run.points.map((point, index) => {
        const p = sceneCoordsToViewportCoords(
          { sceneX: point[0], sceneY: point[1] },
          state,
        );
        return (
          <circle
            key={index}
            data-testid={`wall-joint-${index}`}
            data-wall-run={run.groupId}
            className={`wall-joint${active === index ? " is-active" : ""}`}
            cx={p.x - state.offsetLeft}
            cy={p.y - state.offsetTop}
            r={6}
            role="button"
            tabIndex={0}
            aria-label={`${t("shapePresets.wallJoint")} ${index + 1}`}
            onPointerDown={(event) => begin(event, index)}
            onKeyDown={(event) => {
              if (
                !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(
                  event.key,
                )
              ) {
                return;
              }
              event.preventDefault();
              event.stopPropagation();
              const step = event.shiftKey ? 10 : 1;
              const proposed: WallPoint = [
                point[0] +
                  (event.key === "ArrowLeft"
                    ? -step
                    : event.key === "ArrowRight"
                    ? step
                    : 0),
                point[1] +
                  (event.key === "ArrowUp"
                    ? -step
                    : event.key === "ArrowDown"
                    ? step
                    : 0),
              ];
              updateWallRun(
                app,
                run,
                moveWallJoint(
                  run.points,
                  index,
                  proposed,
                  run.closed,
                  event.altKey,
                ),
              );
            }}
          >
            <title>{t("shapePresets.wallJointHelp")}</title>
          </circle>
        );
      })}
    </g>
  );
};

export const WallJointEditor = () => {
  const app = useApp();
  const state = useExcalidrawAppState();
  useExcalidrawElements();
  if (
    state.viewModeEnabled ||
    state.activeTool.type !== "selection" ||
    state.editingTextElement ||
    state.selectedLinearElement?.isEditing ||
    !app.isInteractionEnabled()
  ) {
    return null;
  }
  const runs = new Map<string, WallRun>();
  app.scene
    .getSelectedElements(state)
    .filter(isWallElement)
    .forEach((element) => {
      const run = getEditableWallRun(app, element);
      if (run) {
        runs.set(run.groupId, run);
      }
    });
  return runs.size ? (
    <svg className="wall-joint-layer" width={state.width} height={state.height}>
      {[...runs.values()].map((run) => (
        <WallRunHandles key={run.groupId} run={run} />
      ))}
    </svg>
  ) : null;
};
