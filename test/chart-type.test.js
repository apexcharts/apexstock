// @vitest-environment jsdom
//
// The chart type a chart is built with and what every type keeps of the
// page's options:
// - `chartType` draws the first render as that type (no candlestick render
//   followed by a switch), and the menu shows it selected;
// - a switch to line or area keeps the page's `stroke.curve`;
// - the line, step line, area and column tooltip shows the bar's date and the
//   value through the page's formatter, and the page's `tooltip.custom` wins;
// - a theme change keeps the type on screen.
// Each block also pins today's default output, which must not change.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import ApexStock from "../src/ApexStock.js";
import ChartSwitch from "../src/core/ChartSwitch.js";
import Utils from "../src/utils/Utils.js";
import { wtiBoth } from "./wti-fixture.js";

/** 30 daily bars at local midnight from 2024-01-01, closes 100..129. */
function ohlcData() {
  return Array.from({ length: 30 }, (_, i) => {
    const c = 100 + i;
    return {
      x: new Date(2024, 0, 1 + i).getTime(),
      y: [c - 1, c + 2, c - 2, c],
      v: 1000 + i,
    };
  });
}

function installApexChartsMock() {
  global.ApexCharts = vi.fn(function (el, opts) {
    return {
      el,
      options: opts,
      w: {
        globals: { chartID: "chart", dataPoints: 30, minX: 0, maxX: 29 },
        config: {
          chart: { type: (opts && opts.chart && opts.chart.type) || "line" },
          series: (opts && opts.series) || [],
          yaxis: [{}],
          annotations: {},
        },
      },
      render: vi.fn(),
      destroy: vi.fn(),
      addEventListener: vi.fn(),
      updateSeries: vi.fn(),
      updateOptions: vi.fn(() => Promise.resolve()),
      removeAnnotation: vi.fn(),
      addYaxisAnnotation: vi.fn(),
      addXaxisAnnotation: vi.fn(),
      addPointAnnotation: vi.fn(),
      zoomX: vi.fn(),
    };
  });
}

function makeInstance(extra = {}) {
  const parent = document.createElement("div");
  const container = document.createElement("div");
  parent.appendChild(container);
  document.body.appendChild(parent);
  return new ApexStock(container, {
    chart: { height: 400 },
    series: [{ name: "WTI", data: ohlcData() }],
    ...extra,
  });
}

/** Every options payload the main chart was updated with. */
const updates = (inst) => inst.chart.updateOptions.mock.calls.map((c) => c[0]);
/** The last payload that replaced the main chart's series. */
const lastSeriesUpdate = (inst) =>
  updates(inst)
    .filter((o) => o && Array.isArray(o.series))
    .at(-1);

/** A `w` with one line series of the given closes, for the tooltips. */
function lineW(inst, extra = {}) {
  const data = inst.series.map((p) => ({ x: p.x, y: p.y[3] }));
  return {
    globals: {
      series: [data.map((p) => p.y)],
      seriesX: [data.map((p) => p.x)],
      ...extra.globals,
    },
    config: {
      chart: { type: "line" },
      series: [{ name: "WTI", type: "line", data }],
      yaxis: [{ labels: { formatter: (v) => `axis ${v}` } }],
      ...extra.config,
    },
  };
}

const activeOptions = (inst) =>
  Array.from(
    inst.primaryToolbar.querySelectorAll(".apexstock-chart-type-option")
  ).filter((o) => o.getAttribute("aria-selected") === "true");

beforeEach(() => installApexChartsMock());
afterEach(() => {
  document.body.innerHTML = "";
  delete global.ApexCharts;
  vi.restoreAllMocks();
});

