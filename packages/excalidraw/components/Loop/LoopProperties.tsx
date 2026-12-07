import { useEffect, useState } from "react";

import { useApp, useExcalidrawSetAppState } from "../App";
import { t } from "../../i18n";

import { saveLoop, ungroupLoop } from "./data";

import "./LoopProperties.scss";

import type { LoopSettings } from "./data";

export const LoopProperties = ({
  settings,
  groupId,
}: {
  settings: LoopSettings;
  groupId: string;
}) => {
  const app = useApp();
  const setAppState = useExcalidrawSetAppState();
  const [count, setCount] = useState(String(settings.count));
  useEffect(() => setCount(String(settings.count)), [settings.count]);
  const update = (patch: Partial<LoopSettings>) => {
    try {
      saveLoop(app, { ...settings, ...patch }, groupId);
    } catch (error) {
      setAppState({ errorMessage: (error as Error).message });
    }
  };
  return (
    <fieldset className="loop-properties" data-testid="loop-properties">
      <legend>{t("labels.loop")}</legend>
      <button type="button" onClick={() => ungroupLoop(app, groupId)}>
        {t("labels.loopUngroup")}
      </button>
      <button
        type="button"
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
        {t("labels.loopSelectAll")}
      </button>
      <label htmlFor="loop-count">{t("labels.loopCount")}</label>
      <div className="loop-properties__count">
        <button
          type="button"
          aria-label={t("labels.loopRemove")}
          disabled={settings.count <= 2}
          onClick={() => update({ count: settings.count - 1 })}
        >
          −
        </button>
        <input
          id="loop-count"
          type="number"
          min={2}
          max={40}
          step={1}
          value={count}
          onChange={(event) => setCount(event.currentTarget.value)}
          onBlur={() => {
            if (Number(count) !== settings.count) {
              update({ count: Number(count) });
            }
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.currentTarget.blur();
            }
          }}
        />
        <button
          type="button"
          aria-label={t("labels.loopAdd")}
          disabled={settings.count >= 40}
          onClick={() => update({ count: settings.count + 1 })}
        >
          +
        </button>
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
      <div className="loop-properties__presets">
        {[3, 4, 6, 8, 12].map((value) => (
          <button
            type="button"
            key={value}
            aria-pressed={settings.count === value}
            onClick={() => update({ count: value })}
          >
            {value}
          </button>
        ))}
      </div>
      <label>
        {t("labels.loopSpacing")}
        <input
          type="range"
          min={80}
          max={600}
          step={10}
          value={settings.radius}
          onChange={(event) =>
            update({ radius: Number(event.currentTarget.value) })
          }
        />
      </label>
      <label>
        {t("labels.loopWidth")}
        <input
          type="range"
          min={60}
          max={400}
          step={10}
          value={settings.nodeWidth}
          onChange={(event) =>
            update({ nodeWidth: Number(event.currentTarget.value) })
          }
        />
      </label>
      <label>
        {t("labels.loopHeight")}
        <input
          type="range"
          min={40}
          max={240}
          step={8}
          value={settings.nodeHeight}
          onChange={(event) =>
            update({ nodeHeight: Number(event.currentTarget.value) })
          }
        />
      </label>
      <label>
        {t("labels.loopRotation")}
        <input
          type="range"
          min={-180}
          max={180}
          step={15}
          value={settings.startAngle}
          onChange={(event) =>
            update({ startAngle: Number(event.currentTarget.value) })
          }
        />
      </label>
      <label>
        {t("labels.loopShape")}
        <select
          value={settings.shape}
          onChange={(event) =>
            update({
              shape: event.currentTarget.value as LoopSettings["shape"],
            })
          }
        >
          <option value="rectangle">{t("labels.loopRectangle")}</option>
          <option value="ellipse">{t("labels.loopEllipse")}</option>
        </select>
      </label>
      <label>
        <input
          type="checkbox"
          checked={settings.clockwise}
          onChange={(event) =>
            update({ clockwise: event.currentTarget.checked })
          }
        />
        {t("labels.loopClockwise")}
      </label>
      <p>{t("labels.loopHint")}</p>
    </fieldset>
  );
};
