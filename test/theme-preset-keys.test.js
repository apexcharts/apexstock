// @vitest-environment jsdom
//
// The page's plot background without a preset, and the optional preset keys
// `line`, `crosshair` and `fontFamily`. A preset without them, and a chart
// without a preset, paint exactly as before: each block pins that too.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { getTheme, unregisterTheme, registerTheme } from "apex-commons";
import ApexStock from "../src/ApexStock.js";
import ThemePresets from "../src/core/ThemePresets.js";
import ThemeManager from "../src/core/ThemeManager.js";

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
  const { chart, ...rest } = extra;
  return new ApexStock(container, {
    chart: { height: 400, ...chart },
    series: [{ name: "WTI", data: ohlcData() }],
    ...rest,
  });
}

const updates = (inst) => inst.chart.updateOptions.mock.calls.map((c) => c[0]);
/** The last payload a theme change sent (it carries `theme`). */
const lastThemeUpdate = (inst) =>
  updates(inst)
    .filter((o) => o && o.theme && o.theme.mode)
    .at(-1);
const lastSeriesUpdate = (inst) =>
  updates(inst)
    .filter((o) => o && Array.isArray(o.series))
    .at(-1);
const firstAxis = (y) => (Array.isArray(y) ? y[0] : y);
/** The options the last pane chart was built with. */
const lastPane = () => global.ApexCharts.mock.calls.at(-1)[1];

const CRUDE = {
  mode: "dark",
  up: "#3fb950",
  down: "#f85149",
  grid: "#1c2128",
  axis: "#adbac7",
  background: "#0b0e11",
  accent: "#d4a72c",
  line: "#d4a72c",
  crosshair: "#768390",
  fontFamily: "Inter, sans-serif",
};

beforeEach(() => installApexChartsMock());
afterEach(() => {
  document.body.innerHTML = "";
  delete global.ApexCharts;
  ["crude-keys", "crude-plain", "other-product"].forEach((n) =>
    unregisterTheme(n)
  );
});

describe("a background the page passes, with no preset", () => {
  it("pins the default: no background key on the chart", () => {
    const inst = makeInstance();
    expect("background" in inst.chart.options.chart).toBe(false);
  });

  it("reaches the first render", () => {
    const inst = makeInstance({ chart: { background: "#0b0e11" } });
    expect(inst.chart.options.chart.background).toBe("#0b0e11");
  });

  it("survives a runtime theme change, and comes back after a preset", () => {
    const inst = makeInstance({ chart: { background: "#0b0e11" } });
    inst.render();
    inst.updateTheme("dark");
    expect(lastThemeUpdate(inst).chart.background).toBe("#0b0e11");
    // A preset is a whole look: its background wins while it is on.
    inst.setThemePreset("mint");
    expect(lastThemeUpdate(inst).chart.background).toBe(
      ThemePresets.get("mint").background
    );
    inst.updateTheme("light");
    expect(lastThemeUpdate(inst).chart.background).toBe("#0b0e11");
  });

  it("takes one passed to update() for later theme changes", () => {
    const inst = makeInstance();
    inst.render();
    inst.update({ chart: { background: "#111111" } });
    inst.updateTheme("dark");
    expect(lastThemeUpdate(inst).chart.background).toBe("#111111");
  });

  it("pins a runtime switch without one: a transparent plot", () => {
    const inst = makeInstance();
    inst.render();
    inst.updateTheme("dark");
    expect(lastThemeUpdate(inst).chart.background).toBe("transparent");
  });
});

