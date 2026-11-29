// @vitest-environment jsdom
//
// Theme preset pack (#37) + registerTheme (#38): the ThemePresets registry, the
// ThemeManager preset layer (chart-color overrides + chrome tokens + reset), and
// the ApexStock static/instance API plus state round-trip.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { getTheme, registerTheme, unregisterTheme } from "apex-commons";
import ThemePresets from "../src/core/ThemePresets.js";
import ThemeManager from "../src/core/ThemeManager.js";
import ApexStock from "../src/ApexStock.js";

const BUILT_INS = ["paper", "arctic", "mint", "linen", "rose", "graphite"];

describe("ThemePresets registry", () => {
  it("exposes the built-in light-first pack", () => {
    const names = ThemePresets.names();
    BUILT_INS.forEach((n) => expect(names).toContain(n));
    expect(ThemePresets.has("mint")).toBe(true);
    expect(ThemePresets.has("nope")).toBe(false);
  });

  it("get() returns a complete def copy, or null", () => {
    const mint = ThemePresets.get("mint");
    expect(mint).toMatchObject({ mode: "light" });
    ["up", "down", "grid", "axis", "background", "accent"].forEach((k) =>
      expect(typeof mint[k]).toBe("string")
    );
    // A copy, not the internal object.
    mint.up = "#000000";
    expect(ThemePresets.get("mint").up).not.toBe("#000000");
    expect(ThemePresets.get("nope")).toBeNull();
  });

  it("resolve() normalizes names and partial defs, backfilling missing colors", () => {
    expect(ThemePresets.resolve("arctic")).toEqual(ThemePresets.get("arctic"));
    expect(ThemePresets.resolve("nope")).toBeNull();
    expect(ThemePresets.resolve(null)).toBeNull();

    const dark = ThemePresets.resolve({ mode: "dark", up: "#abcabc" });
    expect(dark.mode).toBe("dark");
    expect(dark.up).toBe("#abcabc");
    expect(typeof dark.down).toBe("string"); // backfilled from the dark baseline
    expect(typeof dark.background).toBe("string");

    const light = ThemePresets.resolve({ accent: "#123456" });
    expect(light.mode).toBe("light");
    expect(light.accent).toBe("#123456");
  });

  it("register() adds a custom preset (last write wins)", () => {
    expect(ThemePresets.register("", {})).toBeNull();
    expect(ThemePresets.register("brandx", null)).toBeNull();

    const def = ThemePresets.register("brandx", { accent: "#abcdef" });
    expect(def.accent).toBe("#abcdef");
    expect(ThemePresets.has("brandx")).toBe(true);
    expect(ThemePresets.names()).toContain("brandx");

    ThemePresets.register("brandx", { accent: "#ff0000", up: "#00ff00" });
    expect(ThemePresets.get("brandx").accent).toBe("#ff0000");
    expect(ThemePresets.get("brandx").up).toBe("#00ff00");
  });

  it("keeps registered presets in the registry the whole family shares", () => {
    ThemePresets.register("shared-x", {
      mode: "dark",
      accent: "#112233",
      background: "#0b0e11",
      axis: "#e6edf3",
      grid: "#30363d",
    });
    const stored = getTheme("shared-x");
    expect(stored).toMatchObject({ mode: "dark", accent: "#112233" });
    // The family roles, so another product can name this theme too.
    expect(stored.tokens).toEqual({
      accent: "#112233",
      surface: "#0b0e11",
      fore: "#e6edf3",
      grid: "#30363d",
    });
    // What register() returns is the preset alone, as before.
    expect(
      ThemePresets.register("shared-y", { accent: "#abcdef" })
    ).not.toHaveProperty("tokens");
  });

  it("resolves a theme another product registered from its family tokens", () => {
    registerTheme("family-only", {
      mode: "dark",
      tokens: {
        accent: "#5b21b6",
        surface: "#101418",
        fore: "#f1f5f9",
        grid: "#334155",
      },
    });
    expect(ThemePresets.has("family-only")).toBe(true);
    expect(ThemePresets.names()).toContain("family-only");
    const def = ThemePresets.get("family-only");
    expect(def).toMatchObject({
      mode: "dark",
      accent: "#5b21b6",
      background: "#101418",
      axis: "#f1f5f9",
      grid: "#334155",
    });
    // Up/down come from the dark baseline.
    expect(def.up).toBe(ThemePresets.resolve({ mode: "dark" }).up);
  });

  it("lets a registered theme replace a built-in of the same name", () => {
    registerTheme("graphite", { tokens: { accent: "#ff00aa" } });
    try {
      expect(ThemePresets.get("graphite").accent).toBe("#ff00aa");
    } finally {
      unregisterTheme("graphite");
    }
    expect(ThemePresets.get("graphite").accent).toBe("#334155");
  });
});

