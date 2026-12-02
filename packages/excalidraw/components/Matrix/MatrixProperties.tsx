import { useState } from "react";

import { t } from "../../i18n";
import { useApp, useExcalidrawSetAppState } from "../App";
import { Dialog } from "../Dialog";

import { saveMatrix } from "./data";

import "./MatrixProperties.scss";

import type { MatrixSettings } from "./data";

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
          ...(settings.cellFill !== undefined || cellFill !== "0" || fillCells
            ? { cellFill }
            : {}),
          ...(settings.entrySymbol !== undefined || entrySymbol !== "a"
            ? { entrySymbol }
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
        <label>
          {t("labels.matrixFormat")}
          <select
            value={format}
            onChange={(event) =>
              setFormat(event.currentTarget.value as MatrixSettings["format"])
            }
          >
            <option value="cells">{t("labels.matrixCells")}</option>
            <option value="brackets">{t("labels.matrixBrackets")}</option>
            <option value="dimensions">{t("labels.matrixDimensions")}</option>
          </select>
        </label>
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
        {format === "brackets" && (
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
