import "./DiagramOptionPicker.scss";

import type { ReactNode } from "react";

export const DiagramOptionPicker = <T extends string>({
  label,
  name,
  value,
  options,
  onChange,
  testId,
  disabled,
  singleRow,
}: {
  label: string;
  name: string;
  value: T;
  options: readonly { value: T; label: string; icon: ReactNode }[];
  onChange: (value: T) => void;
  testId?: string;
  disabled?: boolean;
  singleRow?: boolean;
}) => (
  <fieldset
    className={`diagram-options${
      singleRow ? " diagram-options--single-row" : ""
    }`}
    data-testid={testId}
    disabled={disabled}
  >
    <legend>{label}</legend>
    <div
      className="diagram-options__choices"
      style={
        singleRow
          ? {
              display: "grid",
              gridTemplateColumns: `repeat(${options.length},minmax(0,1fr))`,
              maxWidth: `${
                options.length * 2 + (options.length - 1) * 0.15
              }rem`,
            }
          : undefined
      }
    >
      {options.map((option) => (
        <label
          key={option.value}
          title={option.label}
          className={`diagram-options__choice${
            option.value === value ? " is-active active" : ""
          }`}
        >
          <input
            type="radio"
            name={name}
            value={option.value}
            aria-label={option.label}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
          />
          {option.icon}
        </label>
      ))}
    </div>
  </fieldset>
);
