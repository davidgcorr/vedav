import { useEffect, useId, useState } from "react";

import { FONT_FAMILY, getFontFamilyString } from "@excalidraw/common";

import { useUIAppState } from "../../context/ui-appState";
import { ColorPicker } from "../ColorPicker/ColorPicker";
import { registerDiagramEditor } from "../diagramEditor";
import { DiagramHelp } from "../DiagramHelp";
import { DiagramOptionPicker } from "../DiagramOptionPicker";
import { useLiveEditor } from "../../hooks/useLiveEditor";
import { t } from "../../i18n";
import { useApp, useExcalidrawSetAppState } from "../App";
import { Dialog } from "../Dialog";
import {
  latexIcon,
  FreedrawIcon,
  StrokeWidthBaseIcon,
  StrokeWidthBoldIcon,
  StrokeWidthExtraBoldIcon,
  matrixCellsIcon,
  matrixBracketsIcon,
  matrixSummarizedIcon,
  matrixDimensionsIcon,
} from "../icons";

import { saveMatrix } from "./data";

import "./MatrixProperties.scss";

import type { MatrixSettings } from "./data";

const matrixDraft = (settings: MatrixSettings) => ({
  rows: String(settings.rows),
  columns: String(settings.columns),
  format: settings.format,
  cellFill: settings.cellFill ?? "0",
  entrySymbol: settings.entrySymbol ?? "a",
  matrixName: settings.matrixName ?? "A",
  color: settings.color ?? "#1e1e1e",
  strokeWidth: String(settings.strokeWidth ?? 2),
  backgroundColor: settings.backgroundColor ?? "transparent",
  notationStyle: settings.notationStyle ?? "normal",
  handFont: settings.handFont ?? "Patrick Hand",
  variation: settings.variation ?? 1,
});

