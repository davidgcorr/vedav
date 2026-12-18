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
      <span className="project-name__brand" aria-label="VeDav">
        <span className="project-name__brand-text" aria-hidden="true">
          VeDav
        </span>
        <svg
          className="project-name__brand-icon"
          viewBox="0 0 64 64"
          fill="none"
          aria-hidden="true"
        >
          <rect
            x="2"
            y="2"
            width="60"
            height="60"
            rx="15"
            fill="currentColor"
          />
          <path
            d="M15 19C19 28 23 37 29 47C35 36 42 25 49 17"
            stroke="var(--island-bg-color)"
            strokeWidth="7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle
            cx="48"
            cy="44"
            r="5"
            fill="var(--island-bg-color)"
            opacity="0.6"
          />
        </svg>
      </span>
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
