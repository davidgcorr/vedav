import { useEffect, useRef, useState } from "react";

import { t } from "@excalidraw/excalidraw/i18n";

import "./ProjectName.scss";

export const ProjectName = ({
  name,
  disabled,
  onRename,
}: {
  name: string;
  disabled?: boolean;
  onRename: (name: string) => Promise<string>;
}) => {
  const [draft, setDraft] = useState(name);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const committing = useRef(false);
  useEffect(() => {
    setDraft(name);
    setError("");
  }, [name]);

  const commit = async () => {
    if (committing.current) {
      return;
    }
    const next = draft.trim();
    if (!next || next === name) {
      setDraft(name);
      return;
    }
    committing.current = true;
    setSaving(true);
    try {
      setDraft(await onRename(next));
      setError("");
    } catch (error) {
      setError((error as Error).message);
    } finally {
      committing.current = false;
      setSaving(false);
    }
  };

  return (
    <div className="project-name">
      <span className="project-name__brand">VeDav</span>
      <input
        aria-label={t("storage.projectName")}
        title={error || t("storage.projectName")}
        type="text"
        value={draft}
        disabled={disabled}
        readOnly={saving}
        aria-busy={saving}
        aria-invalid={!!error}
        maxLength={120}
        spellCheck={false}
        onChange={(event) => setDraft(event.currentTarget.value)}
        onBlur={() => {
          void commit();
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          } else if (event.key === "Escape") {
            event.stopPropagation();
            setDraft(name);
            setError("");
          }
        }}
      />
      {error && <span role="alert">{error}</span>}
    </div>
  );
};
