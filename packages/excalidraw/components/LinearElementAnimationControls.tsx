import type {
  AnimatedPathElement,
  LinearElementAnimation,
} from "@excalidraw/element/types";

import { t } from "../i18n";
import { useUIAppState } from "../context/ui-appState";
import { animationMarkers } from "../renderer/animationMarkers";

import { DiagramOptionPicker } from "./DiagramOptionPicker";
import { AnimationParameterSlider } from "./AnimationParameterSlider";
import { AnimationIcon } from "./AnimationIcons";

import { useApp, useExcalidrawSetAppState } from "./App";
import { ColorPicker } from "./ColorPicker/ColorPicker";

import "./LinearElementAnimationControls.scss";

import type { ChangeLinearAnimationData } from "../actions/actionAnimation";

const commonValue = <T,>(values: T[]): T | "mixed" =>
  values.every((value) => value === values[0]) ? values[0] : "mixed";

const markerLabels = {
  triangle: "arrowhead_triangle",
  circle: "arrowhead_circle",
  circle_outline: "arrowhead_circle_outline",
  cross: "animationMarkerCross",
  plus: "animationMarkerPlus",
  diamond: "arrowhead_diamond",
  square: "animationMarkerSquare",
  chevron: "animationMarkerChevron",
} as const;

export const LinearElementAnimationControls = ({
  elements,
  onChange,
  idPrefix = "animation",
  typeLabel = t("labels.animationType"),
}: {
  elements: readonly AnimatedPathElement[];
  onChange: (data: ChangeLinearAnimationData) => void;
  idPrefix?: string;
  typeLabel?: string;
}) => {
  const app = useApp();
  const setAppState = useExcalidrawSetAppState();
  const appState = useUIAppState();
  if (!elements.length) {
    return null;
  }
  const animated = elements.filter((element) => element.animation);
  const type = commonValue(
    elements.map((element) => element.animation?.type ?? "none"),
  );
  const speed = animated.length
    ? commonValue(animated.map((element) => element.animation!.speed))
    : 3;
  const direction = animated.length
    ? commonValue(animated.map((element) => element.animation!.direction))
    : "forward";
  const enabled = animated.length > 0;
  const movingMarkers = animated.filter(
    (element) => element.animation?.type === "arrows",
  );
  const marker = commonValue(
    movingMarkers.map((element) => element.animation!.marker ?? "triangle"),
  );
  const color = commonValue(
    animated.map(
      (element) =>
        element.animation!.color ??
        (element.animation!.type === "dashes"
          ? "#3b82f6"
          : element.strokeColor),
    ),
  );
  const amount = commonValue(
    animated.map((element) => element.animation!.amount),
  );
  const size = commonValue(
    animated.map((element) => element.animation!.size ?? 1),
  );
  const changeType = (value: string) => {
    if (value === "none") {
      onChange({ animation: null });
    } else if (
      value === "dots" ||
      value === "pulse" ||
      value === "dashes" ||
      value === "arrows"
    ) {
      onChange({ patch: { type: value } });
    }
  };
  return (
    <div className="linear-element-animation-controls">
      <DiagramOptionPicker
        singleRow
        label={typeLabel}
        name={`${app.id}-${idPrefix}-type`}
        testId={`${idPrefix}-type`}
        value={type}
        options={(
          [
            ["none", "animationNone"],
            ["dots", "animationDots"],
            ["pulse", "animationPulse"],
            ["dashes", "animationDashes"],
            ["arrows", "animationArrows"],
          ] as const
        ).map(([value, label]) => ({
          value,
          label: t(`labels.${label}`),
          icon: <AnimationIcon kind={value} />,
        }))}
        onChange={changeType}
      />
      {!!movingMarkers.length && (
        <DiagramOptionPicker
          singleRow
          label={t("labels.animationMarker")}
          name={`${app.id}-${idPrefix}-marker`}
          testId={`${idPrefix}-marker`}
          value={marker}
          options={animationMarkers.map((value) => ({
            value,
            label: t(`labels.${markerLabels[value]}`),
            icon: <AnimationIcon kind={value} />,
          }))}
          onChange={(value) =>
            onChange({
              patch: { marker: value as LinearElementAnimation["marker"] },
            })
          }
        />
      )}
      <label>
        {t("labels.animationSpeed")}
        <span className="linear-element-animation-controls__speed">
          <input
            aria-label={t("labels.animationSpeed")}
            aria-valuetext={
              speed === "mixed" ? t("labels.animationMixed") : `${speed}×`
            }
            data-testid={`${idPrefix}-speed`}
            type="range"
            min="1"
            max="5"
            step="1"
            disabled={!enabled}
            value={
              speed === "mixed" ? animated[0]?.animation?.speed ?? 3 : speed
            }
            onChange={(event) =>
              onChange({ patch: { speed: Number(event.currentTarget.value) } })
            }
          />
          <output>
            {speed === "mixed" ? t("labels.animationMixed") : `${speed}×`}
          </output>
        </span>
      </label>
      {enabled && (
        <div
          className="linear-element-animation-controls__color"
          data-testid={`${idPrefix}-color`}
        >
          <span>{t("labels.animationColor")}</span>
          <ColorPicker
            type="animationColor"
            label={t("labels.animationColor")}
            color={color === "mixed" ? null : color ?? null}
            onChange={(color) => onChange({ patch: { color } })}
            elements={app.scene.getNonDeletedElements()}
            appState={appState}
            updateData={setAppState}
          />
        </div>
      )}
      <AnimationParameterSlider
        parameter="amount"
        value={amount}
        disabled={!enabled}
        testId={`${idPrefix}-amount`}
        id={`${app.id}-${idPrefix}-amount`}
        onChange={(amount) => onChange({ patch: { amount } })}
      />
      <AnimationParameterSlider
        parameter="size"
        value={size}
        disabled={!enabled}
        testId={`${idPrefix}-size`}
        id={`${app.id}-${idPrefix}-size`}
        onChange={(size) => onChange({ patch: { size } })}
      />
      <DiagramOptionPicker
        singleRow
        label={t("labels.animationDirection")}
        name={`${app.id}-${idPrefix}-direction`}
        testId={`${idPrefix}-direction`}
        disabled={!enabled}
        value={direction}
        options={(
          [
            ["forward", "animationForward"],
            ["reverse", "animationReverse"],
          ] as const
        ).map(([value, label]) => ({
          value,
          label: t(`labels.${label}`),
          icon: <AnimationIcon kind={value} />,
        }))}
        onChange={(value) =>
          onChange({
            patch: { direction: value as LinearElementAnimation["direction"] },
          })
        }
      />
    </div>
  );
};