describe("ThemeManager preset layer", () => {
  let tm;
  beforeEach(() => {
    tm = new ThemeManager({ chartOptions: {} }, "light");
  });

  it("defaults to a plain light mode (no preset)", () => {
    expect(tm.getTheme()).toBe("light");
    expect(tm.getPreset()).toBeNull();
  });

  it("applyPreset() sets the base mode and overrides chart colors", () => {
    const mint = ThemePresets.get("mint");
    expect(tm.applyPreset("mint")).toBe(true);
    expect(tm.getPreset()).toBe("mint");
    expect(tm.isDark()).toBe(false);

    const cfg = tm.getChartConfig();
    expect(cfg.plotOptions.candlestick.colors).toEqual({
      upward: mint.up,
      downward: mint.down,
    });
    expect(cfg.grid.borderColor).toBe(mint.grid);
    expect(cfg.yaxis.labels.style.colors).toBe(mint.axis);
    expect(cfg.chart.background).toBe(mint.background);
  });

  it("re-tints the price-line roles to match the preset", () => {
    tm.applyPreset("rose");
    const rose = ThemePresets.get("rose");
    const to = tm.getColors().tradingOverlays;
    expect(to.buy).toBe(rose.up);
    expect(to.takeProfit).toBe(rose.up);
    expect(to.sell).toBe(rose.down);
    expect(to.stopLoss).toBe(rose.down);
    expect(to.order).toBe(rose.accent);
  });

  it("applyPreset() returns false for an unknown name", () => {
    expect(tm.applyPreset("nope")).toBe(false);
    expect(tm.getPreset()).toBeNull();
  });

  it("supports an inline (dark) preset def", () => {
    tm.applyPreset({ mode: "dark", up: "#abcabc", down: "#defdef" });
    expect(tm.isDark()).toBe(true);
    expect(tm.getChartConfig().plotOptions.candlestick.colors.upward).toBe("#abcabc");
  });

  it("syncChartOptionsToTheme writes preset colors and resets to defaults on setTheme", () => {
    tm.applyPreset("linen");
    const linen = ThemePresets.get("linen");
    const opts = {};
    tm.syncChartOptionsToTheme(opts);
    expect(opts.plotOptions.candlestick.colors).toEqual({
      upward: linen.up,
      downward: linen.down,
    });
    expect(opts.chart.background).toBe(linen.background);
    expect(opts.grid.borderColor).toBe(linen.grid);

    // Switch to a plain dark mode: preset cleared, colors reset, bg removed.
    tm.setTheme("dark");
    expect(tm.getPreset()).toBeNull();
    tm.syncChartOptionsToTheme(opts);
    expect(opts.plotOptions.candlestick.colors).toEqual({
      upward: "#26A69A",
      downward: "#EF5350",
    });
    expect("background" in opts.chart).toBe(false);
  });

  it("applyThemeStyles sets --apx-* tokens for a preset and clears them otherwise", () => {
    const container = document.createElement("div");
    tm.applyPreset("arctic");
    const arctic = ThemePresets.get("arctic");
    tm.applyThemeStyles(container, null);
    expect(container.style.getPropertyValue("--apx-accent")).toBe(arctic.accent);
    expect(container.style.getPropertyValue("--apx-surface")).toBe(arctic.background);

    tm.setTheme("light");
    tm.applyThemeStyles(container, null);
    expect(container.style.getPropertyValue("--apx-accent")).toBe("");
    expect(container.style.getPropertyValue("--apx-surface")).toBe("");
  });
});

