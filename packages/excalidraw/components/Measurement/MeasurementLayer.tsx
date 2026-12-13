import { useEffect, useRef, useState } from "react";
import { sceneCoordsToViewportCoords } from "@excalidraw/common";
import {
  getMeasurementGeometry,
  getMeasurementDragDelta,
  getMeasurementMode,
  getMeasurementItemBounds,
  getMeasurementLabel,
  getMeasurementStyle,
  getMeasurements,
  newElementWith,
} from "@excalidraw/element";
import { CaptureUpdateAction } from "@excalidraw/element/store";

import type { MeasurementSide } from "@excalidraw/element";
import type { NonDeletedExcalidrawElement } from "@excalidraw/element/types";

import { t } from "../../i18n";
import {
  useApp,
  useExcalidrawAppState,
  useExcalidrawElements,
  useExcalidrawActionManager,
} from "../App";
import { DimensionsActions } from "../DimensionsActions";
import { DiagramHelp } from "../DiagramHelp";
import { DiagramOptionPicker } from "../DiagramOptionPicker";

import { MeasurementProperties } from "./MeasurementProperties";
import { selectMeasurement, updateMeasurementStyle } from "./actions";
import "./Measurement.scss";

const parsePositive = (value: string) => {
  const number = /^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(value.trim())
    ? Number(value.trim().replace(",", "."))
    : NaN;
  return Number.isFinite(number) && number > 0 && number <= 1e9 ? number : null;
};

const ScaleControl = () => {
  const app = useApp();
  const actionManager = useExcalidrawActionManager();
  const [value, setValue] = useState(String(app.state.measurementScale));
  const cancelBlur = useRef(false);
  const save = () => {
    if (cancelBlur.current) {
      cancelBlur.current = false;
      return;
    }
    const scale = parsePositive(value);
    if (!scale) {
      setValue(String(app.state.measurementScale));
      return;
    }
    if (scale === app.state.measurementScale) {
      return;
    }
    app.syncActionResult({
      elements: app.scene.getElementsIncludingDeleted().map((element) => {
        const data = getMeasurements(element);
        return data
          ? newElementWith(element, {
              customData: {
                ...element.customData,
                vedavMeasurements: { ...data, mmPerUnit: scale },
              },
            })
          : element;
      }),
      appState: { measurementScale: scale },
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
  };
  return (
    <section
      className="measurement-settings"
      aria-label={t("measurement.tool")}
    >
      <div>
        <strong>{t("measurement.tool")}</strong>
        <DiagramHelp
          label={t("measurement.help")}
          text={t("measurement.instructions")}
        />
      </div>
      <DimensionsActions renderAction={actionManager.renderAction} />
      <DiagramOptionPicker
        label={t("measurement.kind")}
        name="measurement-kind"
        value={app.state.measurementMode}
        options={(
          [
            ["linear", "↔"],
            ["radius", "R"],
            ["angle", "∠"],
            ["cornerRadius", "⌜"],
          ] as const
        ).map(([value, icon]) => ({
          value,
          label: t(`measurement.kind_${value}`),
          icon: <span>{icon}</span>,
        }))}
        onChange={(measurementMode) => app.setAppState({ measurementMode })}
      />
      <label htmlFor={`${app.id}-measurement-scale`}>
        {t("measurement.scale")}
      </label>
      <div className="measurement-scale">
        <span>{t("measurement.oneUnit")}</span>
        <input
          id={`${app.id}-measurement-scale`}
          aria-label={t("measurement.scale")}
          inputMode="decimal"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onBlur={save}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === "Enter") {
              event.preventDefault();
              event.currentTarget.blur();
            }
            if (event.key === "Escape") {
              cancelBlur.current = true;
              setValue(String(app.state.measurementScale));
              event.currentTarget.blur();
            }
          }}
        />
        <span>mm</span>
      </div>
    </section>
  );
};