describe("chartType: the type the first render draws", () => {
  it("pins the default: one candlestick chart from mainChartOptions", () => {
    const inst = makeInstance();
    expect(global.ApexCharts).toHaveBeenCalledTimes(1);
    // The chart is built from mainChartOptions itself, unchanged.
    expect(inst.chart.options).toBe(inst.mainChartOptions);
    expect(inst.chart.options.chart.type).toBe("candlestick");
    expect(inst.chart.options.tooltip.custom).toBeUndefined();
    expect(inst.chart.options.stroke).toBeUndefined();
    inst.render();
    expect(inst.chartSwitch.currentType).toBe("candlestick");
    expect(activeOptions(inst).map((o) => o.dataset.type)).toEqual([
      "candlestick",
    ]);
  });

  it("builds the chart as a line, with no switch after render", () => {
    const inst = makeInstance({ chartType: "line" });
    const o = inst.chart.options;
    expect(global.ApexCharts).toHaveBeenCalledTimes(1);
    expect(o.chart.type).toBe("line");
    expect(o.series).toHaveLength(1);
    expect(o.series[0]).toMatchObject({ name: "WTI", type: "line" });
    expect(o.series[0].data[0]).toEqual({ x: inst.series[0].x, y: 100 });
    expect(o.series[0].data.at(-1).y).toBe(129);
    expect(o.stroke.curve).toBe("monotoneCubic");
    expect(o.fill.opacity).toBe(1);
    expect(typeof o.tooltip.custom).toBe("function");
    // The ApexStock-only key never reaches ApexCharts.
    expect("chartType" in o).toBe(false);
    // The rest of the base is kept (height, events, the theme's tooltip).
    expect(o.chart.height).toBe(inst.mainChartOptions.chart.height);
    expect(o.tooltip.theme).toBe("light");

    inst.render();
    // No update replaced the series or the type: the first render was it.
    expect(updates(inst).some((u) => u && (u.series || u.chart?.type))).toBe(
      false
    );
    expect(inst.chartSwitch.currentType).toBe("line");
    expect(activeOptions(inst).map((o) => o.dataset.type)).toEqual(["line"]);
    expect(inst.getState().chartType).toBe("line");
  });

  it("keeps mainChartOptions the candlestick base", () => {
    const inst = makeInstance({ chartType: "area" });
    expect(inst.mainChartOptions.chart.type).toBe("candlestick");
    expect(inst.mainChartOptions.series[0].data[0].y).toHaveLength(4);
    expect("chartType" in inst.mainChartOptions).toBe(false);
  });

  it("draws the first render exactly as a switch to that type would", () => {
    const strip = (o) => JSON.parse(JSON.stringify(o));
    for (const type of ChartSwitch.TYPES.filter((t) => t !== "candlestick")) {
      document.body.innerHTML = "";
      const built = makeInstance({ chartType: type });
      const first = built.chart.options;

      const switched = makeInstance();
      switched.render();
      switched.chartSwitch.changeChartType(type);
      const sent = lastSeriesUpdate(switched);

      for (const key of ["series", "chart", "plotOptions", "stroke", "fill"]) {
        const want = strip(sent[key]);
        const got = strip(first[key]);
        if (key === "chart") expect(got.type).toBe(want.type);
        else if (key === "plotOptions")
          expect(got.candlestick).toMatchObject(want.candlestick);
        else expect(got).toEqual(want);
      }
    }
  });

  it("takes each type the switch offers, in any case", () => {
    expect(ChartSwitch.TYPES).toEqual([
      "candlestick",
      "heikinashi",
      "renko",
      "ohlc",
      "stepline",
      "line",
      "area",
      "bar",
    ]);
    expect(makeInstance({ chartType: "Area" }).chart.options.chart.type).toBe(
      "area"
    );
    const ohlc = makeInstance({ chartType: "ohlc" }).chart.options;
    expect(ohlc.chart.type).toBe("candlestick");
    expect(ohlc.plotOptions.candlestick.type).toBe("ohlc");
    const step = makeInstance({ chartType: "stepline" }).chart.options;
    expect(step.chart.type).toBe("line");
    expect(step.stroke.curve).toBe("stepline");
    expect(makeInstance({ chartType: "bar" }).chart.options.chart.type).toBe(
      "bar"
    );
  });

  it("warns on an unknown type and draws candlestick", () => {
    const warn = vi.spyOn(Utils, "warn").mockImplementation(() => {});
    const inst = makeInstance({ chartType: "pie" });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"pie"'));
    expect(inst.initialChartType).toBe("candlestick");
    expect(inst.chart.options).toBe(inst.mainChartOptions);
  });

  it("names a transform's series after it, and the price after a switch", () => {
    const inst = makeInstance({ chartType: "heikinashi" });
    expect(inst.chart.options.series[0].name).toBe("Heikin-Ashi");
    // The mock's live config carries the transform's name, as ApexCharts'.
    inst.render();
    expect(inst.chartSwitch.priceSeriesName).toBe("WTI");
    inst.chartSwitch.changeChartType("line");
    expect(lastSeriesUpdate(inst).series[0].name).toBe("WTI");
  });

  it("shows the Renko brick-size control for a chart built as Renko", () => {
    const inst = makeInstance({ chartType: "renko" });
    inst.render();
    const ctl = inst.chartSwitch.renkoSettingsControl;
    expect(ctl).toBeTruthy();
    // The control hides itself when it is created; a Renko chart shows it.
    expect(ctl.element.style.display).toBe("block");
    expect(inst.chart.options.plotOptions.candlestick.renkoBrickSize).toBe(0.3);
  });

  it("reports the type it will draw from getState() before render()", () => {
    expect(makeInstance({ chartType: "line" }).getState().chartType).toBe(
      "line"
    );
    expect(makeInstance().getState().chartType).toBe("candlestick");
  });

  it("marks a switch made from code in the menu", () => {
    const inst = makeInstance();
    inst.render();
    inst.chartSwitch.changeChartType("area");
    expect(activeOptions(inst).map((o) => o.dataset.type)).toEqual(["area"]);
    // setState switches through the same path.
    inst.setState({ ...inst.getState(), chartType: "ohlc" });
    expect(activeOptions(inst).map((o) => o.dataset.type)).toEqual(["ohlc"]);
  });

  it("switches to a chartType passed to update(), and keeps it out of ApexCharts", () => {
    const inst = makeInstance({ chartType: "line" });
    inst.render();
    inst.update({ chartType: "area" });
    expect(inst.chartSwitch.currentType).toBe("area");
    expect(activeOptions(inst).map((o) => o.dataset.type)).toEqual(["area"]);
    expect(lastSeriesUpdate(inst).chart.type).toBe("area");
    expect(updates(inst).every((u) => !u || !("chartType" in u))).toBe(true);

    // Back to candlestick, with new data in the same call.
    const fresh = ohlcData().slice(0, 10);
    inst.update({ chartType: "Candlestick", series: [{ data: fresh }] });
    expect(inst.chartSwitch.currentType).toBe("candlestick");
    expect(lastSeriesUpdate(inst).chart.type).toBe("candlestick");
    expect(lastSeriesUpdate(inst).series[0].data).toEqual(fresh);
  });

  it("leaves a menu switch alone when update() sends the same chartType again", () => {
    // A framework wrapper forwards the whole options object on any change.
    const options = { chartType: "line" };
    const inst = makeInstance(options);
    inst.render();
    inst.chartSwitch.changeChartType("area"); // the reader picks Area
    inst.update({ ...options, chart: { height: 420 } });
    expect(inst.chartSwitch.currentType).toBe("area");
    expect(lastSeriesUpdate(inst).chart.type).toBe("area");
  });

  it("ignores an unknown type passed to changeChartType", () => {
    const warn = vi.spyOn(Utils, "warn").mockImplementation(() => {});
    const inst = makeInstance();
    inst.render();
    const before = inst.chart.updateOptions.mock.calls.length;
    inst.chartSwitch.changeChartType("pie");
    expect(warn).toHaveBeenCalled();
    expect(inst.chartSwitch.currentType).toBe("candlestick");
    expect(inst.chart.updateOptions.mock.calls.length).toBe(before);
  });
});

