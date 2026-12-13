import { useEffect, useRef, useState } from "react";
import {
  sceneCoordsToViewportCoords,
  viewportCoordsToSceneCoords,
} from "@excalidraw/common";
import {
  CaptureUpdateAction,
  deepCopyElement,
  getCornerRadius,
  getEditableRectanglePoints,
  getOutlineCornerRadii,
  getOutlineCornerLimit,
  getOutlineEdgeNormal,
  getRectangleOutlineGeometry,
  isSculptShape,
  MAX_OUTLINE_POINTS,
  offsetOutlineEdge,
  projectOnOutlineEdge,
  rectangleOutlineToLocal,
  rectangleOutlineToWorld,
} from "@excalidraw/element";

import type { OutlinePoint } from "@excalidraw/element";
import type { NonDeletedExcalidrawElement } from "@excalidraw/element/types";

import { t } from "../../i18n";
import { useApp, useExcalidrawAppState, useExcalidrawElements } from "../App";

import { updateRectangleOutline } from "./actions";
import "./RectangleOutline.scss";

type HandleKind = "midpoint" | "edge" | "corner" | "point";
type Hover = {
  kind: HandleKind;
  index: number;
  point: OutlinePoint;
  control?: boolean;
};
const cornerDirection = (
  points: readonly OutlinePoint[],
  index: number,
): OutlinePoint => {
  const p = points[index];
  const a = points[(index + points.length - 1) % points.length];
  const b = points[(index + 1) % points.length];
  const al = Math.hypot(a[0] - p[0], a[1] - p[1]) || 1;
  const bl = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
  return [
    (a[0] - p[0]) / al + (b[0] - p[0]) / bl,
    (a[1] - p[1]) / al + (b[1] - p[1]) / bl,
  ];
};
const resizeCursor = (angle: number) =>
  ["ew-resize", "nwse-resize", "ns-resize", "nesw-resize"][
    ((Math.round(angle / (Math.PI / 4)) % 4) + 4) % 4
  ];