describe("the drawdown preset key", () => {
  afterEach(() => {
    unregisterTheme("dd-amber");
    unregisterTheme("dd-family");
  });

  it("is optional and never backfilled", () => {
    expect(ThemePresets.resolve({ mode: "dark" })).not.toHaveProperty(
      "drawdown"
    );
    BUILT_INS.forEach((n) =>
      expect(ThemePresets.get(n)).not.toHaveProperty("drawdown")
    );
    expect(ThemePresets.resolve({ drawdown: "#f59e0b" }).drawdown).toBe(
      "#f59e0b"
    );
    // Not a color string: ignored, as an unusable required key is.
    expect(ThemePresets.resolve({ drawdown: 42 })).not.toHaveProperty(
      "drawdown"
    );
  });

  it("round-trips through the family registry", () => {
    ThemePresets.register("dd-amber", { mode: "dark", drawdown: "#f59e0b" });
    expect(getTheme("dd-amber").drawdown).toBe("#f59e0b");
    expect(ThemePresets.get("dd-amber").drawdown).toBe("#f59e0b");

    // A theme another product registered may carry it too.
    registerTheme("dd-family", {
      tokens: { accent: "#123456" },
      drawdown: "#0ea5e9",
    });
    expect(ThemePresets.get("dd-family").drawdown).toBe("#0ea5e9");
  });

  it("colors only the drawdown pane in the indicator palette", () => {
    const tm = new ThemeManager({ chartOptions: {} }, "light");
    const base = tm.getColors().indicators;
    tm.applyPreset({ mode: "light", drawdown: "#f59e0b" });
    const withKey = tm.getColors().indicators;
    expect(withKey.drawdown).toBe("#f59e0b");
    expect({ ...withKey, drawdown: base.drawdown }).toEqual(base);

    // A preset without the key keeps the mode's built-in drawdown color, so
    // the built-in presets draw the pane exactly as before.
    tm.applyPreset("rose");
    expect(tm.getColors().indicators.drawdown).toBe(base.drawdown);
    expect(base.drawdown).toBe(ThemeManager.modeUpDown(false).down);
  });
});

// ---- ApexStock static + instance API (with a light ApexCharts mock) ----

function ohlcData(n = 40) {
  return Array.from({ length: n }, (_, i) => ({
    x: new Date(2020, 0, i + 1).getTime(),
    y: [10 + i, 12 + i, 9 + i, 11 + i],
    v: 1000 + i,
  }));
}

