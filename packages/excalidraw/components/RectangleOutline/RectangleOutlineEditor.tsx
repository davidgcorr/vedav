import { useEffect, useRef, useState } from "react";
import {
  sceneCoordsToViewportCoords,
  viewportCoordsToSceneCoords,
} from "@excalidraw/common";
import {
  CaptureUpdateAction,
  deepCopyElement,
  getCornerRadius,
  getMeasurementValue,
  getEditableRectanglePoints,
  getOutlineCornerRadii,
  getOutlineCornerLimit,
  getOutlineEdgeNormal,
  getRectangleOutlineGeometry,
  isSculptShape,
  MAX_OUTLINE_POINTS,
  alignSculptEdge,
  offsetConstrainedSculptEdge,
  constrainSculptPoint,
  getOutlinePointModes,
  getSculptConstraintGuide,
  projectOnOutlineEdge,
  rectangleOutlineToLocal,
  rectangleOutlineToWorld,
} from "@excalidraw/element";

import type {
  OutlinePoint,
  SculptConstraint,
  SculptConstraintTarget,
} from "@excalidraw/element";
import type { NonDeletedExcalidrawElement } from "@excalidraw/element/types";

import { t } from "../../i18n";
import { useApp, useExcalidrawAppState, useExcalidrawElements } from "../App";