export const MatrixProperties = ({
  settings,
  groupId,
  onSaved,
}: {
  settings: MatrixSettings;
  groupId?: string;
  onSaved?: () => void;
}) => {
  const app = useApp();
  const uiState = useUIAppState();
  const setAppState = useExcalidrawSetAppState();
  const nameInputId = useId();
  const {
    draft,
    setDraft,
    error: liveError,
    pending,
    flush,
  } = useLiveEditor({
    value: matrixDraft(settings),
    keyOf: (value) =>
      JSON.stringify({
        ...value,
        rows: Number(value.rows),
        columns: Number(value.columns),
        strokeWidth: Number(value.strokeWidth),
      }),
    save: async (value, shouldCommit) => {
      await persist(value, shouldCommit);
      if (shouldCommit()) {
        setError("");
      }
    },
    ownerWindow: app.ownerWindow,
    enabled: !!groupId,
  });
  useEffect(
    () => (groupId ? registerDiagramEditor(app, groupId, flush) : undefined),
    [app, groupId, flush],
  );
  const { rows, columns, format, cellFill, entrySymbol, matrixName } = draft;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const persist = async (
    value: ReturnType<typeof matrixDraft>,
    shouldCommit?: () => boolean,
  ) => {
    const {
      rows,
      columns,
      format,
      cellFill,
      entrySymbol,
      matrixName,
      color,
      strokeWidth,
      backgroundColor,
    } = value;
    await saveMatrix(
      app,
      {
        rows: Number(rows),
        columns: Number(columns),
        format,
        ...(Number(strokeWidth) !== (settings.strokeWidth ?? 2)
          ? { strokeWidth: Number(strokeWidth) }
          : {}),
        ...(!groupId || color !== (settings.color ?? "#1e1e1e")
          ? { color }
          : {}),
        ...(!groupId ||
        backgroundColor !== (settings.backgroundColor ?? "transparent")
          ? { backgroundColor }
          : {}),
        ...(settings.cellFill !== undefined || cellFill !== "0"
          ? { cellFill }
          : {}),
        ...(settings.entrySymbol !== undefined || entrySymbol !== "a"
          ? { entrySymbol }
          : {}),
        ...(settings.matrixName !== undefined || matrixName !== "A"
          ? { matrixName }
          : {}),
        ...(settings.notationStyle !== undefined ||
        value.notationStyle !== "normal"
          ? { notationStyle: value.notationStyle }
          : {}),
        ...(settings.handFont !== undefined ||
        value.notationStyle === "handdrawn"
          ? { handFont: value.handFont }
          : {}),
        ...(settings.variation !== undefined ||
        value.notationStyle === "handdrawn"
          ? { variation: value.variation }
          : {}),
      },
      groupId,
      { shouldCommit, preserveSelection: !!shouldCommit },
    );
  };
  const save = async () => {
    if (busy) {
      return;
    }
    setBusy(true);
    try {
      await persist(draft);
      setError("");
      onSaved?.();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className="matrix-properties"
      data-testid="matrix-properties"
      aria-busy={pending || busy}
      onSubmit={(event) => {
        event.preventDefault();
        if (!groupId) {
          void save();
        }
      }}
    >
      <fieldset disabled={!groupId && busy}>
        <legend>
          <span className="diagram-panel-label">
            {t("labels.matrixProperties")}
            <DiagramHelp
              label={t("labels.matrixHelp")}
              text={t("labels.matrixHint")}
            />
          </span>
        </legend>
        {format === "cells" && (
          <>
            <label>
              {t("labels.matrixCellFill")}
              <input
                type="text"
                maxLength={100}
                value={cellFill}
                onChange={(event) =>
                  setDraft({ ...draft, cellFill: event.currentTarget.value })
                }
              />
            </label>
          </>
        )}
        {(format === "brackets" || format === "summarized") && (
          <label>
            {t("labels.matrixEntrySymbol")}
            <input
              type="text"
              required
              value={entrySymbol}
              onChange={(event) =>
                setDraft({ ...draft, entrySymbol: event.currentTarget.value })
              }
            />
          </label>
        )}
        {format === "dimensions" && (
          <>
            <div className="diagram-panel-label">
              <label htmlFor={nameInputId}>{t("labels.matrixName")}</label>
              <DiagramHelp
                label={t("labels.matrixNameHelp")}
                text={t("labels.matrixNameHint")}
              />
            </div>
            <input
              id={nameInputId}
              className="matrix-properties__name"
              aria-label={t("labels.matrixName")}
              type="text"
              required
              value={matrixName}
              placeholder="AB, T_q, T^*, T_q^2"
              onBlur={() => {
                if (groupId) {
                  void flush();
                }
              }}
              onKeyDown={(event) => {
                if (groupId && event.key === "Enter") {
                  event.preventDefault();
                  event.currentTarget.blur();
                }
              }}
              onChange={(event) =>
                setDraft({ ...draft, matrixName: event.currentTarget.value })
              }
              spellCheck={false}
            />
          </>
        )}
        <div
          className="matrix-properties__dimensions"
          role="group"
          aria-label={t("labels.matrixSize")}
        >
          <label>
            {t("labels.matrixRows")}
            <input
              type="number"
              min="1"
              max="10000"
              step="1"
              required
              value={rows}
              onChange={(event) =>
                setDraft({ ...draft, rows: event.currentTarget.value })
              }
            />
          </label>
          <span className="matrix-properties__times" aria-hidden="true">
            ×
          </span>
          <label>
            {t("labels.matrixColumns")}
            <input
              type="number"
              min="1"
              max="10000"
              step="1"
              required
              value={columns}
              onChange={(event) =>
                setDraft({ ...draft, columns: event.currentTarget.value })
              }
            />
          </label>
        </div>
        <DiagramOptionPicker
          label={t("labels.matrixFormat")}
          name="matrix-format"
          value={format}
          options={[
            {
              value: "cells",
              label: t("labels.matrixCells"),
              icon: matrixCellsIcon,
            },
            {
              value: "brackets",
              label: t("labels.matrixBrackets"),
              icon: matrixBracketsIcon,
            },
            {
              value: "summarized",
              label: t("labels.matrixSummarized"),
              icon: matrixSummarizedIcon,
            },
            {
              value: "dimensions",
              label: t("labels.matrixDimensions"),
              icon: matrixDimensionsIcon,
            },
          ]}
          onChange={(format) => setDraft({ ...draft, format })}
        />
        {format !== "cells" && (
          <>
            <DiagramOptionPicker
              label={t("labels.matrixNotationStyle")}
              name="matrix-notation-style"
              value={draft.notationStyle}
              options={[
                {
                  value: "normal",
                  label: "LaTeX",
                  icon: latexIcon,
                },
                {
                  value: "handdrawn",
                  label: t("labels.latexHanddrawn"),
                  icon: FreedrawIcon,
                },
              ]}
              onChange={(notationStyle) =>
                setDraft({ ...draft, notationStyle })
              }
            />
            {draft.notationStyle === "handdrawn" && (
              <>
                <DiagramOptionPicker
                  label={t("labels.latexHandFont")}
                  name="matrix-hand-font"
                  value={draft.handFont}
                  options={(["Patrick Hand", "Caveat"] as const).map(
                    (font) => ({
                      value: font,
                      label: font,
                      icon: (
                        <span
                          className="matrix-properties__font-sample"
                          style={{
                            fontFamily: getFontFamilyString({
                              fontFamily: FONT_FAMILY[font],
                            }),
                          }}
                          aria-hidden="true"
                        >
                          {font === "Caveat" ? "Ca" : "Pa"}
                        </span>
                      ),
                    }),
                  )}
                  onChange={(handFont) => setDraft({ ...draft, handFont })}
                />
                <label>
                  {t("labels.latexVariation")}
                  <input
                    type="range"
                    min={0}
                    max={2}
                    step={0.1}
                    value={draft.variation}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        variation: Number(event.currentTarget.value),
                      })
                    }
                  />
                </label>
              </>
            )}
          </>
        )}
        {!groupId && (
          <div className="diagram-feature-colors">
            <div>
              <h3 className="control-label">{t("labels.stroke")}</h3>
              <ColorPicker
                type="matrixColor"
                label={t("labels.stroke")}
                color={draft.color}
                elements={app.scene.getNonDeletedElements()}
                appState={uiState}
                updateData={setAppState}
                excludedColors={["transparent"]}
                onChange={(color) => setDraft({ ...draft, color })}
              />
            </div>
            <div>
              <h3 className="control-label">{t("labels.background")}</h3>
              <ColorPicker
                type="matrixBackground"
                label={t("labels.background")}
                color={draft.backgroundColor}
                elements={app.scene.getNonDeletedElements()}
                appState={uiState}
                updateData={setAppState}
                onChange={(backgroundColor) =>
                  setDraft({ ...draft, backgroundColor })
                }
              />
            </div>
            <DiagramOptionPicker
              label={t("labels.strokeWidth")}
              name="matrix-insert-stroke-width"
              value={
                Number(draft.strokeWidth) <= 1
                  ? "1"
                  : Number(draft.strokeWidth) <= 2
                  ? "2"
                  : "4"
              }
              options={[
                {
                  value: "1",
                  label: t("labels.thin"),
                  icon: StrokeWidthBaseIcon,
                },
                {
                  value: "2",
                  label: t("labels.medium"),
                  icon: StrokeWidthBoldIcon,
                },
                {
                  value: "4",
                  label: t("labels.bold"),
                  icon: StrokeWidthExtraBoldIcon,
                },
              ]}
              onChange={(strokeWidth) => setDraft({ ...draft, strokeWidth })}
            />
          </div>
        )}
        {(error || liveError) && <span role="alert">{liveError || error}</span>}
        {!groupId && <button type="submit">{t("labels.insertMatrix")}</button>}
      </fieldset>
    </form>
  );
};

export const MatrixDialog = () => {
  const setAppState = useExcalidrawSetAppState();
  const close = () => setAppState({ openDialog: null, openPopup: null });
  return (
    <Dialog
      title={t("labels.insertMatrix")}
      size="small"
      onCloseRequest={close}
    >
      <MatrixProperties
        settings={{ rows: 3, columns: 3, format: "cells" }}
        onSaved={close}
      />
    </Dialog>
  );
};
