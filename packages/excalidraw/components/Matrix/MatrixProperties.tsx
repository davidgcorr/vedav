import { useState } from "react";
import tinycolor from "tinycolor2";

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

const MatrixColorInput = ({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) => (
  <div className="matrix-properties__color-control">
    <input
      type="color"
      aria-label={`${label} picker`}
      value={tinycolor(value).toHexString()}
      onChange={(event) => onChange(event.currentTarget.value)}
    />
    <input
      type="text"
      aria-label={label}
      value={value}
      onChange={(event) => onChange(event.currentTarget.value)}
      spellCheck={false}
    />
  </div>
);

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
  const [rows, setRows] = useState(String(settings.rows));
  const [columns, setColumns] = useState(String(settings.columns));
  const [format, setFormat] = useState(settings.format);
  const [cellFill, setCellFill] = useState(settings.cellFill ?? "0");
  const [entrySymbol, setEntrySymbol] = useState(settings.entrySymbol ?? "a");
  const [matrixName, setMatrixName] = useState(settings.matrixName ?? "A");
  const [color, setColor] = useState(settings.color ?? "#1e1e1e");
  const [strokeWidth, setStrokeWidth] = useState(
    String(settings.strokeWidth ?? 2),
  );
  const [backgroundColor, setBackgroundColor] = useState(
    settings.backgroundColor ?? "transparent",
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async (fillCells = false) => {
    if (busy) {
      return;
    }
    setBusy(true);
    try {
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
        },
        groupId,
        { fillCells },
      );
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
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <fieldset disabled={busy}>
        <legend>{t("labels.matrixProperties")}</legend>
        <label>
          {t("labels.matrixRows")}
          <input
            type="number"
            min="1"
            max="10000"
            step="1"
            required
            value={rows}
            onChange={(event) => setRows(event.currentTarget.value)}
          />
        </label>
        <label>
          {t("labels.matrixColumns")}
          <input
            type="number"
            min="1"
            max="10000"
            step="1"
            required
            value={columns}
            onChange={(event) => setColumns(event.currentTarget.value)}
          />
        </label>
        <fieldset className="matrix-properties__format-picker">
          <legend>{t("labels.matrixFormat")}</legend>
          <div
            className={`buttonList matrix-properties__formats${
              groupId ? " matrix-properties__formats--compact" : ""
            }`}
          >
            {(
              [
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
              ] as const
            ).map((option) => (
              <label
                key={option.value}
                title={option.label}
                className={format === option.value ? "active" : undefined}
              >
                <input
                  type="radio"
                  name="matrix-format"
                  aria-label={option.label}
                  checked={format === option.value}
                  onChange={() => setFormat(option.value)}
                />
                {option.icon}
                {!groupId && <span>{option.label}</span>}
              </label>
            ))}
          </div>
        </fieldset>
        {format === "cells" && (
          <>
            <label>
              {t("labels.matrixCellFill")}
              <input
                type="text"
                maxLength={100}
                value={cellFill}
                onChange={(event) => setCellFill(event.currentTarget.value)}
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
              onChange={(event) => setEntrySymbol(event.currentTarget.value)}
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
                placeholder="AB, T*, T_q"
                aria-describedby="matrix-name-hint"
                onChange={(event) => setMatrixName(event.currentTarget.value)}
                spellCheck={false}
              />
            </label>
            <span id="matrix-name-hint" className="matrix-properties__hint">
              {t("labels.matrixNameHint")}
            </span>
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
            onChange={(event) => setStrokeWidth(event.currentTarget.value)}
          />
        </label>
        <div>
          <span>{t("labels.matrixColor")}</span>
          <MatrixColorInput
            label={t("labels.matrixColor")}
            value={color}
            onChange={setColor}
          />
        </div>
        {format === "cells" && (
          <div>
            <span>{t("labels.matrixBackground")}</span>
            <MatrixColorInput
              label={t("labels.matrixBackground")}
              value={backgroundColor}
              onChange={setBackgroundColor}
            />
            <button
              type="button"
              onClick={() => setBackgroundColor("transparent")}
            >
              {t("labels.matrixTransparentBackground")}
            </button>
          </div>
        )}
        <p className="matrix-properties__hint">{t("labels.matrixHint")}</p>
        <output aria-live="polite">
          {rows || "?"} × {columns || "?"}
        </output>
        {error && <span role="alert">{error}</span>}
        <button type="submit">
          {t(groupId ? "labels.matrixApply" : "labels.insertMatrix")}
        </button>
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
