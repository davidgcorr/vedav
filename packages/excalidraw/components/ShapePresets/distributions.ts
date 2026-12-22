export const distributionKinds = [
  "gaussian",
  "poisson",
  "binomial",
  "exponential",
  "uniform",
  "lognormal",
] as const;
export type DistributionKind = typeof distributionKinds[number];
export type Distribution = { kind: DistributionKind; parameters: number[] };
type Parameter = {
  key:
    | "mean"
    | "sigma"
    | "logMean"
    | "logSigma"
    | "lambda"
    | "trials"
    | "probability"
    | "rate"
    | "lower"
    | "upper";
  symbol: string;
  value: number;
  min: number;
  max: number;
  integer?: boolean;
};
export const distributionParameters: Record<DistributionKind, Parameter[]> = {
  gaussian: [
    { key: "mean", symbol: "μ", value: 0, min: -1000, max: 1000 },
    { key: "sigma", symbol: "σ", value: 1, min: 0.01, max: 100 },
  ],
  poisson: [{ key: "lambda", symbol: "λ", value: 4, min: 0.01, max: 100 }],
  binomial: [
    { key: "trials", symbol: "n", value: 10, min: 1, max: 100, integer: true },
    { key: "probability", symbol: "p", value: 0.5, min: 0, max: 1 },
  ],
  exponential: [{ key: "rate", symbol: "λ", value: 1, min: 0.01, max: 100 }],
  uniform: [
    { key: "lower", symbol: "a", value: 0, min: -1000, max: 1000 },
    { key: "upper", symbol: "b", value: 1, min: -1000, max: 1000 },
  ],
  lognormal: [
    { key: "logMean", symbol: "μlog", value: 0, min: -5, max: 5 },
    { key: "logSigma", symbol: "σlog", value: 0.5, min: 0.1, max: 2 },
  ],
};
export const defaultDistribution = (kind: DistributionKind): Distribution => ({
  kind,
  parameters: distributionParameters[kind].map((parameter) => parameter.value),
});
const logFactorial = (n: number) => {
  let value = 0;
  for (let k = 2; k <= n; k++) {
    value += Math.log(k);
  }
  return value;
};
export const getDistributionPlot = (distribution: Distribution) => {
  const fields = distributionParameters[distribution?.kind];
  if (
    !fields ||
    distribution.parameters?.length !== fields.length ||
    fields.some((field, i) => {
      const value = distribution.parameters[i];
      return (
        !Number.isFinite(value) ||
        value < field.min ||
        value > field.max ||
        (field.integer && !Number.isInteger(value))
      );
    })
  ) {
    throw new Error("Use distribution parameters within the indicated limits.");
  }
  const [a, b] = distribution.parameters;
  const discrete = ["poisson", "binomial"].includes(distribution.kind);
  let xMin = 0;
  let xMax = 1;
  let evaluate: (x: number) => number;
  switch (distribution.kind) {
    case "gaussian":
      xMin = a - 4 * b;
      xMax = a + 4 * b;
      evaluate = (x) =>
        Math.exp(-0.5 * ((x - a) / b) ** 2) / (b * Math.sqrt(2 * Math.PI));
      break;
    case "poisson":
      xMin = -0.5;
      xMax = Math.ceil(a + 5 * Math.sqrt(a)) + 0.5;
      evaluate = (k) =>
        k >= 0 && Number.isInteger(k)
          ? Math.exp(k * Math.log(a) - a - logFactorial(k))
          : 0;
      break;
    case "binomial":
      xMin = -0.5;
      xMax = a + 0.5;
      evaluate = (k) => {
        if (k < 0 || k > a || !Number.isInteger(k)) {
          return 0;
        }
        if (b === 0) {
          return k === 0 ? 1 : 0;
        }
        if (b === 1) {
          return k === a ? 1 : 0;
        }
        return Math.exp(
          logFactorial(a) -
            logFactorial(k) -
            logFactorial(a - k) +
            k * Math.log(b) +
            (a - k) * Math.log1p(-b),
        );
      };
      break;
    case "exponential":
      xMax = 5 / a;
      evaluate = (x) => (x < 0 ? 0 : a * Math.exp(-a * x));
      break;
    case "uniform":
      if (b <= a) {
        throw new Error(
          "The upper bound must be greater than the lower bound.",
        );
      }
      xMin = a - (b - a) * 0.25;
      xMax = b + (b - a) * 0.25;
      evaluate = (x) => (x < a || x > b ? 0 : 1 / (b - a));
      break;
    case "lognormal":
      xMax = Math.exp(a + 3 * b);
      evaluate = (x) =>
        x <= 0
          ? 0
          : Math.exp(-0.5 * ((Math.log(x) - a) / b) ** 2) /
            (x * b * Math.sqrt(2 * Math.PI));
      break;
  }
  const mode =
    distribution.kind === "gaussian"
      ? a
      : distribution.kind === "poisson"
      ? Math.floor(a)
      : distribution.kind === "binomial"
      ? Math.min(a, Math.floor((a + 1) * b))
      : distribution.kind === "lognormal"
      ? Math.exp(a - b * b)
      : distribution.kind === "uniform"
      ? (a + b) / 2
      : 0;
  return {
    evaluate,
    discrete,
    xMin,
    xMax,
    yMin: 0,
    yMax: evaluate(mode) * 1.15,
  };
};