describe("a theme change keeps the chart type", () => {
  it("redraws a line chart as a line, not as candles", () => {
    const inst = makeInstance({ chartType: "line" });
    inst.render();
    inst.updateTheme("dark");
    const sent = lastSeriesUpdate(inst);
    expect(sent.chart.type).toBe("line");
    expect(sent.series[0].type).toBe("line");
    expect(sent.series[0].data[0].y).toBe(100);
    expect(sent.theme.mode).toBe("dark");
    inst.setThemePreset("mint");
    expect(lastSeriesUpdate(inst).chart.type).toBe("line");
  });

  it("pins the candlestick payload of a theme change", () => {
    const inst = makeInstance();
    inst.render();
    inst.updateTheme("dark");
    const sent = lastSeriesUpdate(inst);
    expect(sent.chart.type).toBe("candlestick");
    expect(sent.series[0].data[0].y).toHaveLength(4);
    expect(sent.tooltip.custom).toBeUndefined();
  });

  it("keeps the height the layout gave the chart, not the widget's", () => {
    // 400px in all: 370 for the chart, 30 for ApexStock's x-axis strip. The
    // theme payload sent 400, so the plot's bottom went under the strip.
    const inst = makeInstance();
    inst.render();
    const chart = inst.chart;
    chart.updateOptions.mockImplementation((o) => {
      if (o && o.chart && o.chart.height)
        chart.w.config.chart.height = o.chart.height;
      return Promise.resolve();
    });
    inst.updateAllChartHeights();
    expect(chart.w.config.chart.height).toBe(370);
    inst.updateTheme("dark");
    expect(lastSeriesUpdate(inst).chart.height).toBe(370);
    inst.setThemePreset("mint");
    expect(lastSeriesUpdate(inst).chart.height).toBe(370);
    expect(chart.w.config.chart.height).toBe(370);
  });

  it("redraws a candlestick chart with the data on screen, not the construction data", () => {
    const inst = makeInstance();
    inst.render();
    const fresh = ohlcData().slice(0, 12);
    inst.update({ series: [{ name: "WTI", data: fresh }] });
    inst.updateTheme("dark");
    expect(lastSeriesUpdate(inst).series[0].data).toEqual(fresh);
    expect(lastSeriesUpdate(inst).series[0].name).toBe("WTI");

    // A preset change redraws from the same base.
    inst.setThemePreset("mint");
    expect(lastSeriesUpdate(inst).series[0].data).toEqual(fresh);
  });

  it("keeps bars that appendData() added through a theme change", () => {
    const inst = makeInstance();
    inst.render();
    // The mock keeps no series; appendData reads the price from it.
    inst.chart.w.config.series = [{ name: "WTI", data: inst.series }];
    const next = { x: new Date(2024, 0, 31).getTime(), y: [1, 2, 0.5, 1.5] };
    inst.appendData(next);
    inst.updateTheme("dark");
    const data = lastSeriesUpdate(inst).series[0].data;
    expect(data).toHaveLength(31);
    expect(data.at(-1)).toEqual(next);
  });
});

