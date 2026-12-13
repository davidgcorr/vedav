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
}: {
  label: string;
  name: string;
  value: T;
  options: readonly { value: T; label: string; icon: ReactNode }[];
  onChange: (value: T) => void;
  testId?: string;
  disabled?: boolean;
}) => (
  <fieldset
    className="diagram-options"
    data-testid={testId}
    disabled={disabled}
  >
    <legend>{label}</legend>
    <div className="diagram-options__choices">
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
