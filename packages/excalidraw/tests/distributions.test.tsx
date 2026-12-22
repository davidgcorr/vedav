import { getCommonBounds } from "@excalidraw/element";

import { Excalidraw } from "../index";
import {
  defaultDistribution,
  distributionKinds,
  getDistributionPlot,
} from "../components/ShapePresets/distributions";
import { getPresetData } from "../components/ShapePresets/data";
import { serializeAsJSON } from "../data/json";
import { restoreElements } from "../data/restore";

import { act, fireEvent, render, screen, waitFor } from "./test-utils";
import { Keyboard } from "./helpers/ui";

const { h } = window;

describe("Distribution graphs", () => {
  it.each(distributionKinds)(
    "normalizes the default %s distribution",
    (kind) => {
      const plot = getDistributionPlot(defaultDistribution(kind));
      let total = 0;
      if (plot.discrete) {
        for (let k = 0; k <= Math.floor(plot.xMax); k++) {
          total += plot.evaluate(k);
        }
        expect(total).toBeCloseTo(1, 4);
        expect(plot.evaluate(-1)).toBe(0);
        expect(plot.evaluate(0.5)).toBe(0);
      } else {
        const step = (plot.xMax - plot.xMin) / 10000;
        for (let i = 0; i < 10000; i++) {
          total += plot.evaluate(plot.xMin + (i + 0.5) * step) * step;
        }
        expect(total).toBeGreaterThan(0.99);
        expect(total).toBeLessThan(1.001);
      }
    },
  );

  it("matches known probabilities and handles degenerate binomial endpoints", () => {
    expect(
      getDistributionPlot(defaultDistribution("gaussian")).evaluate(0),
    ).toBeCloseTo(1 / Math.sqrt(2 * Math.PI), 10);
    expect(
      getDistributionPlot(defaultDistribution("poisson")).evaluate(4),
    ).toBeCloseTo(0.1953668148, 10);
    expect(
      getDistributionPlot(defaultDistribution("binomial")).evaluate(5),
    ).toBeCloseTo(0.24609375, 10);
    for (const p of [0, 1]) {
      const plot = getDistributionPlot({
        kind: "binomial",
        parameters: [10, p],
      });
      expect(plot.evaluate(p * 10)).toBe(1);
      expect(plot.evaluate(5)).toBe(0);
      expect(plot.yMax).toBeGreaterThan(1);
    }
  });

  it("rejects invalid parameters before generating a graph", () => {
    for (const distribution of [
      { kind: "gaussian", parameters: [0, 0] },
      { kind: "poisson", parameters: [-1] },
      { kind: "poisson", parameters: [Infinity] },
      { kind: "binomial", parameters: [2.5, 0.5] },
      { kind: "binomial", parameters: [10, 1.1] },
      { kind: "uniform", parameters: [1, 0] },
    ] as const) {
      expect(() =>
        getDistributionPlot({
          ...distribution,
          parameters: [...distribution.parameters],
        }),
      ).toThrow();
    }
  });

  it.each(distributionKinds)(
    "inserts %s from Maths as a persistent, undoable native group",
    async (kind) => {
      await render(<Excalidraw handleKeyboardGlobally />);
      fireEvent.click(screen.getByTestId("toolbar-maths"));
      const names = {
        gaussian: "Gaussian",
        poisson: "Poisson",
        binomial: "Binomial",
        exponential: "Exponential",
        uniform: "Uniform",
        lognormal: "Log-normal",
      };
      fireEvent.click(screen.getByRole("button", { name: names[kind] }));
      const elements = h.app.scene.getNonDeletedElements();
      expect(elements.length).toBeGreaterThan(5);
      expect(
        elements.every((element) =>
          ["line", "arrow", "text"].includes(element.type),
        ),
      ).toBe(true);
      expect(new Set(elements.map((element) => element.groupIds[0])).size).toBe(
        1,
      );
      expect(getCommonBounds(elements).every(Number.isFinite)).toBe(true);
      expect(screen.getByTestId("shape-preset-properties")).toBeVisible();
      const restored = restoreElements(
        JSON.parse(serializeAsJSON(elements, h.state, {}, "local")).elements,
        null,
      );
      expect(
        restored.every(
          (element) =>
            getPresetData(element)?.settings.distribution?.kind === kind,
        ),
      ).toBe(true);
      Keyboard.undo();
      expect(h.app.scene.getNonDeletedElements()).toHaveLength(0);
    },
  );

  it("edits Poisson parameters and redraws integer bars while preserving the group", async () => {
    await render(<Excalidraw />);
    fireEvent.click(screen.getByTestId("toolbar-maths"));
    fireEvent.click(screen.getByRole("button", { name: "Poisson" }));
    const groupId = h.app.scene.getNonDeletedElements()[0].groupIds[0];
    const field = screen.getByRole("spinbutton", { name: "Mean count (λ)" });
    fireEvent.change(field, { target: { value: "8" } });
    fireEvent.blur(field);
    await waitFor(() =>
      expect(
        getPresetData(h.app.scene.getNonDeletedElements()[0])?.settings
          .distribution?.parameters,
      ).toEqual([8]),
    );
    const elements = h.app.scene.getNonDeletedElements();
    expect(
      elements.every((element) => element.groupIds.includes(groupId)),
    ).toBe(true);
    const bars = elements.filter(
      (element) => element.type === "line" && element.points.length === 5,
    );
    expect(bars.length).toBeGreaterThan(10);
    act(() => h.app.api.updateScene({ appState: { viewModeEnabled: true } }));
    expect(screen.queryByTestId("shape-preset-properties")).toBeNull();
  });
});