describe("the line curve keeps the page's stroke.curve", () => {
  const switchCurve = (inst, type) => {
    inst.chartSwitch.changeChartType(type);
    return lastSeriesUpdate(inst).stroke.curve;
  };

  it("pins the default: monotoneCubic for line and area", () => {
    const inst = makeInstance();
    inst.render();
    expect(switchCurve(inst, "line")).toBe("monotoneCubic");
    expect(switchCurve(inst, "area")).toBe("monotoneCubic");
  });

  it("uses a curve passed at construction", () => {
    const inst = makeInstance({ stroke: { curve: "straight" } });
    inst.render();
    expect(switchCurve(inst, "line")).toBe("straight");
    expect(switchCurve(inst, "area")).toBe("straight");
    // A step line always steps.
    expect(switchCurve(inst, "stepline")).toBe("stepline");
  });

  it("uses it on the first render of a line chart", () => {
    const inst = makeInstance({
      chartType: "line",
      stroke: { curve: "straight" },
    });
    expect(inst.chart.options.chart.type).toBe("line");
    expect(inst.chart.options.stroke.curve).toBe("straight");
  });

  it("uses a curve passed to update()", () => {
    const inst = makeInstance({ chartType: "line" });
    inst.render();
    inst.update({ stroke: { curve: "smooth" } });
    expect(lastSeriesUpdate(inst).stroke.curve).toBe("smooth");
    expect(switchCurve(inst, "area")).toBe("smooth");
  });

  it("uses a curve, tooltip and axis formatter passed to updateChartOptions()", () => {
    const inst = makeInstance();
    inst.render();
    const custom = () => "<div>mine</div>";
    const yFmt = (v) => `$${v}`;
    inst.updateChartOptions({
      stroke: { curve: "straight" },
      tooltip: { custom },
      yaxis: { labels: { formatter: yFmt } },
    });
    expect(switchCurve(inst, "line")).toBe("straight");
    expect(lastSeriesUpdate(inst).tooltip.custom).toBe(custom);
    // The line tooltip's value formatter is the page's axis formatter.
    expect(ChartSwitch.valueFormatter(inst, lineW(inst), 0)).toBe(yFmt);
  });
});

