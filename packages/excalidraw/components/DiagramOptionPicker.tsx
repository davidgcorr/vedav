import "./DiagramOptionPicker.scss";

import type { ReactNode } from "react";

export const DiagramOptionPicker = <T extends string>({
  label,
  name,
  value,
  options,
  onChange,
  compact = true,
}: {
  label: string;
  name: string;
  value: T;
  options: readonly { value: T; label: string; icon: ReactNode }[];
  onChange: (value: T) => void;
  compact?: boolean;
}) => (
  <fieldset className="diagram-options">
    <legend>{label}</legend>
    <div
      className={`diagram-options__choices${
        compact ? " diagram-options__choices--compact" : ""
      }`}
      style={{
        gridTemplateColumns: `repeat(${
          compact ? options.length : 2
        }, minmax(0, 1fr))`,
      }}
    >
      {options.map((option) => (
        <label
          key={option.value}
          title={option.label}
          className={`diagram-options__choice${
            option.value === value ? " is-active" : ""
          }`}
        >
          <input
            type="radio"
            name={name}
            aria-label={option.label}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
          />
          {option.icon}
          {!compact && <span>{option.label}</span>}
        </label>
      ))}
    </div>
    {compact && (
      <span className="diagram-options__selection" aria-hidden="true">
        {options.find((option) => option.value === value)?.label}
      </span>
    )}
  </fieldset>
);
