import { useId } from "react";

import { useLiveEditor } from "../../hooks/useLiveEditor";
import { t } from "../../i18n";
import { DiagramHelp } from "../DiagramHelp";
import { DiagramOptionPicker } from "../DiagramOptionPicker";
import {
  arrayCellsIcon,
  arrayParenthesesIcon,
  arrayCustomIcon,
  arrayVerticalIcon,
} from "../icons";
import { useApp } from "../App";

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
  const valuesInputId = useId();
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
      <div className="diagram-panel-label">
        <label htmlFor={valuesInputId}>{t("labels.arrayValues")}</label>
        <DiagramHelp
          label={t("labels.arrayHelp")}
          text={t("labels.arrayHint")}
        />
      </div>
      <textarea
        id={valuesInputId}
        aria-label={t("labels.arrayValues")}
        rows={3}
        value={source}
        onChange={(event) =>
          setDraft({ ...draft, source: event.currentTarget.value })
        }
      />
      {draft.style === "custom" && (
        <>
          <DiagramOptionPicker
            label={t("labels.arrayDelimiters")}
            name="array-delimiters"
            value={draft.openingDelimiter + draft.closingDelimiter}
            options={[
              ["(", ")"],
              ["[", "]"],
              ["{", "}"],
              ["|", "|"],
              ["<", ">"],
            ].map(([opening, closing]) => ({
              value: opening + closing,
              label: `${opening} ${closing}`,
              icon: (
                <span
                  className="array-properties__delimiter-glyph"
                  aria-hidden="true"
                >
                  {opening}
                  {closing}
                </span>
              ),
            }))}
            onChange={(pair) =>
              setDraft({
                ...draft,
                openingDelimiter: pair[0],
                closingDelimiter: pair[1],
              })
            }
          />
          <div className="array-properties__delimiter-fields">
            <input
              type="text"
              maxLength={32}
              aria-label={t("labels.arrayOpeningDelimiter")}
              title={t("labels.arrayOpeningDelimiter")}
              placeholder="("
              value={draft.openingDelimiter}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  openingDelimiter: event.currentTarget.value,
                })
              }
            />
            <input
              type="text"
              maxLength={32}
              aria-label={t("labels.arraySeparator")}
              title={t("labels.arraySeparator")}
              placeholder=","
              value={draft.separator}
              onChange={(event) =>
                setDraft({ ...draft, separator: event.currentTarget.value })
              }
            />
            <input
              type="text"
              maxLength={32}
              aria-label={t("labels.arrayClosingDelimiter")}
              title={t("labels.arrayClosingDelimiter")}
              placeholder=")"
              value={draft.closingDelimiter}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  closingDelimiter: event.currentTarget.value,
                })
              }
            />
          </div>
        </>
      )}
      {draft.style === "brackets" && (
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
