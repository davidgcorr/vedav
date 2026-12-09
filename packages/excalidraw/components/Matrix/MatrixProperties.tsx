import { useState } from "react";

import { useUIAppState } from "../../context/ui-appState";
import { ColorPicker } from "../ColorPicker/ColorPicker";
import { DiagramOptionPicker } from "../DiagramOptionPicker";
import { useLiveEditor } from "../../hooks/useLiveEditor";
import { t } from "../../i18n";
import { useApp, useExcalidrawSetAppState } from "../App";
import { Dialog } from "../Dialog";
import {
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
  const appState = useUIAppState();
  const setAppState = useExcalidrawSetAppState();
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
      await persist(value, false, shouldCommit);
      if (shouldCommit()) {
        setError("");
      }
    },
    ownerWindow: app.ownerWindow,
    enabled: !!groupId,
  });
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
  } = draft;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const persist = async (
    value: ReturnType<typeof matrixDraft>,
    fillCells = false,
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
        ...(settings.cellFill !== undefined || cellFill !== "0" || fillCells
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
      { fillCells, shouldCommit, preserveSelection: !!shouldCommit },
    );
  };
  const save = async (fillCells = false) => {
    if (busy) {
      return;
    }
    setBusy(true);
    try {
      await persist(draft, fillCells);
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
        <legend>{t("labels.matrixProperties")}</legend>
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
          compact={!!groupId}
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
            {groupId && (
              <button type="button" onClick={() => void save(true)}>
                {t("labels.matrixFillAll")}
              </button>
            )}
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
            <label>
              {t("labels.matrixName")}
              <input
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
                aria-describedby="matrix-name-hint"
                onChange={(event) =>
                  setDraft({ ...draft, matrixName: event.currentTarget.value })
                }
                spellCheck={false}
              />
            </label>
            <span id="matrix-name-hint" className="matrix-properties__hint">
              {t("labels.matrixNameHint")}
            </span>
            <label>
              {t("labels.matrixNotationStyle")}
              <select
                value={draft.notationStyle}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    notationStyle: event.currentTarget.value as NonNullable<
                      MatrixSettings["notationStyle"]
                    >,
                  })
                }
              >
                <option value="normal">{t("labels.latexNormal")}</option>
                <option value="handdrawn">{t("labels.latexHanddrawn")}</option>
              </select>
            </label>
            {draft.notationStyle === "handdrawn" && (
              <>
                <label>
                  {t("labels.latexHandFont")}
                  <select
                    value={draft.handFont}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        handFont: event.currentTarget.value as NonNullable<
                          MatrixSettings["handFont"]
                        >,
                      })
                    }
                  >
                    <option value="Patrick Hand">Patrick Hand</option>
                    <option value="Caveat">Caveat</option>
                  </select>
                </label>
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
        <label>
          {t("labels.matrixStrokeWidth")}
          <input
            type="number"
            min="1"
            max="8"
            step="0.5"
            required
            value={strokeWidth}
            onChange={(event) =>
              setDraft({ ...draft, strokeWidth: event.currentTarget.value })
            }
          />
        </label>
        <div>
          <span>{t("labels.matrixColor")}</span>
          <ColorPicker
            type="matrixColor"
            elements={app.scene.getNonDeletedElements()}
            appState={appState}
            updateData={setAppState}
            excludedColors={["transparent"]}
            label={t("labels.matrixColor")}
            color={color}
            onChange={(color) => setDraft({ ...draft, color })}
          />
        </div>
        {format === "cells" && (
          <div>
            <span>{t("labels.matrixBackground")}</span>
            <ColorPicker
              type="matrixBackground"
              elements={app.scene.getNonDeletedElements()}
              appState={appState}
              updateData={setAppState}
              label={t("labels.matrixBackground")}
              color={backgroundColor}
              onChange={(backgroundColor) =>
                setDraft({ ...draft, backgroundColor })
              }
            />
            <button
              type="button"
              onClick={() =>
                setDraft({ ...draft, backgroundColor: "transparent" })
              }
            >
              {t("labels.matrixTransparentBackground")}
            </button>
          </div>
        )}
        <p className="matrix-properties__hint">{t("labels.matrixHint")}</p>
        <output aria-live="polite">
          {rows || "?"} × {columns || "?"}
        </output>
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
