import { t } from "../i18n";

export const animationSliderValue = (
  parameter: "amount" | "size",
  position: number,
) => {
  const min = parameter === "amount" ? 1 : 0.1;
  const mid = parameter === "amount" ? 5 : 1;
  const max = parameter === "amount" ? 50 : 4;
  const p = Math.max(0, Math.min(100, position));
  const value =
    p <= 50
      ? min + ((mid - min) * p) / 50
      : mid + ((max - mid) * (p - 50)) / 50;
  return parameter === "amount" ? Math.round(value) : Number(value.toFixed(2));
};
export const animationSliderPosition = (
  parameter: "amount" | "size",
  value: number,
) => {
  const min = parameter === "amount" ? 1 : 0.1;
  const mid = parameter === "amount" ? 5 : 1;
  const max = parameter === "amount" ? 50 : 4;
  const v = Math.max(min, Math.min(max, value));
  return v <= mid
    ? ((v - min) / (mid - min)) * 50
    : 50 + ((v - mid) / (max - mid)) * 50;
};
export const AnimationParameterSlider = ({
  parameter,
  value,
  disabled,
  testId,
  id,
  onChange,
}: {
  parameter: "amount" | "size";
  value: number | "mixed" | undefined;
  disabled: boolean;
  testId: string;
  id: string;
  onChange: (value: number) => void;
}) => {
  const min = parameter === "amount" ? 1 : 0.1;
  const mid = parameter === "amount" ? 5 : 1;
  const max = parameter === "amount" ? 50 : 4;
  const actual = typeof value === "number" ? value : mid;
  const display =
    value === "mixed"
      ? t("labels.animationMixed")
      : value === undefined
      ? t("labels.animationAuto")
      : `${value}${parameter === "size" ? "×" : ""}`;
  return (
    <label>
      {t(
        parameter === "amount"
          ? "labels.animationAmount"
          : "labels.animationSize",
      )}
      <span className="linear-element-animation-controls__speed">
        <input
          type="range"
          min="0"
          max="100"
          step="0.1"
          list={`${id}-ticks`}
          aria-label={t(
            parameter === "amount"
              ? "labels.animationAmount"
              : "labels.animationSize",
          )}
          data-testid={testId}
          disabled={disabled}
          value={animationSliderPosition(parameter, actual)}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={actual}
          aria-valuetext={display}
          onPointerUp={(event) => {
            // Clicking the thumb can choose the displayed midpoint even in Auto/mixed mode.
            if (value === undefined || value === "mixed") {
              onChange(
                animationSliderValue(
                  parameter,
                  Number(event.currentTarget.value),
                ),
              );
            }
          }}
          onChange={(event) =>
            onChange(
              animationSliderValue(
                parameter,
                Number(event.currentTarget.value),
              ),
            )
          }
          onKeyDown={(event) => {
            const step = parameter === "amount" ? 1 : 0.01;
            const delta =
              event.key === "ArrowLeft" || event.key === "ArrowDown"
                ? -step
                : event.key === "ArrowRight" || event.key === "ArrowUp"
                ? step
                : event.key === "PageUp"
                ? step * 10
                : event.key === "PageDown"
                ? -step * 10
                : null;
            if (delta !== null || event.key === "Home" || event.key === "End") {
              event.preventDefault();
              event.stopPropagation();
              onChange(
                Number(
                  Math.max(
                    min,
                    Math.min(
                      max,
                      event.key === "Home"
                        ? min
                        : event.key === "End"
                        ? max
                        : actual + (delta ?? 0),
                    ),
                  ).toFixed(2),
                ),
              );
            }
          }}
        />
        <datalist id={`${id}-ticks`}>
          <option value="0" />
          <option value="50" />
          <option value="100" />
        </datalist>
        <output>{display}</output>
      </span>
    </label>
  );
};