describe("the line tooltip", () => {
  const tooltipOf = (inst) => inst.chart.options.tooltip.custom;

  it("shows the bar's date and the value with 2 decimals by default", () => {
    const inst = makeInstance({ chartType: "line" });
    inst.render();
    const html = tooltipOf(inst)({
      seriesIndex: 0,
      dataPointIndex: 2,
      w: lineW(inst),
    });
    expect(html).toContain("Jan 03, 2024");
    expect(html).toContain("WTI: <strong>102.00</strong>");
    expect(html).toContain("apexcharts-custom-tooltip");
  });

  it("prints the date as the x-axis crosshair label does", () => {
    const inst = makeInstance({ chartType: "area" });
    inst.render();
    const html = tooltipOf(inst)({
      seriesIndex: 0,
      dataPointIndex: 0,
      w: lineW(inst),
    });
    const label = inst.xaxis.formatAxisDate(
      new Date(inst.series[0].x),
      inst.xaxis.crosshairFormat()
    );
    expect(html).toContain(
      `<div class="apexstock-tooltip-date">${label}</div>`
    );
  });

  it("does not take ApexStock's own axis formatter for the page's", () => {
    const inst = makeInstance({ chartType: "line" });
    inst.render();
    // The live axis (the w above) carries a formatter the page never passed.
    const html = tooltipOf(inst)({
      seriesIndex: 0,
      dataPointIndex: 0,
      w: lineW(inst),
    });
    expect(html).not.toContain("axis 100");
    expect(html).toContain("<strong>100.00</strong>");
  });

  it("formats the value with the page's y-axis formatter", () => {
    const inst = makeInstance({
      chartType: "line",
      yaxis: { labels: { formatter: (v) => `$${Number(v).toFixed(1)}` } },
    });
    inst.render();
    const html = tooltipOf(inst)({
      seriesIndex: 0,
      dataPointIndex: 1,
      w: lineW(inst),
    });
    expect(html).toContain("<strong>$101.0</strong>");
  });

  it("prefers the page's tooltip.y.formatter, and takes its tooltip.x.formatter", () => {
    const y = vi.fn((v) => `y=${v}`);
    const inst = makeInstance({
      chartType: "line",
      yaxis: { labels: { formatter: (v) => `axis ${v}` } },
      tooltip: { y: { formatter: y }, x: { formatter: (x) => `day ${x}` } },
    });
    inst.render();
    const w = lineW(inst);
    const html = tooltipOf(inst)({ seriesIndex: 0, dataPointIndex: 4, w });
    expect(html).toContain("<strong>y=104</strong>");
    expect(html).toContain(`day ${inst.series[4].x}`);
    expect(y).toHaveBeenCalledWith(
      104,
      expect.objectContaining({ seriesIndex: 0, dataPointIndex: 4, w })
    );
  });

  it("formats a comparison line with the axis it sits on", () => {
    const inst = makeInstance({ chartType: "line" });
    inst.render();
    const base = lineW(inst);
    const w = {
      globals: {
        ...base.globals,
        series: [base.globals.series[0], [5.25]],
        seriesX: [base.globals.seriesX[0], [inst.series[0].x]],
        seriesYAxisReverseMap: [0, 1],
      },
      config: {
        ...base.config,
        series: [
          base.config.series[0],
          { name: "SPY", data: [{ x: inst.series[0].x, y: 5.25 }] },
        ],
        yaxis: [{}, { labels: { formatter: (v) => `${v}%` } }],
      },
    };
    const html = tooltipOf(inst)({ seriesIndex: 1, dataPointIndex: 0, w });
    expect(html).toContain("SPY: <strong>5.25%</strong>");
  });

  it("shows nothing for a bar with no value", () => {
    const inst = makeInstance({ chartType: "line" });
    inst.render();
    const w = lineW(inst);
    w.globals.series[0][3] = null;
    expect(tooltipOf(inst)({ seriesIndex: 0, dataPointIndex: 3, w })).toBe("");
  });

  it("covers the switch to line, step line, area and column", () => {
    const inst = makeInstance();
    inst.render();
    for (const type of ["line", "stepline", "area", "bar"]) {
      inst.chartSwitch.changeChartType(type);
      const html = lastSeriesUpdate(inst).tooltip.custom({
        seriesIndex: 0,
        dataPointIndex: 0,
        w: lineW(inst),
      });
      expect(html).toContain("Jan 01, 2024");
      expect(html).toContain("<strong>100.00</strong>");
    }
  });

  it("keeps the OHLC box for the candle types", () => {
    const inst = makeInstance();
    inst.render();
    inst.chartSwitch.changeChartType("heikinashi");
    const w = {
      globals: {
        seriesCandleO: [[1]],
        seriesCandleH: [[2]],
        seriesCandleL: [[0.5]],
        seriesCandleC: [[1.5]],
        series: [[1.5]],
      },
      config: { chart: { type: "candlestick" }, series: [{ name: "HA" }] },
    };
    const html = lastSeriesUpdate(inst).tooltip.custom({
      seriesIndex: 0,
      dataPointIndex: 0,
      w,
    });
    expect(html).toContain('HA-Open: <span class="value">1.00</span>');
  });
});

describe("the page's tooltip.custom always wins", () => {
  it("on the first render of a line chart", () => {
    const custom = () => "mine";
    const inst = makeInstance({ chartType: "line", tooltip: { custom } });
    expect(inst.chart.options.chart.type).toBe("line");
    expect(inst.chart.options.tooltip.custom).toBe(custom);
  });

  it("on every switch, candle types included", () => {
    const custom = () => "mine";
    const inst = makeInstance({ tooltip: { custom } });
    inst.render();
    for (const type of ["line", "area", "heikinashi", "renko", "candlestick"]) {
      inst.chartSwitch.changeChartType(type);
      expect(lastSeriesUpdate(inst).tooltip.custom).toBe(custom);
    }
  });

  it("from update(), on the type on screen", () => {
    const custom = () => "later";
    const inst = makeInstance({ chartType: "area" });
    inst.render();
    inst.update({ tooltip: { custom } });
    expect(lastSeriesUpdate(inst).tooltip.custom).toBe(custom);
  });
});