function installApexChartsMock() {
  global.ApexCharts = vi.fn(function (el, opts) {
    const inst = {
      el,
      options: opts,
      w: {
        globals: { chartID: "chart", dataPoints: 40, minX: 0, maxX: 39 },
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
      updateSeries: vi.fn(),
      updateOptions: vi.fn(),
      removeAnnotation: vi.fn(),
      addYaxisAnnotation: vi.fn(),
      addXaxisAnnotation: vi.fn(),
      addPointAnnotation: vi.fn(),
      zoomX: vi.fn(),
    };
    return inst;
  });
}

function makeInstance(theme) {
  const parent = document.createElement("div");
  const container = document.createElement("div");
  parent.appendChild(container);
  document.body.appendChild(parent);
  return new ApexStock(container, {
    chart: { height: 400 },
    theme: theme || { mode: "light" },
    series: [{ name: "Price", data: ohlcData() }],
  });
}

describe("ApexStock theme presets (static + instance)", () => {
  beforeEach(() => installApexChartsMock());
  afterEach(() => {
    document.body.innerHTML = "";
    delete global.ApexCharts;
  });

  it("exposes the presets statically and registers custom ones", () => {
    const names = ApexStock.getThemePresets();
    BUILT_INS.forEach((n) => expect(names).toContain(n));
    ApexStock.registerTheme("corp", { accent: "#0a3d62", up: "#2ecc71" });
    expect(ApexStock.getThemePresets()).toContain("corp");
  });

  it("applies a preset from construction (theme.preset)", () => {
    const inst = makeInstance({ preset: "mint" });
    const mint = ThemePresets.get("mint");
    expect(inst.getThemePreset()).toBe("mint");
    expect(inst.getTheme()).toBe("light");
    // Baked into the options handed to ApexCharts.
    expect(inst.chart.options.plotOptions.candlestick.colors).toEqual({
      upward: mint.up,
      downward: mint.down,
    });
    expect(inst.chart.options.chart.background).toBe(mint.background);
  });

  it("warns and falls back to the mode for an unknown preset", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const inst = makeInstance({ preset: "does-not-exist", mode: "dark" });
    expect(inst.getThemePreset()).toBeNull();
    expect(inst.getTheme()).toBe("dark");
    warn.mockRestore();
  });

  it("setThemePreset switches at runtime and pushes the new colors", () => {
    const inst = makeInstance({ mode: "light" });
    inst.render();
    inst.chart.updateOptions.mockClear();

    const ret = inst.setThemePreset("arctic");
    expect(ret).toBe(inst); // chainable
    expect(inst.getThemePreset()).toBe("arctic");

    const arctic = ThemePresets.get("arctic");
    const lastArg = inst.chart.updateOptions.mock.calls.at(-1)[0];
    expect(lastArg.plotOptions.candlestick.colors).toEqual({
      upward: arctic.up,
      downward: arctic.down,
    });
  });

  it("updateTheme clears an active preset", () => {
    const inst = makeInstance({ preset: "mint" });
    inst.render();
    expect(inst.getThemePreset()).toBe("mint");

    inst.updateTheme("dark");
    expect(inst.getThemePreset()).toBeNull();
    expect(inst.getTheme()).toBe("dark");
  });

  it("leaves the container's surface to the stylesheet", () => {
    // It used to be assigned inline from `colors.toolbar.background`, which is
    // not preset-aware and, being written once, could not follow a later theme
    // change: a chart switched to dark kept a white container. The theme class
    // plus a marker class now drive it from CSS.
    const inst = makeInstance({ mode: "light" });
    inst.render();
    expect(inst.chartEl.style.backgroundColor).toBe("");
    expect(inst.chartEl.classList.contains("apexstock-chart")).toBe(true);

    inst.updateTheme("dark");
    expect(inst.chartEl.style.backgroundColor).toBe("");
    expect(inst.chartEl.classList.contains("apexstock-theme-dark")).toBe(true);
    expect(inst.chartEl.classList.contains("apexstock-chart")).toBe(true);

    inst.setThemePreset("graphite");
    expect(inst.chartEl.style.backgroundColor).toBe("");
    expect(inst.chartEl.classList.contains("apexstock-chart")).toBe(true);
  });

  it("does not paint the consumer's own wrapper element", () => {
    // The wrapper still gets the theme class, so a host card can follow the
    // theme from its own stylesheet. Writing an inline color onto it was a
    // different matter: it overrode the consumer's CSS and then went stale.
    const inst = makeInstance({ mode: "light" });
    inst.render();
    const wrapper = inst.chartEl.parentNode;
    expect(wrapper.style.backgroundColor).toBe("");

    inst.updateTheme("dark");
    expect(wrapper.style.backgroundColor).toBe("");
    expect(wrapper.classList.contains("apexstock-theme-dark")).toBe(true);
  });

  it("round-trips the preset through getState/setState", () => {
    const a = makeInstance({ mode: "light" });
    a.render();
    a.setThemePreset("graphite");
    const state = JSON.parse(JSON.stringify(a.getState()));
    expect(state.theme).toMatchObject({ mode: "light", preset: "graphite" });

    const b = makeInstance({ mode: "light" });
    b.render();
    b.setState(state);
    expect(b.getThemePreset()).toBe("graphite");
  });
});
