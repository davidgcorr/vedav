import { useLiveEditor } from "../../hooks/useLiveEditor";
import { t } from "../../i18n";
import { useUIAppState } from "../../context/ui-appState";
import { ColorPicker } from "../ColorPicker/ColorPicker";
import { DiagramOptionPicker } from "../DiagramOptionPicker";
import {
  arrayCellsIcon,
  arrayParenthesesIcon,
  arrayCustomIcon,
  arrayVerticalIcon,
} from "../icons";
import { useApp, useExcalidrawSetAppState } from "../App";

import { parseArrayValues, saveArray } from "./data";

import "./ArrayProperties.scss";

import type { ArraySettings } from "./data";

export const ArrayProperties = ({
  groupId,
  settings,
}: {
  groupId: string;
  settings: ArraySettings;
}) => {
  const app = useApp();
  const appState = useUIAppState();
  const setAppState = useExcalidrawSetAppState();
  const elements = app.scene.getNonDeletedElements();
  const ink = settings.color ?? "#1e1e1e";
  const fill = settings.backgroundColor ?? "transparent";
  const { draft, setDraft, error, pending } = useLiveEditor({
    value: {
      source: JSON.stringify(settings.values),
      vertical: settings.vertical,
      indices: settings.indices,
      color: ink,
      backgroundColor: fill,
      style: settings.style ?? "cells",
      openingDelimiter: settings.openingDelimiter ?? "|",
      closingDelimiter: settings.closingDelimiter ?? "|",
      separator: settings.separator ?? ",",
    },
    keyOf: ({ source, ...rest }) =>
      JSON.stringify({ values: parseArrayValues(source), ...rest }),
    save: ({
      source,
      vertical,
      indices,
      style,
      openingDelimiter,
      closingDelimiter,
      separator,
      color,
      backgroundColor,
    }) => {
      saveArray(
        app,
        {
          values: parseArrayValues(source),
          vertical,
          indices,
          ...(color !== ink ? { color } : {}),
          ...(backgroundColor !== fill ? { backgroundColor } : {}),
          ...(style !== "cells" || settings.style !== undefined
            ? { style }
            : {}),
          ...(style === "custom" || settings.openingDelimiter !== undefined
            ? { openingDelimiter, closingDelimiter }
            : {}),
          ...(style !== "cells" || settings.separator !== undefined
            ? { separator }
            : {}),
        },
        groupId,
      );
    },
    ownerWindow: app.ownerWindow,
  });
  const { source, vertical, indices } = draft;
  return (
    <fieldset
      className="array-properties"
      data-testid="array-properties"
      aria-busy={pending}
    >
      <legend>{t("labels.arrayProperties")}</legend>
      <DiagramOptionPicker
        label={t("labels.arrayStyle")}
        name="array-style"
        value={draft.style}
        options={[
          {
            value: "cells",
            label: t("labels.arrayStyleCells"),
            icon: arrayCellsIcon,
          },
          {
            value: "brackets",
            label: t("labels.arrayStyleBrackets"),
            icon: arrayParenthesesIcon,
          },
          {
            value: "custom",
            label: t("labels.arrayStyleCustom"),
            icon: arrayCustomIcon,
          },
        ]}
        onChange={(style) => setDraft({ ...draft, style })}
      />
      <DiagramOptionPicker
        label={t("labels.arrayLayout")}
        name="array-layout"
        value={vertical ? "vertical" : "horizontal"}
        options={[
          {
            value: "horizontal",
            label: t("labels.arrayHorizontal"),
            icon: arrayCellsIcon,
          },
          {
            value: "vertical",
            label: t("labels.arrayVertical"),
            icon: arrayVerticalIcon,
          },
        ]}
        onChange={(layout) =>
          setDraft({ ...draft, vertical: layout === "vertical" })
        }
      />
      <label>
        {t("labels.arrayValues")}
        <textarea
          rows={3}
          value={source}
          onChange={(event) =>
            setDraft({ ...draft, source: event.currentTarget.value })
          }
        />
      </label>
      <span className="array-properties__hint">{t("labels.arrayHint")}</span>
      {draft.style === "custom" && (
        <>
          <div className="array-properties__delimiter-presets">
            {[
              ["(", ")"],
              ["[", "]"],
              ["{", "}"],
              ["|", "|"],
              ["<", ">"],
            ].map(([openingDelimiter, closingDelimiter]) => (
              <button
                type="button"
                key={openingDelimiter}
                aria-pressed={
                  draft.openingDelimiter === openingDelimiter &&
                  draft.closingDelimiter === closingDelimiter
                }
                onClick={() =>
                  setDraft({ ...draft, openingDelimiter, closingDelimiter })
                }
              >
                {openingDelimiter} {closingDelimiter}
              </button>
            ))}
          </div>
          <label>
            {t("labels.arrayOpeningDelimiter")}
            <input
              type="text"
              maxLength={32}
              value={draft.openingDelimiter}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  openingDelimiter: event.currentTarget.value,
                })
              }
            />
          </label>
          <label>
            {t("labels.arrayClosingDelimiter")}
            <input
              type="text"
              maxLength={32}
              value={draft.closingDelimiter}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  closingDelimiter: event.currentTarget.value,
                })
              }
            />
          </label>
        </>
      )}
      {draft.style !== "cells" && (
        <label>
          {t("labels.arraySeparator")}
          <input
            type="text"
            maxLength={32}
            value={draft.separator}
            onChange={(event) =>
              setDraft({ ...draft, separator: event.currentTarget.value })
            }
          />
        </label>
      )}
      <fieldset className="array-properties__colors">
        <legend>{t("labels.arrayColor")}</legend>
        <ColorPicker
          type="arrayColor"
          label={t("labels.arrayColor")}
          color={draft.color}
          elements={elements}
          appState={appState}
          updateData={setAppState}
          excludedColors={["transparent"]}
          onChange={(color) => setDraft({ ...draft, color })}
        />
      </fieldset>
      {draft.style === "cells" && (
        <fieldset className="array-properties__colors">
          <legend>{t("labels.matrixBackground")}</legend>
          <ColorPicker
            type="arrayBackground"
            label={t("labels.matrixBackground")}
            color={draft.backgroundColor}
            elements={elements}
            appState={appState}
            updateData={setAppState}
            onChange={(backgroundColor) =>
              setDraft({ ...draft, backgroundColor })
            }
          />
        </fieldset>
      )}
      <label className="array-properties__checkbox">
        <input
          type="checkbox"
          checked={indices}
          onChange={(event) =>
            setDraft({ ...draft, indices: event.currentTarget.checked })
          }
        />
        {t("labels.arrayIndices")}
      </label>
      {error && <span role="alert">{error}</span>}
    </fieldset>
  );
};
