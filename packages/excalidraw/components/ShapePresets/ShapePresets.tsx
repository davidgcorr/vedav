import { useEffect, useRef, useState } from "react";
import { Popover } from "radix-ui";

import {
  actionInsertCode,
  actionInsertTerminal,
} from "../../actions/actionCode";
import { actionInsertArray } from "../../actions/actionArray";
import { actionInsertMatrix } from "../../actions/actionMatrix";
import { actionInsertLatex } from "../../actions/actionKnowledge";
import { arrayIcon, codeIcon, latexIcon, matrixIcon } from "../icons";

import { t } from "../../i18n";
import { useExcalidrawActionManager } from "../App";

import {
  furnitureKinds,
  FurnitureIcon,
  insertFurniture,
  isFurnitureKind,
} from "./furniture";

import { DistributionPresets } from "./DistributionPresets";

import { insertFlowchart } from "./flowchart";

import { defaultPresetSettings, insertShapePreset } from "./data";

import "./ShapePresets.scss";

import type { PresetKind } from "./data";
import type { FurnitureKind } from "./furniture";
import type { AppClassProperties } from "../../types";

const icon = (path: React.ReactNode) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {path}
  </svg>
);
const icons = {
  axes: icon(
    <path d="M4 20h17m-3-3 3 3-3 3M5 21V3m-3 3 3-3 3 3M10 18v4m5-4v4M3 10h4M3 15h4" />,
  ),
  function: icon(
    <>
      <path d="M3 19h18M5 21V3M7 16c3 0 2-9 5-9s2 9 5 9 2-9 4-9" />
    </>,
  ),
  wall: icon(<path d="M3 6h18v12H3zM3 12h18M9 6v6m6 0v6" />),
  door: icon(<path d="M4 21V4h3v17m13 0V4h-3M7 4a13 13 0 0 1 13 13H7" />),
  window: icon(<path d="M3 5h18v14H3zM3 10h18M3 14h18M12 5v14" />),
};
const flowIcon = icon(
  <path d="M4 3h7v5H4zM13 16h7v5h-7zM7 8v10h6m-3-3 3 3-3 3M17 3v9m-3-3 3 3 3-3" />,
);
const architectureIcon = icon(
  <path d="m3 11 9-8 9 8M5 10v11h14V10M10 21v-7h4v7" />,
);

