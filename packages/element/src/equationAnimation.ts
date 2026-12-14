import type { ExcalidrawElement } from "./types";

export const equationAnimationTypes = [
  "type-in",
  "type-out",
  "fade-in",
  "fade-out",
] as const;
export type EquationAnimation = {
  type: typeof equationAnimationTypes[number];
  speed: number;
};

export const getEquationAnimation = (
  element: ExcalidrawElement,
): EquationAnimation | null => {
  const data = element.customData?.latex;
  const animation = element.customData?.latexAnimation;
  if (
    element.type !== "image" ||
    data?.version !== 1 ||
    typeof data.source !== "string" ||
    !animation ||
    !equationAnimationTypes.includes(animation.type)
  ) {
    return null;
  }
  return {
    type: animation.type,
    speed:
      typeof animation.speed === "number" && Number.isFinite(animation.speed)
        ? Math.min(5, Math.max(1, animation.speed))
        : 1,
  };
};

export const getEquationAnimationSteps = (element: ExcalidrawElement) => {
  const data = element.customData?.latex;
  const count =
    data?.glyphCount ??
    (typeof data?.source === "string"
      ? data.source.replace(/\\[a-zA-Z]+|[{}\s_^]/g, "").length
      : 1);
  return Math.min(
    256,
    Math.max(1, Number.isFinite(count) ? Math.round(count) : 1),
  );
};

/** Hold the final state for the last quarter of each loop, like the other canvas animations. */
export const equationAnimationFrame = (
  element: ExcalidrawElement,
  time: number,
) => {
  const animation = getEquationAnimation(element);
  if (!animation) {
    return { opacity: 1, reveal: 1 };
  }
  const phase = ((((time * animation.speed) / 2000) % 1) + 1) % 1;
  const progress = Math.min(1, phase / 0.75);
  const steps = getEquationAnimationSteps(element);
  const typed = Math.min(steps, Math.floor(progress * steps + 1e-8)) / steps;
  return {
    opacity:
      animation.type === "fade-in"
        ? progress
        : animation.type === "fade-out"
        ? 1 - progress
        : 1,
    reveal:
      animation.type === "type-in"
        ? typed
        : animation.type === "type-out"
        ? 1 - typed
        : 1,
  };
};
