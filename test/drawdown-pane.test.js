// @vitest-environment jsdom
//
// The drawdown pane (phase 4 of the analysis workspace): an analysis view that
// rides the existing oscillator-pane machinery rather than a new pane system, so
// it inherits pane creation, the shared x-axis and zoom, height apportioning,
// getState/setState, getDataAt, and the appendData path.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import ApexStock from "../src/ApexStock.js";
import IndicatorHandlers from "../src/indicators/IndicatorHandlers.js";
import Drawdown from "../src/analysis/Drawdown.js";
import Utils from "../src/utils/Utils.js";
import LayoutManager from "../src/core/LayoutManager.js";
import { drawdownSeries, dailyOhlc } from "./fixtures.js";

function installApexChartsMock() {
  global.ApexCharts = vi.fn(function (el, opts) {
    const inst = {
      el,
      options: opts,
      w: {
        globals: { chartID: "chart", dataPoints: 8, minX: 0, maxX: 7 },
        config: {
          chart: { type: "candlestick" },
          series: (opts && opts.series) || [],
          yaxis: [{}],
          annotations: {},
        },
      },
      render: vi.fn(),
      destroy: vi.fn(),
      addEventListener: vi.fn(),
      updateSeries: vi.fn(function (s) {
        inst.w.config.series = s;
      }),
      updateOptions: vi.fn(),
      removeAnnotation: vi.fn(),
      addYaxisAnnotation: vi.fn(),
      zoomX: vi.fn(),
    };
    return inst;
  });
}

function makeInstance(extra) {
  const parent = document.createElement("div");
  const container = document.createElement("div");
  parent.appendChild(container);
  document.body.appendChild(parent);
  return new ApexStock(container, {
    chart: { height: 500 },
    theme: { mode: "light" },
    series: [{ name: "Price", data: drawdownSeries() }],
    ...(extra || {}),
  });
}

/** The options the pane's ApexCharts instance was constructed with. */
const paneOptions = (inst) => inst.indicatorChartMap.drawdown.options;

