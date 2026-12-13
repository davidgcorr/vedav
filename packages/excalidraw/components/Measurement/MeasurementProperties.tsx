import { useEffect, useRef, useState } from "react";
import { FONT_FAMILY } from "@excalidraw/common";
import {
  getMeasurementLabel,
  getMeasurementStyle,
  getMeasurementValue,
  isAngleMeasurement,
  isTriangleMeasurementElement,
  getRectangleOutline,
} from "@excalidraw/element";

import type {
  MeasurementSide,
  MeasurementStyle,
  MeasurementEnd,
} from "@excalidraw/element";
import type { NonDeletedExcalidrawElement } from "@excalidraw/element/types";

import { t } from "../../i18n";
import { useApp, useExcalidrawAppState, useExcalidrawElements } from "../App";
import { DiagramOptionPicker } from "../DiagramOptionPicker";
import { DiagramHelp } from "../DiagramHelp";
import { ColorPicker } from "../ColorPicker/ColorPicker";
import {
  CloseIcon,
  FontFamilyNormalIcon,
  FontFamilyHeadingIcon,
  FontFamilyCodeIcon,
  StrokeWidthBaseIcon,
  StrokeWidthBoldIcon,
  StrokeWidthExtraBoldIcon,
} from "../icons";

import {
  removeMeasurement,
  resizeFromMeasurement,
  updateMeasurementStyle,
} from "./actions";

export const NumberSetting = ({
  label,
  value,
  onCommit,
  min = -1e6,
  max = 1e6,
}: {
  label: string;
  value: number;
  onCommit: (value: number) => void;
  min?: number;
  max?: number;
}) => {
  const [draft, setDraft] = useState(String(Number(value.toFixed(2))));
  const cancel = useRef(false);
  useEffect(() => setDraft(String(Number(value.toFixed(2)))), [value]);
  const save = () => {
    const next = Number(draft.trim().replace(",", "."));
    if (
      !cancel.current &&
      draft.trim() &&
      Number.isFinite(next) &&
      next >= min &&
      next <= max &&
      next !== value
    ) {
      onCommit(next);
    } else {
      setDraft(String(Number(value.toFixed(2))));
    }
    cancel.current = false;
  };
  return (
    <label className="measurement-number">
      <span>{label}</span>
      <input
        aria-label={label}
        inputMode="decimal"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={save}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          }
          if (event.key === "Escape") {
            cancel.current = true;
            setDraft(String(value));
            event.currentTarget.blur();
          }
        }}
      />
    </label>
  );
};
const EndIcon = ({ type }: { type: MeasurementEnd }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    aria-hidden="true"
  >
    <path d="M4 12h16" />
    {type === "tick" ? (
      <path d="m7 8-6 8m22-8-6 8" />
    ) : type === "arrow" ? (
      <path d="m9 8-5 4 5 4m6-8 5 4-5 4" />
    ) : type === "triangle" ? (
      <path fill="currentColor" d="m4 12 5-3v6zm16 0-5-3v6z" />
    ) : type === "dot" ? (
      <>
        <circle cx="4" cy="12" r="2" fill="currentColor" />
        <circle cx="20" cy="12" r="2" fill="currentColor" />
      </>
    ) : null}
  </svg>
);
const ends: MeasurementEnd[] = ["none", "tick", "arrow", "triangle", "dot"];

