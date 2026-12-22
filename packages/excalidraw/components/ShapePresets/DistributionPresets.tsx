import { t } from "../../i18n";

import { defaultPresetSettings, insertShapePreset } from "./data";
import {
  defaultDistribution,
  distributionKinds,
  getDistributionPlot,
} from "./distributions";

import type { AppClassProperties } from "../../types";
import type { DistributionKind } from "./distributions";

const DistributionIcon = ({ kind }: { kind: DistributionKind }) => {
  const plot = getDistributionPlot(defaultDistribution(kind));
  const x = (value: number) =>
    3 + ((value - plot.xMin) / (plot.xMax - plot.xMin)) * 18;
  const y = (value: number) => 21 - (value / plot.yMax) * 17;
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 3v18h19" opacity="0.4" />
      {plot.discrete ? (
        Array.from({ length: Math.floor(plot.xMax) + 1 }, (_, k) => (
          <path key={k} d={`M${x(k)} 21V${y(plot.evaluate(k))}`} />
        ))
      ) : kind === "uniform" ? (
        <path d="M3 21h3V6h12v15h3" />
      ) : (
        <polyline
          points={Array.from({ length: 65 }, (_, i) => {
            const value = plot.xMin + ((plot.xMax - plot.xMin) * i) / 64;
            return `${x(value)},${y(plot.evaluate(value))}`;
          }).join(" ")}
        />
      )}
    </svg>
  );
};

export const DistributionPresets = ({
  app,
  onInsert,
}: {
  app: AppClassProperties;
  onInsert: () => void;
}) => (
  <section
    className="shape-presets__distributions"
    aria-label={t("mathGraphs.title")}
  >
    <h4>{t("mathGraphs.title")}</h4>
    <div className="shape-presets__elements">
      {distributionKinds.map((kind) => (
        <button
          key={kind}
          type="button"
          aria-label={t(`mathGraphs.${kind}`)}
          onClick={() => {
            try {
              const distribution = defaultDistribution(kind);
              const { xMin, xMax, yMin, yMax } =
                getDistributionPlot(distribution);
              insertShapePreset(app, {
                ...defaultPresetSettings,
                kind: "distribution",
                roughness: 0,
                distribution,
                xMin,
                xMax,
                yMin,
                yMax,
              });
              onInsert();
            } catch (error) {
              app.setAppState({ errorMessage: (error as Error).message });
            }
          }}
        >
          <DistributionIcon kind={kind} />
          <span>{t(`mathGraphs.${kind}`)}</span>
        </button>
      ))}
    </div>
  </section>
);