describe("drawdown pane: the registry entry", () => {
  let inst;
  beforeEach(() => {
    installApexChartsMock();
    inst = makeInstance();
  });
  afterEach(() => {
    document.body.innerHTML = "";
    delete global.ApexCharts;
  });

  it("is an oscillator in the analysis group", () => {
    expect(IndicatorHandlers.groupOf("drawdown")).toBe("analysis");
    expect(IndicatorHandlers.groupOf("rsi")).toBeNull();
    expect(inst.isOverlay("drawdown")).toBe(false);
    expect(Object.keys(inst.oscillators)).toContain("drawdown");
  });

  it("builds an area pane whose values are the engine's, truncated", () => {
    inst.updateIndicator("drawdown");
    const opts = paneOptions(inst);

    expect(opts.chart.type).toBe("area");
    expect(opts.series[0].name).toBe("Drawdown");

    const expected = Drawdown.compute(inst.series, { basis: "close" }).values;
    expect(opts.series[0].data.map((p) => p.y)).toEqual(
      expected.map((v) => (v == null ? null : Utils.truncateNumber(v)))
    );
    // The series is aligned to the bars, x for x.
    expect(opts.series[0].data.map((p) => p.x)).toEqual(
      inst.series.map((b) => b.x)
    );
  });

  it("pins the top of the axis at zero and labels it as a percentage", () => {
    inst.updateIndicator("drawdown");
    const yaxis = paneOptions(inst).yaxis;
    // A drawdown is never positive, so zero is the top by definition.
    expect(yaxis.max).toBe(0);
    expect(yaxis.labels.formatter(-12.345)).toBe("-12.3%");
  });

  it("labels the deepest drawdown on the pane", () => {
    inst.updateIndicator("drawdown");
    const pane = inst.indicatorChartMap.drawdown;
    // Added dynamically (not baked into the options) so it can be re-asserted
    // when the series grows.
    expect(paneOptions(inst).annotations).toBeUndefined();
    expect(pane.addYaxisAnnotation).toHaveBeenCalledTimes(1);
    const anno = pane.addYaxisAnnotation.mock.calls[0][0];
    // Closes 100 110 120 90 80 ...: 80 against a 120 peak is -33.33%.
    expect(anno.y).toBeCloseTo(-33.33, 2);
    expect(anno.label.text).toBe("max -33.33%");
    expect(anno.id).toBe("apexstock-drawdown-max");
  });

  it("omits the label for a series that never falls", () => {
    const rising = makeInstance({
      series: [{ name: "Price", data: dailyOhlc([1, 2, 3, 4]) }],
    });
    rising.updateIndicator("drawdown");
    const pane = rising.indicatorChartMap.drawdown;
    expect(pane.addYaxisAnnotation).not.toHaveBeenCalled();
    // Still removed first, so a previous label cannot survive a rebuild.
    expect(pane.removeAnnotation).toHaveBeenCalledWith(
      "apexstock-drawdown-max"
    );
  });

  it("takes its basis from the chart's analysis convention", () => {
    const intra = makeInstance({ analysis: { drawdownBasis: "intrabar" } });
    intra.updateIndicator("drawdown");
    const expected = Drawdown.compute(intra.series, {
      basis: "intrabar",
    }).values;
    expect(paneOptions(intra).series[0].data.map((p) => p.y)).toEqual(
      expected.map((v) => (v == null ? null : Utils.truncateNumber(v)))
    );
    // The pane and the range statistics cannot disagree: same basis, one source.
    expect(intra.getDrawdown().basis).toBe("intrabar");
  });

  it("creates no settings control (its basis is not a number input)", () => {
    inst.updateIndicator("drawdown");
    const control = inst.oscillatorSettings.createSettingsControl(
      "drawdown",
      inst.indicatorContainer
    );
    expect(control).toBeNull();
  });

  it("toggles off like any other pane", () => {
    inst.updateIndicator("drawdown");
    expect(inst.indicatorContainer.children.length).toBe(1);
    inst.updateIndicator("drawdown");
    expect(!!inst.indicatorChartMap.drawdown).toBe(false);
    expect(inst.indicatorContainer.children.length).toBe(0);
  });

  it("reports its value through getDataAt, like any pane", () => {
    inst.updateIndicator("drawdown");
    // Give the mocked pane the globals a real ApexCharts pane would have.
    const data = paneOptions(inst).series[0].data;
    inst.indicatorChartMap.drawdown.w.globals.seriesNames = ["Drawdown"];
    inst.indicatorChartMap.drawdown.w.globals.series = [data.map((p) => p.y)];

    const readout = inst.getDataAt(4); // close 80, the trough
    const row = readout.indicators.find((i) => i.pane === "drawdown");
    expect(row.name).toBe("Drawdown");
    expect(row.value).toBeCloseTo(-33.33, 2);
  });
});

