import { useState } from "react";

import { t } from "../../i18n";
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
  const [source, setSource] = useState(JSON.stringify(settings.values));
  const [vertical, setVertical] = useState(settings.vertical);
  const [indices, setIndices] = useState(settings.indices);
  const [error, setError] = useState("");
  return (
    <fieldset className="array-properties" data-testid="array-properties">
      <legend>{t("labels.arrayProperties")}</legend>
      <label>
        {t("labels.arrayValues")}
        <textarea
          rows={3}
          value={source}
          onChange={(event) => setSource(event.currentTarget.value)}
        />
      </label>
      <span className="array-properties__hint">{t("labels.arrayHint")}</span>
      <label>
        {t("labels.arrayLayout")}
        <select
          value={vertical ? "vertical" : "horizontal"}
          onChange={(event) =>
            setVertical(event.currentTarget.value === "vertical")
          }
        >
          <option value="horizontal">{t("labels.arrayHorizontal")}</option>
          <option value="vertical">{t("labels.arrayVertical")}</option>
        </select>
      </label>
      <label className="array-properties__checkbox">
        <input
          type="checkbox"
          checked={indices}
          onChange={(event) => setIndices(event.currentTarget.checked)}
        />
        {t("labels.arrayIndices")}
      </label>
      {error && <span role="alert">{error}</span>}
      <button
        type="button"
        onClick={() => {
          try {
            saveArray(
              app,
              { values: parseArrayValues(source), vertical, indices },
              groupId,
            );
            setError("");
          } catch (error) {
            setError((error as Error).message);
          }
        }}
      >
        {t("labels.arrayApply")}
      </button>
    </fieldset>
  );
};
