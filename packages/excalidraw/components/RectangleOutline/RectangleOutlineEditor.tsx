import { useEffect, useRef, useState } from "react";
import {
  sceneCoordsToViewportCoords,
  viewportCoordsToSceneCoords,
} from "@excalidraw/common";
import {
  CaptureUpdateAction,
  deepCopyElement,
  extrudeRectangleEdge,
  getEditableRectanglePoints,
  getOutlineEdgeNormal,
  isValidRectangleOutline,
  MAX_OUTLINE_POINTS,
  projectOnOutlineEdge,
  rectangleOutlineToLocal,
  rectangleOutlineToWorld,
} from "@excalidraw/element";

import type { OutlinePoint } from "@excalidraw/element";
import type { NonDeletedExcalidrawElement } from "@excalidraw/element/types";

import { t } from "../../i18n";
import { useApp, useExcalidrawAppState, useExcalidrawElements } from "../App";
import { DiagramHelp } from "../DiagramHelp";
import { DiagramOptionPicker } from "../DiagramOptionPicker";
import { lineEditorIcon } from "../icons";

import { updateRectangleOutline } from "./actions";
import "./RectangleOutline.scss";

const ExtrudeIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
    <path
      d="M3 19V9h5m8 0h5v10H3M8 9V5h8v4M12 12V2m-3 3 3-3 3 3"
      strokeLinejoin="round"
      strokeLinecap="round"
    />
  </svg>
);
const presetPaths = {
  step: "M3 21V12h9V3h9v18Z",
  cross: "M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z",
  notch: "M3 3h6v8h6V3h6v18H3Z",
};
const presets: Record<keyof typeof presetPaths, OutlinePoint[]> = {
  step: [
    [0, 0.5],
    [0.5, 0.5],
    [0.5, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ],
  cross: [
    [0.33, 0],
    [0.67, 0],
    [0.67, 0.33],
    [1, 0.33],
    [1, 0.67],
    [0.67, 0.67],
    [0.67, 1],
    [0.33, 1],
    [0.33, 0.67],
    [0, 0.67],
    [0, 0.33],
    [0.33, 0.33],
  ],
  notch: [
    [0, 0],
    [0.33, 0],
    [0.33, 0.5],
    [0.67, 0.5],
    [0.67, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ],
};

export const RectangleOutlineEditor = () => {
  const app = useApp();
  const state = useExcalidrawAppState();
  useExcalidrawElements();
  const editing = state.editingRectangleOutline;
  const target = editing && app.scene.getNonDeletedElement(editing.elementId);
  const element =
    target?.type === "rectangle" &&
    !target.locked &&
    !state.viewModeEnabled &&
    state.selectedElementIds[target.id] &&
    app.isInteractionEnabled()
      ? target
      : null;
  const [mode, setMode] = useState<"points" | "extrude">("points");
  const [edge, setEdge] = useState(0);
  const [amount, setAmount] = useState("40");
  const [span, setSpan] = useState("60");
  const [invalid, setInvalid] = useState(false);
  const gesture = useRef<{ cancel: () => void } | null>(null);
  const activeId = element?.id;
  const pointCount = element ? getEditableRectanglePoints(element).length : 0;
  useEffect(() => () => gesture.current?.cancel(), [activeId]);
  useEffect(() => {
    if (editing && !element) {
      app.setAppState({ editingRectangleOutline: null });
    }
  }, [app, editing, element]);
  useEffect(() => {
    if (
      editing &&
      editing.pointIndex !== null &&
      editing.pointIndex >= pointCount
    ) {
      app.setAppState({
        editingRectangleOutline: { ...editing, pointIndex: null },
      });
    }
    if (edge >= pointCount) {
      setEdge(0);
    }
  }, [app, editing, pointCount, edge]);
  if (!element || !editing) {
    return null;
  }
  const points = getEditableRectanglePoints(element);
  const selectPoint = (pointIndex: number | null) =>
    app.setAppState({
      editingRectangleOutline: { elementId: element.id, pointIndex },
    });
  const viewport = (p: OutlinePoint) => {
    const world = rectangleOutlineToWorld(element, p);
    const v = sceneCoordsToViewportCoords(
      { sceneX: world[0], sceneY: world[1] },
      state,
    );
    return [v.x - state.offsetLeft, v.y - state.offsetTop] as const;
  };
  const apply = (next: OutlinePoint[]) => {
    const ok = updateRectangleOutline(app, element, next);
    setInvalid(!ok);
    if (ok) {
      selectPoint(null);
    }
  };
  const begin = (
    event: React.PointerEvent<SVGElement>,
    index: number,
    isEdge = false,
  ) => {
    if (event.button > 0 || event.isPrimary === false) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    gesture.current?.cancel();
    const original = deepCopyElement(element);
    const originalPoints = getEditableRectanglePoints(original);
    const originals: NonDeletedExcalidrawElement[] = [original];
    const captured = new Set([original.id]);
    for (let i = 0; i < originals.length; i++) {
      originals[i].boundElements?.forEach((bound) => {
        const attached = app.scene.getNonDeletedElement(bound.id);
        if (attached && !captured.has(attached.id)) {
          captured.add(attached.id);
          originals.push(deepCopyElement(attached));
        }
      });
    }
    const local = (clientX: number, clientY: number): OutlinePoint => {
      const p = viewportCoordsToSceneCoords({ clientX, clientY }, app.state);
      return rectangleOutlineToLocal(original, [p.x, p.y]);
    };
    const start = local(event.clientX, event.clientY);
    const extruding = isEdge && mode === "extrude";
    const base = originalPoints.slice();
    let pointIndex = index;
    let changed = false;
    let valid = true;
    let finished = false;
    if (isEdge) {
      setEdge(index);
      if (!extruding) {
        if (base.length >= MAX_OUTLINE_POINTS) {
          return;
        }
        const projected = projectOnOutlineEdge(
          start,
          base[index],
          base[(index + 1) % base.length],
        );
        if (
          Math.hypot(
            projected[0] - base[index][0],
            projected[1] - base[index][1],
          ) *
            state.zoom.value <
            8 ||
          Math.hypot(
            projected[0] - base[(index + 1) % base.length][0],
            projected[1] - base[(index + 1) % base.length][1],
          ) *
            state.zoom.value <
            8
        ) {
          return;
        }
        pointIndex = index + 1;
        base.splice(pointIndex, 0, projected);
        changed = updateRectangleOutline(app, element, base, false);
      }
    }
    selectPoint(extruding ? null : pointIndex);
    setInvalid(false);
    const restorePreview = () => {
      originals.forEach((saved) => {
        const current = app.scene.getNonDeletedElement(saved.id);
        if (current) {
          app.scene.mutateElement(current, {
            ...saved,
            customData: saved.customData ?? {},
            version: current.version,
          });
        }
      });
    };
    const move = (next: PointerEvent) => {
      if (next.pointerId !== event.pointerId) {
        return;
      }
      const current = app.scene.getNonDeletedElement(element.id);
      if (!current) {
        return;
      }
      const p = local(next.clientX, next.clientY);
      let dx = p[0] - start[0];
      let dy = p[1] - start[1];
      if (!changed && Math.hypot(dx, dy) * state.zoom.value < 3) {
        return;
      }
      let updated: OutlinePoint[];
      if (extruding) {
        const normal = getOutlineEdgeNormal(originalPoints, index);
        let distance = dx * normal[0] + dy * normal[1];
        if (next.shiftKey) {
          distance = Math.round(distance / 10) * 10;
        }
        if (Math.abs(distance) < 0.1) {
          restorePreview();
          changed = false;
          valid = true;
          setInvalid(false);
          return;
        }
        updated = extrudeRectangleEdge(
          originalPoints,
          index,
          distance,
          Number(span) / 100,
        );
      } else {
        if (next.shiftKey) {
          if (Math.abs(dx) > Math.abs(dy)) {
            dy = 0;
          } else {
            dx = 0;
          }
        }
        updated = base.map((point, i) =>
          i === pointIndex ? [point[0] + dx, point[1] + dy] : point,
        );
      }
      valid = isValidRectangleOutline(updated);
      setInvalid(!valid);
      if (!valid) {
        return;
      }
      // Always rebase from the gesture's original coordinate system.
      const rebased = app.scene.getNonDeletedElement(element.id);
      if (rebased) {
        app.scene.mutateElement(rebased, {
          x: original.x,
          y: original.y,
          width: original.width,
          height: original.height,
          angle: original.angle,
        });
        changed =
          updateRectangleOutline(app, rebased, updated, false) || changed;
      }
    };
    const end = (cancel: boolean) => {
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
        restorePreview();
        selectPoint(null);
      } else if (changed) {
        app.syncActionResult({
          captureUpdate: CaptureUpdateAction.IMMEDIATELY,
        });
      }
      setInvalid(!valid);
    };
    const up = (next: PointerEvent) => {
      if (next.pointerId === event.pointerId) {
        end(false);
      }
    };
    const cancelPointer = (next: PointerEvent) => {
      if (next.pointerId === event.pointerId) {
        end(true);
      }
    };
    const key = (next: KeyboardEvent) => {
      if (next.key === "Escape") {
        next.preventDefault();
        next.stopImmediatePropagation();
        end(true);
      }
    };
    gesture.current = { cancel: () => end(true) };
    app.ownerWindow.addEventListener("pointermove", move);
    app.ownerWindow.addEventListener("pointerup", up);
    app.ownerWindow.addEventListener("pointercancel", cancelPointer);
    app.ownerWindow.addEventListener("keydown", key, true);
  };
  const extrude = (direction: number) => {
    const distance = Number(amount);
    if (Number.isFinite(distance) && distance > 0 && distance <= 1e5) {
      apply(
        extrudeRectangleEdge(
          points,
          Math.min(edge, points.length - 1),
          direction * distance,
          Number(span) / 100,
        ),
      );
    }
  };
  return (
    <div className={`rectangle-outline-layer${invalid ? " is-invalid" : ""}`}>
      <svg
        className="rectangle-outline-handles"
        width={state.width}
        height={state.height}
      >
        {points.map((point, index) => {
          const a = viewport(point);
          const b = viewport(points[(index + 1) % points.length]);
          return (
            <g key={`edge-${index}`}>
              <path
                className={`outline-edge${
                  mode === "extrude" && edge === index ? " is-selected" : ""
                }`}
                d={`M${a[0]} ${a[1]}L${b[0]} ${b[1]}`}
              />
              <path
                className="outline-edge-hit"
                data-testid={`outline-edge-${index}`}
                d={`M${a[0]} ${a[1]}L${b[0]} ${b[1]}`}
                onPointerDown={(event) => begin(event, index, true)}
              />
              {mode === "extrude" && (
                <g
                  className="outline-extrude-grip"
                  onPointerDown={(event) => begin(event, index, true)}
                  transform={`translate(${(a[0] + b[0]) / 2},${
                    (a[1] + b[1]) / 2
                  })`}
                >
                  <rect x={-10} y={-10} width={20} height={20} rx={4} />
                  <path d="M-5 0H5M0-5V5" />
                </g>
              )}
            </g>
          );
        })}
        {mode === "points" &&
          points.map((point, index) => {
            const v = viewport(point);
            return (
              <circle
                key={`point-${index}`}
                data-testid={`outline-point-${index}`}
                className={`outline-point${
                  editing.pointIndex === index ? " is-selected" : ""
                }`}
                cx={v[0]}
                cy={v[1]}
                r={6}
                onPointerDown={(event) => begin(event, index)}
              />
            );
          })}
      </svg>
      <section
        className="rectangle-outline-toolbar"
        aria-label={t("rectangleOutline.title")}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <div className="outline-heading">
          <strong>{t("rectangleOutline.title")}</strong>
          <DiagramHelp
            label={t("rectangleOutline.title")}
            text={t("rectangleOutline.help")}
          />
          <button
            type="button"
            className="outline-done"
            onClick={() => app.setAppState({ editingRectangleOutline: null })}
          >
            {t("rectangleOutline.done")}
          </button>
        </div>
        <div className="outline-controls">
          <DiagramOptionPicker
            label={t("rectangleOutline.mode")}
            name={`${app.id}-outline-mode`}
            value={mode}
            options={[
              {
                value: "points",
                label: t("rectangleOutline.points"),
                icon: lineEditorIcon,
              },
              {
                value: "extrude",
                label: t("rectangleOutline.extrude"),
                icon: <ExtrudeIcon />,
              },
            ]}
            onChange={(value) => {
              setMode(value);
              selectPoint(null);
              setInvalid(false);
            }}
          />
          {mode === "extrude" ? (
            <>
              <label>
                {t("rectangleOutline.amount")}
                <input
                  type="number"
                  min="0.1"
                  max="100000"
                  step="1"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                />
              </label>
              <label>
                {t("rectangleOutline.span")}
                <select
                  value={span}
                  onChange={(event) => setSpan(event.target.value)}
                >
                  <option value="40">40%</option>
                  <option value="60">60%</option>
                  <option value="80">80%</option>
                  <option value="100">100%</option>
                </select>
              </label>
              <button type="button" onClick={() => extrude(1)}>
                {t("rectangleOutline.out")}
              </button>
              <button type="button" onClick={() => extrude(-1)}>
                {t("rectangleOutline.in")}
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={editing.pointIndex === null || points.length <= 3}
              onClick={() => {
                if (editing.pointIndex !== null) {
                  apply(
                    points.filter((_, index) => index !== editing.pointIndex),
                  );
                }
              }}
            >
              {t("rectangleOutline.remove")}
            </button>
          )}
          <div
            className="outline-presets"
            aria-label={t("rectangleOutline.presets")}
          >
            {(Object.keys(presetPaths) as (keyof typeof presetPaths)[]).map(
              (name) => (
                <button
                  type="button"
                  key={name}
                  title={t(`rectangleOutline.${name}`)}
                  aria-label={t(`rectangleOutline.${name}`)}
                  onClick={() =>
                    apply(
                      presets[name].map((p) => [
                        p[0] * element.width,
                        p[1] * element.height,
                      ]),
                    )
                  }
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  >
                    <path d={presetPaths[name]} />
                  </svg>
                </button>
              ),
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              app.scene.mutateElement(element, {
                customData: {
                  ...element.customData,
                  vedavRectangleOutline: undefined,
                },
              });
              handleReset();
            }}
          >
            {t("rectangleOutline.reset")}
          </button>
        </div>
        {invalid && (
          <div role="status" className="outline-error">
            {t("rectangleOutline.invalid")}
          </div>
        )}
      </section>
    </div>
  );
  function handleReset() {
    // Use the same geometry path to refresh bound labels and arrows.
    updateRectangleOutline(
      app,
      element!,
      [
        [0, 0],
        [element!.width, 0],
        [element!.width, element!.height],
        [0, element!.height],
      ],
      false,
    );
    app.scene.mutateElement(element!, {
      customData: { ...element!.customData, vedavRectangleOutline: undefined },
    });
    app.syncActionResult({ captureUpdate: CaptureUpdateAction.IMMEDIATELY });
    selectPoint(null);
    setEdge(0);
    setInvalid(false);
  }
};