/** Direct editing only appears on a selected Sculpt shape; ordinary rectangles keep native behaviour. */
export const RectangleOutlineEditor = () => {
  const app = useApp();
  const state = useExcalidrawAppState();
  useExcalidrawElements();
  const selected = app.scene.getSelectedElements(state);
  const target = selected.length === 1 ? selected[0] : null;
  const element =
    target &&
    isSculptShape(target) &&
    !target.locked &&
    !state.viewModeEnabled &&
    state.activeTool.type === "selection" &&
    !state.editingTextElement &&
    app.isInteractionEnabled()
      ? target
      : null;
  const [hover, setHover] = useState<Hover | null>(null);
  const [dragging, setDragging] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const gesture = useRef<{ cancel: () => void } | null>(null);
  const elementId = element?.id;
  useEffect(() => {
    setHover(null);
    return () => gesture.current?.cancel();
  }, [elementId]);
  useEffect(() => {
    const editing = state.editingRectangleOutline;
    if (
      editing &&
      (!element ||
        editing.elementId !== element.id ||
        (editing.pointIndex !== null &&
          editing.pointIndex >= getEditableRectanglePoints(element).length))
    ) {
      app.setAppState({ editingRectangleOutline: null });
    }
  }, [app, element, state.editingRectangleOutline]);
  if (!element) {
    return null;
  }
  const points = getEditableRectanglePoints(element);
  const fallback = getCornerRadius(
    Math.min(element.width, element.height),
    element,
  );
  const corners = getRectangleOutlineGeometry(element, fallback)!;
  const radii = getOutlineCornerRadii(element, fallback);
  const zoom = state.zoom.value;
  const viewport = (p: OutlinePoint): OutlinePoint => {
    const world = rectangleOutlineToWorld(element, p);
    const v = sceneCoordsToViewportCoords(
      { sceneX: world[0], sceneY: world[1] },
      state,
    );
    return [v.x - state.offsetLeft, v.y - state.offsetTop];
  };
  const pointerLocal = (event: { clientX: number; clientY: number }) => {
    const p = viewportCoordsToSceneCoords(event, state);
    return rectangleOutlineToLocal(element, [p.x, p.y]);
  };
  const midpoint = (index: number): OutlinePoint => {
    const a = corners[index].outgoing;
    const b = corners[(index + 1) % corners.length].incoming;
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  };
  const onEdgeHover = (event: React.PointerEvent, index: number) => {
    if (gesture.current) {
      return;
    }
    const p = pointerLocal(event);
    const mid = midpoint(index);
    const snap = Math.hypot(p[0] - mid[0], p[1] - mid[1]) * zoom <= 12;
    setHover({
      kind: snap ? "midpoint" : "edge",
      index,
      point: snap
        ? mid
        : projectOnOutlineEdge(
            p,
            points[index],
            points[(index + 1) % points.length],
          ),
    });
    setInvalid(false);
  };
  const onCornerHover = (index: number, alt = false) => {
    if (gesture.current) {
      return;
    }
    const direction = cornerDirection(points, index);
    const collinear = Math.hypot(...direction) < 1e-5;
    setHover({
      kind: alt || collinear ? "point" : "corner",
      index,
      point: points[index],
    });
    setInvalid(false);
  };
  const begin = (event: React.PointerEvent<SVGElement>, handle: Hover) => {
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
    const source = deepCopyElement(element);
    const sourcePoints = getEditableRectanglePoints(source);
    const originals: NonDeletedExcalidrawElement[] = [source];
    const captured = new Set([source.id]);
    for (let i = 0; i < originals.length; i++) {
      originals[i].boundElements?.forEach((bound) => {
        const attached = app.scene.getNonDeletedElement(bound.id);
        if (attached && !captured.has(attached.id)) {
          captured.add(attached.id);
          originals.push(deepCopyElement(attached));
        }
      });
    }
    const local = (event: {
      clientX: number;
      clientY: number;
    }): OutlinePoint => {
      const p = viewportCoordsToSceneCoords(event, app.state);
      return rectangleOutlineToLocal(source, [p.x, p.y]);
    };
    const start = local(event);
    const kind =
      event.altKey && handle.kind === "corner" ? "point" : handle.kind;
    const index = handle.index;
    const base = sourcePoints.slice();
    const sourceRadii = getOutlineCornerRadii(source, fallback);
    const direction = cornerDirection(sourcePoints, index);
    const directionLength = Math.hypot(...direction) || 1;
    const unit = [
      direction[0] / directionLength,
      direction[1] / directionLength,
    ];
    let changed = false;
    let valid = true;
    let finished = false;
    let pointIndex = index;
    if (kind === "midpoint") {
      if (base.length >= MAX_OUTLINE_POINTS) {
        return;
      }
      pointIndex = index + 1;
      base.splice(pointIndex, 0, handle.point);
      sourceRadii.splice(pointIndex, 0, 0);
      changed = updateRectangleOutline(
        app,
        element,
        base,
        false,
        source,
        sourceRadii,
      );
      setHover({ kind: "point", index: pointIndex, point: handle.point });
    }
    app.setAppState({
      editingRectangleOutline: {
        elementId: element.id,
        pointIndex: kind === "edge" ? null : pointIndex,
      },
      selectedMeasurement: null,
      openPopup: null,
    });
    setDragging(true);
    setInvalid(false);
    const restore = () =>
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
    const move = (next: PointerEvent) => {
      if (next.pointerId !== event.pointerId) {
        return;
      }
      const current = app.scene.getNonDeletedElement(element.id);
      if (!current) {
        return;
      }
      const p = local(next);
      let dx = p[0] - start[0];
      let dy = p[1] - start[1];
      if (!changed && Math.hypot(dx, dy) * zoom < 2) {
        return;
      }
      let updated: OutlinePoint[] = base;
      let nextRadii: readonly number[] | undefined = sourceRadii;
      if (kind === "edge") {
        const normal = getOutlineEdgeNormal(sourcePoints, index);
        let amount = dx * normal[0] + dy * normal[1];
        if (next.shiftKey) {
          amount = Math.round(amount / 10) * 10;
        }
        if (Math.abs(amount) < 0.01) {
          restore();
          changed = false;
          valid = true;
          setInvalid(false);
          return;
        }
        updated = offsetOutlineEdge(sourcePoints, index, amount);
        nextRadii = undefined;
      } else if (kind === "corner") {
        let radius =
          sourceRadii[index] +
          (dx * unit[0] + dy * unit[1]) / Math.max(0.1, directionLength / 4);
        if (next.shiftKey) {
          radius = Math.round(radius / 10) * 10;
        }
        nextRadii = sourceRadii.map((r, i) =>
          i === index
            ? Math.max(
                0,
                Math.min(getOutlineCornerLimit(sourcePoints, index), radius),
              )
            : r,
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
      valid = updateRectangleOutline(
        app,
        current,
        updated,
        false,
        source,
        nextRadii,
      );
      setInvalid(!valid);
      if (valid) {
        changed = true;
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
        restore();
      } else if (changed) {
        app.syncActionResult({
          captureUpdate: CaptureUpdateAction.IMMEDIATELY,
        });
      }
      setDragging(false);
      setHover(null);
      setInvalid(false);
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
  const edgeAngle = (index: number) => {
    const normal = getOutlineEdgeNormal(points, index);
    return Math.atan2(normal[1], normal[0]) + element.angle;
  };
  const active = hover && hover.index < points.length ? hover : null;
  let marker: OutlinePoint | null = null;
  if (active) {
    if (active.kind === "corner") {
      const c = corners[active.index];
      marker = viewport([
        (c.incoming[0] + 2 * c.point[0] + c.outgoing[0]) / 4,
        (c.incoming[1] + 2 * c.point[1] + c.outgoing[1]) / 4,
      ]);
    } else {
      marker = viewport(
        active.kind === "point" ? points[active.index] : active.point,
      );
    }
  }
  return (
    <div className={`sculpt-layer${invalid ? " is-invalid" : ""}`}>
      <svg
        className="sculpt-handles"
        width={state.width}
        height={state.height}
        aria-label={t("toolBar.sculpt")}
      >
        {corners.map((corner, index) => {
          const next = corners[(index + 1) % corners.length];
          const a = viewport(corner.outgoing);
          const b = viewport(next.incoming);
          const angle = edgeAngle(index);
          return (
            <path
              key={`edge-${index}`}
              data-testid={`sculpt-edge-${index}`}
              className={`sculpt-edge-hit${
                active?.index === index &&
                (active.kind === "edge" || active.kind === "midpoint")
                  ? " is-hovered"
                  : ""
              }`}
              d={`M${a[0]} ${a[1]}L${b[0]} ${b[1]}`}
              style={{
                cursor:
                  active?.index === index && active.kind === "midpoint"
                    ? "crosshair"
                    : resizeCursor(angle),
              }}
              onPointerMove={(event) => onEdgeHover(event, index)}
              onPointerLeave={() => {
                if (!dragging) {
                  setHover(null);
                }
              }}
              onPointerDown={(event) => {
                const p = pointerLocal(event);
                const mid = midpoint(index);
                begin(event, {
                  kind:
                    Math.hypot(p[0] - mid[0], p[1] - mid[1]) * zoom <= 12
                      ? "midpoint"
                      : "edge",
                  index,
                  point: mid,
                });
              }}
            >
              <title>
                {t(
                  active?.index === index && active.kind === "midpoint"
                    ? "rectangleOutline.midpoint"
                    : "rectangleOutline.edge",
                )}
              </title>
            </path>
          );
        })}
        {corners.map((corner, index) => {
          const next = corners[(index + 1) % corners.length];
          const middle = midpoint(index);
          const plus = viewport(middle);
          const arrowPoint: OutlinePoint = [
            corner.outgoing[0] * 0.75 + next.incoming[0] * 0.25,
            corner.outgoing[1] * 0.75 + next.incoming[1] * 0.25,
          ];
          const arrowActive = active?.kind === "edge" && active.index === index;
          const dynamic = arrowActive && !active.control;
          let position = viewport(
            dynamic
              ? projectOnOutlineEdge(
                  active.point,
                  corner.outgoing,
                  next.incoming,
                )
              : arrowPoint,
          );
          const angle = edgeAngle(index);
          // Short edges need separation between the point, corner, and arrow controls.
          if (
            !dynamic &&
            Math.hypot(
              next.incoming[0] - corner.outgoing[0],
              next.incoming[1] - corner.outgoing[1],
            ) *
              zoom <
              80
          ) {
            position = [
              position[0] + Math.cos(angle) * 24,
              position[1] + Math.sin(angle) * 24,
            ];
          }
          const midActive =
            active?.kind === "midpoint" && active.index === index;
          const leave = () => {
            if (!dragging) {
              setHover(null);
            }
          };
          const hoverControl = (
            kind: "midpoint" | "edge",
            point: OutlinePoint,
          ) => {
            if (!gesture.current) {
              setHover({ kind, index, point, control: true });
              setInvalid(false);
            }
          };
          return (
            <g key={`controls-${index}`}>
              <g
                data-testid={`sculpt-extrude-control-${index}`}
                className={`sculpt-marker sculpt-affordance${
                  arrowActive ? " is-active" : ""
                }${dynamic ? " is-dynamic" : ""}`}
                transform={`translate(${position[0]},${position[1]})`}
                style={{ cursor: resizeCursor(angle) }}
                onPointerEnter={() => hoverControl("edge", arrowPoint)}
                onPointerMove={() => hoverControl("edge", arrowPoint)}
                onPointerLeave={leave}
                onPointerDown={(event) =>
                  begin(event, {
                    kind: "edge",
                    index,
                    point: arrowPoint,
                    control: true,
                  })
                }
              >
                <title>{t("rectangleOutline.edge")}</title>
                <g transform={`rotate(${(angle * 180) / Math.PI})`}>
                  <rect
                    className="sculpt-affordance-hit"
                    x={-16}
                    y={-9}
                    width={32}
                    height={18}
                  />
                  <path
                    className="sculpt-arrow-halo"
                    d="M-13 0H13M-9-4-13 0l4 4M9-4l4 4-4 4"
                  />
                  <path d="M-13 0H13M-9-4-13 0l4 4M9-4l4 4-4 4" />
                </g>
                {arrowActive && invalid && (
                  <text className="sculpt-error" x={16} y={22}>
                    {t("rectangleOutline.invalid")}
                  </text>
                )}
              </g>
              <g
                data-testid={`sculpt-add-point-control-${index}`}
                className={`sculpt-marker sculpt-affordance${
                  midActive ? " is-active" : ""
                }`}
                transform={`translate(${plus[0]},${plus[1]})`}
                style={{ cursor: "crosshair" }}
                onPointerEnter={() => hoverControl("midpoint", middle)}
                onPointerMove={() => hoverControl("midpoint", middle)}
                onPointerLeave={leave}
                onPointerDown={(event) =>
                  begin(event, {
                    kind: "midpoint",
                    index,
                    point: middle,
                    control: true,
                  })
                }
              >
                <title>{t("rectangleOutline.midpoint")}</title>
                <rect
                  className="sculpt-affordance-hit"
                  x={-11}
                  y={-11}
                  width={22}
                  height={22}
                />
                <circle r={7} />
                <path d="M-3 0H3M0-3V3" />
              </g>
            </g>
          );
        })}
        {corners.map((corner, index) => {
          const a = viewport(corner.incoming);
          const p = viewport(corner.point);
          const b = viewport(corner.outgoing);
          const direction = cornerDirection(points, index);
          const isPoint = Math.hypot(...direction) < 1e-5;
          const midpoint: OutlinePoint = [
            (a[0] + 2 * p[0] + b[0]) / 4,
            (a[1] + 2 * p[1] + b[1]) / 4,
          ];
          return (
            <g key={`corner-${index}`}>
              <path
                className="sculpt-corner-hit"
                d={`M${a[0]} ${a[1]}Q${p[0]} ${p[1]} ${b[0]} ${b[1]}`}
                style={{
                  cursor: isPoint
                    ? "move"
                    : resizeCursor(
                        Math.atan2(direction[1], direction[0]) + element.angle,
                      ),
                }}
                onPointerMove={(event) => onCornerHover(index, event.altKey)}
                onPointerLeave={() => {
                  if (!dragging) {
                    setHover(null);
                  }
                }}
                onPointerDown={(event) =>
                  begin(event, {
                    kind: isPoint ? "point" : "corner",
                    index,
                    point: points[index],
                  })
                }
              />
              <circle
                data-testid={`sculpt-corner-${index}`}
                className="sculpt-corner-hit"
                cx={midpoint[0]}
                cy={midpoint[1]}
                r={8}
                style={{
                  cursor: isPoint
                    ? "move"
                    : resizeCursor(
                        Math.atan2(direction[1], direction[0]) + element.angle,
                      ),
                }}
                onPointerMove={(event) => onCornerHover(index, event.altKey)}
                onPointerLeave={() => {
                  if (!dragging) {
                    setHover(null);
                  }
                }}
                onPointerDown={(event) =>
                  begin(event, {
                    kind: isPoint ? "point" : "corner",
                    index,
                    point: points[index],
                  })
                }
              >
                <title>
                  {t(
                    isPoint
                      ? "rectangleOutline.point"
                      : "rectangleOutline.corner",
                  )}
                </title>
              </circle>
            </g>
          );
        })}
        {active &&
          marker &&
          (active.kind === "point" || active.kind === "corner") && (
            <g
              className="sculpt-marker"
              transform={`translate(${marker[0]},${marker[1]})`}
            >
              {active.kind === "point" ? (
                <circle r={5} />
              ) : (
                <>
                  <circle r={6} />
                  <path d="M-3 2V0a3 3 0 0 1 3-3h2" />
                  <text x={14} y={-10}>{`R ${
                    Math.round(radii[active.index] * 10) / 10
                  }`}</text>
                </>
              )}
              {invalid && (
                <text className="sculpt-error" x={16} y={22}>
                  {t("rectangleOutline.invalid")}
                </text>
              )}
            </g>
          )}
      </svg>
    </div>
  );
};