export const MeasurementProperties = ({
  element,
  side,
}: {
  element: NonDeletedExcalidrawElement;
  side: MeasurementSide;
}) => {
  const app = useApp();
  const state = useExcalidrawAppState();
  const elements = useExcalidrawElements();
  const style = getMeasurementStyle(element, side);
  const patch = (value: Partial<MeasurementStyle>) =>
    updateMeasurementStyle(app, element.id, side, value);
  const current = style.sketch
    ? getMeasurementLabel(element, side)
    : String(Number(getMeasurementValue(element, side).toFixed(2)));
  const [value, setValue] = useState(current);
  const [invalid, setInvalid] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelBlur = useRef(false);
  useEffect(() => {
    if (app.ownerDocument.activeElement !== inputRef.current) {
      setValue(current);
      setInvalid(false);
    }
  }, [app, current]);
  const close = () => {
    app.setAppState({
      selectedMeasurement: null,
      openDialog: null,
      openPopup: null,
    });
    app.focusContainer();
  };
  const angle = isAngleMeasurement(side);
  const fixed =
    angle &&
    !isTriangleMeasurementElement(element) &&
    element.type !== "diamond" &&
    !getRectangleOutline(element);
  const valueLabel = style.sketch
    ? t("measurement.sketchLabel")
    : angle
    ? t("measurement.angleValue")
    : t("measurement.value");
  const save = () => {
    if (cancelBlur.current) {
      cancelBlur.current = false;
      setValue(current);
      return;
    }
    if (value === current) {
      return;
    }
    if (style.sketch) {
      patch({ sketchValue: value.slice(0, 120) });
      setInvalid(false);
      return;
    }
    const number = /^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(value.trim())
      ? Number(value.trim().replace(",", "."))
      : NaN;
    if (!resizeFromMeasurement(app, element, side, number)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
  };
  return (
    <section
      className="measurement-settings measurement-properties"
      aria-label={t("measurement.properties")}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div>
        <strong>{t("measurement.properties")}</strong>
        <button
          type="button"
          className="measurement-close"
          aria-label={t("buttons.close")}
          onClick={close}
        >
          {CloseIcon}
        </button>
      </div>
      <label className="measurement-number">
        <span>{valueLabel}</span>
        <input
          ref={inputRef}
          aria-label={valueLabel}
          aria-invalid={invalid}
          disabled={fixed && !style.sketch}
          inputMode={style.sketch ? "text" : "decimal"}
          maxLength={style.sketch ? 120 : 24}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setInvalid(false);
          }}
          onBlur={save}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === "Enter") {
              event.preventDefault();
              save();
              if (!invalid) {
                app.focusContainer();
              }
            }
            if (event.key === "Escape") {
              event.preventDefault();
              cancelBlur.current = true;
              close();
            }
          }}
        />
      </label>
      {invalid && (
        <span className="measurement-error" role="alert">
          {t(
            side.startsWith("corner-radius-")
              ? "measurement.radiusLimit"
              : "measurement.invalid",
          )}
        </span>
      )}
      {fixed && !style.sketch && (
        <DiagramHelp
          label={t("measurement.fixedAngle")}
          text={t("measurement.fixedAngle")}
        />
      )}
      <DiagramOptionPicker
        label={t("measurement.behavior")}
        name="dimension-behavior"
        value={style.sketch ? "sketch" : "linked"}
        options={[
          {
            value: "linked",
            label: t("measurement.linked"),
            icon: <span>↔</span>,
          },
          {
            value: "sketch",
            label: t("measurement.sketch"),
            icon: <span>≈</span>,
          },
        ]}
        onChange={(next) => {
          patch({
            sketch: next === "sketch",
            ...(next === "sketch"
              ? { sketchValue: getMeasurementLabel(element, side) }
              : {}),
          });
        }}
      />
      <div className="measurement-pair">
        <NumberSetting
          label={t("measurement.offsetX")}
          value={style.offsetX}
          onCommit={(offsetX) => patch({ offsetX })}
        />
        <NumberSetting
          label={t("measurement.offsetY")}
          value={style.offsetY}
          onCommit={(offsetY) => patch({ offsetY })}
        />
      </div>
      <DiagramOptionPicker
        label={t("measurement.font")}
        name="dimension-font"
        value={String(style.fontFamily)}
        options={[
          {
            value: String(FONT_FAMILY.Helvetica),
            label: t("measurement.fontNormal"),
            icon: FontFamilyNormalIcon,
          },
          {
            value: String(FONT_FAMILY.Excalifont),
            label: t("measurement.fontHand"),
            icon: FontFamilyHeadingIcon,
          },
          {
            value: String(FONT_FAMILY.Cascadia),
            label: t("measurement.fontCode"),
            icon: FontFamilyCodeIcon,
          },
        ]}
        onChange={(font) => {
          patch({ fontFamily: Number(font) });
          void app.fonts.loadSceneFonts().catch(() => {});
        }}
      />
      <NumberSetting
        label={t("labels.fontSize")}
        value={style.fontSize}
        min={8}
        max={96}
        onCommit={(fontSize) => patch({ fontSize })}
      />
      <DiagramOptionPicker
        label={t("measurement.textDirection")}
        name="dimension-orientation"
        value={style.orientation}
        options={[
          {
            value: "horizontal",
            label: t("measurement.horizontal"),
            icon: <span>A→</span>,
          },
          {
            value: "aligned",
            label: t("measurement.aligned"),
            icon: <span style={{ transform: "rotate(-30deg)" }}>A→</span>,
          },
          {
            value: "vertical",
            label: t("measurement.vertical"),
            icon: <span style={{ transform: "rotate(-90deg)" }}>A→</span>,
          },
        ]}
        onChange={(orientation) => patch({ orientation })}
      />
      <NumberSetting
        label={t("measurement.textRotation")}
        value={style.rotation}
        min={-360}
        max={360}
        onCommit={(rotation) => patch({ rotation })}
      />
      {(["start", "end"] as const).map((end) => (
        <DiagramOptionPicker
          key={end}
          label={t(
            end === "start" ? "measurement.startEnd" : "measurement.finishEnd",
          )}
          name={`dimension-${end}`}
          value={style[end]}
          options={ends.map((value) => ({
            value,
            label: t(`measurement.end_${value}`),
            icon: <EndIcon type={value} />,
          }))}
          onChange={(value) => patch({ [end]: value })}
        />
      ))}
      <DiagramOptionPicker
        label={t("labels.strokeWidth")}
        name="dimension-stroke"
        value={String(
          style.strokeWidth <= 1 ? 1 : style.strokeWidth <= 2 ? 2 : 4,
        )}
        options={[
          {
            value: "1",
            label: t("measurement.thin"),
            icon: StrokeWidthBaseIcon,
          },
          {
            value: "2",
            label: t("measurement.medium"),
            icon: StrokeWidthBoldIcon,
          },
          {
            value: "4",
            label: t("measurement.bold"),
            icon: StrokeWidthExtraBoldIcon,
          },
        ]}
        onChange={(value) => patch({ strokeWidth: Number(value) })}
      />
      <div>
        <span className="control-label">{t("labels.stroke")}</span>
        <ColorPicker
          type="measurementColor"
          label={t("labels.stroke")}
          color={style.color}
          elements={elements}
          appState={state}
          updateData={app.setAppState}
          excludedColors={["transparent"]}
          onChange={(color) => patch({ color })}
        />
      </div>
      <button
        className="measurement-remove"
        type="button"
        onClick={() => removeMeasurement(app, element.id, side)}
      >
        {t("measurement.remove")}
      </button>
    </section>
  );
};
