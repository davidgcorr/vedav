import {
  CaptureUpdateAction,
  equationAnimationTypes,
  getEquationAnimation,
  newElementWith,
} from "@excalidraw/element";

import type { ExcalidrawImageElement } from "@excalidraw/element/types";

import { t } from "../../i18n";
import { useApp } from "../App";
import { DiagramOptionPicker } from "../DiagramOptionPicker";
import { AnimationIcon } from "../AnimationIcons";

import "../LinearElementAnimationControls.scss";

export const LatexAnimationControls = ({
  element,
  kind = "latex",
}: {
  element: ExcalidrawImageElement;
  kind?: "latex" | "code";
}) => {
  const app = useApp();
  const animation = getEquationAnimation(element);
  const change = (type: string, speed = animation?.speed ?? 1) => {
    const current = app.scene.getNonDeletedElement(element.id);
    if (
      !current ||
      current.locked ||
      app.state.viewModeEnabled ||
      !app.isInteractionEnabled()
    ) {
      return;
    }
    app.api.updateScene({
      elements: app.scene.getElementsIncludingDeleted().map((e) =>
        e.id === current.id
          ? newElementWith(e, {
              customData: {
                ...e.customData,
                [kind === "code" ? "codeAnimation" : "latexAnimation"]:
                  type === "none" ? null : { type, speed },
              },
            })
          : e,
      ),
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
  };
  return (
    <div
      className="linear-element-animation-controls"
      data-testid={`${kind}-animation-controls`}
    >
      <DiagramOptionPicker
        singleRow
        label={t(
          kind === "code" ? "code.animation" : "equationAnimation.title",
        )}
        name={`${app.id}-${kind}-animation`}
        testId={`${kind}-animation-type`}
        value={animation?.type ?? "none"}
        options={[
          {
            value: "none",
            label: t("labels.animationNone"),
            icon: <AnimationIcon kind="none" />,
          },
          ...equationAnimationTypes.map((type) => ({
            value: type,
            label: t(`equationAnimation.${type}`),
            icon: <AnimationIcon kind={type} />,
          })),
        ]}
        onChange={(type) => change(type)}
      />
      {animation && (
        <label>
          {t("labels.animationSpeed")}
          <span className="linear-element-animation-controls__speed">
            <input
              type="range"
              min={1}
              max={5}
              step={1}
              value={animation.speed}
              aria-label={t("labels.animationSpeed")}
              data-testid={`${kind}-animation-speed`}
              onChange={(event) =>
                change(animation.type, Number(event.target.value))
              }
            />
            <span>{animation.speed}×</span>
          </span>
        </label>
      )}
    </div>
  );
};