describe("drawdown pane: layout", () => {
  let inst;
  beforeEach(() => {
    installApexChartsMock();
    inst = makeInstance();
  });
  afterEach(() => {
    document.body.innerHTML = "";
    delete global.ApexCharts;
  });

  const paneHeights = (i) =>
    Array.from(i.indicatorContainer.children).map((d) =>
      parseInt(d.style.height, 10)
    );
  // The height the panes share: the container plus their overlaps.
  const area = (i) =>
    LayoutManager.paneArea(
      parseInt(i.indicatorContainer.style.height, 10),
      i.indicatorContainer.children.length
    );

  it("gives the drawdown pane more room than a bounded oscillator", () => {
    expect(IndicatorHandlers.heightRatioOf("drawdown")).toBe(1.4);
    expect(IndicatorHandlers.heightRatioOf("rsi")).toBeNull();

    inst.updateIndicator("rsi");
    inst.updateIndicator("drawdown");
    const [rsi, dd] = paneHeights(inst);
    expect(dd).toBeGreaterThan(rsi);
    // Exactly a 1 : 1.4 split of the indicator area (integer pixels, so the
    // contract is the distribution, not the raw quotient).
    expect([rsi, dd]).toEqual(
      LayoutManager.distribute(area(inst), 2, [1, 1.4])
    );
  });

  it("honors the `panes` construction option", () => {
    const wide = makeInstance({ panes: { drawdown: { heightRatio: 4 } } });
    wide.updateIndicator("rsi");
    wide.updateIndicator("drawdown");
    const [rsi, dd] = paneHeights(wide);
    expect([rsi, dd]).toEqual(LayoutManager.distribute(area(wide), 2, [1, 4]));
    // The option is an ApexStock one: it must not leak into the chart config.
    expect(wide.mainChartOptions.panes).toBeUndefined();
  });

  it("setPaneHeightRatio re-apportions at runtime, and null restores the default", () => {
    inst.updateIndicator("rsi");
    inst.updateIndicator("drawdown");

    inst.setPaneHeightRatio("drawdown", 3);
    expect(inst.getPaneHeightRatios()).toEqual({
      drawdown: { heightRatio: 3 },
    });
    expect(paneHeights(inst)).toEqual(
      LayoutManager.distribute(area(inst), 2, [1, 3])
    );

    inst.setPaneHeightRatio("drawdown", null);
    expect(inst.getPaneHeightRatios()).toEqual({});
    // Back to the registry default.
    expect(paneHeights(inst)).toEqual(
      LayoutManager.distribute(area(inst), 2, [1, 1.4])
    );
  });

  it("rejects a non-positive ratio", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    inst.setPaneHeightRatio("drawdown", 0);
    inst.setPaneHeightRatio("drawdown", -1);
    inst.setPaneHeightRatio("drawdown", "wide");
    expect(inst.getPaneHeightRatios()).toEqual({});
    expect(warn).toHaveBeenCalledTimes(3);
    warn.mockRestore();
  });

  it("draws the panes filling the indicator area exactly, for any count", () => {
    // Lay the pane divs out from the styles ApexStock set on them: the first
    // one's negative margin collapses through the container, each later one
    // pulls it up onto the pane before, and `top` shifts the drawing.
    const lastDrawnBottom = () => {
      let flow = 0;
      let bottom = 0;
      Array.from(inst.indicatorContainer.children).forEach((d, i) => {
        if (i > 0) flow += parseInt(d.style.marginTop, 10);
        const h = parseInt(d.style.height, 10);
        bottom = flow + parseInt(d.style.top, 10) + h;
        flow += h;
      });
      return bottom;
    };
    const container = () => parseInt(inst.indicatorContainer.style.height, 10);
    // One pane used to end 18px under the x-axis strip, hiding its lowest
    // axis label; each further pane left another 36px band above the strip.
    inst.updateIndicator("drawdown");
    expect(lastDrawnBottom()).toBe(container());
    inst.updateIndicator("rsi");
    expect(lastDrawnBottom()).toBe(container());
    inst.updateIndicator("macd");
    expect(lastDrawnBottom()).toBe(container());
  });
});

describe("drawdown pane: state", () => {
  let inst;
  beforeEach(() => {
    installApexChartsMock();
    inst = makeInstance();
  });
  afterEach(() => {
    document.body.innerHTML = "";
    delete global.ApexCharts;
  });

  it("round-trips the pane and its basis", () => {
    const intra = makeInstance({ analysis: { drawdownBasis: "intrabar" } });
    intra.updateIndicator("drawdown");
    const state = JSON.parse(JSON.stringify(intra.getState()));
    expect(state.indicators).toEqual([
      { key: "drawdown", params: { basis: "intrabar" } },
    ]);

    intra.removeIndicator("drawdown");
    intra.setState(state);
    expect(!!intra.indicatorChartMap.drawdown).toBe(true);
    expect(intra.oscillatorSettings.getIndicatorParams("drawdown")).toEqual({
      basis: "intrabar",
    });
  });

  it("captures pane height ratios only when they were set", () => {
    expect(inst.getState().panes).toBeNull();
    inst.setPaneHeightRatio("drawdown", 2.5);
    expect(inst.getState().panes).toEqual({ drawdown: { heightRatio: 2.5 } });
  });

  it("restores and clears pane height ratios", () => {
    inst.updateIndicator("drawdown");
    inst.setPaneHeightRatio("drawdown", 2.5);
    const withRatio = JSON.parse(JSON.stringify(inst.getState()));

    inst.setPaneHeightRatio("drawdown", null);
    inst.setState(withRatio);
    expect(inst.getPaneHeightRatios()).toEqual({
      drawdown: { heightRatio: 2.5 },
    });

    // A state with no pane layout resets to the defaults.
    inst.setState({ ...withRatio, panes: null });
    expect(inst.getPaneHeightRatios()).toEqual({});
  });

  it("ignores a garbage panes key", () => {
    inst.setState({
      ...inst.getState(),
      panes: { drawdown: { heightRatio: 0 } },
    });
    expect(inst.getPaneHeightRatios()).toEqual({});
    inst.setState({ ...inst.getState(), panes: "nonsense" });
    expect(inst.getPaneHeightRatios()).toEqual({});
  });
});

