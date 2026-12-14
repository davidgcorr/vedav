import { useEffect, useRef } from "react";

import type { ExcalidrawImageElement } from "@excalidraw/element/types";

import { useLiveEditor } from "../../hooks/useLiveEditor";
import { t } from "../../i18n";
import { useApp, useExcalidrawAppState, useExcalidrawElements } from "../App";

import { getLatexData, saveLatex } from "./data";

import "./LatexProperties.scss";

export const LatexSourceEditor = ({
  element,
}: {
  element: ExcalidrawImageElement;
}) => {
  const app = useApp();
  const ref = useRef<HTMLLabelElement>(null);
  const data = getLatexData(element)!;
  const { draft, setDraft, flush, error, pending } = useLiveEditor({
    value: { source: data.source },
    keyOf: JSON.stringify,
    ownerWindow: app.ownerWindow,
    save: async ({ source }, isCurrent) => {
      while (isCurrent()) {
        const current = getLatexData(app.scene.getElement(element.id));
        if (!current) {
          return;
        }
        const baseline = JSON.stringify(current);
        const result = await saveLatex(
          app,
          { ...current, source },
          element.id,
          {
            preserveSelection: true,
            isCurrent: () =>
              isCurrent() &&
              JSON.stringify(getLatexData(app.scene.getElement(element.id))) ===
                baseline,
          },
        );
        if (result) {
          return;
        }
      }
    },
  });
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
    <label ref={ref} className="latex-source-field" aria-busy={pending}>
      <span>{t("labels.latexSource")}</span>
      <textarea
        aria-label={t("labels.latexSource")}
        rows={3}
        value={draft.source}
        spellCheck={false}
        onChange={(event) => setDraft({ source: event.target.value })}
        onBlur={() => void flush()}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            void flush();
          }
        }}
      />
      {error && <span role="alert">{error}</span>}
    </label>
  );
};

export const SelectedLatexSourceEditor = () => {
  const app = useApp();
  const state = useExcalidrawAppState();
  useExcalidrawElements();
  const selected = app.scene.getSelectedElements(state);
  const element = selected.length === 1 ? selected[0] : null;
  return element?.type === "image" &&
    !element.locked &&
    !state.viewModeEnabled &&
    getLatexData(element) ? (
    <div className="sidebar-latex-source">
      <LatexSourceEditor key={element.id} element={element} />
    </div>
  ) : null;
};
