import {
  getCollinearSculptEdges,
  getSculptReferenceEdge,
} from "@excalidraw/element";

import type {
  OutlinePoint,
  SculptConstraint,
  SculptConstraintTarget,
} from "@excalidraw/element";

import { t } from "../../i18n";

const icons = {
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
  left: number;
  top: number;
  onChange: (mode: SculptConstraint) => void;
  onPreview: (mode: SculptConstraint | null) => void;
  onEnter: () => void;
  onLeave: () => void;
}) => (
  <div
    className="sculpt-constraint-toolbar"
    role="toolbar"
    aria-label={t("rectangleOutline.constraints")}
    style={{ left, top }}
    onPointerDown={(event) => {
      event.preventDefault();
      event.stopPropagation();
    }}
    onPointerEnter={onEnter}
    onPointerLeave={() => {
      onPreview(null);
      onLeave();
    }}
    onFocus={onEnter}
  >
    {(["free", "parallel", "collinear", "rightAngle"] as const).map((value) => {
      const disabled =
        value === "parallel"
          ? getSculptReferenceEdge(points, index, target, value) === null
          : value === "collinear" && target === "edge"
          ? getCollinearSculptEdges(points, index).length < 2
          : false;
      return (
        <button
          key={value}
          type="button"
          data-testid={`sculpt-constraint-${value}`}
          aria-label={t(`rectangleOutline.constraint_${value}`)}
          title={t(
            disabled && value === "collinear"
              ? "rectangleOutline.collinearHint"
              : `rectangleOutline.constraint_${value}`,
          )}
          aria-pressed={value === mode}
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
  </div>
);
