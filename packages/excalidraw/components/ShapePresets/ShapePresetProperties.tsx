import { useEffect, useRef, useState } from "react";

import { useLiveEditor } from "../../hooks/useLiveEditor";
import { t } from "../../i18n";
import { useApp, useExcalidrawAppState, useExcalidrawElements } from "../App";
import { DiagramHelp } from "../DiagramHelp";
import { DiagramOptionPicker } from "../DiagramOptionPicker";
import { registerDiagramEditor } from "../diagramEditor";

import {
  defaultDistribution,
  distributionKinds,
  distributionParameters,
  getDistributionPlot,
} from "./distributions";

import { getPresetGroup, saveShapePreset } from "./data";

import type { PresetSettings } from "./data";
import type { ActionManager } from "../../actions/manager";

const PresetEditor = ({
  groupId,
  settings,
}: {
  groupId: string;
  settings: PresetSettings;
}) => {
  const app = useApp();
  const panel = useRef<HTMLElement>(null);
  const { draft, setDraft, error, pending, flush } = useLiveEditor({
    value: settings,
    keyOf: JSON.stringify,
    ownerWindow: app.ownerWindow,
    save: (value, isCurrent) => saveShapePreset(app, value, groupId, isCurrent),
  });
  useEffect(
    () => registerDiagramEditor(app, groupId, flush),
    [app, groupId, flush],
  );
  useEffect(() => {
    const commit = (event: PointerEvent) => {
      if (panel.current && !panel.current.contains(event.target as Node)) {
        void flush();
      }
    };
    app.ownerDocument.addEventListener("pointerdown", commit, true);
    return () =>
      app.ownerDocument.removeEventListener("pointerdown", commit, true);
  }, [app, flush]);
  const maths =
    draft.kind === "axes" ||
    draft.kind === "function" ||
    draft.kind === "distribution";
  const setDistribution = (
    distribution: NonNullable<PresetSettings["distribution"]>,
  ) => {
    try {
      const { xMin, xMax, yMin, yMax } = getDistributionPlot(distribution);
      setDraft({ ...draft, distribution, xMin, xMax, yMin, yMax });
    } catch {
      setDraft({ ...draft, distribution });
    }
  };
  const numberField = (
    key: "xMin" | "xMax" | "yMin" | "yMax" | "height",
    label: string,
  ) => (
    <label className="shape-presets__field">
      <span>{label}</span>
      <input
        type="number"
        step="any"
        aria-label={label}
        value={Number.isNaN(draft[key]) ? "" : draft[key]}
        onChange={(event) =>
          setDraft({
            ...draft,
            [key]: event.target.value === "" ? NaN : Number(event.target.value),
          })
        }
        onBlur={() => void flush()}
      />
    </label>
  );
  const check = (
    key: "axes" | "ticks" | "axisLabels" | "flip",
    label: string,
  ) => (
    <label className="shape-presets__check">
      <input
        type="checkbox"
        checked={draft[key] !== false}
        onChange={(event) =>
          setDraft({ ...draft, [key]: event.target.checked })
        }
      />
      {label}
    </label>
  );
  return (
    <section
      ref={panel}
      className="shape-preset-properties"
      data-testid="shape-preset-properties"
      aria-busy={pending}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Enter") {
          event.preventDefault();
          void flush();
        }
      }}
    >
      <h3 className="control-label">{t(`shapePresets.${draft.kind}`)}</h3>
      {draft.kind === "distribution" && draft.distribution && (
        <>
          <label className="shape-presets__field">
            <span>{t("mathGraphs.title")}</span>
            <select
              value={draft.distribution.kind}
              onChange={(event) => {
                const kind = distributionKinds.find(
                  (kind) => kind === event.target.value,
                );
                if (kind) {
                  setDistribution(defaultDistribution(kind));
                }
              }}
              onBlur={() => void flush()}
            >
              {distributionKinds.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`mathGraphs.${kind}`)}
                </option>
              ))}
            </select>
          </label>
          <div className="shape-presets__row">
            {distributionParameters[draft.distribution.kind].map(
              (field, index) => (
                <label key={field.key} className="shape-presets__field">
                  <span>{t(`mathGraphs.${field.key}`)}</span>
                  <input
                    type="number"
                    aria-label={t(`mathGraphs.${field.key}`)}
                    min={field.min}
                    max={field.max}
                    step={field.integer ? 1 : "any"}
                    value={
                      Number.isNaN(draft.distribution!.parameters[index])
                        ? ""
                        : draft.distribution!.parameters[index]
                    }
                    onChange={(event) => {
                      const distribution = draft.distribution!;
                      setDistribution({
                        ...distribution,
                        parameters: distribution.parameters.map((value, i) =>
                          i === index
                            ? event.target.value === ""
                              ? NaN
                              : Number(event.target.value)
                            : value,
                        ),
                      });
                    }}
                    onBlur={() => void flush()}
                  />
                </label>
              ),
            )}
          </div>
        </>
      )}
      {draft.kind === "function" && (
        <label className="shape-presets__field">
          <span>
            {t("shapePresets.expression")}{" "}
            <DiagramHelp
              label={t("shapePresets.expression")}
              text={t("shapePresets.expressionHelp")}
            />
          </span>
          <input
            aria-label={t("shapePresets.expression")}
            value={draft.expression}
            onChange={(event) =>
              setDraft({ ...draft, expression: event.target.value })
            }
            onBlur={() => void flush()}
          />
        </label>
      )}
      {maths ? (
        <>
          <div className="shape-presets__row">
            {numberField("xMin", t("shapePresets.xMin"))}
            {numberField("xMax", t("shapePresets.xMax"))}
          </div>
          <div className="shape-presets__row">
            {numberField("yMin", t("shapePresets.yMin"))}
            {numberField("yMax", t("shapePresets.yMax"))}
          </div>
          {(draft.kind === "function" || draft.kind === "distribution") &&
            check("axes", t("shapePresets.includeAxes"))}
          {check("ticks", t("shapePresets.ticks"))}
          {check("axisLabels", t("shapePresets.axisLabels"))}
        </>
      ) : (
        <>
          {numberField("height", t("shapePresets.thickness"))}
          {draft.kind !== "wall" && (
            <DiagramOptionPicker
              label={t("shapePresets.orientation")}
              name={`preset-${groupId}-orientation`}
              value={draft.vertical ? "vertical" : "horizontal"}
              options={[
                {
                  value: "horizontal",
                  label: t("shapePresets.horizontal"),
                  icon: <span>↔</span>,
                },
                {
                  value: "vertical",
                  label: t("shapePresets.vertical"),
                  icon: <span>↕</span>,
                },
              ]}
              onChange={(value) =>
                setDraft({ ...draft, vertical: value === "vertical" })
              }
            />
          )}
          {draft.kind === "door" && check("flip", t("shapePresets.flipSwing"))}
        </>
      )}
      {error && (
        <div role="alert" className="shape-presets__error">
          {error}
        </div>
      )}
    </section>
  );
};