/** The last "max" label the pane drew. */
const lastLabel = (inst) =>
  inst.indicatorChartMap.drawdown.addYaxisAnnotation.mock.calls.at(-1)[0];

/** Move the visible window the way ApexCharts' `zoomed` event does. */
const zoomTo = (inst, i0, i1) =>
  inst.handleZoom(inst.chart, {
    xaxis: { min: inst.series[i0].x, max: inst.series[i1].x },
  });

describe("drawdown pane: below -100%", () => {
  beforeEach(installApexChartsMock);
  afterEach(() => {
    document.body.innerHTML = "";
    delete global.ApexCharts;
  });

  it("plots and labels a close below zero as a drawdown below -100%", () => {
    // 120 -> -30 is a fall of 150 on a 120 peak: -125%.
    const inst = makeInstance({
      series: [{ name: "Price", data: dailyOhlc([100, 120, 60, -30, 50]) }],
    });
    inst.updateIndicator("drawdown");
    const opts = paneOptions(inst);
    expect(opts.series[0].data.map((p) => p.y)).toEqual([
      0, 0, -50, -125, -58.33,
    ]);
    // Only the top is pinned; the bottom follows the data past -100%.
    expect(opts.yaxis.max).toBe(0);
    expect(opts.yaxis.min).toBeUndefined();
    expect(opts.yaxis.labels.formatter(-125)).toBe("-125.0%");
    expect(lastLabel(inst).y).toBe(-125);
    expect(lastLabel(inst).label.text).toBe("max -125%");
  });
});

