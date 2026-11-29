// @vitest-environment jsdom
//
// setState as a reconcile, not a rebuild:
// - a state that omits a key leaves that part of the chart as it is, while an
//   explicit empty value clears it, so a preset can carry only what it changes;
// - indicators and panes that the state does not change are left standing
//   rather than torn down and built again;
// - getState() -> setState() -> getState() is byte-identical.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import ApexStock from "../src/ApexStock.js";
import StateSerializer from "../src/core/StateSerializer.js";

function ohlcData(n = 60) {
  return Array.from({ length: n }, (_, i) => ({
    x: Date.UTC(2020, 0, i + 1),
    y: [10 + i, 12 + i, 9 + i, 11 + i],
    v: 1000 + i,
  }));
}

/** Every ApexCharts instance the mock has built, main chart first. */
let built = [];

function installApexChartsMock() {
  built = [];
  global.ApexCharts = vi.fn(function (el, opts) {
    const inst = {
      el,
      options: opts,
      w: {
        globals: {
          chartID: "chart",
          dataPoints: 60,
          minX: Date.UTC(2020, 0, 1),
          maxX: Date.UTC(2020, 1, 29),
        },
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
      updateOptions: vi.fn(() => Promise.resolve()),
      removeAnnotation: vi.fn(),
      addYaxisAnnotation: vi.fn(),
      addXaxisAnnotation: vi.fn(),
      addPointAnnotation: vi.fn(),
      zoomX: vi.fn(function (min, max) {
        inst.w.globals.minX = min;
        inst.w.globals.maxX = max;
      }),
    };
    built.push(inst);
    return inst;
  });
}

function makeInstance() {
  const parent = document.createElement("div");
  const container = document.createElement("div");
  parent.appendChild(container);
  document.body.appendChild(parent);
  const inst = new ApexStock(container, {
    chart: { height: 500 },
    theme: { mode: "light" },
    series: [{ name: "Price", data: ohlcData() }],
  });
  inst.render();
  return inst;
}

const peer = (base) => ohlcData().map((p, i) => ({ x: p.x, y: base + i }));

/** A chart with something in every key of the state. */
function populate(inst) {
  inst.updateIndicator("moving average");
  inst.oscillatorSettings.indicatorParams.rsi = { period: 21 };
  inst.updateIndicator("rsi");
  inst.updateIndicator("drawdown");
  inst.setPaneHeightRatio("drawdown", 2);
  inst.addDrawing({
    type: "horizontalLine",
    points: [{ y: 0 }],
    color: "#c00",
    locked: true,
  });
  inst.addEventMarker({ x: Date.UTC(2020, 0, 10), type: "news", label: "A" });
  inst.addAnnotation({ type: "yLine", y: 30, label: "line" });
  inst.addPriceLine({ price: 40, type: "alert", label: "alert" });
  inst.setPriceScale("logarithmic", { logBase: 2 });
  inst.addComparison({ name: "PEER", data: peer(50), color: "#abcdef" });
  inst.setComparisonMode("indexed");
  inst.setVisibleRange(Date.UTC(2020, 0, 5), Date.UTC(2020, 0, 25));
}

describe("setState round trip", () => {
  let inst;
  beforeEach(() => {
    installApexChartsMock();
    inst = makeInstance();
  });
  afterEach(() => {
    document.body.innerHTML = "";
    delete global.ApexCharts;
  });

  it("getState -> setState -> getState is byte-identical", () => {
    populate(inst);
    const before = JSON.stringify(inst.getState());
    inst.setState(JSON.parse(before));
    expect(JSON.stringify(inst.getState())).toBe(before);
    // And once more, from a state that has been through itself.
    inst.setState(inst.getState());
    expect(JSON.stringify(inst.getState())).toBe(before);
  });

  it("restores a full state on a fresh chart to the same JSON", () => {
    populate(inst);
    const saved = JSON.stringify(inst.getState());
    const other = makeInstance();
    other.on("comparisonRestoreNeeded", ({ names }) =>
      names.forEach((name) => other.addComparison({ name, data: peer(50) }))
    );
    other.setState(JSON.parse(saved));
    expect(JSON.stringify(other.getState())).toBe(saved);
  });
});

describe("setState with a partial state", () => {
  let inst;
  beforeEach(() => {
    installApexChartsMock();
    inst = makeInstance();
    populate(inst);
  });
  afterEach(() => {
    document.body.innerHTML = "";
    delete global.ApexCharts;
  });

  it("an empty object changes nothing", () => {
    const before = JSON.stringify(inst.getState());
    inst.setState({});
    expect(JSON.stringify(inst.getState())).toBe(before);
  });

  it("a state with only a zoom keeps every drawing, marker and pane", () => {
    const before = inst.getState();
    inst.setState({
      zoom: { minX: Date.UTC(2020, 0, 2), maxX: Date.UTC(2020, 0, 9) },
    });
    const after = inst.getState();
    expect(after.zoom).toEqual({
      minX: Date.UTC(2020, 0, 2),
      maxX: Date.UTC(2020, 0, 9),
    });
    expect({ ...after, zoom: null }).toEqual({ ...before, zoom: null });
  });

  it.each([
    ["drawings", (c) => c.getDrawings().length],
    ["eventMarkers", (c) => c.getEventMarkers().length],
    ["annotations", (c) => c.getAnnotations().length],
    ["priceLines", (c) => c.getPriceLines().length],
    ["indicators", (c) => Object.keys(c.indicatorChartMap).length],
  ])("omitting %s leaves it as it is; [] clears it", (key, count) => {
    const n = count(inst);
    expect(n).toBeGreaterThan(0);
    const rest = inst.getState();
    delete rest[key];
    inst.setState(rest);
    expect(count(inst)).toBe(n);
    inst.setState({ [key]: [] });
    expect(count(inst)).toBe(0);
  });

  it("omitting panes keeps the ratios; null clears them", () => {
    inst.setState({ indicators: inst.getState().indicators });
    expect(inst.getPaneHeightRatios()).toEqual({
      drawdown: { heightRatio: 2 },
    });
    inst.setState({ panes: null });
    expect(inst.getPaneHeightRatios()).toEqual({});
  });

  it("omitting priceScale keeps it; null resets it to linear", () => {
    inst.setState({ chartType: "candlestick" });
    expect(inst.getPriceScale().mode).toBe("logarithmic");
    inst.setState({ priceScale: null });
    expect(inst.getPriceScale().mode).toBe("linear");
  });

  it("omitting comparison keeps it; null clears it", () => {
    inst.setState({ drawings: [] });
    expect(inst.getComparisons().map((c) => c.name)).toEqual(["PEER"]);
    expect(inst.getComparisonMode()).toBe("indexed");
    inst.setState({ comparison: null });
    expect(inst.getComparisons()).toEqual([]);
  });

  it("omitting theme or chartType leaves them", () => {
    inst.updateTheme("dark");
    inst.chartSwitch.changeChartType("line");
    inst.setState({ drawings: [] });
    expect(inst.getTheme()).toBe("dark");
    expect(inst.chartSwitch.currentType).toBe("line");
  });

  it("migrateState still fills every key, so its output is a full state", () => {
    const full = ApexStock.migrateState({ version: 1, zoom: null });
    inst.setState(full);
    expect(inst.getDrawings()).toEqual([]);
    expect(Object.keys(inst.indicatorChartMap)).toEqual([]);
  });
});

describe("setState keeps unchanged indicators and panes standing", () => {
  let inst;
  beforeEach(() => {
    installApexChartsMock();
    inst = makeInstance();
    populate(inst);
  });
  afterEach(() => {
    document.body.innerHTML = "";
    delete global.ApexCharts;
  });

  const panes = (c) => ({
    rsi: c.indicatorChartMap.rsi,
    drawdown: c.indicatorChartMap.drawdown,
  });

  it("re-applying the current state builds and destroys nothing", () => {
    const before = panes(inst);
    const builtBefore = built.length;
    const toggles = [];
    inst.on("indicatorToggle", (e) => toggles.push(e));
    const remove = vi.spyOn(inst, "removeIndicator");
    const add = vi.spyOn(inst, "updateIndicator");
    const ratio = vi.spyOn(inst, "setPaneHeightRatio");

    inst.setState(inst.getState());

    expect(panes(inst)).toEqual(before);
    expect(built.length).toBe(builtBefore);
    expect(before.rsi.destroy).not.toHaveBeenCalled();
    expect(before.drawdown.destroy).not.toHaveBeenCalled();
    // The moving-average overlay was not pulled out and pushed back either.
    expect(remove).not.toHaveBeenCalled();
    expect(add).not.toHaveBeenCalled();
    expect(toggles).toEqual([]);
    // An unchanged pane ratio does not re-apportion the heights.
    expect(ratio).not.toHaveBeenCalled();
  });

  it("updates an indicator whose params changed in place, and keeps the ones after it", () => {
    const before = panes(inst);
    const builtBefore = built.length;
    const toggles = [];
    inst.on("indicatorToggle", (e) => toggles.push(e));
    const state = inst.getState();
    state.indicators = state.indicators.map((e) =>
      e.key === "rsi" ? { ...e, params: { period: 9 } } : e
    );
    before.rsi.updateSeries.mockClear();
    inst.setState(state);

    // RSI keeps its pane and takes the new data, as setIndicatorParams does.
    expect(inst.indicatorChartMap.rsi).toBe(before.rsi);
    expect(before.rsi.destroy).not.toHaveBeenCalled();
    expect(before.rsi.updateSeries).toHaveBeenCalledTimes(1);
    expect(inst.oscillatorSettings.indicatorParams.rsi).toEqual({ period: 9 });
    // The drawdown pane after it was not torn down to keep the order.
    expect(inst.indicatorChartMap.drawdown).toBe(before.drawdown);
    expect(before.drawdown.destroy).not.toHaveBeenCalled();
    expect(built.length).toBe(builtBefore);
    expect(toggles).toEqual([]);
    expect(inst.getState().indicators).toEqual(state.indicators);
  });

  it("rebuilds from an indicator that cannot change in place, to keep the order", () => {
    const before = panes(inst);
    const state = inst.getState();
    state.indicators = state.indicators.map((e) =>
      e.key === "rsi" ? { ...e, params: { period: 9 } } : e
    );
    vi.spyOn(inst, "_updateIndicatorInPlace").mockReturnValue(false);
    inst.setState(state);

    expect(before.rsi.destroy).toHaveBeenCalledTimes(1);
    expect(inst.indicatorChartMap.rsi).not.toBe(before.rsi);
    expect(inst.oscillatorSettings.indicatorParams.rsi).toEqual({ period: 9 });
    // drawdown came after rsi, so it is rebuilt to keep the state's order.
    expect(before.drawdown.destroy).toHaveBeenCalledTimes(1);
    expect(inst.getState().indicators.map((e) => e.key)).toEqual(
      state.indicators.map((e) => e.key)
    );
  });

  it("keeps a leading run of unchanged indicators when a later one changes", () => {
    const before = panes(inst);
    const state = inst.getState();
    // Drop the last indicator: everything before it stays.
    state.indicators = state.indicators.filter((e) => e.key !== "drawdown");
    inst.setState(state);
    expect(inst.indicatorChartMap.rsi).toBe(before.rsi);
    expect(before.rsi.destroy).not.toHaveBeenCalled();
    expect(before.drawdown.destroy).toHaveBeenCalledTimes(1);
    expect(inst.indicatorChartMap.drawdown).toBeUndefined();
  });

  it("rebuilds to honor a new order, so the state's order is what results", () => {
    const state = inst.getState();
    const order = ["drawdown", "rsi", "moving average"];
    state.indicators = order.map((k) =>
      state.indicators.find((e) => e.key === k)
    );
    inst.setState(state);
    expect(inst.getState().indicators.map((e) => e.key)).toEqual(order);
  });

  it("an entry with no params keeps the live params and the live indicator", () => {
    const before = panes(inst);
    inst.setState({
      indicators: [
        { key: "moving average" },
        { key: "rsi" },
        { key: "drawdown" },
      ],
    });
    expect(inst.indicatorChartMap.rsi).toBe(before.rsi);
    expect(inst.oscillatorSettings.indicatorParams.rsi).toEqual({ period: 21 });
  });

  it("params compare by value, not by key order", () => {
    inst.setIndicatorParams("bollinger bands", { period: 20, stdDev: 2 });
    const live = panes(inst);
    const update = vi.spyOn(inst, "_updateIndicatorInPlace");
    const state = inst.getState();
    // The same params with their keys the other way round.
    state.indicators = state.indicators.map((e) =>
      e.key === "bollinger bands"
        ? { ...e, params: { stdDev: 2, period: 20 } }
        : e
    );
    inst.setState(state);
    expect(update).not.toHaveBeenCalled();
    expect(panes(inst)).toEqual(live);
    // And the stored copy takes the state's key order, as a rebuild did.
    const bb = inst
      .getState()
      .indicators.find((e) => e.key === "bollinger bands");
    expect(Object.keys(bb.params)).toEqual(["stdDev", "period"]);
  });

  it("changes a pane ratio without touching the panes themselves", () => {
    const before = panes(inst);
    inst.setState({ panes: { drawdown: { heightRatio: 3 } } });
    expect(inst.getPaneHeightRatios()).toEqual({
      drawdown: { heightRatio: 3 },
    });
    expect(panes(inst)).toEqual(before);
    expect(before.drawdown.destroy).not.toHaveBeenCalled();
  });

  it("keeps an overlay whose params changed in its place among the series", () => {
    // Updated in place, its series went to the end of the list, so it drew
    // over the overlays and comparison lines that came after it.
    inst.updateIndicator("exponential moving average");
    const order = () => inst.chart.w.config.series.map((s) => s.name);
    const before = order();
    expect(before.indexOf("Moving Average")).toBeGreaterThan(0);
    expect(before.indexOf("Moving Average")).toBeLessThan(
      before.indexOf("EMA")
    );
    const state = inst.getState();
    state.indicators = state.indicators.map((e) =>
      e.key === "moving average" ? { ...e, params: { period: 50 } } : e
    );
    inst.setState({ indicators: state.indicators });
    expect(inst.oscillatorSettings.indicatorParams["moving average"]).toEqual({
      period: 50,
    });
    expect(order()).toEqual(before);
  });
});

describe("StateSerializer.apply on a fake ctx: omitted keys are not touched", () => {
  it("calls nothing for an empty state", () => {
    const ctx = {
      indicatorChartMap: { rsi: true },
      removeIndicator: vi.fn(),
      updateIndicator: vi.fn(),
      applyZoomToAllCharts: vi.fn(),
      setPaneHeightRatio: vi.fn(),
      getPaneHeightRatios: () => ({ rsi: { heightRatio: 2 } }),
      drawings: { _restore: vi.fn() },
      eventMarkers: { _restore: vi.fn() },
      annotations: { _restore: vi.fn() },
      tradingOverlays: { _restore: vi.fn() },
      comparison: { _restore: vi.fn() },
      priceScale: { _restore: vi.fn() },
    };
    StateSerializer.apply(ctx, {});
    expect(ctx.removeIndicator).not.toHaveBeenCalled();
    expect(ctx.updateIndicator).not.toHaveBeenCalled();
    expect(ctx.applyZoomToAllCharts).not.toHaveBeenCalled();
    expect(ctx.setPaneHeightRatio).not.toHaveBeenCalled();
    [
      ctx.drawings,
      ctx.eventMarkers,
      ctx.annotations,
      ctx.tradingOverlays,
      ctx.comparison,
      ctx.priceScale,
    ].forEach((m) => expect(m._restore).not.toHaveBeenCalled());
  });
});