describe("registerTheme's optional keys", () => {
  it("pins a preset without them: the seven keys, nothing else", () => {
    const def = ThemePresets.resolve({ mode: "dark" });
    expect(Object.keys(def).sort()).toEqual(
      ["accent", "axis", "background", "down", "grid", "mode", "up"].sort()
    );
    expect(Object.keys(ThemePresets.get("mint"))).toHaveLength(7);
  });

  it("keeps line, crosshair and fontFamily when given", () => {
    const def = ApexStock.registerTheme("crude-keys", CRUDE);
    expect(def).toMatchObject({
      line: "#d4a72c",
      crosshair: "#768390",
      fontFamily: "Inter, sans-serif",
    });
    expect(ThemePresets.get("crude-keys")).toMatchObject({
      line: "#d4a72c",
      crosshair: "#768390",
      fontFamily: "Inter, sans-serif",
    });
    // Ignored unless a non-empty string.
    expect(
      ThemePresets.resolve({ line: 3, crosshair: "", fontFamily: null })
    ).not.toHaveProperty("line");
  });

  it("states the font as a family token, and reads one back", () => {
    ApexStock.registerTheme("crude-keys", CRUDE);
    expect(getTheme("crude-keys").tokens.font).toBe("Inter, sans-serif");
    ApexStock.registerTheme("crude-plain", { mode: "dark" });
    expect("font" in getTheme("crude-plain").tokens).toBe(false);
    registerTheme("other-product", { tokens: { font: "Georgia, serif" } });
    expect(ThemePresets.get("other-product").fontFamily).toBe("Georgia, serif");
  });

  it("keeps drawdown beside them, and each reaches its own surface", () => {
    const amber = "#f59e0b";
    const def = ApexStock.registerTheme("crude-keys", {
      ...CRUDE,
      drawdown: amber,
    });
    expect(def).toMatchObject({
      drawdown: amber,
      line: "#d4a72c",
      crosshair: "#768390",
      fontFamily: "Inter, sans-serif",
    });
    // Read back through the registry the family shares.
    expect(ThemePresets.get("crude-keys")).toMatchObject({
      drawdown: amber,
      line: "#d4a72c",
      crosshair: "#768390",
      fontFamily: "Inter, sans-serif",
    });

    const inst = makeInstance({
      chartType: "line",
      theme: { preset: "crude-keys" },
    });
    expect(inst.chart.options.colors).toEqual(["#d4a72c"]);
    expect(inst.chart.options.chart.fontFamily).toBe("Inter, sans-serif");
    inst.render();
    inst.updateIndicator("drawdown");
    const pane = lastPane();
    expect(pane.series[0].color).toBe(amber);
    expect(pane.xaxis.crosshairs.stroke.color).toBe("#768390");
  });
});

describe("preset line", () => {
  it("pins a preset without it: no colors key on a switch", () => {
    const inst = makeInstance({ theme: { preset: "mint" } });
    inst.render();
    inst.chartSwitch.changeChartType("line");
    const sent = lastSeriesUpdate(inst);
    expect("colors" in sent).toBe(false);
    expect("color" in sent.series[0]).toBe(false);
  });

  it("colors the price in line, step line and area, and takes it back for the others", () => {
    ApexStock.registerTheme("crude-keys", CRUDE);
    const inst = makeInstance({ theme: { preset: "crude-keys" } });
    inst.render();
    for (const type of ["line", "stepline", "area"]) {
      inst.chartSwitch.changeChartType(type);
      expect(lastSeriesUpdate(inst).colors).toEqual(["#d4a72c"]);
    }
    // ApexCharts' own palette comes back: the key is there, undefined.
    inst.chartSwitch.changeChartType("bar");
    let sent = lastSeriesUpdate(inst);
    expect("colors" in sent).toBe(true);
    expect(sent.colors).toBeUndefined();
    // Once taken back, nothing more is sent.
    inst.chartSwitch.changeChartType("heikinashi");
    expect("colors" in lastSeriesUpdate(inst)).toBe(false);
    // Never as a series color, which ApexCharts could not take back.
    inst.chartSwitch.changeChartType("line");
    sent = lastSeriesUpdate(inst);
    expect(sent.colors).toEqual(["#d4a72c"]);
    expect("color" in sent.series[0]).toBe(false);
  });

  it("colors the first render of a line chart", () => {
    ApexStock.registerTheme("crude-keys", CRUDE);
    const inst = makeInstance({
      chartType: "line",
      theme: { preset: "crude-keys" },
    });
    expect(inst.chart.options.colors).toEqual(["#d4a72c"]);
    expect("color" in inst.chart.options.series[0]).toBe(false);
  });

  it("gives way to a colors array the page passes", () => {
    ApexStock.registerTheme("crude-keys", CRUDE);
    const inst = makeInstance({
      chartType: "line",
      colors: ["#ff00ff"],
      theme: { preset: "crude-keys" },
    });
    expect(inst.chart.options.colors).toEqual(["#ff00ff"]);
    inst.render();
    inst.chartSwitch.changeChartType("bar");
    expect("colors" in lastSeriesUpdate(inst)).toBe(false);
  });

  it("goes with the preset on a theme change", () => {
    ApexStock.registerTheme("crude-keys", CRUDE);
    const inst = makeInstance({
      chartType: "line",
      theme: { preset: "crude-keys" },
    });
    inst.render();
    inst.updateTheme("dark");
    const sent = lastThemeUpdate(inst);
    expect("colors" in sent).toBe(true);
    expect(sent.colors).toBeUndefined();
  });
});