describe("drawdown pane: the max label follows the visible window", () => {
  beforeEach(installApexChartsMock);
  afterEach(() => {
    document.body.innerHTML = "";
    delete global.ApexCharts;
  });

  // drawdownSeries(): 0 0 0 -25 -33.33 -20.83 0 -4.96

  it("labels the deepest point in view, and moves with zoom and pan", () => {
    const inst = makeInstance();
    inst.updateIndicator("drawdown");
    expect(lastLabel(inst).y).toBe(-33.33); // the whole series is in view

    zoomTo(inst, 5, 7);
    expect(lastLabel(inst).y).toBe(-20.83);
    expect(lastLabel(inst).label.text).toBe("max -20.83%");

    zoomTo(inst, 6, 7); // a pan further right
    expect(lastLabel(inst).y).toBe(-4.96);

    zoomTo(inst, 0, 7);
    expect(lastLabel(inst).y).toBe(-33.33);
  });

  it("removes the label while nothing in view fell", () => {
    const inst = makeInstance();
    inst.updateIndicator("drawdown");
    const pane = inst.indicatorChartMap.drawdown;
    const adds = pane.addYaxisAnnotation.mock.calls.length;
    pane.removeAnnotation.mockClear();
    zoomTo(inst, 0, 2);
    expect(pane.removeAnnotation).toHaveBeenCalledWith(
      "apexstock-drawdown-max"
    );
    expect(pane.addYaxisAnnotation.mock.calls.length).toBe(adds);
  });

  it("redraws a label whose text or color changed at the same depth", () => {
    // Two troughs of exactly -20%: a pan from one to the other keeps the
    // value, so only a formatter that prints the bar tells them apart.
    const inst = makeInstance({
      series: [{ name: "Price", data: dailyOhlc([100, 80, 100, 80, 100]) }],
      plotOptions: {
        stockChart: {
          indicators: {
            drawdown: {
              maxLabel: { formatter: (v, p) => `${v}% #${p.index}` },
            },
          },
        },
      },
    });
    inst.updateIndicator("drawdown");
    expect(lastLabel(inst).label.text).toBe("-20% #1");
    zoomTo(inst, 2, 4);
    expect(lastLabel(inst).label.text).toBe("-20% #3");

    // The same depth and text in another color is redrawn too.
    const pane = inst.indicatorChartMap.drawdown;
    pane.addYaxisAnnotation.mockClear();
    inst.colors.indicators.drawdown = "#0ea5e9";
    IndicatorHandlers.decoratePane("drawdown", inst, pane);
    expect(pane.addYaxisAnnotation).toHaveBeenCalledTimes(1);
    expect(lastLabel(inst).label.style.background).toBe("#0ea5e9");
    expect(lastLabel(inst).label.text).toBe("-20% #3");
  });

  it("does not redraw a label that did not change", () => {
    const inst = makeInstance();
    inst.updateIndicator("drawdown");
    const pane = inst.indicatorChartMap.drawdown;
    pane.addYaxisAnnotation.mockClear();
    pane.removeAnnotation.mockClear();
    zoomTo(inst, 3, 7); // still holds the -33.33 trough
    zoomTo(inst, 2, 6);
    expect(pane.addYaxisAnnotation).not.toHaveBeenCalled();
    expect(pane.removeAnnotation).not.toHaveBeenCalled();
  });

  it('keeps the whole-series figure with maxLabel.range: "all"', () => {
    const inst = makeInstance({
      plotOptions: {
        stockChart: {
          indicators: { drawdown: { maxLabel: { range: "all" } } },
        },
      },
    });
    inst.updateIndicator("drawdown");
    const pane = inst.indicatorChartMap.drawdown;
    zoomTo(inst, 5, 7);
    zoomTo(inst, 6, 7);
    expect(pane.addYaxisAnnotation).toHaveBeenCalledTimes(1);
    expect(lastLabel(inst).y).toBe(-33.33);
  });

  it("re-asserts the label after an in-place data update", () => {
    const inst = makeInstance();
    inst.render();
    inst.updateIndicator("drawdown");
    inst.update({
      series: [{ name: "Price", data: dailyOhlc([100, 50, 100, 90]) }],
    });
    expect(lastLabel(inst).y).toBe(-50);
  });
});