export const MeasurementLayer = () => {
  const app = useApp();
  const state = useExcalidrawAppState();
  const elements = useExcalidrawElements();
  const gesture = useRef<{ cancel: () => void } | null>(null);
  useEffect(() => () => gesture.current?.cancel(), []);
  const measuring =
    state.activeTool.type === "custom" &&
    state.activeTool.customType === "measurement";
  const selectionMode =
    state.activeTool.type === "selection" || state.activeTool.type === "lasso";
  const selected =
    state.selectedMeasurement ??
    (state.openDialog?.name === "measurement" ? state.openDialog : null);
  const target =
    selected &&
    elements.find(
      (element) =>
        element.id === selected.elementId &&
        !element.isDeleted &&
        !element.locked,
    );
  const active =
    target && selected && getMeasurements(target)?.sides.includes(selected.side)
      ? { element: target, side: selected.side }
      : null;
  const hasActive = !!active;
  useEffect(() => {
    if (state.selectedMeasurement && !hasActive) {
      app.setAppState({ selectedMeasurement: null, openPopup: null });
    }
  }, [app, state.selectedMeasurement, hasActive]);
  const beginDrag = (
    event: React.PointerEvent<SVGPathElement | HTMLButtonElement>,
    element: NonDeletedExcalidrawElement,
    side: MeasurementSide,
  ) => {
    if (event.button > 0 || event.isPrimary === false) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    gesture.current?.cancel();
    selectMeasurement(app, element.id, side);
    const original = element.customData?.vedavMeasurements;
    const style = getMeasurementStyle(element, side);
    const start = { x: event.clientX, y: event.clientY };
    const zoom = state.zoom.value;
    let moved = false;
    let finished = false;
    const move = (next: PointerEvent) => {
      if (next.pointerId !== event.pointerId) {
        return;
      }
      const x = (next.clientX - start.x) / zoom;
      const y = (next.clientY - start.y) / zoom;
      const [localX, localY] = getMeasurementDragDelta(element, side, x, y);
      if (!moved && Math.hypot(localX, localY) * zoom < 3) {
        return;
      }
      moved = true;
      updateMeasurementStyle(
        app,
        element.id,
        side,
        {
          offsetX: style.offsetX + localX,
          offsetY: style.offsetY + localY,
        },
        false,
      );
    };
    const end = (cancel: boolean) => {
      if (finished) {
        return;
      }
      finished = true;
      app.ownerWindow.removeEventListener("pointermove", move);
      app.ownerWindow.removeEventListener("pointerup", up);
      app.ownerWindow.removeEventListener("pointercancel", cancelPointer);
      app.ownerWindow.removeEventListener("keydown", key);
      gesture.current = null;
      if (!moved) {
        return;
      }
      const current = app.scene.getNonDeletedElement(element.id);
      if (cancel && current) {
        app.scene.mutateElement(current, {
          customData: { ...current.customData, vedavMeasurements: original },
        });
      } else if (!cancel) {
        app.syncActionResult({
          captureUpdate: CaptureUpdateAction.IMMEDIATELY,
        });
      }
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
        end(true);
      }
    };
    gesture.current = { cancel: () => end(true) };
    app.ownerWindow.addEventListener("pointermove", move);
    app.ownerWindow.addEventListener("pointerup", up);
    app.ownerWindow.addEventListener("pointercancel", cancelPointer);
    app.ownerWindow.addEventListener("keydown", key);
  };
  if (state.viewModeEnabled || !app.isInteractionEnabled()) {
    return null;
  }
  return (
    <div className="measurement-layer">
      {active ? (
        <MeasurementProperties
          key={`${active.element.id}-${active.side}-${
            getMeasurementStyle(active.element, active.side).sketch
          }`}
          element={active.element}
          side={active.side}
        />
      ) : measuring ? (
        <ScaleControl
          key={`${state.measurementScale}-${state.measurementMode}`}
        />
      ) : null}
      {(measuring || selectionMode) && (
        <svg
          className="measurement-paths"
          width={state.width}
          height={state.height}
          aria-hidden="true"
        >
          <g
            transform={`translate(${state.scrollX * state.zoom.value} ${
              state.scrollY * state.zoom.value
            }) scale(${state.zoom.value})`}
          >
            {elements
              .filter((element) => !element.isDeleted && !element.locked)
              .flatMap((element) =>
                (getMeasurements(element)?.sides ?? []).map((side) => {
                  const geometry = getMeasurementGeometry(element, side);
                  const bounds = getMeasurementItemBounds(element, side);
                  const isSelected =
                    active?.element.id === element.id && active.side === side;
                  return (
                    <g key={`${element.id}-${side}`}>
                      {isSelected && (
                        <rect
                          className="measurement-selection"
                          x={bounds[0]}
                          y={bounds[1]}
                          width={bounds[2] - bounds[0]}
                          height={bounds[3] - bounds[1]}
                          strokeWidth={1 / state.zoom.value}
                          strokeDasharray={`${4 / state.zoom.value} ${
                            3 / state.zoom.value
                          }`}
                        />
                      )}
                      {(!measuring ||
                        active ||
                        getMeasurementMode(side) === state.measurementMode) && (
                        <path
                          className="measurement-line-hit"
                          d={geometry.lines
                            .map(([a, b]) => `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`)
                            .join(" ")}
                          strokeWidth={12 / state.zoom.value}
                          onPointerDown={(event) =>
                            beginDrag(event, element, side)
                          }
                        />
                      )}
                    </g>
                  );
                }),
              )}
          </g>
        </svg>
      )}
      {(measuring || selectionMode) &&
        elements
          .filter((element) => !element.isDeleted && !element.locked)
          .flatMap((element) =>
            (getMeasurements(element)?.sides ?? []).map((side) => {
              const geometry = getMeasurementGeometry(element, side);
              const style = getMeasurementStyle(element, side);
              const label = getMeasurementLabel(element, side);
              const position = sceneCoordsToViewportCoords(
                { sceneX: geometry.label[0], sceneY: geometry.label[1] },
                state,
              );
              return (
                <button
                  key={`${element.id}-${side}`}
                  type="button"
                  className={`measurement-hit${
                    active?.element.id === element.id && active.side === side
                      ? " is-selected"
                      : ""
                  }`}
                  aria-label={t("measurement.edit", { value: label })}
                  title={t("measurement.dragHelp")}
                  style={{
                    left: position.x - state.offsetLeft,
                    top: position.y - state.offsetTop,
                    width: Math.max(
                      32,
                      (label.length * style.fontSize * 0.65 + 12) *
                        state.zoom.value,
                    ),
                    height: Math.max(
                      24,
                      (style.fontSize + 10) * state.zoom.value,
                    ),
                    transform: `translate(-50%, -50%) rotate(${geometry.textAngle}rad)`,
                  }}
                  onPointerDown={(event) => beginDrag(event, element, side)}
                  onClick={() => selectMeasurement(app, element.id, side)}
                />
              );
            }),
          )}
    </div>
  );
};