describe("preset crosshair", () => {
  it("pins a preset without it: the built-in y gray, no x color sent", () => {
    const inst = makeInstance({ theme: { preset: "mint" } });
    const o = inst.chart.options;
    expect(firstAxis(o.yaxis).crosshairs.stroke.color).toBe(
      ThemeManager.CROSSHAIR.light
    );
    expect(o.xaxis.crosshairs).toBeUndefined();
    inst.render();
    inst.updateIndicator("rsi");
    expect(lastPane().xaxis.crosshairs).toBeUndefined();
  });

  it("colors the price chart's y and x crosshairs and the panes'", () => {
    ApexStock.registerTheme("crude-keys", CRUDE);
    const inst = makeInstance({ theme: { preset: "crude-keys" } });
    const o = inst.chart.options;
    expect(firstAxis(o.yaxis).crosshairs.stroke.color).toBe("#768390");
    expect(o.xaxis.crosshairs.stroke.color).toBe("#768390");
    // The rest of the x axis is kept.
    expect(o.xaxis.show).toBe(false);
    inst.render();
    inst.updateIndicator("rsi");
    expect(lastPane().xaxis.crosshairs.stroke.color).toBe("#768390");
  });

  it("gives way to crosshair colors the page passes", () => {
    ApexStock.registerTheme("crude-keys", CRUDE);
    const inst = makeInstance({
      theme: { preset: "crude-keys" },
      yaxis: { crosshairs: { stroke: { color: "#ff0000" } } },
      xaxis: { crosshairs: { stroke: { color: "#00ff00" } } },
    });
    const o = inst.chart.options;
    expect(firstAxis(o.yaxis).crosshairs.stroke.color).toBe("#ff0000");
    expect(o.xaxis.crosshairs.stroke.color).toBe("#00ff00");
  });

  it("goes back to the built-in grays with the preset", () => {
    ApexStock.registerTheme("crude-keys", CRUDE);
    const inst = makeInstance({ theme: { preset: "crude-keys" } });
    inst.render();
    inst.updateTheme("dark");
    const sent = lastThemeUpdate(inst);
    expect(firstAxis(sent.yaxis).crosshairs.stroke.color).toBe(
      ThemeManager.CROSSHAIR.dark
    );
    expect(sent.xaxis.crosshairs.stroke.color).toBe(ThemeManager.X_CROSSHAIR);
  });
});