describe("drawdown pane: label and axis formatters", () => {
  beforeEach(installApexChartsMock);
  afterEach(() => {
    document.body.innerHTML = "";
    delete global.ApexCharts;
  });

  const withDrawdown = (drawdown) =>
    makeInstance({ plotOptions: { stockChart: { indicators: { drawdown } } } });

  it("hands maxLabel.formatter the value and the point", () => {
    const formatter = vi.fn(
      (v, p) => `${String(v).replace("-", "−")}% #${p.index}`
    );
    const inst = withDrawdown({ maxLabel: { formatter } });
    inst.updateIndicator("drawdown");
    expect(formatter).toHaveBeenCalledWith(-33.33, {
      x: inst.series[4].x,
      y: -33.33,
      index: 4,
    });
    expect(lastLabel(inst).label.text).toBe("−33.33% #4");
  });

  it("keeps the built-in text when the formatter returns nothing or throws", () => {
    const inst = withDrawdown({ maxLabel: { formatter: () => null } });
    inst.updateIndicator("drawdown");
    expect(lastLabel(inst).label.text).toBe("max -33.33%");

    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const boom = withDrawdown({
      maxLabel: {
        formatter: () => {
          throw new Error("boom");
        },
      },
    });
    boom.updateIndicator("drawdown");
    expect(lastLabel(boom).label.text).toBe("max -33.33%");
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("takes an axis label formatter and keeps the pane's zero top", () => {
    const formatter = (v) => `${Math.round(v)}%`;
    const inst = withDrawdown({
      yaxis: { labels: { formatter }, tickAmount: 4 },
    });
    inst.updateIndicator("drawdown");
    const yaxis = paneOptions(inst).yaxis;
    expect(yaxis.labels.formatter).toBe(formatter);
    expect(yaxis.tickAmount).toBe(4);
    expect(yaxis.max).toBe(0);
    expect(yaxis.min).toBeUndefined();
  });

  it("merges yaxis.labels one level deep, so a style alone keeps the formatter", () => {
    const style = { fontSize: "13px" };
    const inst = withDrawdown({ yaxis: { labels: { style } } });
    inst.updateIndicator("drawdown");
    const labels = paneOptions(inst).yaxis.labels;
    expect(labels.style).toBe(style);
    expect(labels.formatter(-12.345)).toBe("-12.3%");
  });

  it("keeps the default text and draws the label on a red white reads on at 4.5:1", () => {
    // White read 3.84:1 on the light mode's #EF403C; it reads 5.62:1 on
    // #c62828. The pane's line and fill keep the mode's red.
    const inst = makeInstance();
    inst.updateIndicator("drawdown");
    expect(paneOptions(inst).yaxis.labels.formatter(-12.345)).toBe("-12.3%");
    expect(paneOptions(inst).series[0].color).toBe("#EF403C");
    expect(lastLabel(inst).borderColor).toBe("#EF403C");
    expect(lastLabel(inst).label.text).toBe("max -33.33%");
    expect(lastLabel(inst).label.style).toEqual({
      background: "#c62828",
      color: "#fff",
      fontSize: "10px",
    });
  });

  it("draws the dark mode label on the same darker red", () => {
    // White read 3.49:1 on the dark mode's #EF5350.
    const inst = makeInstance({ theme: { mode: "dark" } });
    inst.updateIndicator("drawdown");
    expect(paneOptions(inst).series[0].color).toBe("#EF5350");
    expect(lastLabel(inst).label.style).toEqual({
      background: "#c62828",
      color: "#fff",
      fontSize: "10px",
    });
  });
});

describe("drawdown pane: color", () => {
  beforeEach(installApexChartsMock);
  afterEach(() => {
    document.body.innerHTML = "";
    delete global.ApexCharts;
  });

  const paneColors = (inst) => {
    const opts = paneOptions(inst);
    const anno = lastLabel(inst);
    return {
      series: opts.series[0].color,
      stroke: opts.stroke.colors[0],
      line: anno.borderColor,
      badge: anno.label.style.background,
      text: anno.label.style.color,
    };
  };
  const amber = "#f59e0b";

  it("takes an indicator-level color, with readable label text", () => {
    const inst = makeInstance({
      plotOptions: {
        stockChart: { indicators: { drawdown: { color: amber } } },
      },
    });
    inst.updateIndicator("drawdown");
    expect(paneColors(inst)).toEqual({
      series: amber,
      stroke: amber,
      line: amber,
      badge: amber,
      // White on amber is about 2.1:1, so the text turns black (9.8:1).
      text: "#000",
    });
  });

  it("keeps a page's own red, even the built-in one, and adapts the text", () => {
    // White reads 3.84:1 on #EF403C and 3.76:1 on #ef4444; black reads 5.47:1
    // and 5.59:1. The darker built-in label red is only for the theme's red.
    for (const color of ["#EF403C", "#ef4444"]) {
      const inst = makeInstance({
        plotOptions: { stockChart: { indicators: { drawdown: { color } } } },
      });
      inst.updateIndicator("drawdown");
      expect(paneColors(inst).badge).toBe(color);
      expect(paneColors(inst).text).toBe("#000");
    }
  });

  it("keeps a preset's own red, even the built-in one, and adapts the text", () => {
    for (const [name, mode, color] of [
      ["dd-red-light", "light", "#EF403C"],
      ["dd-red-dark", "dark", "#ef5350"],
    ]) {
      ApexStock.registerTheme(name, { mode, drawdown: color });
      const inst = makeInstance({ theme: { preset: name } });
      inst.updateIndicator("drawdown");
      expect(paneColors(inst).badge).toBe(color);
      expect(paneColors(inst).text).toBe("#000");

      // Switched to at runtime too.
      const later = makeInstance();
      later.updateIndicator("drawdown");
      later.setThemePreset(name);
      expect(paneColors(later).badge).toBe(color);
    }
  });

  it("keeps white text on a dark enough color", () => {
    const inst = makeInstance({
      plotOptions: {
        stockChart: { indicators: { drawdown: { color: "#1d4ed8" } } },
      },
    });
    inst.updateIndicator("drawdown");
    expect(paneColors(inst).text).toBe("#fff");
  });

  it("takes a theme preset's drawdown color, below the indicator-level one", () => {
    ApexStock.registerTheme("dd-pane", { mode: "dark", drawdown: amber });
    const inst = makeInstance({ theme: { preset: "dd-pane" } });
    inst.updateIndicator("drawdown");
    expect(paneColors(inst).series).toBe(amber);

    const both = makeInstance({
      theme: { preset: "dd-pane" },
      plotOptions: {
        stockChart: { indicators: { drawdown: { color: "#0ea5e9" } } },
      },
    });
    both.updateIndicator("drawdown");
    expect(paneColors(both).series).toBe("#0ea5e9");
  });

  it("is not reset by setState, a theme change, or a preset switch", () => {
    const inst = makeInstance({
      plotOptions: {
        stockChart: { indicators: { drawdown: { color: amber } } },
      },
    });
    inst.render();
    inst.updateIndicator("drawdown");
    const first = inst.indicatorChartMap.drawdown;

    // An unchanged state keeps the pane standing.
    const state = JSON.parse(JSON.stringify(inst.getState()));
    inst.setState(state);
    expect(inst.indicatorChartMap.drawdown).toBe(first); // kept
    expect(paneColors(inst).series).toBe(amber);

    // A state that drops the pane and one that brings it back rebuild it from
    // params alone, and the color is read again.
    inst.setState({ indicators: [] });
    inst.setState(state);
    expect(inst.indicatorChartMap.drawdown).not.toBe(first); // rebuilt
    expect(paneColors(inst).series).toBe(amber);

    inst.updateTheme("dark");
    expect(paneColors(inst).series).toBe(amber);
    inst.setThemePreset("mint");
    expect(paneColors(inst).series).toBe(amber);
    expect(paneColors(inst).badge).toBe(amber);
  });

  it("keeps a preset's color through setState", () => {
    ApexStock.registerTheme("dd-pane", { mode: "dark", drawdown: amber });
    const inst = makeInstance({ theme: { preset: "dd-pane" } });
    inst.render();
    inst.updateIndicator("drawdown");
    inst.setState(JSON.parse(JSON.stringify(inst.getState())));
    expect(paneColors(inst).series).toBe(amber);
    // And a preset without the key goes back to the mode's color.
    inst.setThemePreset("paper");
    expect(paneColors(inst).series).toBe("#EF403C");
  });
});

describe("drawdown pane: the dropdown", () => {
  let inst;
  beforeEach(() => {
    installApexChartsMock();
    inst = makeInstance();
    inst.render();
  });
  afterEach(() => {
    document.body.innerHTML = "";
    delete global.ApexCharts;
  });

  it("renders an Analysis heading above the analysis panes", () => {
    const options = inst.chartEl.parentNode.querySelectorAll(
      ".apexstock-custom-options > *"
    );
    const nodes = Array.from(options);
    const headings = nodes.filter((n) =>
      n.classList.contains("apexstock-custom-option-group")
    );
    expect(headings).toHaveLength(1);
    expect(headings[0].innerText).toBe("Analysis");

    // The heading sits immediately before the drawdown option...
    const i = nodes.indexOf(headings[0]);
    expect(nodes[i + 1].dataset.value).toBe("drawdown");
    // ...and is not an option itself, so it cannot be selected or focused.
    expect(headings[0].dataset.value).toBeUndefined();
    expect(headings[0].getAttribute("role")).toBe("presentation");
  });

  it("still exposes every indicator as a selectable option", () => {
    const values = Array.from(
      inst.chartEl.parentNode.querySelectorAll(".apexstock-custom-option")
    ).map((o) => o.dataset.value);
    expect(values).toContain("drawdown");
    expect(values).toContain("rsi");
    expect(values).toContain("moving average");
  });
});
