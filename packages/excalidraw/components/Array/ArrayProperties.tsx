import { useLiveEditor } from "../../hooks/useLiveEditor";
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
  const { draft, setDraft, error, pending } = useLiveEditor({
    value: { source: JSON.stringify(settings.values), vertical: settings.vertical, indices: settings.indices },
    keyOf: ({ source, vertical, indices }) => JSON.stringify({ values: parseArrayValues(source), vertical, indices }),
    save: ({ source, vertical, indices }) => { saveArray(app, { values: parseArrayValues(source), vertical, indices }, groupId); },
    ownerWindow: app.ownerWindow,
  });
  const { source, vertical, indices } = draft;
  return (
    <fieldset className="array-properties" data-testid="array-properties" aria-busy={pending}>
      <legend>{t("labels.arrayProperties")}</legend>
      <label>
        {t("labels.arrayValues")}
        <textarea
          rows={3}
          value={source}
          onChange={(event) => setDraft({ ...draft, source: event.currentTarget.value })}
        />
      </label>
      <span className="array-properties__hint">{t("labels.arrayHint")}</span>
      <label>
        {t("labels.arrayLayout")}
        <select
          value={vertical ? "vertical" : "horizontal"}
          onChange={(event) =>
            setDraft({ ...draft, vertical: event.currentTarget.value === "vertical" })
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
          onChange={(event) => setDraft({ ...draft, indices: event.currentTarget.checked })}
        />
        {t("labels.arrayIndices")}
      </label>
      {error && <span role="alert">{error}</span>}
    </fieldset>
  );
};