describe("preset fontFamily", () => {
  const font = (el) => el.style.getPropertyValue("--_apexstock-font");

  it("pins a preset without it: no font sent, none on the chrome", () => {
    const inst = makeInstance({ theme: { preset: "mint" } });
    expect(inst.chart.options.chart.fontFamily).toBeUndefined();
    inst.render();
    expect(font(inst.chartEl)).toBe("");
    inst.updateIndicator("rsi");
    expect(lastPane().chart.fontFamily).toBeUndefined();
  });

  it("sets the charts' and the toolbar's font", () => {
    ApexStock.registerTheme("crude-keys", CRUDE);
    const inst = makeInstance({ theme: { preset: "crude-keys" } });
    expect(inst.chart.options.chart.fontFamily).toBe("Inter, sans-serif");
    inst.render();
    expect(font(inst.chartEl)).toBe("Inter, sans-serif");
    expect(font(inst.primaryToolbar)).toBe("Inter, sans-serif");
    inst.updateIndicator("rsi");
    expect(lastPane().chart.fontFamily).toBe("Inter, sans-serif");
  });

  it("gives way to a chart.fontFamily the page passes", () => {
    ApexStock.registerTheme("crude-keys", CRUDE);
    const inst = makeInstance({
      theme: { preset: "crude-keys" },
      chart: { fontFamily: "Georgia" },
    });
    expect(inst.chart.options.chart.fontFamily).toBe("Georgia");
    inst.render();
    expect(font(inst.chartEl)).toBe("Georgia");
  });

  it("puts ApexCharts' font back with the preset", () => {
    ApexStock.registerTheme("crude-keys", CRUDE);
    const inst = makeInstance({ theme: { preset: "crude-keys" } });
    inst.render();
    expect(font(inst.chartEl)).toBe("Inter, sans-serif");
    inst.updateTheme("dark");
    // ApexCharts keeps a font it was sent, so its own default goes back.
    expect(lastThemeUpdate(inst).chart.fontFamily).toBe(
      "Helvetica, Arial, sans-serif"
    );
    expect(font(inst.chartEl)).toBe("");
  });

  it("reaches a chart switched to it at runtime", () => {
    ApexStock.registerTheme("crude-keys", CRUDE);
    const inst = makeInstance();
    inst.render();
    inst.setThemePreset("crude-keys");
    expect(lastThemeUpdate(inst).chart.fontFamily).toBe("Inter, sans-serif");
    expect(font(inst.chartEl)).toBe("Inter, sans-serif");
  });

  it("gives way to a chart.fontFamily passed to update(), through theme changes", () => {
    ApexStock.registerTheme("crude-keys", CRUDE);
    const inst = makeInstance({ theme: { preset: "crude-keys" } });
    inst.render();
    const mine = "Courier New, monospace";
    inst.update({ chart: { fontFamily: mine } });
    // The toolbar takes it at once, not only the charts.
    expect(font(inst.chartEl)).toBe(mine);
    expect(font(inst.primaryToolbar)).toBe(mine);

    // A mode change neither sends the preset's font back nor ApexCharts'.
    inst.updateTheme("light");
    expect(lastThemeUpdate(inst).chart.fontFamily).not.toBe(
      "Helvetica, Arial, sans-serif"
    );
    expect(lastThemeUpdate(inst).chart.fontFamily).not.toBe(
      "Inter, sans-serif"
    );
    expect(font(inst.primaryToolbar)).toBe(mine);

    // Nor does going back to the preset.
    inst.setThemePreset("crude-keys");
    expect(lastThemeUpdate(inst).chart.fontFamily).not.toBe(
      "Inter, sans-serif"
    );
    expect(font(inst.chartEl)).toBe(mine);
    inst.updateIndicator("rsi");
    expect(lastPane().chart.fontFamily).not.toBe("Inter, sans-serif");
  });

  it("gives the panes the page's font where it wins over the preset's, through rebuilds", () => {
    // The page's font cleared the preset's from the panes without giving them
    // its own: a pane built or rebuilt (a theme or preset change) under the
    // preset was drawn in ApexCharts' default while the main chart kept the
    // page's font.
    ApexStock.registerTheme("crude-keys", CRUDE);
    const built = makeInstance({
      theme: { preset: "crude-keys" },
      chart: { fontFamily: "Georgia" },
    });
    built.render();
    built.updateIndicator("rsi");
    expect(lastPane().chart.fontFamily).toBe("Georgia");

    const inst = makeInstance({ theme: { preset: "crude-keys" } });
    inst.render();
    inst.updateIndicator("rsi");
    const mine = "Courier New, monospace";
    inst.update({ chart: { fontFamily: mine } });
    // Every rebuild keeps the page's font: under a preset with no font, under
    // one with its own, and with no preset at all (these two used to send
    // none, so the panes fell back to ApexCharts' default).
    inst.setThemePreset("mint");
    expect(lastPane().chart.fontFamily).toBe(mine);
    inst.setThemePreset("crude-keys");
    expect(lastPane().chart.fontFamily).toBe(mine);
    inst.updateTheme("dark");
    expect(lastPane().chart.fontFamily).toBe(mine);
  });

  it("gives a preset's font to the panes only where the page set none", () => {
    ApexStock.registerTheme("crude-keys", CRUDE);
    const inst = makeInstance();
    inst.render();
    inst.updateIndicator("rsi");
    expect(lastPane().chart.fontFamily).toBeUndefined();
    inst.setThemePreset("crude-keys");
    expect(lastPane().chart.fontFamily).toBe("Inter, sans-serif");
    inst.update({ chart: { fontFamily: "Georgia" } });
    inst.updateTheme("dark");
    expect(lastPane().chart.fontFamily).toBe("Georgia");
  });

  it("sends a font passed to update() or updateChartOptions() to the panes on screen", () => {
    const inst = makeInstance({
      chart: { height: 400, fontFamily: "Georgia" },
    });
    inst.render();
    inst.updateIndicator("rsi");
    const pane = inst.indicatorChartMap.rsi;
    expect(lastPane().chart.fontFamily).toBe("Georgia");
    const fonts = () =>
      pane.updateOptions.mock.calls
        .map((c) => c[0] && c[0].chart && c[0].chart.fontFamily)
        .filter(Boolean);

    // An option-only update() does not rebuild the pane, so it is sent.
    inst.update({ chart: { fontFamily: "Courier New, monospace" } });
    expect(inst.indicatorChartMap.rsi).toBe(pane);
    expect(fonts()).toEqual(["Courier New, monospace"]);
    // The same font again, or an update without one, sends nothing.
    inst.update({ chart: { fontFamily: "Courier New, monospace" } });
    inst.update({ chart: { height: 420 } });
    expect(fonts()).toEqual(["Courier New, monospace"]);

    inst.updateChartOptions({ chart: { fontFamily: "Verdana" } });
    expect(fonts()).toEqual(["Courier New, monospace", "Verdana"]);
  });
});