describe("Renko keeps up with the price", () => {
  // Each brick went into the next free bar slot, and was dropped when none was
  // left. A volatile series makes several bricks a bar, so the bricks fell
  // behind the bars and were cut off at the right edge: on 40 years of daily
  // WTI closes the last brick read 20.96 against a last close of 89.53.
  const renko = (series, brick) =>
    ChartSwitch.prototype._convertToRenko.call({}, series, brick);
  const bars = (closes) => closes.map((c, i) => ({ x: i, y: [c, c, c, c] }));
  const pairs = (out) => out.map((b) => (b.y ? [b.open, b.close] : null));
  const lastBrick = (out) => out.filter((b) => b.y).at(-1);

  it("ends within one brick of the last close on a series that outruns its bars", () => {
    // 20 bars rising 50%: about 167 bricks of 0.3% for 20 slots.
    const closes = Array.from({ length: 20 }, (_, i) => 100 + (50 * i) / 19);
    const out = renko(bars(closes), 0.3);
    expect(out).toHaveLength(20);
    expect(Math.abs(lastBrick(out).close - 150)).toBeLessThan(0.3);
  });

  it("ends within one brick of the last close on real WTI closes", () => {
    const series = wtiBoth();
    const out = renko(series, 0.3);
    const size = 0.003 * series[0].y[3];
    expect(Math.abs(lastBrick(out).close - series.at(-1).y[3])).toBeLessThan(
      size
    );
    // Each bar keeps its own timestamp.
    out.forEach((b, i) => expect(b.x).toBe(series[i].x));
  });

  it("draws a bar's bricks one a slot while the slots after it are free, as before", () => {
    // Three bricks on bar 1, then three quiet bars.
    const out = renko(bars([100, 103.5, 103.6, 103.4, 103.5]), 1);
    expect(pairs(out)).toEqual([
      [100, 100],
      [100, 101],
      [101, 102],
      [102, 103],
      null,
    ]);
  });

  it("puts the bricks a bar has no slot for into one candle on its last slot", () => {
    // Three bricks on bar 1 and two on bar 2: one slot each.
    const out = renko(bars([100, 103.5, 105.5]), 1);
    expect(pairs(out)).toEqual([
      [100, 100],
      [100, 103],
      [103, 105],
    ]);
    expect(out[1].y).toEqual([100, 103, 100, 103]);
  });

  it("sizes the brick from the size of a first close at or below zero, and never loops on a zero brick", () => {
    // A brick of 10% of 10: the rise of 2.1 is two bricks, in bar 1's slot.
    expect(pairs(renko(bars([-10, -7.9]), 10))).toEqual([
      [-10, -10],
      [-10, -8],
    ]);
    expect(pairs(renko(bars([0, 0, 0]), 1))).toEqual([[0, 0], null, null]);
  });

  it("sizes the brick from the first non-zero close when the first close is exactly zero", () => {
    // A first close of 0 made a brick of 0, and the next move then looped
    // forever. The brick is 1% of 5, so each rise fills its bar's one slot.
    const out = pairs(renko(bars([0, 5, 10]), 1));
    expect(out).toHaveLength(3);
    expect(out[0]).toEqual([0, 0]);
    expect(out[1][0]).toBeCloseTo(0);
    expect(out[1][1]).toBeCloseTo(5);
    expect(out[2][0]).toBeCloseTo(5);
    expect(out[2][1]).toBeCloseTo(10);
  });
});

describe("the column type draws no value label over every bar", () => {
  // ApexCharts turns data labels on for a column chart by default: on a price
  // series that printed a number over each of thousands of bars, and drawing
  // them froze the page for seconds (past 90 on the full WTI series).
  it("turns ApexCharts' data labels off on the first render, every switch and a theme change", () => {
    const inst = makeInstance({ chartType: "bar" });
    expect(inst.chart.options.dataLabels).toEqual({ enabled: false });
    inst.render();
    inst.chartSwitch.changeChartType("line");
    expect(lastSeriesUpdate(inst).dataLabels).toEqual({ enabled: false });
    inst.chartSwitch.changeChartType("bar");
    expect(lastSeriesUpdate(inst).dataLabels).toEqual({ enabled: false });
    inst.updateTheme("dark");
    expect(lastSeriesUpdate(inst).dataLabels).toEqual({ enabled: false });
  });

  it("leaves dataLabels the page passed alone", () => {
    const inst = makeInstance({
      chartType: "bar",
      dataLabels: { enabled: true },
    });
    expect(inst.chart.options.dataLabels).toEqual({ enabled: true });
    inst.render();
    inst.chartSwitch.changeChartType("line");
    inst.chartSwitch.changeChartType("bar");
    expect(lastSeriesUpdate(inst)).not.toHaveProperty("dataLabels");
  });
});