export const ShapePresets = ({
  app,
  category,
}: {
  app: AppClassProperties;
  category: "maths" | "architecture" | "flows" | "code";
}) => {
  const code = category === "code";
  const maths = category === "maths";
  const flows = category === "flows";
  const actionManager = useExcalidrawActionManager();
  const [open, setOpen] = useState(false);
  const inserted = useRef(false);
  useEffect(() => app.onPointerDownEmitter.on(() => setOpen(false)), [app]);
  const options: (Exclude<PresetKind, "distribution"> | FurnitureKind)[] = maths
    ? ["axes", "function"]
    : flows || code
    ? []
    : ["wall", "door", "window", ...furnitureKinds];
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        className={`ToolIcon ToolIcon_type_button ToolIcon_size_medium shape-presets-trigger${
          open ? " ToolIcon--checked" : ""
        }`}
        aria-label={t(`shapePresets.${category}`)}
        title={t(`shapePresets.${category}`)}
        data-testid={`toolbar-${category}`}
        disabled={
          !app.isInteractionEnabled() ||
          app.state.viewModeEnabled ||
          app.props.activeTool != null
        }
      >
        <div className="ToolIcon__icon">
          {code
            ? codeIcon
            : maths
            ? icons.function
            : flows
            ? flowIcon
            : architectureIcon}
          <span className="shape-presets__chevron" aria-hidden="true" />
        </div>
      </Popover.Trigger>
      <Popover.Content
        className={`shape-presets shape-presets--picker shape-presets--${category}`}
        sideOffset={12}
        collisionPadding={12}
        onCloseAutoFocus={(event) => {
          if (inserted.current) {
            event.preventDefault();
            inserted.current = false;
          }
        }}
        aria-label={t(`shapePresets.${category}`)}
      >
        <h3>{t(`shapePresets.${category}`)}</h3>
        <div className="shape-presets__elements">
          {code && (
            <>
              <button
                type="button"
                aria-label={t("code.block")}
                onClick={() => {
                  inserted.current = true;
                  void actionManager.executeAction(actionInsertCode);
                  setOpen(false);
                }}
              >
                {codeIcon}
                <span>{t("code.block")}</span>
              </button>
              <button
                type="button"
                aria-label={t("code.terminal")}
                onClick={() => {
                  inserted.current = true;
                  void actionManager.executeAction(actionInsertTerminal);
                  setOpen(false);
                }}
              >
                {icon(<path d="m4 6 6 6-6 6m9 0h7" />)}
                <span>{t("code.terminal")}</span>
              </button>
            </>
          )}
          {flows && (
            <button
              type="button"
              title={t("shapePresets.flowchart")}
              aria-label={t("shapePresets.flowchart")}
              onClick={() => {
                inserted.current = true;
                insertFlowchart(app);
                setOpen(false);
              }}
            >
              {flowIcon}
              <span>{t("shapePresets.flowchart")}</span>
            </button>
          )}
          {options.map((kind) => (
            <button
              key={kind}
              type="button"
              title={t(`shapePresets.${kind}`)}
              aria-label={t(`shapePresets.${kind}`)}
              onClick={() => {
                inserted.current = true;
                if (isFurnitureKind(kind)) {
                  insertFurniture(app, kind);
                } else if (kind === "wall") {
                  app.setActiveTool({ type: "custom", customType: "wall" });
                  app.setAppState({
                    selectedElementIds: {},
                    selectedGroupIds: {},
                    currentItemBackgroundColor:
                      app.state.currentItemBackgroundColor === "transparent"
                        ? "#ced4da"
                        : app.state.currentItemBackgroundColor,
                  });
                } else {
                  insertShapePreset(app, {
                    ...defaultPresetSettings,
                    kind,
                    roughness: app.state.currentItemRoughness,
                    ...(maths ? {} : { width: 160, height: 20 }),
                  });
                }
                setOpen(false);
              }}
            >
              {isFurnitureKind(kind) ? (
                <FurnitureIcon kind={kind} />
              ) : (
                icons[kind]
              )}
              <span>{t(`shapePresets.${kind}`)}</span>
            </button>
          ))}
          {maths &&
            (
              [
                {
                  action: actionInsertArray,
                  icon: arrayIcon,
                  label: "vector",
                  ariaLabel: "labels.insertArray",
                  testId: "toolbar-array",
                },
                {
                  action: actionInsertMatrix,
                  icon: matrixIcon,
                  label: "matrix",
                  ariaLabel: "labels.insertMatrix",
                  testId: "toolbar-matrix",
                },
                {
                  action: actionInsertLatex,
                  icon: latexIcon,
                  label: "latex",
                  ariaLabel: "labels.insertLatex",
                  testId: "toolbar-latex",
                },
              ] as const
            ).map(({ action, icon, label, ariaLabel, testId }) => (
              <button
                key={label}
                type="button"
                title={t(ariaLabel)}
                aria-label={t(ariaLabel)}
                data-testid={testId}
                onClick={() => {
                  inserted.current = true;
                  void actionManager.executeAction(action);
                  setOpen(false);
                }}
              >
                {icon}
                <span>{t(`shapePresets.${label}`)}</span>
              </button>
            ))}
        </div>
        {maths && (
          <DistributionPresets
            app={app}
            onInsert={() => {
              inserted.current = true;
              setOpen(false);
            }}
          />
        )}
        {flows && (
          <div
            className="shape-presets__existing"
            onClick={() => {
              inserted.current = true;
              setOpen(false);
            }}
          >
            {app.props.onOpenDataChart &&
              actionManager.renderAction("insertDataChart")}
            {actionManager.renderAction("insertMindMap")}
            {actionManager.renderAction("insertLoop")}
          </div>
        )}
      </Popover.Content>
    </Popover.Root>
  );
};