import { SculptConstraintToolbar } from "./SculptConstraintToolbar";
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
  const [pinned, setPinned] = useState<Hover | null>(null);
  const [dragging, setDragging] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const layerRef = useRef<HTMLDivElement>(null);
  const hoverTimer = useRef<number | null>(null);
  const cueSerial = useRef(0);
  const [splitCue, setSplitCue] = useState<{
    elementId: string;
    pointIndex: number;
    serial: number;
  } | null>(null);
  const [previewConstraint, setPreviewConstraint] =
    useState<SculptConstraint | null>(null);
  const [guideSource, setGuideSource] = useState<{
    element: NonDeletedExcalidrawElement;
    index: number;
    target: SculptConstraintTarget;
    mode: SculptConstraint;
    degrees?: number;
  } | null>(null);
  const keepHover = () => {
    if (hoverTimer.current !== null) {
      app.ownerWindow.clearTimeout(hoverTimer.current);
      hoverTimer.current = null;
    }
  };
  const leaveHover = () => {
    if (!gesture.current) {
      keepHover();
      hoverTimer.current = app.ownerWindow.setTimeout(() => {
        setHover(null);
        setPreviewConstraint(null);
      }, 220);
    }
  };
  const gesture = useRef<{ cancel: () => void } | null>(null);
  const elementId = element?.id;
  useEffect(() => {
    setHover(null);
    setSplitCue(null);
    setPinned(null);
    setPreviewConstraint(null);
    return () => {
      if (hoverTimer.current !== null) {
        app.ownerWindow.clearTimeout(hoverTimer.current);
      }
      gesture.current?.cancel();
    };
  }, [app, elementId]);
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
  useEffect(() => {
    if (!splitCue) {
      return;
    }
    const timer = app.ownerWindow.setTimeout(() => setSplitCue(null), 900);
    return () => app.ownerWindow.clearTimeout(timer);
  }, [app, splitCue]);
  useEffect(() => {
    if (!pinned) {
      return;
    }
    const dismiss = (event: PointerEvent) => {
      if (!layerRef.current?.contains(event.target as Node)) {
        setPinned(null);
      }
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPinned(null);
        setHover(null);
      }
    };
    app.ownerDocument.addEventListener("pointerdown", dismiss, true);
    app.ownerDocument.addEventListener("keydown", key);
    return () => {
      app.ownerDocument.removeEventListener("pointerdown", dismiss, true);
      app.ownerDocument.removeEventListener("keydown", key);
    };
  }, [app, pinned]);
  if (!element) {
    return null;
  }
  const points = getEditableRectanglePoints(element);
  const pointModes = getOutlinePointModes(element);
  const editing = state.editingRectangleOutline;
  const modeFor = (
    target: SculptConstraintTarget,
    index: number,
  ): SculptConstraint =>
    editing?.elementId === element.id &&
    (target === "point"
      ? editing.pointIndex === index
      : editing.edgeIndex === index)
      ? editing.constraint ?? "free"
      : "free";
  const vertexKind = (index: number, alt = false): "point" | "corner" => {
    const collinear = Math.hypot(...cornerDirection(points, index)) < 1e-5;
    const movable = pointModes[index] === "point" || collinear;
    if (alt) {
      return movable && !collinear ? "corner" : "point";
    }
    return movable || modeFor("point", index) !== "free" ? "point" : "corner";
  };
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
    keepHover();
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
    keepHover();
    setHover({ kind: vertexKind(index, alt), index, point: points[index] });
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
    setPinned(null);
    keepHover();
    setSplitCue(null);
    setPreviewConstraint(null);
    const cursorRoot = layerRef.current?.closest(".excalidraw");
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
    const kind = handle.kind;
    const index = handle.index;
    const constraint =
      kind === "midpoint"
        ? "free"
        : modeFor(kind === "edge" ? "edge" : "point", index);
    const constrainedBase =
      kind === "edge"
        ? alignSculptEdge(sourcePoints, index, constraint, source.angle)
        : sourcePoints;
    const base = sourcePoints.slice();
    const sourceModes = getOutlinePointModes(source);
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
      sourceModes.splice(pointIndex, 0, "point");
      changed = updateRectangleOutline(
        app,
        element,
        base,
        false,
        source,
        sourceRadii,
        sourceModes,
      );
      setHover({ kind: "point", index: pointIndex, point: handle.point });
    }
    app.setAppState({
      editingRectangleOutline: {
        elementId: element.id,
        pointIndex: kind === "edge" ? null : pointIndex,
        edgeIndex: kind === "edge" ? index : undefined,
        constraint,
        constraintAngle: editing?.constraintAngle,
      },
      selectedMeasurement: null,
      openPopup: null,
    });
    setDragging(true);
    if (constraint !== "free") {
      setGuideSource({
        element: source,
        index,
        target: kind === "edge" ? "edge" : "point",
        mode: constraint,
        degrees: editing?.constraintAngle,
      });
    }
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
      if (kind === "midpoint") {
        return;
      } // A split never becomes a point drag in the same gesture.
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
        cursorRoot?.classList.add("sculpt-edge-dragging");
        const normal = getOutlineEdgeNormal(constrainedBase, index);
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
        updated = offsetConstrainedSculptEdge(
          sourcePoints,
          index,
          amount,
          constraint,
          source.angle,
        );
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
          i === pointIndex
            ? constrainSculptPoint(
                base,
                pointIndex,
                [point[0] + dx, point[1] + dy],
                constraint,
                editing?.constraintAngle,
                source.angle,
              )
            : point,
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
      cursorRoot?.classList.remove("sculpt-edge-dragging");
      setGuideSource(null);
      if (changed && (cancel || !valid)) {
        restore();
      } else if (changed) {
        app.syncActionResult({
          captureUpdate: CaptureUpdateAction.IMMEDIATELY,
        });
      }
      setDragging(false);
      if (kind === "midpoint" && changed && !cancel && valid) {
        setSplitCue({
          elementId: element.id,
          pointIndex,
          serial: ++cueSerial.current,
        });
        setHover({ kind: "point", index: pointIndex, point: handle.point });
      } else {
        setHover(null);
      }
      setInvalid(false);
    };
    const up = (next: PointerEvent) => {
      if (next.pointerId === event.pointerId) {
        end(false);
        if (
          Math.hypot(
            next.clientX - event.clientX,
            next.clientY - event.clientY,
          ) <= 3 &&
          valid
        ) {
          setPinned(
            kind === "midpoint"
              ? { kind: "point", index: pointIndex, point: handle.point }
              : handle,
          );
        }
        if (
          kind === "midpoint" &&
          Math.hypot(
            next.clientX - event.clientX,
            next.clientY - event.clientY,
          ) > 16
        ) {
          leaveHover();
        }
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
  const panel = pinned && pinned.index < points.length ? pinned : active;
  const toolbarTarget = panel?.kind === "edge" ? "edge" : "point";
  const toolbarMode = panel ? modeFor(toolbarTarget, panel.index) : "free";
  const toolbarPoint = panel
    ? viewport(
        toolbarTarget === "point" ? points[panel.index] : midpoint(panel.index),
      )
    : null;
  const applyConstraint = (constraint: SculptConstraint, degrees = 90) => {
    if (!panel) {
      return;
    }
    keepHover();
    setPinned(panel);
    const updated =
      toolbarTarget === "edge"
        ? alignSculptEdge(points, panel.index, constraint, element.angle)
        : points.map((point, index) =>
            index === panel.index
              ? constrainSculptPoint(
                  points,
                  index,
                  point,
                  constraint,
                  degrees,
                  element.angle,
                )
              : point,
          );
    const changed = updated.some(
      (point, i) =>
        Math.hypot(point[0] - points[i][0], point[1] - points[i][1]) > 1e-8,
    );
    if (changed && !updateRectangleOutline(app, element, updated)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    app.setAppState({
      editingRectangleOutline: {
        elementId: element.id,
        pointIndex: toolbarTarget === "point" ? panel.index : null,
        edgeIndex: toolbarTarget === "edge" ? panel.index : undefined,
        constraint,
        constraintAngle: constraint === "rightAngle" ? degrees : undefined,
      },
    });
  };
  const guideContext =
    guideSource ??
    (panel && panel.kind !== "midpoint"
      ? {
          element,
          index: panel.index,
          target: toolbarTarget,
          mode: previewConstraint ?? toolbarMode,
          degrees: previewConstraint ? 90 : editing?.constraintAngle,
        }
      : null);
  const guide = guideContext
    ? getSculptConstraintGuide(
        getEditableRectanglePoints(guideContext.element),
        guideContext.index,
        guideContext.target,
        guideContext.mode,
        guideContext.degrees,
        guideContext.element.angle,
      )
    : null;
  const guideViewport = (p: OutlinePoint) => {
    const world = rectangleOutlineToWorld(guideContext!.element, p);
    const v = sceneCoordsToViewportCoords(
      { sceneX: world[0], sceneY: world[1] },
      state,
    );
    return [v.x - state.offsetLeft, v.y - state.offsetTop] as const;
  };
  return (
    <div
      ref={layerRef}
      className={`sculpt-layer${invalid ? " is-invalid" : ""}`}
    >
      <svg
        className="sculpt-handles"
        width={state.width}
        height={state.height}
        aria-label={t("toolBar.sculpt")}
      >
        {guide && (
          <g
            className="sculpt-constraint-guide"
            data-testid="sculpt-constraint-guide"
          >
            {guide.lines.map(([a, b], i) => {
              const p = guideViewport(a);
              const q = guideViewport(b);
              return <path key={i} d={`M${p[0]} ${p[1]}L${q[0]} ${q[1]}`} />;
            })}
            {guide.circle && (
              <circle
                cx={guideViewport(guide.circle.center)[0]}
                cy={guideViewport(guide.circle.center)[1]}
                r={guide.circle.radius * zoom}
              />
            )}
          </g>
        )}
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
              onPointerLeave={leaveHover}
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
        {splitCue?.elementId === element.id && (
          <g
            className="sculpt-split-feedback"
            key={splitCue.serial}
            data-testid="sculpt-split-feedback"
          >
            {[splitCue.pointIndex - 1, splitCue.pointIndex].map((index) => {
              if (!corners[index]) {
                return null;
              }
              const a = viewport(corners[index].outgoing);
              const b = viewport(
                corners[(index + 1) % corners.length].incoming,
              );
              return (
                <path key={index} d={`M${a[0]} ${a[1]}L${b[0]} ${b[1]}`} />
              );
            })}
          </g>
        )}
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
          const cue =
            splitCue?.elementId === element.id &&
            (index === splitCue.pointIndex - 1 ||
              index === splitCue.pointIndex);
          const midActive =
            active?.kind === "midpoint" && active.index === index;
          const leave = leaveHover;
          const hoverControl = (
            kind: "midpoint" | "edge",
            point: OutlinePoint,
          ) => {
            if (!gesture.current) {
              keepHover();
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
                }${dynamic ? " is-dynamic" : ""}${cue ? " is-split-cue" : ""}`}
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
                  <g
                    key={cue ? splitCue.serial : "idle"}
                    className={cue ? "sculpt-split-nudge" : undefined}
                  >
                    <path
                      className="sculpt-arrow-halo"
                      d="M-13 0H13M-9-4-13 0l4 4M9-4l4 4-4 4"
                    />
                    <path d="M-13 0H13M-9-4-13 0l4 4M9-4l4 4-4 4" />
                  </g>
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
          const isPoint = vertexKind(index) === "point";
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
                onPointerLeave={leaveHover}
                onPointerDown={(event) =>
                  begin(event, {
                    kind: vertexKind(index, event.altKey),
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
                onPointerLeave={leaveHover}
                onPointerDown={(event) =>
                  begin(event, {
                    kind: vertexKind(index, event.altKey),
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
      {panel && panel.kind !== "midpoint" && toolbarPoint && !dragging && (
        <SculptConstraintToolbar
          points={points}
          key={`${element.id}-${toolbarTarget}-${panel.index}`}
          index={panel.index}
          pinned={!!pinned}
          degrees={
            toolbarMode === "rightAngle"
              ? editing?.constraintAngle ?? 90
              : getMeasurementValue(element, `angle-${panel.index}`)
          }
          onAngleChange={(degrees) => applyConstraint("rightAngle", degrees)}
          target={toolbarTarget}
          mode={toolbarMode}
          left={Math.max(
            8,
            Math.min(
              state.width - (toolbarTarget === "point" ? 300 : 210),
              toolbarPoint[0] - 68,
            ),
          )}
          top={
            toolbarPoint[1] < 118 ? toolbarPoint[1] + 24 : toolbarPoint[1] - 48
          }
          onEnter={keepHover}
          onLeave={leaveHover}
          onPreview={setPreviewConstraint}
          onChange={applyConstraint}
        />
      )}
    </div>
  );
};