export const ShapePresetProperties = () => {
  const app = useApp();
  const state = useExcalidrawAppState();
  useExcalidrawElements();
  const group = getPresetGroup(
    app.scene.getNonDeletedElements(),
    app.scene.getSelectedElements(state),
  );
  return group &&
    !state.viewModeEnabled &&
    !group.members.some((e) => e.locked) ? (
    <PresetEditor
      key={group.groupId}
      groupId={group.groupId}
      settings={group.data.settings}
    />
  ) : null;
};

export const WallToolProperties = ({
  renderAction,
}: {
  renderAction: ActionManager["renderAction"];
}) => {
  const app = useApp();
  const state = useExcalidrawAppState();
  const [thickness, setThickness] = useState(String(state.wallThickness));
  const save = () => {
    const number = Number(thickness);
    if (Number.isFinite(number) && number >= 1 && number <= 400) {
      app.setAppState({ wallThickness: number });
    } else {
      setThickness(String(state.wallThickness));
    }
  };
  return (
    <div
      className="selected-shape-actions shape-preset-properties"
      data-testid="wall-tool-properties"
    >
      <h3 className="control-label">
        {t("shapePresets.wall")}{" "}
        <DiagramHelp
          label={t("shapePresets.wall")}
          text={t("shapePresets.wallHelp")}
        />
      </h3>
      <label className="shape-presets__field">
        <span>{t("shapePresets.thickness")}</span>
        <input
          type="number"
          min={1}
          max={400}
          aria-label={t("shapePresets.thickness")}
          value={thickness}
          onChange={(event) => {
            setThickness(event.target.value);
            const value = Number(event.target.value);
            if (value >= 1 && value <= 400) {
              app.setAppState({ wallThickness: value });
            }
          }}
          onBlur={save}
          onKeyDown={(event) => event.stopPropagation()}
        />
      </label>
      {renderAction("changeStrokeColor")}
      {renderAction("changeBackgroundColor")}
      {renderAction("changeFillStyle")}
      {renderAction("changeSloppiness")}
      {renderAction("changeStrokeWidth")}
    </div>
  );
};
