import { useEffect, useId, useState } from "react";

import {
  useApp,
  useExcalidrawAppState,
  useExcalidrawSetAppState,
} from "../App";
import { t } from "../../i18n";
import { DiagramOptionPicker } from "../DiagramOptionPicker";
import {
  EllipseIcon,
  RectangleIcon,
  selectAllIcon,
  UngroupIcon,
} from "../icons";

import { saveLoop, ungroupLoop } from "./data";

import "./LoopProperties.scss";

import type { LoopSettings } from "./data";

const CountIcon = ({
  count,
  shape,
}: {
  count: number;
  shape: LoopSettings["shape"];
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="8" opacity="0.25" />
    {Array.from({ length: count }, (_, index) => {
      const angle = (index / count) * Math.PI * 2 - Math.PI / 2;
      const x = 12 + Math.cos(angle) * 8;
      const y = 12 + Math.sin(angle) * 8;
      const size = count >= 10 ? 2 : 3;
      return shape === "ellipse" ? (
        <circle
          key={index}
          cx={x}
          cy={y}
          r={size / 2}
          fill="currentColor"
          stroke="none"
        />
      ) : (
        <rect
          key={index}
          x={x - size / 2}
          y={y - size / 2}
          width={size}
          height={size}
          rx="0.5"
          fill="currentColor"
          stroke="none"
        />
      );
    })}
  </svg>
);

const DirectionIcon = ({ clockwise }: { clockwise: boolean }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <g transform={clockwise ? undefined : "translate(24 0) scale(-1 1)"}>
      <path d="M19 10a7.5 7.5 0 1 0-1.6 7.5M19 5v5h-5" />
    </g>
  </svg>
);

export const LoopProperties = ({
  settings,
  groupId,
}: {
  settings: LoopSettings;
  groupId: string;
}) => {
  const app = useApp();
  const state = useExcalidrawAppState();
  const setAppState = useExcalidrawSetAppState();
  const id = useId();
  const [count, setCount] = useState(String(settings.count));
  useEffect(() => setCount(String(settings.count)), [settings.count]);
  const update = (patch: Partial<LoopSettings>) => {
    try {
      saveLoop(app, { ...settings, ...patch }, groupId);
    } catch (error) {
      setAppState({ errorMessage: (error as Error).message });
    }
  };
  const commitCount = () => {
    const value = Number(count);
    if (!Number.isInteger(value) || value < 2 || value > 40) {
      setCount(String(settings.count));
    } else if (value !== settings.count) {
      update({ count: value });
    }
  };
  const slider = (
    key: "radius" | "nodeWidth" | "nodeHeight" | "startAngle",
    label: string,
    min: number,
    max: number,
    step: number,
  ) => (
    <label className="loop-properties__slider">
      {label}
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={settings[key]}
        onChange={(event) =>
          update({ [key]: Number(event.currentTarget.value) })
        }
      />
    </label>
  );
  return (
    <fieldset
      className="loop-properties"
      aria-label={t("labels.loop")}
      data-testid="loop-properties"
    >
      <DiagramOptionPicker
        label={t("labels.loopShape")}
        name={`${id}-shape`}
        value={settings.shape}
        testId="loop-shape"
        options={[
          {
            value: "rectangle",
            label: t("labels.loopRectangle"),
            icon: RectangleIcon,
          },
          {
            value: "ellipse",
            label: t("labels.loopEllipse"),
            icon: EllipseIcon,
          },
        ]}
        onChange={(shape) => update({ shape })}
      />
      <fieldset className="loop-properties__counter">
        <legend>{t("labels.loopCount")}</legend>
        <div className="loop-properties__count-row">
          {[3, 4, 6, 8, 12].map((value) => (
            <button
              type="button"
              className="loop-properties__icon-button"
              key={value}
              aria-label={t("labels.loopCountPreset", { count: value })}
              title={t("labels.loopCountPreset", { count: value })}
              aria-pressed={settings.count === value}
              onClick={() => update({ count: value })}
            >
              <CountIcon count={value} shape={settings.shape} />
            </button>
          ))}
          <input
            aria-label={t("labels.loopCount")}
            type="number"
            min={2}
            max={40}
            step={1}
            value={count}
            onChange={(event) => setCount(event.currentTarget.value)}
            onBlur={commitCount}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === "Enter") {
                event.preventDefault();
                event.currentTarget.blur();
              } else if (event.key === "Escape") {
                setCount(String(settings.count));
              }
            }}
          />
        </div>
        <input
          type="range"
          aria-label={t("labels.loopCount")}
          min={2}
          max={40}
          value={settings.count}
          onChange={(event) =>
            update({ count: Number(event.currentTarget.value) })
          }
        />
      </fieldset>
      <div className="loop-properties__logic">
        <DiagramOptionPicker
          label={t("labels.loopDirection")}
          name={`${id}-direction`}
          value={settings.clockwise ? "clockwise" : "counterclockwise"}
          options={[
            {
              value: "clockwise",
              label: t("labels.loopClockwise"),
              icon: <DirectionIcon clockwise />,
            },
            {
              value: "counterclockwise",
              label: t("labels.loopCounterclockwise"),
              icon: <DirectionIcon clockwise={false} />,
            },
          ]}
          onChange={(direction) =>
            update({ clockwise: direction === "clockwise" })
          }
        />
        <fieldset className="loop-properties__selection">
          <legend>{t("labels.loopSelection")}</legend>
          <div>
            <button
              type="button"
              className="loop-properties__icon-button"
              aria-label={t("labels.loopSelectAll")}
              title={t("labels.loopSelectAll")}
              aria-pressed={!!state.selectedGroupIds[groupId]}
              onClick={() => {
                const group = app.scene
                  .getNonDeletedElements()
                  .filter((element) => element.groupIds.includes(groupId));
                setAppState({
                  editingGroupId: null,
                  selectedElementIds: Object.fromEntries(
                    group.map((element) => [element.id, true]),
                  ),
                  selectedGroupIds: { [groupId]: true },
                  selectedLinearElement: null,
                });
              }}
            >
              {selectAllIcon}
            </button>
            <button
              type="button"
              className="loop-properties__icon-button"
              aria-label={t("labels.loopUngroup")}
              title={t("labels.loopUngroup")}
              onClick={() => ungroupLoop(app, groupId)}
            >
              <UngroupIcon theme={state.theme} />
            </button>
          </div>
        </fieldset>
      </div>
      {slider("radius", t("labels.loopSpacing"), 80, 600, 10)}
      <div className="loop-properties__sizes">
        {slider("nodeWidth", t("labels.loopWidth"), 60, 400, 10)}
        {slider("nodeHeight", t("labels.loopHeight"), 40, 240, 8)}
      </div>
      {slider("startAngle", t("labels.loopRotation"), -180, 180, 15)}
    </fieldset>
  );
};