describe("chartType passed to update(), again", () => {
  it("ignores an unknown type, warning once however often it is sent", () => {
    const warn = vi.spyOn(Utils, "warn").mockImplementation(() => {});
    const inst = makeInstance({ chartType: "line" });
    inst.render();
    // "Column" is the menu's label for "bar"; a wrapper sends it every render.
    inst.update({ chartType: "column" });
    inst.update({ chartType: "column", chart: { height: 420 } });
    inst.update({ chartType: "column" });
    expect(inst.chartSwitch.currentType).toBe("line");
    expect(lastSeriesUpdate(inst).chart.type).toBe("line");
    expect(
      warn.mock.calls.filter((c) => String(c[0]).includes('"column"'))
    ).toHaveLength(1);
    // A known type still switches.
    inst.update({ chartType: "area" });
    expect(inst.chartSwitch.currentType).toBe("area");
  });

  it("keeps a menu pick when update() sends again a type it switched to", () => {
    const inst = makeInstance({ chartType: "line" });
    inst.render();
    inst.update({ chartType: "bar" });
    expect(inst.chartSwitch.currentType).toBe("bar");
    inst.chartSwitch.changeChartType("area"); // the reader picks Area
    inst.update({ chartType: "bar", chart: { height: 420 } });
    expect(inst.chartSwitch.currentType).toBe("area");
  });
});

describe("a price series name passed to update()", () => {
  it("names the price on a candlestick chart through a theme change and a switch", () => {
    const inst = makeInstance();
    inst.render();
    inst.update({ series: [{ name: "Brent", data: ohlcData().slice(0, 10) }] });
    inst.updateTheme("dark");
    expect(lastSeriesUpdate(inst).series[0].name).toBe("Brent");
    inst.chartSwitch.changeChartType("line");
    expect(lastSeriesUpdate(inst).series[0].name).toBe("Brent");
  });

  it("names the price on a line chart at once", () => {
    const inst = makeInstance({ chartType: "line" });
    inst.render();
    inst.update({ series: [{ name: "Brent", data: ohlcData() }] });
    expect(lastSeriesUpdate(inst).series[0].name).toBe("Brent");
    inst.setThemePreset("mint");
    expect(lastSeriesUpdate(inst).series[0].name).toBe("Brent");
  });
});

describe("setState() before render()", () => {
  it("draws the state's chartType on the first render, with its zoom", () => {
    const inst = makeInstance();
    const zoom = { minX: ohlcData()[5].x, maxX: ohlcData()[20].x };
    inst.setState({ chartType: "line", zoom });
    expect(inst.getState().chartType).toBe("line");
    expect(inst.chart.options.chart.type).toBe("line");
    // The type the chart was built with is still the option's.
    expect(inst.initialChartType).toBe("candlestick");
    inst.render();
    expect(inst.chart.render).toHaveBeenCalledTimes(1);
    expect(inst.chartSwitch.currentType).toBe("line");
    expect(activeOptions(inst).map((o) => o.dataset.type)).toEqual(["line"]);
    expect(inst.getState().chartType).toBe("line");
  });

  it("warns on an unknown chartType and leaves the first type alone", () => {
    const warn = vi.spyOn(Utils, "warn").mockImplementation(() => {});
    const inst = makeInstance({ chartType: "area" });
    inst.setState({ chartType: "column" });
    expect(warn).toHaveBeenCalled();
    inst.render();
    expect(inst.chartSwitch.currentType).toBe("area");
  });
});

