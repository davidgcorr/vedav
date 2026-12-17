import { useEffect, useRef, useId } from "react";

import { FONT_FAMILY, getFontFamilyString } from "@excalidraw/common";

import type { ExcalidrawImageElement } from "@excalidraw/element/types";

import { t } from "../../i18n";
import { useLiveEditor } from "../../hooks/useLiveEditor";
import { useApp, useExcalidrawSetAppState } from "../App";
import { useUIAppState } from "../../context/ui-appState";
import { ColorPicker } from "../ColorPicker/ColorPicker";
import { DiagramOptionPicker } from "../DiagramOptionPicker";
import { codeIcon } from "../icons";
import { LatexAnimationControls } from "../Latex/LatexAnimationControls";

import { codeLanguages } from "./highlight";
import { getCodeBackground, getCodeData, saveCode } from "./data";

import "./CodeProperties.scss";

const sample = (font: "Caveat" | "Patrick Hand", text: string) => (
  <span
    aria-hidden="true"
    style={{
      fontFamily: getFontFamilyString({ fontFamily: FONT_FAMILY[font] }),
      fontSize: "1.25rem",
    }}
  >
    {text}
  </span>
);
const themeIcon = (dark: boolean) => (
  <svg
    viewBox="0 0 24 24"
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
  >
    <rect
      x="3"
      y="4"
      width="18"
      height="16"
      rx="3"
      fill={dark ? "currentColor" : "none"}
    />
    <path
      d="m7 9 3 3-3 3m6 0h4"
      stroke={dark ? "var(--color-surface-mid)" : "currentColor"}
    />
  </svg>
);
const indexIcon = (show: boolean) => (
  <svg
    viewBox="0 0 24 24"
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
  >
    <path d="M10 6h11M10 12h8M10 18h11" />
    {show ? (
      <>
        <path d="M3 4h1v4M2 8h4M2 11c0-2 4-2 4 0 0 1-4 3-4 3h4M2 17c3-2 5 1 1 1 4 0 3 4-1 2" />
      </>
    ) : (
      <path d="m2 3 5 18" />
    )}
  </svg>
);

export const CodeProperties = ({
  element,
}: {
  element: ExcalidrawImageElement;
}) => {
  const app = useApp();
  const uiState = useUIAppState();
  const setAppState = useExcalidrawSetAppState();
  const id = useId();
  const ref = useRef<HTMLFieldSetElement>(null);
  const data = getCodeData(element)!;
  const { draft, setDraft, flush, error, pending } = useLiveEditor({
    value: data,
    keyOf: JSON.stringify,
    ownerWindow: app.ownerWindow,
    save: async (value, isCurrent) => {
      await saveCode(app, value, element.id, {
        preserveSelection: true,
        isCurrent,
      });
    },
  });
  const latestDraft = useRef(draft);
  latestDraft.current = draft;
  useEffect(() => {
    const commit = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        void flush();
      }
    };
    app.ownerDocument.addEventListener("pointerdown", commit, true);
    return () =>
      app.ownerDocument.removeEventListener("pointerdown", commit, true);
  }, [app, flush]);
  return (
    <fieldset
      ref={ref}
      className="code-properties"
      data-testid="code-properties"
      aria-label={t("code.block")}
      aria-busy={pending}
    >
      <label className="code-properties__field">
        {t("code.source")}
        <textarea
          rows={9}
          value={draft.source}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          onChange={(event) =>
            setDraft({ ...draft, source: event.currentTarget.value })
          }
          onBlur={() => void flush()}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === "Escape") {
              event.currentTarget.blur();
              app.focusContainer();
            }
            if (event.key === "Tab" && !event.shiftKey) {
              event.preventDefault();
              const input = event.currentTarget;
              const start = input.selectionStart;
              const end = input.selectionEnd;
              setDraft({
                ...draft,
                source: `${draft.source.slice(
                  0,
                  start,
                )}    ${draft.source.slice(end)}`,
              });
              app.ownerWindow.requestAnimationFrame(() => {
                if (input.isConnected) {
                  input.setSelectionRange(start + 4, start + 4);
                }
              });
            }
          }}
        />
      </label>
      <label className="code-properties__field">
        {t("code.language")}
        <select
          value={draft.language}
          onChange={(event) =>
            setDraft({
              ...draft,
              language: event.currentTarget.value as typeof draft.language,
            })
          }
        >
          {codeLanguages.map((language) => (
            <option key={language} value={language}>
              {t(`code.languages.${language}`)}
            </option>
          ))}
        </select>
      </label>
      <DiagramOptionPicker
        label={t("code.font")}
        name={`${id}-font`}
        value={draft.font}
        options={[
          { value: "Cascadia", label: "Cascadia Code", icon: codeIcon },
          { value: "Caveat", label: "Caveat", icon: sample("Caveat", "Ca") },
          {
            value: "Patrick Hand",
            label: "Patrick Hand",
            icon: sample("Patrick Hand", "Pa"),
          },
        ]}
        onChange={(font) => setDraft({ ...draft, font })}
      />
      <div className="code-properties__row">
        <DiagramOptionPicker
          label={t("code.theme")}
          name={`${id}-theme`}
          value={draft.theme}
          options={[
            { value: "light", label: t("code.light"), icon: themeIcon(false) },
            { value: "dark", label: t("code.dark"), icon: themeIcon(true) },
          ]}
          onChange={(theme) => setDraft({ ...draft, theme })}
        />
        <DiagramOptionPicker
          label={t("code.lineNumbers")}
          name={`${id}-numbers`}
          value={draft.lineNumbers ? "show" : "hide"}
          options={[
            {
              value: "show",
              label: t("code.showNumbers"),
              icon: indexIcon(true),
            },
            {
              value: "hide",
              label: t("code.hideNumbers"),
              icon: indexIcon(false),
            },
          ]}
          onChange={(value) =>
            setDraft({ ...draft, lineNumbers: value === "show" })
          }
        />
      </div>
      <div
        className="code-properties__background"
        data-testid="code-background"
      >
        <h3 className="control-label">{t("labels.background")}</h3>
        <ColorPicker
          type="elementBackground"
          label={t("labels.background")}
          color={getCodeBackground(draft)}
          elements={app.scene.getNonDeletedElements()}
          appState={uiState}
          updateData={setAppState}
          customizableTopPicks="elementBackground"
          onChange={(backgroundColor) =>
            setDraft({ ...latestDraft.current, backgroundColor })
          }
        />
      </div>
      <LatexAnimationControls element={element} kind="code" />
      {error && <span role="alert">{error}</span>}
    </fieldset>
  );
};
