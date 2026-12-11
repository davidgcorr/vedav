import { useRef, useState } from "react";
import { sceneCoordsToViewportCoords } from "@excalidraw/common";
import {
  getMeasurementGeometry,
  getMeasurementLabel,
  getMeasurements,
  newElementWith,
} from "@excalidraw/element";
import { CaptureUpdateAction } from "@excalidraw/element/store";

import type { MeasurementSide } from "@excalidraw/element";
import type { NonDeletedExcalidrawElement } from "@excalidraw/element/types";

import { t } from "../../i18n";
import { useApp, useExcalidrawAppState, useExcalidrawElements } from "../App";
import { DiagramHelp } from "../DiagramHelp";
import { CloseIcon } from "../icons";

import { resizeFromMeasurement } from "./actions";
import "./Measurement.scss";

const parsePositive = (value: string) => {
  const number = /^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(value.trim())
    ? Number(value.trim().replace(",", "."))
    : NaN;
  return Number.isFinite(number) && number > 0 && number <= 1e9 ? number : null;
};

const ScaleControl = () => {
  const app = useApp();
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

const MeasurementEditor = ({
  element,
  side,
  x,
  y,
}: {
  element: NonDeletedExcalidrawElement;
  side: MeasurementSide;
  x: number;
  y: number;
}) => {
  const app = useApp();
  const data = getMeasurements(element)!;
  const [value, setValue] = useState(
    String(
      Number(
        (getMeasurementGeometry(element, side).length * data.mmPerUnit).toFixed(
          2,
        ),
      ),
    ),
  );
  const originalValue = useRef(value);
  const [invalid, setInvalid] = useState(false);
  const finished = useRef(false);
  const close = () => {
    finished.current = true;
    app.setAppState({ openDialog: null });
    app.focusContainer();
  };
  const save = (blur = false) => {
    if (finished.current) {
      return;
    }
    if (value === originalValue.current) {
      close();
      return;
    }
    const mm = parsePositive(value);
    if (!mm) {
      if (blur) {
        close();
      } else {
        setInvalid(true);
      }
      return;
    }
    if (!resizeFromMeasurement(app, element, side, mm)) {
      if (blur) {
        close();
      } else {
        setInvalid(true);
      }
      return;
    }
    finished.current = true;
    app.setAppState({ openDialog: null });
    app.focusContainer();
  };
  const remove = () => {
    finished.current = true;
    app.syncActionResult({
      elements: app.scene.getElementsIncludingDeleted().map((item) =>
        item.id === element.id
          ? newElementWith(item, {
              customData: {
                ...item.customData,
                vedavMeasurements: {
                  ...data,
                  sides: data.sides.filter((item) => item !== side),
                },
              },
            })
          : item,
      ),
      appState: { openDialog: null },
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
    app.focusContainer();
  };
  return (
    <div
      className="measurement-editor"
      style={{ left: x, top: y }}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <input
        autoFocus
        aria-label={t("measurement.value")}
        aria-invalid={invalid}
        title={invalid ? t("measurement.invalid") : t("measurement.value")}
        inputMode="decimal"
        value={value}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => {
          setValue(event.target.value);
          setInvalid(false);
        }}
        onBlur={() => save(true)}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Enter") {
            event.preventDefault();
            save();
          }
          if (event.key === "Escape") {
            event.preventDefault();
            close();
          }
        }}
      />
      <span>mm</span>
      <button
        type="button"
        aria-label={t("measurement.remove")}
        title={t("measurement.remove")}
        onPointerDown={(event) => event.preventDefault()}
        onClick={remove}
      >
        {CloseIcon}
      </button>
    </div>
  );
};

export const MeasurementLayer = () => {
  const app = useApp();
  const state = useExcalidrawAppState();
  const elements = useExcalidrawElements();
  const measuring =
    state.activeTool.type === "custom" &&
    state.activeTool.customType === "measurement";
  if (state.viewModeEnabled || !app.isInteractionEnabled()) {
    return null;
  }
  const editor =
    state.openDialog?.name === "measurement" ? state.openDialog : null;
  return (
    <div className="measurement-layer">
      {measuring && <ScaleControl key={state.measurementScale} />}
      {elements
        .filter(
          (element) =>
            !element.isDeleted &&
            !element.locked &&
            (measuring ||
              state.selectedElementIds[element.id] ||
              editor?.elementId === element.id),
        )
        .flatMap((element) => {
          const data = getMeasurements(element);
          if (!data) {
            return [];
          }
          return data.sides.map((side) => {
            const geometry = getMeasurementGeometry(element, side);
            const position = sceneCoordsToViewportCoords(
              { sceneX: geometry.label[0], sceneY: geometry.label[1] },
              state,
            );
            const x = position.x - state.offsetLeft;
            const y = position.y - state.offsetTop;
            if (editor?.elementId === element.id && editor.side === side) {
              return (
                <MeasurementEditor
                  key={`${element.id}-${side}-edit`}
                  element={element}
                  side={side}
                  x={x}
                  y={y}
                />
              );
            }
            const label = getMeasurementLabel(element, side);
            return (
              <button
                key={`${element.id}-${side}`}
                type="button"
                className="measurement-hit"
                aria-label={t("measurement.edit", { value: label })}
                title={t("measurement.edit", { value: label })}
                style={{
                  left: x,
                  top: y,
                  width: Math.max(
                    32,
                    (label.length * 8 + 12) * state.zoom.value,
                  ),
                  height: Math.max(24, 22 * state.zoom.value),
                }}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={() =>
                  app.setAppState({
                    openDialog: {
                      name: "measurement",
                      elementId: element.id,
                      side,
                    },
                  })
                }
              />
            );
          });
        })}
    </div>
  );
};