describe("the chartTypeChange event", () => {
  /** Every chartTypeChange payload `inst` fires from now on. */
  const listen = (inst) => {
    const seen = [];
    inst.on("chartTypeChange", (e) => seen.push(e));
    return seen;
  };
  const pick = (inst, type) =>
    inst.primaryToolbar
      .querySelector(`.apexstock-chart-type-option[data-type="${type}"]`)
      .click();

  it("never fires at construction, render or for a chart built as a type", () => {
    for (const chartType of [undefined, "line", "renko"]) {
      const inst = makeInstance(chartType ? { chartType } : {});
      const seen = listen(inst);
      inst.render();
      expect(seen).toEqual([]);
    }
  });

  it("fires once for a pick from the menu, with source menu", () => {
    const inst = makeInstance();
    const seen = listen(inst);
    inst.render();
    pick(inst, "line");
    expect(seen).toEqual([{ type: "line", source: "menu" }]);
    // Picking the type on screen again is no change.
    pick(inst, "line");
    expect(seen).toHaveLength(1);
    // The type is on the chart by the time the event fires.
    const at = [];
    inst.on("chartTypeChange", () => at.push(inst.getState().chartType));
    pick(inst, "area");
    expect(at).toEqual(["area"]);
  });

  it("fires once for changeChartType() and update({ chartType }), with source api", () => {
    const inst = makeInstance({ chartType: "line" });
    const seen = listen(inst);
    inst.render();
    inst.chartSwitch.changeChartType("area");
    inst.chartSwitch.changeChartType("area");
    inst.update({ chartType: "bar" });
    // The same chartType again, or one already on screen, is no change.
    inst.update({ chartType: "bar", chart: { height: 420 } });
    expect(seen).toEqual([
      { type: "area", source: "api" },
      { type: "bar", source: "api" },
    ]);
  });

  it("does not fire for an update() whose chartType is already on screen", () => {
    const inst = makeInstance();
    const seen = listen(inst);
    inst.render();
    pick(inst, "area");
    // The page now passes the type the reader picked: nothing changes.
    inst.update({ chartType: "area" });
    expect(seen).toEqual([{ type: "area", source: "menu" }]);
  });

  it("fires once for setState, with source state, after render and before it", () => {
    const inst = makeInstance();
    const seen = listen(inst);
    inst.render();
    inst.setState({ chartType: "ohlc" });
    inst.setState({ chartType: "ohlc" });
    expect(seen).toEqual([{ type: "ohlc", source: "state" }]);

    const early = makeInstance({ chartType: "area" });
    const before = listen(early);
    early.setState({ chartType: "area" }); // the type it will draw: no change
    early.setState({ chartType: "line" });
    early.render();
    expect(before).toEqual([{ type: "line", source: "state" }]);
  });

  it("does not fire for redraws of the same type", () => {
    const inst = makeInstance({ chartType: "renko" });
    const seen = listen(inst);
    inst.render();
    // A theme change, a preset, an option-only update() and new data all
    // redraw the type on screen.
    inst.updateTheme("dark");
    inst.setThemePreset("mint");
    inst.update({ chart: { height: 420 } });
    inst.update({ series: [{ data: ohlcData().slice(0, 20) }] });
    // So does a new Renko brick size.
    inst.chartSwitch.renkoSettingsControl.options.onChange("brick-size", 0.5);
    expect(seen).toEqual([]);
  });

  it("takes an update({ chartType }) made before render() as the first type, with source api", () => {
    const inst = makeInstance();
    const seen = listen(inst);
    inst.update({ chartType: "line" });
    expect(seen).toEqual([{ type: "line", source: "api" }]);
    expect(inst.getState().chartType).toBe("line");
    expect(inst.chart.options.chart.type).toBe("line");
    inst.render();
    expect(inst.chartSwitch.currentType).toBe("line");
    // The same value again, after render, is no change.
    inst.update({ chartType: "line" });
    expect(inst.chartSwitch.currentType).toBe("line");
    // A new one still switches.
    inst.update({ chartType: "area" });
    expect(inst.chartSwitch.currentType).toBe("area");
    expect(seen).toEqual([
      { type: "line", source: "api" },
      { type: "area", source: "api" },
    ]);
  });

  it("reads a type in any case from setState() and changeChartType(), before and after render()", () => {
    const warn = vi.spyOn(Utils, "warn").mockImplementation(() => {});
    const before = makeInstance();
    const early = listen(before);
    before.setState({ chartType: "Line" });
    before.render();
    expect(before.chartSwitch.currentType).toBe("line");
    expect(early).toEqual([{ type: "line", source: "state" }]);

    const after = makeInstance();
    const late = listen(after);
    after.render();
    after.setState({ chartType: "Line" });
    expect(after.chartSwitch.currentType).toBe("line");
    // The type on screen, in another case, is no change.
    after.setState({ chartType: "LINE" });
    after.chartSwitch.changeChartType("AREA");
    expect(after.chartSwitch.currentType).toBe("area");
    expect(late).toEqual([
      { type: "line", source: "state" },
      { type: "area", source: "api" },
    ]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("does not fire for an unknown type", () => {
    vi.spyOn(Utils, "warn").mockImplementation(() => {});
    const inst = makeInstance();
    const seen = listen(inst);
    inst.render();
    inst.chartSwitch.changeChartType("pie");
    inst.update({ chartType: "pie" });
    inst.setState({ chartType: "pie" });
    expect(seen).toEqual([]);
  });
});
