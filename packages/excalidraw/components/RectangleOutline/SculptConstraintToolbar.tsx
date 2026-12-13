import { useEffect, useState } from "react";
import { getSculptReferenceEdge } from "@excalidraw/element";

import type {
  OutlinePoint,
  SculptConstraint,
  SculptConstraintTarget,
} from "@excalidraw/element";

import { t } from "../../i18n";

const icons = {
  horizontal: <path d="M3 12h18M3 8v8m18-8v8" />,
  vertical: <path d="M12 3v18M8 3h8m-8 18h8" />,
  free: (
    <path d="M12 3v18M3 12h18m-12-6 3-3 3 3m-6 12 3 3 3-3M6 9l-3 3 3 3m12-6 3 3-3 3" />
  ),
  parallel: <path d="m5 20 7-16m0 16 7-16" />,
  collinear: (
    <>
      <path d="M3 12h18" />
      <circle cx="5" cy="12" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="19" cy="12" r="2" />
    </>
  ),
  rightAngle: <path d="M5 3v16h16M5 13h6v6" />,
};
export const SculptConstraintToolbar = ({
  points,
  index,
  target,
  mode,
  pinned,
  degrees,
  onAngleChange,
  left,
  top,
  onChange,
  onPreview,
  onEnter,
  onLeave,
}: {
  points: readonly OutlinePoint[];
  index: number;
  target: SculptConstraintTarget;
  mode: SculptConstraint;
  pinned: boolean;
  degrees?: number;
  onAngleChange: (degrees: number) => void;
  left: number;
  top: number;
  onChange: (mode: SculptConstraint) => void;
  onPreview: (mode: SculptConstraint | null) => void;
  onEnter: () => void;
  onLeave: () => void;
}) => {
  const [angle, setAngle] = useState(String(degrees ?? 90));
  useEffect(() => setAngle(String(degrees ?? 90)), [degrees]);
  const commitAngle = (force = false) => {
    const value = Number(angle);
    if (angle.trim() && Number.isFinite(value) && value >= 1 && value <= 180) {
      if (force || value !== degrees) {
        onAngleChange(value);
      }
    } else {
      setAngle(String(degrees ?? 90));
    }
  };
  return (
    <div
      className={`sculpt-constraint-toolbar${pinned ? " is-pinned" : ""}`}
      inert={!pinned}
      role="toolbar"
      aria-label={t("rectangleOutline.constraints")}
      style={{ left, top }}
      onPointerDown={(event) => {
        event.stopPropagation();
      }}
      onPointerEnter={onEnter}
      onPointerLeave={() => {
        onPreview(null);
        onLeave();
      }}
      onFocus={onEnter}
    >
      {(
        [
          "free",
          "horizontal",
          "vertical",
          "parallel",
          "collinear",
          "rightAngle",
        ] as const
      ).map((value) => {
        const disabled =
          value === "parallel"
            ? getSculptReferenceEdge(points, index, target, value) === null
            : false;
        return (
          <button
            key={value}
            type="button"
            data-testid={`sculpt-constraint-${value}`}
            aria-label={t(`rectangleOutline.constraint_${value}`)}
            title={t(`rectangleOutline.constraint_${value}`)}
            aria-pressed={
              value === mode &&
              (value !== "rightAngle" || !degrees || degrees === 90)
            }
            disabled={disabled}
            onPointerEnter={() => onPreview(value)}
            onPointerLeave={() => onPreview(null)}
            onClick={() => {
              onChange(value);
              onPreview(null);
            }}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              {icons[value]}
            </svg>
          </button>
        );
      })}
      {target === "point" && (
        <label className="sculpt-angle-input">
          <input
            type="number"
            min={1}
            max={180}
            step="any"
            aria-label={t("stats.angle")}
            value={angle}
            onChange={(event) => setAngle(event.target.value)}
            onBlur={() => commitAngle()}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === "Enter") {
                event.preventDefault();
                commitAngle(true);
              } else if (event.key === "Escape") {
                setAngle(String(degrees ?? 90));
              }
            }}
          />
          <span aria-hidden="true">°</span>
        </label>
      )}
    </div>
  );
};
