import Utils from "../utils/Utils";
import ThemeManager from "../core/ThemeManager";
import IndicatorStep from "./IndicatorStep";
import Drawdown from "../analysis/Drawdown";
import Align from "../analysis/Align";

/**
 * Maps a numeric (or null) value array to {x, y} points aligned to the series.
 * @param {object} context - ApexStock instance.
 * @param {Array<number|null>} values
 * @returns {Array<{x: *, y: number|null}>}
 */
function toPoints(context, values) {
  return values.map((value, index) => ({
    x: context.series[index].x,
    y: value,
  }));
}

/**
 * The grid color an oscillator pane is built with: `builtin`, or, where the
 * page's design system fills the grid role, only the grid the page passed,
 * so the pane reads the design system itself (ThemeManager.paneGridColor).
 * @param {object} context - ApexStock instance.
 * @param {string} builtin
 * @returns {string|undefined}
 */
function paneGridColor(context, builtin) {
  const tm = context.themeManager;
  return tm && tm.paneGridColor ? tm.paneGridColor(builtin) : builtin;
}

/**
 * The `theme`, font and crosshair color an oscillator pane is built with: the
 * main chart's design-system switches and a preset's font and crosshair
 * (ThemeManager.paneTheme), or `{ mode }` alone.
 * @param {object} context - ApexStock instance.
 * @returns {{theme: object, fontFamily?: string, crosshair?: string}}
 */
function paneTheme(context) {
  const tm = context.themeManager;
  return tm && tm.paneTheme
    ? tm.paneTheme()
    : { theme: { mode: context.theme } };
}

/**
 * Builds the chart options shared by every oscillator pane.
 * @param {object} context - ApexStock instance.
 */
function buildCommonChartOptions(context) {
  const grid = {
    ...context.mainChartOptions.grid,
    borderColor: paneGridColor(
      context,
      context.isDarkTheme ? "#404040" : "#e9ecef"
    ),
  };
  if (!grid.borderColor) delete grid.borderColor;
  const pane = paneTheme(context);
  return {
    chart: {
      ...(pane.fontFamily ? { fontFamily: pane.fontFamily } : {}),
      parentHeightOffset: 0,
      animations: { enabled: false },
      group: context.groupID,
      background: "transparent",
      events: {
        zoomed: context.handleZoom.bind(context),
        scrolled: context.handleScroll.bind(context),
        beforeResetZoom: context.handleBeforeResetZoom.bind(context),
      },
      toolbar: {
        show: false,
        autoSelected: "pan", // accepts -> zoom, pan, selection
      },
      zoom: {
        enabled: true,
        type: "x",
        // Inherit the main chart's setting so the whole stock chart rescales
        // (or not) consistently; defaults on, matching the main chart.
        autoScaleYaxis:
          context.mainChartOptions.chart.zoom?.autoScaleYaxis ?? true,
        allowMouseWheelZoom: true,
      },
      // Inherit the main chart's data reducer so a large-dataset stock chart
      // decimates its oscillator panes consistently. Pane series are scalar
      // line data (RSI/MACD/volume values), which LTTB downsamples correctly.
      ...(context.mainChartOptions.chart.dataReducer
        ? { dataReducer: context.mainChartOptions.chart.dataReducer }
        : {}),
    },
    xaxis: {
      labels: { show: false },
      axisTicks: { show: false },
      tooltip: { enabled: false },
      // A preset's `crosshair`, as on the price chart (see paneTheme).
      ...(pane.crosshair
        ? { crosshairs: { stroke: { color: pane.crosshair } } }
        : {}),
    },
    yaxis: context.mainChartOptions.yaxis[0],
    stroke: { width: 1 },
    legend: { show: false },
    dataLabels: { enabled: false },
    grid,
    // Pass a proper theme object. `mainChartOptions.theme` can be undefined (a
    // chart built without a `theme` option has none until its first runtime
    // theme change), and an explicit `theme: undefined`
    // overwrites ApexCharts' default — making `cnf.theme.mode` throw in
    // Core.setupElements (an *absent* key would be back-filled; an undefined
    // one is not). Its `mode` is the theme-mode string ("light"/"dark"); the
    // page's design-system switches come with it (see paneTheme).
    theme: pane.theme,
    tooltip: {
      x: { show: false },
      marker: { show: false },
      theme: context.theme,
      cssClass: "",
      style: { fontSize: "11px" },
    },
  };
}

/**
 * Applies (or re-applies) the Fibonacci retracement y-axis annotations for the
 * currently visible range, and stores a map entry whose `update()` recomputes
 * them on zoom/scroll.
 * @param {object} context - ApexStock instance.
 */
function applyFibonacci(context) {
  const zoomState = context.getCurrentZoomState();
  let startIndex = 0;
  let endIndex = context.series.length - 1;

  if (
    zoomState &&
    zoomState.minX !== undefined &&
    zoomState.maxX !== undefined
  ) {
    startIndex = Math.max(0, Math.floor(zoomState.minX));
    endIndex = Math.min(context.series.length - 1, Math.ceil(zoomState.maxX));
  }

  const levels = context.calculateFibonacciRetracementsForRange(
    context.series,
    startIndex,
    endIndex
  );

  const annotations = levels.map((level, l) => ({
    id: "fib-anno-" + context.FIBLEVELS[l].toString().replace(/\./g, ""),
    y: level,
    borderColor: context.colors.indicators.fibonacci[l],
    strokeDashArray: 0,
    label: {
      text: `${Utils.truncateNumber(context.FIBLEVELS[l] * 100)}%`,
      textAnchor: "start",
      position: "left",
      style: {
        background: context.colors.indicators.fibonacci[l],
        color: "#fff",
        fontSize: "10px",
      },
    },
  }));

  const currentOptions = context.chart.w.config.annotations || {};
  const currentYAxisAnnotations = (currentOptions.yaxis || []).filter(
    (anno) => !anno.id || !anno.id.startsWith("fib-anno-")
  );

  const updatedAnnotations = {
    ...currentOptions,
    yaxis: [...currentYAxisAnnotations, ...annotations],
  };

  context.chart.updateOptions({ annotations: updatedAnnotations });

  context.indicatorChartMap["fibonacci retracements"] = {
    // Called when zoom or scroll occurs — recompute levels for the new range.
    update: function () {
      const currentZoom = context.getCurrentZoomState();
      let newStartIndex = 0;
      let newEndIndex = context.series.length - 1;

      if (
        currentZoom &&
        currentZoom.minX !== undefined &&
        currentZoom.maxX !== undefined
      ) {
        newStartIndex = Math.max(0, Math.floor(currentZoom.minX));
        newEndIndex = Math.min(
          context.series.length - 1,
          Math.ceil(currentZoom.maxX)
        );
      }

      const newLevels = context.calculateFibonacciRetracementsForRange(
        context.series,
        newStartIndex,
        newEndIndex
      );

      context.FIBLEVELS.forEach((level) => {
        const id = "fib-anno-" + level.toString().replace(/\./g, "");
        context.chart.removeAnnotation(id);
      });

      newLevels.forEach((level, i) => {
        const id =
          "fib-anno-" + context.FIBLEVELS[i].toString().replace(/\./g, "");
        context.chart.addYaxisAnnotation({
          id: id,
          y: level,
          borderColor: context.colors.indicators.fibonacci[i],
          strokeDashArray: 0,
          label: {
            text: `${Utils.truncateNumber(context.FIBLEVELS[i] * 100)}%`,
            textAnchor: "start",
            position: "left",
            style: {
              background: context.colors.indicators.fibonacci[i],
              color: "#fff",
              fontSize: "10px",
            },
          },
        });
      });
    },
  };
}

/* -------------------------------------------------------------------- *
 * Drawdown pane helpers
 * -------------------------------------------------------------------- */

/**
 * The built-in drawdown reds (the light and dark modes' down colors), and the
 * darker red their "max" label is drawn on. White 10px text reads 3.84:1 on
 * the light red and 3.49:1 on the dark one, under the 4.5:1 it needs, and
 * 5.62:1 on this one. The pane's line and fill keep the mode's red.
 */
const BUILTIN_DRAWDOWN = [
  ThemeManager.modeUpDown(false).down,
  ThemeManager.modeUpDown(true).down,
].map((c) => c.toLowerCase());
const BUILTIN_DRAWDOWN_LABEL = "#c62828";

/**
 * The drawdown pane's own options, from
 * `plotOptions.stockChart.indicators.drawdown` (see `DrawdownPaneOptions` in
 * types.js). Read on every build, so a pane rebuilt by a theme change or by
 * `setState` keeps them: they are chart options, not captured state.
 * @param {object} context - ApexStock instance.
 * @returns {import("../types.js").DrawdownPaneOptions}
 */
function drawdownOptions(context) {
  const cfg = context && context.indicators && context.indicators.drawdown;
  return cfg && typeof cfg === "object" ? cfg : {};
}

/**
 * The drawdown pane's color: the indicator-level `color`, else the theme's
 * (a preset's `drawdown`, else the mode's built-in down color).
 * @param {object} context - ApexStock instance.
 * @returns {string}
 */
function drawdownColor(context) {
  const c = drawdownOptions(context).color;
  return typeof c === "string" && c ? c : context.colors.indicators.drawdown;
}

/**
 * The drawdown "max" label's badge color: the pane's color
 * ({@link drawdownColor}), except that the mode's built-in red, when neither
 * an indicator-level `color` nor a preset's `drawdown` is set, gives way to a
 * darker red that white text reads on at 4.5:1. A page's or a preset's color
 * is kept as it is, even when it is the built-in red; the label text adapts
 * to it instead (`Utils.textOn`).
 * @param {object} context - ApexStock instance.
 * @returns {string}
 */
function drawdownLabelColor(context) {
  const color = drawdownColor(context);
  const own = drawdownOptions(context).color;
  if (typeof own === "string" && own) return color;
  const tm = context && context.themeManager;
  const preset = tm && tm.preset;
  if (preset && typeof preset.drawdown === "string" && preset.drawdown) {
    return color;
  }
  return typeof color === "string" &&
    BUILTIN_DRAWDOWN.includes(color.toLowerCase())
    ? BUILTIN_DRAWDOWN_LABEL
    : color;
}

/**
 * Which bars the "max" label scans: the visible window (the default) or the
 * whole series.
 * @param {object} context - ApexStock instance.
 * @returns {"visible"|"all"}
 */
function drawdownLabelRange(context) {
  const m = drawdownOptions(context).maxLabel;
  return m && m.range === "all" ? "all" : "visible";
}

/**
 * The inclusive index window of `data` (time-sorted, as every chart series is)
 * that the main chart shows: the first point on or after the visible start to
 * the last on or before the visible end. The whole array when there is no
 * usable window. `lo > hi` means nothing is in view.
 * @param {object} context - ApexStock instance.
 * @param {Array<{x: *}>} data
 * @returns {{lo: number, hi: number}}
 */
function visibleWindow(context, data) {
  const n = data.length;
  const r =
    typeof context.getVisibleRange === "function"
      ? context.getVisibleRange()
      : null;
  if (!r || !n) return { lo: 0, hi: n - 1 };
  const xAt = (i) => Align.toAxisX(data[i] && data[i].x);
  // Lower bound: the first index whose x is >= min.
  let a = 0;
  let b = n;
  while (a < b) {
    const m = (a + b) >> 1;
    const x = xAt(m);
    if (x !== null && x < r.min) a = m + 1;
    else b = m;
  }
  const lo = a;
  // Upper bound: the last index whose x is <= max.
  a = 0;
  b = n;
  while (a < b) {
    const m = (a + b) >> 1;
    const x = xAt(m);
    if (x === null || x <= r.max) a = m + 1;
    else b = m;
  }
  return { lo, hi: a - 1 };
}

/**
 * The "max" label's text: `maxLabel.formatter(value, point)` when given, else
 * the built-in `max -12.34%`.
 * @param {import("../types.js").DrawdownPaneOptions} opts
 * @param {number} value - The plotted drawdown (percent, 2dp).
 * @param {{x: *, y: number, index: number}} point
 * @returns {string}
 */
function drawdownLabelText(opts, value, point) {
  const fallback = `max ${value}%`;
  const f = opts.maxLabel && opts.maxLabel.formatter;
  if (typeof f !== "function") return fallback;
  try {
    const out = f(value, point);
    return out == null ? fallback : String(out);
  } catch (err) {
    Utils.warn(
      "drawdown maxLabel.formatter threw; using the default label.",
      err
    );
    return fallback;
  }
}

/**
 * The label each drawdown pane currently shows (or null for none), so a
 * re-assertion that would draw the same label again does no annotation work:
 * the visible-window label is re-checked on every frame of a zoom or pan.
 * @type {WeakMap<object, {y: number, text: string, color: string}|null>}
 */
const DRAWN_MAX_LABEL = new WeakMap();

/**
 * Helper for the many oscillators that render one or more line series in a
 * separate pane. Returns the common-derived chart options.
 */
function lineOscillator(context, common, { id, series, strokeColors }) {
  return {
    ...common,
    chart: {
      ...common.chart,
      type: "line",
      id: id + context.groupID,
    },
    series,
    stroke: {
      ...common.stroke,
      colors: strokeColors,
    },
  };
}

/**
 * Indicator registry. Each entry declares its `kind` and a builder:
 * - overlay:    build(context, params) -> { series, replaceNames }
 * - oscillator: build(context, params, common) -> chart options (or null to skip)
 * - custom:     apply(context, params) and remove(context) handle the chart directly
 *
 * An oscillator entry may also declare:
 * - group:        dropdown section heading (e.g. "analysis"); ungrouped by default.
 * - heightRatio:  default share of the indicator area, relative to other panes.
 * - decorate(context, params, pane):  re-assert pane decorations that describe
 *   the series (annotations, labels). Called when the pane is created, after
 *   every live `appendData` and in-place data update, so such a label cannot
 *   go stale.
 * - followsRange(context):  return true to have `decorate` called again
 *   whenever the visible window moves (every frame of a zoom or pan), for a
 *   decoration that describes what is in view.
 *
 * Adding a new indicator means adding one entry here — no branching to touch.
 * @type {Object.<string, object>}
 */
const INDICATOR_REGISTRY = {
  // ---- Overlays (drawn on the main chart) ----
  "moving average": {
    kind: "overlay",
    replaceNames: ["Moving Average"],
    build(context, params) {
      const period = params.period || 10;
      const data = toPoints(
        context,
        context.calculateMovingAverage(context.series, period)
      );
      return {
        replaceNames: ["Moving Average"],
        series: [
          {
            name: "Moving Average",
            type: "line",
            data,
            color: context.colors.indicators.movingAverage,
          },
        ],
      };
    },
  },

  "exponential moving average": {
    kind: "overlay",
    replaceNames: ["EMA"],
    build(context, params) {
      const period = params.period || 10;
      const data = toPoints(
        context,
        context.calculateEMA(context.series, period)
      );
      return {
        replaceNames: ["EMA"],
        series: [
          {
            name: "EMA",
            type: "line",
            data,
            color: context.colors.indicators.ema,
          },
        ],
      };
    },
  },

  vwap: {
    kind: "overlay",
    replaceNames: ["VWAP"],
    build(context, params) {
      const source = params && params.source === "close" ? "close" : "hlc3";
      const data = toPoints(
        context,
        context.calculateVWAP(context.series, source)
      );
      return {
        replaceNames: ["VWAP"],
        series: [
          {
            name: "VWAP",
            type: "line",
            data,
            color: context.colors.indicators.vwap,
          },
        ],
      };
    },
  },

  "donchian channels": {
    kind: "overlay",
    replaceNames: ["Donchian Channels"],
    build(context, params) {
      const period = params.period || 20;
      const { upper, lower } = context.calculateDonchian(context.series, period);
      const data = upper.map((u, i) => ({
        x: context.series[i].x,
        y: [lower[i], u],
      }));
      return {
        replaceNames: ["Donchian Channels"],
        series: [
          {
            name: "Donchian Channels",
            type: "rangeArea",
            data,
            color: context.colors.indicators.donchian,
          },
        ],
      };
    },
  },

  "keltner channels": {
    kind: "overlay",
    replaceNames: ["Keltner Channels"],
    build(context, params) {
      const emaPeriod = params.emaPeriod || 20;
      const atrPeriod = params.atrPeriod || 10;
      const multiplier = params.multiplier || 2;
      const { upper, lower } = context.calculateKeltner(
        context.series,
        emaPeriod,
        atrPeriod,
        multiplier
      );
      const data = upper.map((u, i) => ({
        x: context.series[i].x,
        y: [lower[i], u],
      }));
      return {
        replaceNames: ["Keltner Channels"],
        series: [
          {
            name: "Keltner Channels",
            type: "rangeArea",
            data,
            color: context.colors.indicators.keltner,
          },
        ],
      };
    },
  },

  "linear regression": {
    kind: "overlay",
    replaceNames: ["Linear Regression"],
    build(context, params) {
      const period = params.period || 14;
      const data = context.calculateLinearRegression(context.series, period);
      return {
        replaceNames: ["Linear Regression"],
        series: [
          {
            name: "Linear Regression",
            type: "line",
            data,
            color: context.colors.indicators.linearRegression,
          },
        ],
      };
    },
  },

  "bollinger bands": {
    kind: "overlay",
    replaceNames: ["Bollinger Bands"],
    build(context, params) {
      const period = params.period || 20;
      const stdDev = params.stdDev || 2;
      const { upper, lower } = context.calculateBollingerBands(
        context.series,
        period,
        stdDev
      );
      let bbSeries = {
        name: "Bollinger Bands",
        type: "rangeArea",
        data: upper.map((value, index) => ({
          x: context.series[index].x,
          y: [lower[index], value],
        })),
        color: context.colors.indicators.bollingerBands,
      };
      if (context.indicators["bollinger bands"]?.chartOptions) {
        bbSeries = Object.assign(
          {},
          bbSeries,
          context.indicators["bollinger bands"].chartOptions
        );
      }
      return { replaceNames: ["Bollinger Bands"], series: [bbSeries] };
    },
  },

  "ichimoku cloud indicator": {
    kind: "overlay",
    replaceNames: ["Tenkan-sen", "Kijun-sen"],
    build(context) {
      const ichimoku = context.calculateIchimoku(context.series);
      const tenkanSeries = {
        name: "Tenkan-sen",
        type: "line",
        data: ichimoku.tenkan.map((value, index) => ({
          x: context.series[index].x,
          y: value.y,
        })),
        color: context.colors.indicators.tenkanSen,
      };
      const kijunSeries = {
        name: "Kijun-sen",
        type: "line",
        data: ichimoku.kijun.map((value, index) => ({
          x: context.series[index].x,
          y: value.y,
        })),
        color: context.colors.indicators.kijunSen,
      };
      return {
        replaceNames: ["Tenkan-sen", "Kijun-sen"],
        series: [tenkanSeries, kijunSeries],
      };
    },
  },

  // ---- Custom (annotations) ----
  "fibonacci retracements": {
    kind: "custom",
    apply(context) {
      applyFibonacci(context);
    },
    remove(context) {
      context.FIBLEVELS.forEach((level) => {
        context.chart.removeAnnotation(
          "fib-anno-" + level.toString().replace(/\./g, "")
        );
      });
    },
  },

  // ---- Oscillators (drawn in separate panes) ----
  volumes: {
    kind: "oscillator",
    build(context, params, common) {
      if (!context.volumesData || context.volumesData.length === 0) {
        Utils.warn("No volumes data available.");
        return null;
      }
      const defaultSeries = [
        {
          name: "Volumes",
          data: context.volumesData,
          color: context.colors.indicators.volume,
        },
      ];
      let options = {
        ...common,
        chart: {
          ...common.chart,
          type: "area",
          id: "volume" + context.groupID,
        },
        series: defaultSeries,
        stroke: {
          ...common.stroke,
          curve: "linestep",
          colors: [context.colors.indicators.volume],
        },
        fill: { type: "solid", opacity: 0.2 },
      };
      if (context.indicators.volumes?.chartOptions) {
        options = Object.assign(
          {},
          options,
          context.indicators.volumes.chartOptions
        );
        if (!options.series) options.series = defaultSeries;
      }
      return options;
    },
  },

  rsi: {
    kind: "oscillator",
    build(context, params, common) {
      const period = params.period || 14;
      const rsiData = context.calculateRSI(context.series, period);
      const defaultSeries = [
        {
          name: "RSI",
          data: toPoints(context, rsiData),
          color: context.colors.indicators.rsi,
        },
      ];
      let options = {
        ...common,
        chart: {
          ...common.chart,
          type: "line",
          id: "rsi" + context.groupID,
        },
        series: defaultSeries,
        yaxis: {
          ...common.yaxis,
          min: 0,
          max: 100,
        },
        stroke: {
          ...common.stroke,
          colors: [context.colors.indicators.rsi],
        },
      };
      if (context.indicators.rsi?.chartOptions) {
        options = Object.assign(
          {},
          options,
          context.indicators.rsi.chartOptions
        );
        if (!options.series) options.series = defaultSeries;
      }
      return options;
    },
  },

  macd: {
    kind: "oscillator",
    build(context, params, common) {
      const fastPeriod = params.fastPeriod || 12;
      const slowPeriod = params.slowPeriod || 26;
      const signalPeriod = params.signalPeriod || 9;

      const { macd, signal, histogram } = context.calculateMACD(
        context.series,
        fastPeriod,
        slowPeriod,
        signalPeriod
      );

      const defaultSeries = [
        {
          name: "MACD",
          type: "line",
          data: macd.map((value, index) => ({
            x: context.series[index].x,
            y: context.Utils.truncateNumber(value),
          })),
          color: context.colors.indicators.macd,
        },
        {
          name: "Signal",
          type: "line",
          data: signal.map((value, index) => ({
            x: context.series[index].x,
            y: context.Utils.truncateNumber(value),
          })),
          color: context.colors.indicators.signal,
        },
        {
          name: "Histogram",
          type: "bar",
          data: histogram.map((value, index) => ({
            x: context.series[index].x,
            y: context.Utils.truncateNumber(value),
          })),
        },
      ];
      let options = {
        ...common,
        chart: {
          ...common.chart,
          type: "line",
          id: "macd" + context.groupID,
        },
        series: defaultSeries,
        stroke: {
          ...common.stroke,
          width: [1, 1, 0],
          colors: [
            context.colors.indicators.macd,
            context.colors.indicators.signal,
          ],
        },
        plotOptions: {
          bar: {
            colors: {
              ranges: [
                {
                  from: 0.1,
                  to: 100,
                  color: context.colors.indicators.histogramPositive,
                },
                {
                  from: -100,
                  to: 0,
                  color: context.colors.indicators.histogramNegative,
                },
              ],
            },
          },
        },
      };
      if (context.indicators.macd?.chartOptions) {
        options = Object.assign(
          {},
          options,
          context.indicators.macd.chartOptions
        );
        if (!options.series) options.series = defaultSeries;
      }
      return options;
    },
  },

  "price volume trend": {
    kind: "oscillator",
    build(context, params, common) {
      const pvtData = context.calculatePVT(context.series);
      return lineOscillator(context, common, {
        id: "pvt",
        series: [
          {
            name: "PVT",
            data: pvtData,
            color: context.colors.indicators.pvt,
          },
        ],
        strokeColors: [context.colors.indicators.pvt],
      });
    },
  },

  "stochastic oscillator": {
    kind: "oscillator",
    build(context, params, common) {
      const period = params.period || 14;
      const smoothPeriod = params.smoothPeriod || 3;
      const { k, d } = context.calculateStochastic(
        context.series,
        period,
        smoothPeriod
      );
      return lineOscillator(context, common, {
        id: "stochastic",
        series: [
          {
            name: "Stochastic %K",
            data: k,
            color: context.colors.indicators.stochasticK,
          },
          {
            name: "Stochastic %D",
            data: d,
            color: context.colors.indicators.stochasticD,
          },
        ],
        strokeColors: [
          context.colors.indicators.stochasticK,
          context.colors.indicators.stochasticD,
        ],
      });
    },
  },

  "standard deviation indicator": {
    kind: "oscillator",
    build(context, params, common) {
      const period = params.period || 14;
      const stdData = context.calculateStdDevIndicator(context.series, period);
      return lineOscillator(context, common, {
        id: "stddev",
        series: [
          {
            name: "Std Dev",
            data: stdData,
            color: context.colors.indicators.stdDev,
          },
        ],
        strokeColors: [context.colors.indicators.stdDev],
      });
    },
  },

  "average directional index": {
    kind: "oscillator",
    build(context, params, common) {
      const period = params.period || 14;
      const adxData = context.calculateADX(context.series, period);
      return lineOscillator(context, common, {
        id: "adx",
        series: [
          {
            name: "ADX",
            data: adxData,
            color: context.colors.indicators.adx,
          },
        ],
        strokeColors: [context.colors.indicators.adx],
      });
    },
  },

  "chaikin oscillator": {
    kind: "oscillator",
    build(context, params, common) {
      const shortPeriod = params.shortPeriod || 3;
      const longPeriod = params.longPeriod || 10;
      const chaikin = context.calculateChaikinOsc(
        context.series,
        shortPeriod,
        longPeriod
      );
      return lineOscillator(context, common, {
        id: "chaikin",
        series: [
          {
            name: "Chaikin Osc",
            data: chaikin,
            color: context.colors.indicators.chaikin,
          },
        ],
        strokeColors: [context.colors.indicators.chaikin],
      });
    },
  },

  atr: {
    kind: "oscillator",
    build(context, params, common) {
      const period = params.period || 14;
      const atrData = context.calculateATR(context.series, period);
      return lineOscillator(context, common, {
        id: "atr",
        series: [
          {
            name: "ATR",
            data: atrData,
            color: context.colors.indicators.atr,
          },
        ],
        strokeColors: [context.colors.indicators.atr],
      });
    },
  },

  "commodity channel index": {
    kind: "oscillator",
    build(context, params, common) {
      const period = params.period || 20;
      const cciData = context.calculateCCI(context.series, period);
      return lineOscillator(context, common, {
        id: "cci",
        series: [
          {
            name: "CCI",
            data: cciData,
            color: context.colors.indicators.cci,
          },
        ],
        strokeColors: [context.colors.indicators.cci],
      });
    },
  },

  "trend strength index": {
    kind: "oscillator",
    build(context, params, common) {
      const longPeriod = params.longPeriod || 25;
      const shortPeriod = params.shortPeriod || 13;
      const signalPeriod = params.signalPeriod || 7;
      const tsiData = context.calculateTSI(
        context.series,
        longPeriod,
        shortPeriod,
        signalPeriod
      );
      return lineOscillator(context, common, {
        id: "tsi",
        series: [
          {
            name: "TSI",
            data: tsiData.tsi,
            color: context.colors.indicators.tsi,
          },
        ],
        strokeColors: [context.colors.indicators.tsi],
      });
    },
  },

  "accelerator oscillator": {
    kind: "oscillator",
    build(context, params, common) {
      const period = params.period || 5;
      const acData = context.calculateAcceleratorOsc(context.series, period);
      return lineOscillator(context, common, {
        id: "ac",
        series: [
          {
            name: "AC",
            data: acData,
            color: context.colors.indicators.ac,
          },
        ],
        strokeColors: [context.colors.indicators.ac],
      });
    },
  },

  "bollinger bands %b": {
    kind: "oscillator",
    build(context, params, common) {
      const period = params.period || 20;
      const stdDev = params.stdDev || 2;
      const bb = context.calculateBollingerBands(context.series, period, stdDev);
      const bBPercent = context.calculateBBPercent(
        context.series,
        bb.lower,
        bb.upper
      );
      return lineOscillator(context, common, {
        id: "bbb",
        series: [
          {
            name: "Bollinger %B",
            data: bBPercent,
            color: context.colors.indicators.bPercent,
          },
        ],
        strokeColors: [context.colors.indicators.bPercent],
      });
    },
  },

  "bollinger bands width": {
    kind: "oscillator",
    build(context, params, common) {
      const period = params.period || 20;
      const stdDev = params.stdDev || 2;
      const bb = context.calculateBollingerBands(context.series, period, stdDev);
      const bBWidth = context.calculateBBWidth(
        context.series,
        bb.middle,
        bb.upper,
        bb.lower
      );
      return lineOscillator(context, common, {
        id: "bbw",
        series: [
          {
            name: "Bollinger Width",
            data: bBWidth,
            color: context.colors.indicators.bWidth,
          },
        ],
        strokeColors: [context.colors.indicators.bWidth],
      });
    },
  },

  // ---- Analysis panes ----
  //
  // Not a technical indicator: a view of the same series, which is why it is
  // grouped separately in the dropdown. It is an oscillator entry all the same,
  // so it inherits the whole pane machinery for free: pane creation, the shared
  // x-axis and zoom, height apportioning, the theme rebuild, getState/setState,
  // getDataAt, and the appendData path.
  //
  // Its options live on `plotOptions.stockChart.indicators.drawdown` (`color`,
  // `maxLabel`, `yaxis`; see DrawdownPaneOptions in types.js) and are read on
  // every build, so a rebuild (a theme change, `setState`) keeps them.
  //
  // There is no floor at -100%: a close below zero is a drawdown below -100%
  // (see Drawdown.js), and the axis, its labels and the "max" label all show
  // it as is. Only the top is pinned (at zero); the bottom follows the data.
  drawdown: {
    kind: "oscillator",
    group: "analysis",
    // Drawdown is a *cumulative* series (each bar is measured against the
    // running peak), so it earns a taller pane than a bounded oscillator.
    heightRatio: 1.4,
    build(context, params, common) {
      const basis = params.basis === "intrabar" ? "intrabar" : "close";
      const result = Drawdown.compute(context.series, { basis });
      const opts = drawdownOptions(context);
      const color = drawdownColor(context);
      const data = result.values.map((v, i) => ({
        x: context.series[i].x,
        // Truncated for display, like the rest of the indicator math; the
        // engine's own numbers stay unrounded (see getDrawdown()).
        y: v == null ? null : Utils.truncateNumber(v),
      }));

      const userY =
        opts.yaxis && typeof opts.yaxis === "object" ? opts.yaxis : {};
      return {
        ...common,
        chart: {
          ...common.chart,
          type: "area",
          id: "drawdown" + context.groupID,
        },
        series: [{ name: "Drawdown", data, color }],
        // Zero is the high-water mark, so it is the top of the axis by
        // definition: a drawdown is never positive. No `min`: the bottom
        // follows the data, below -100% included. The page's `yaxis` merges
        // over both, with its `labels` merged one level deeper so a style
        // alone keeps the built-in formatter, and a formatter alone the rest.
        yaxis: {
          ...common.yaxis,
          max: 0,
          ...userY,
          labels: {
            ...(common.yaxis && common.yaxis.labels),
            formatter: (v) => `${Number(v).toFixed(1)}%`,
            ...(userY.labels && typeof userY.labels === "object"
              ? userY.labels
              : {}),
          },
        },
        stroke: { ...common.stroke, colors: [color] },
        fill: { type: "solid", opacity: 0.2 },
      };
    },

    /**
     * Re-assert the label on every visible-window change too (see
     * {@link IndicatorHandlers.decoratePanesForRange}), unless the page asked
     * for the whole-series figure.
     * @param {object} context
     * @returns {boolean}
     */
    followsRange(context) {
      return drawdownLabelRange(context) === "visible";
    },

    /**
     * The deepest point, labelled on the pane itself: the one number a reader
     * wants from a drawdown chart without hovering for it.
     *
     * By default it is the deepest point **in view**: the lowest plotted value
     * between the visible window's first and last bar, so it moves as the
     * reader zooms and pans. Each plotted value is measured against the
     * running peak of the whole series, like the pane itself. With
     * `maxLabel.range: "all"` it is the deepest point of the whole series at
     * every zoom (the earlier behavior). For the drawdown with the peak
     * reset at a range's start, use `getRangeStats()`.
     *
     * Added dynamically rather than baked into the pane's options, because it
     * moves with the window and with the series. Re-asserted after every live
     * append and in-place data update, and read off the pane's own
     * (already-updated) series so a new bar costs a scalar scan rather than a
     * drawdown recompute. A label identical to the one drawn is not redrawn.
     */
    decorate(context, params, pane) {
      if (!pane || typeof pane.addYaxisAnnotation !== "function") return;
      const series = pane.w && pane.w.config && pane.w.config.series;
      const data = (series && series[0] && series[0].data) || [];
      const opts = drawdownOptions(context);
      const win =
        drawdownLabelRange(context) === "all"
          ? { lo: 0, hi: data.length - 1 }
          : visibleWindow(context, data);
      let max = null;
      let at = -1;
      for (let i = Math.max(0, win.lo); i <= win.hi; i++) {
        const y = data[i] ? data[i].y : null;
        if (y == null || !Number.isFinite(y)) continue;
        if (max === null || y < max) {
          max = y;
          at = i;
        }
      }

      // Nothing to label on a stretch that never fell.
      const color = drawdownColor(context);
      const badge = drawdownLabelColor(context);
      const label =
        max === null || max === 0
          ? null
          : {
              y: max,
              text: drawdownLabelText(opts, max, {
                x: data[at].x,
                y: max,
                index: at,
              }),
              color,
              badge,
            };

      const drawn = DRAWN_MAX_LABEL.get(pane);
      if (
        drawn !== undefined &&
        (drawn === label ||
          (drawn &&
            label &&
            drawn.y === label.y &&
            drawn.text === label.text &&
            drawn.color === label.color &&
            drawn.badge === label.badge))
      ) {
        return;
      }
      DRAWN_MAX_LABEL.set(pane, label);

      if (typeof pane.removeAnnotation === "function") {
        pane.removeAnnotation(DRAWDOWN_MAX_ID);
      }
      if (!label) return;
      pane.addYaxisAnnotation({
        id: DRAWDOWN_MAX_ID,
        y: label.y,
        borderColor: color,
        strokeDashArray: 3,
        label: {
          text: label.text,
          position: "left",
          textAnchor: "start",
          style: {
            background: badge,
            // Read where the label is painted, so a var() scoped to the
            // chart or the pane resolves.
            color: Utils.textOn(badge, pane.el || context.chartEl),
            fontSize: "10px",
          },
        },
      });
    },
  },
};

/** Annotation id for the drawdown pane's max label, so it can be re-asserted. */
const DRAWDOWN_MAX_ID = "apexstock-drawdown-max";

/** Keys shipped with the library — protected from accidental overwrite. */
const BUILTIN_KEYS = new Set(Object.keys(INDICATOR_REGISTRY));

/** Keys added at runtime via {@link IndicatorHandlers.register}. */
const CUSTOM_KEYS = new Set();

/**
 * Default params for custom indicators, keyed by registry key. Merged into each
 * instance's OscillatorSettings so custom params round-trip through getState().
 * @type {Object.<string, object>}
 */
const CUSTOM_PARAMS = {};

/** Fallback stroke palette for custom indicators that don't specify colors. */
const CUSTOM_PALETTE = ["#008FFB", "#00E396", "#FEB019", "#FF4560", "#775DD0"];

/** Derive a display name from a registry key (mirrors the dropdown's labeling). */
function displayNameFor(key) {
  if (key === "rsi" || key === "macd" || key === "vwap" || key === "atr") {
    return key.toUpperCase();
  }
  return key
    .replace(/([A-Z])/g, " $1")
    .replace(/\b\w/g, (s) => s.toUpperCase());
}

/** Pick a stroke color for the i-th series of a custom indicator. */
function customColor(def, i) {
  if (Array.isArray(def.colors) && def.colors[i]) return def.colors[i];
  if (typeof def.color === "string" && i === 0) return def.color;
  return CUSTOM_PALETTE[i % CUSTOM_PALETTE.length];
}

/**
 * Normalize a custom `calc()` result into ApexCharts line series. Accepts:
 * - `(number|null)[]` — one line aligned to the series (mapped to `{x, y}`),
 * - `{ [seriesName]: (number|null)[] }` — several aligned lines,
 * - `Array<{ name, data, ... }>` — ready-made ApexCharts series (used verbatim).
 * @param {*} out - The calc() return value.
 * @param {string} key
 * @param {object} def
 * @param {object} context - ApexStock instance.
 * @returns {Array<object>}
 */
function customSeries(out, key, def, context) {
  const name = def.label || displayNameFor(key);
  const align = (values) =>
    values.map((y, i) => ({ x: context.series[i] && context.series[i].x, y }));

  if (Array.isArray(out)) {
    if (out.length === 0) return [{ name, type: "line", data: [], color: customColor(def, 0) }];
    // Ready-made series objects.
    if (typeof out[0] === "object" && out[0] !== null && ("data" in out[0] || "name" in out[0])) {
      return out.map((s, i) => ({ type: "line", color: customColor(def, i), ...s }));
    }
    // A single aligned numeric line.
    return [{ name, type: "line", data: align(out), color: customColor(def, 0) }];
  }
  if (out && typeof out === "object") {
    return Object.keys(out).map((seriesName, i) => ({
      name: seriesName,
      type: "line",
      data: align(out[seriesName]),
      color: customColor(def, i),
    }));
  }
  return [];
}

/**
 * Translate a declarative custom-indicator definition into an INDICATOR_REGISTRY
 * entry (an overlay or oscillator `build`).
 * @param {string} key
 * @param {object} def - Declarative definition (see {@link IndicatorHandlers.register}).
 * @returns {object} A registry entry.
 */
function buildDeclarativeEntry(key, def) {
  const mergeParams = (params) => ({ ...(def.defaultParams || {}), ...(params || {}) });

  if (def.type === "overlay") {
    return {
      kind: "overlay",
      build(context, params) {
        const series = customSeries(
          def.calc(context.series, mergeParams(params)),
          key,
          def,
          context
        );
        return { replaceNames: series.map((s) => s.name), series };
      },
    };
  }

  // oscillator
  return {
    kind: "oscillator",
    build(context, params, common) {
      const series = customSeries(
        def.calc(context.series, mergeParams(params)),
        key,
        def,
        context
      );
      let options = {
        ...common,
        chart: {
          ...common.chart,
          type: def.chartType || "line",
          id: key.replace(/\s+/g, "") + context.groupID,
        },
        series,
        stroke: {
          ...common.stroke,
          colors: series.map((s, i) => s.color || customColor(def, i)),
        },
      };
      if (def.yaxis) options.yaxis = { ...common.yaxis, ...def.yaxis };
      if (def.chartOptions) {
        options = Object.assign({}, options, def.chartOptions);
        if (!options.series) options.series = series;
      }
      return options;
    },
  };
}

export default class IndicatorHandlers {
  /**
   * Default indicator-availability config, derived from the registry so the
   * set of supported indicators lives in exactly one place. Oscillators render
   * in separate panes; everything else (overlays + the annotation-based
   * fibonacci) is grouped with the overlays. Each entry defaults to enabled.
   * @returns {{ overlays: Object.<string, {enabled: boolean}>, oscillators: Object.<string, {enabled: boolean}> }}
   */
  static getDefaultConfig() {
    const overlays = {};
    const oscillators = {};
    for (const [key, def] of Object.entries(INDICATOR_REGISTRY)) {
      const target = def.kind === "oscillator" ? oscillators : overlays;
      target[key] = { enabled: true };
    }
    return { overlays, oscillators };
  }

  /**
   * Register a custom indicator so it is available to every ApexStock instance
   * created afterwards — usable via `updateIndicator(key)`, listed in the
   * indicators dropdown, and captured/restored by `getState`/`setState`. The
   * registry is global; register once at app startup, before constructing charts.
   *
   * Declarative form (recommended):
   * ```
   * ApexStock.registerIndicator("supertrend", {
   *   type: "overlay",                 // or "oscillator"
   *   defaultParams: { period: 10, multiplier: 3 },
   *   calc(series, params) {           // return one of:
   *     return series.map((bar) => ...);              //  (number|null)[]  (one line)
   *     // return { Upper: [...], Lower: [...] };      //  named multi-line map
   *     // return [{ name: "X", data: [{x,y}] }];      //  ready-made series
   *   },
   *   colors: ["#00E396"],             // optional stroke colors
   *   yaxis: { min: 0, max: 100 },     // optional (oscillator pane)
   *   stream: {                        // optional: live appendData() support
   *     seed(series, params) { return state; },
   *     step(state, series, params) { return { value, state }; },
   *     render(value, x) { return [{ name: "Supertrend", point: { x, y: value } }]; },
   *   },
   * });
   * ```
   * Advanced form: pass `{ kind, build/apply/remove }` to plug a raw registry
   * entry in verbatim (full control over the ApexCharts series/options).
   *
   * @param {string} name - Indicator key (case-insensitive; stored lowercased).
   * @param {object} def - Declarative or advanced definition.
   * @returns {string} The normalized (lowercased) key.
   */
  static register(name, def) {
    if (typeof name !== "string" || !name.trim()) {
      throw new Error("registerIndicator: a non-empty `name` string is required.");
    }
    if (!def || typeof def !== "object") {
      throw new Error("registerIndicator: a `definition` object is required.");
    }
    const key = name.trim().toLowerCase();

    const exists = Object.prototype.hasOwnProperty.call(INDICATOR_REGISTRY, key);
    if (exists && !def.overwrite) {
      throw new Error(
        `registerIndicator: "${key}" is already registered${
          BUILTIN_KEYS.has(key) ? " (a built-in)" : ""
        }. Pass { overwrite: true } to replace it.`
      );
    }

    let entry;
    if (typeof def.build === "function" || typeof def.apply === "function") {
      // Advanced passthrough: use the raw registry shape as given.
      const kind =
        def.kind || (typeof def.apply === "function" ? "custom" : "overlay");
      entry = { ...def, kind };
    } else {
      if (def.type !== "overlay" && def.type !== "oscillator") {
        throw new Error(
          `registerIndicator: "${key}" needs \`type\` "overlay" or "oscillator" (or an advanced \`build\`/\`apply\`).`
        );
      }
      if (typeof def.calc !== "function") {
        throw new Error(
          `registerIndicator: "${key}" needs a \`calc(series, params)\` function.`
        );
      }
      entry = buildDeclarativeEntry(key, def);
    }

    INDICATOR_REGISTRY[key] = entry;
    CUSTOM_KEYS.add(key);
    if (def.defaultParams && typeof def.defaultParams === "object") {
      CUSTOM_PARAMS[key] = { ...def.defaultParams };
    }

    // Optional streaming twin for the appendData() path.
    if (def.stream && typeof def.stream === "object") {
      IndicatorStep.register(key, {
        kind: entry.kind === "oscillator" ? "oscillator" : "overlay",
        seed: def.stream.seed,
        step: def.stream.step,
        render: def.stream.render,
        params: def.stream.params,
      });
    }

    return key;
  }

  /**
   * @param {string} key
   * @returns {boolean} true if `key` was added via {@link register} (not built-in).
   */
  static isCustomRegistered(key) {
    return CUSTOM_KEYS.has((key || "").toLowerCase());
  }

  /**
   * Default params contributed by custom indicators, merged into each instance's
   * OscillatorSettings so they surface in the settings UI and round-trip via
   * getState().
   * @returns {Object.<string, object>}
   */
  static getCustomDefaultParams() {
    return CUSTOM_PARAMS;
  }

  /**
   * @param {string} key
   * @returns {boolean} true if `key` ships with the library (not custom-registered).
   */
  static isBuiltin(key) {
    return BUILTIN_KEYS.has((key || "").toLowerCase());
  }

  /**
   * Registry metadata for one indicator, or null if unknown. Static shape only
   * (no per-instance `active`/`params`); {@link ../ApexStock.js#getIndicator}
   * decorates it with instance state.
   * @param {string} key
   * @returns {{key: string, kind: string, type: "overlay"|"oscillator", label: string, builtin: boolean}|null}
   */
  static describe(key) {
    const k = (key || "").toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(INDICATOR_REGISTRY, k)) return null;
    const def = INDICATOR_REGISTRY[k];
    return {
      key: k,
      kind: def.kind,
      type: def.kind === "oscillator" ? "oscillator" : "overlay",
      label: displayNameFor(k),
      builtin: BUILTIN_KEYS.has(k),
    };
  }

  /**
   * Registry metadata for every registered indicator (built-in + custom), in
   * registry order.
   * @returns {Array<{key: string, kind: string, type: "overlay"|"oscillator", label: string, builtin: boolean}>}
   */
  static list() {
    return Object.keys(INDICATOR_REGISTRY).map((key) =>
      IndicatorHandlers.describe(key)
    );
  }

  /**
   * Re-assert one pane's whole-series decorations, if its registry entry has
   * any. No-op for every indicator that does not (which is all but the analysis
   * panes today).
   * @param {string} key - Registry indicator key.
   * @param {import("../ApexStock.js").default} context
   * @param {object} pane - The pane's ApexCharts instance.
   * @returns {void}
   */
  static decoratePane(key, context, pane) {
    const def = INDICATOR_REGISTRY[String(key || "").toLowerCase()];
    if (!def || typeof def.decorate !== "function") return;
    const params =
      context.oscillatorSettings &&
      typeof context.oscillatorSettings.getIndicatorParams === "function"
        ? context.oscillatorSettings.getIndicatorParams(key)
        : {};
    def.decorate(context, params, pane);
  }

  /**
   * Re-assert the decorations that describe the visible window (registry
   * entries whose `followsRange(context)` is true), on every active pane.
   * Called from the range chrome refresh, so once per frame of a zoom or pan;
   * a decoration that has not changed must make that cheap.
   * @param {import("../ApexStock.js").default} context
   * @returns {void}
   */
  static decoratePanesForRange(context) {
    const map = (context && context.indicatorChartMap) || {};
    Object.keys(map).forEach((key) => {
      const pane = map[key];
      if (!pane || typeof pane !== "object") return;
      const def = INDICATOR_REGISTRY[key];
      if (
        !def ||
        typeof def.decorate !== "function" ||
        typeof def.followsRange !== "function" ||
        !def.followsRange(context)
      ) {
        return;
      }
      IndicatorHandlers.decoratePane(key, context, pane);
    });
  }

  /**
   * The dropdown group an indicator belongs to, or null for the default
   * (ungrouped) list. Only analysis panes declare one today.
   * @param {string} key
   * @returns {string|null}
   */
  static groupOf(key) {
    const def = INDICATOR_REGISTRY[String(key || "").toLowerCase()];
    return (def && def.group) || null;
  }

  /**
   * An indicator's default share of the indicator area, relative to the other
   * panes, or null when it has no preference (which the layout reads as 1).
   * @param {string} key
   * @returns {number|null}
   */
  static heightRatioOf(key) {
    const def = INDICATOR_REGISTRY[String(key || "").toLowerCase()];
    const r = def && def.heightRatio;
    return Number.isFinite(+r) && +r > 0 ? +r : null;
  }

  /**
   * Resolve the per-instance indicator config from the registry defaults plus the
   * consumer's `indicators` option, producing the `{ overlays, oscillators,
   * indicators }` maps the chart keeps. Pure (no DOM / chart), so it is unit
   * testable in isolation; this is the logic lifted out of the constructor.
   *
   * `indicators` accepts three shapes:
   * - `undefined` -> every registry indicator available, defaulted to enabled.
   * - an object (`{ "rsi": { enabled, chartOptions? }, ... }`) -> becomes the
   *   `indicators` map verbatim, and any key that matches a known overlay/
   *   oscillator copies that config into the matching map.
   * - an array of names (`["rsi", "moving average"]`) -> each becomes
   *   `{ enabled: true }` in `indicators` and (if known) its overlay/oscillator map.
   *
   * Registry-kind "custom" (fibonacci) is grouped with the overlays (per
   * {@link getDefaultConfig}); the indicator dropdown relies on this to classify
   * it as a non-oscillator.
   *
   * @param {Object|Array<string>|undefined} userIndicators - `stockChartOptions.indicators`.
   * @returns {{ overlays: Object, oscillators: Object, indicators: Object }}
   */
  static resolveIndicatorConfig(userIndicators) {
    const { overlays, oscillators } = IndicatorHandlers.getDefaultConfig();
    let indicators = { ...overlays, ...oscillators };

    if (
      userIndicators &&
      typeof userIndicators === "object" &&
      !Array.isArray(userIndicators)
    ) {
      indicators = userIndicators;
      Object.keys(indicators).forEach((key) => {
        if (overlays[key]) overlays[key] = indicators[key];
        else if (oscillators[key]) oscillators[key] = indicators[key];
      });
    } else if (Array.isArray(userIndicators)) {
      indicators = {};
      userIndicators.forEach((ind) => {
        const key = String(ind).toLowerCase();
        indicators[key] = { enabled: true };
        if (overlays[key]) overlays[key] = { enabled: true };
        else if (oscillators[key]) oscillators[key] = { enabled: true };
      });
    }

    return { overlays, oscillators, indicators };
  }

  /**
   * Updates or adds an indicator to the chart. If the indicator is already
   * active, this toggles it off (removes it).
   * @param {string} indicatorKey - The key/name of the indicator to update.
   * @param {import("../ApexStock.js").default} context - The ApexStock instance.
   */
  static updateIndicator(indicatorKey, context) {
    if (!indicatorKey) return;
    indicatorKey = indicatorKey.toLowerCase();

    if (context.indicatorChartMap[indicatorKey]) {
      context.removeIndicator(indicatorKey);
      return;
    }

    const def = INDICATOR_REGISTRY[indicatorKey];
    if (!def) return; // unknown indicator — no-op

    const params = context.oscillatorSettings
      ? context.oscillatorSettings.getIndicatorParams(indicatorKey)
      : {};

    // Custom (annotation-driven) indicators handle the chart themselves.
    if (def.kind === "custom") {
      def.apply(context, params);
      if (context.xaxis) context.xaxis.ensureXAxisIsLast();
      return;
    }

    // Overlays add series to the existing main chart.
    if (def.kind === "overlay") {
      const { series, replaceNames } = def.build(context, params);
      const retained = context.chart.w.config.series.filter(
        (s) => !replaceNames.includes(s.name)
      );
      context.chart.updateSeries([...retained, ...series]);
      context.indicatorChartMap[indicatorKey] = true;
      if (context.xaxis) context.xaxis.ensureXAxisIsLast();
      return;
    }

    // Oscillators render in a separate pane.
    const common = buildCommonChartOptions(context);
    const indicatorChartOptions = def.build(context, params, common);
    if (!indicatorChartOptions) return; // builder opted out (e.g. no volume data)

    // Theme settings for the oscillator pane.
    indicatorChartOptions.tooltip = {
      ...indicatorChartOptions.tooltip,
      theme: context.theme,
    };
    if (context.isDarkTheme) {
      indicatorChartOptions.grid = {
        ...indicatorChartOptions.grid,
        strokeDashArray: 3,
      };
      const paneGrid = paneGridColor(context, "#404040");
      if (paneGrid) indicatorChartOptions.grid.borderColor = paneGrid;
    }

    const indicatorDiv = document.createElement("div");
    indicatorDiv.dataset.indicator = indicatorKey;
    indicatorDiv.style.width = "100%";
    context.indicatorContainer.appendChild(indicatorDiv);

    if (!indicatorChartOptions.chart) indicatorChartOptions.chart = {};
    // Size the new pane for the CURRENT number of panes (the div is already
    // appended, so it is counted). updateAllChartHeights() below then resizes
    // every pane, including this one, once its instance is registered — so
    // multiple oscillator panes share the indicator area evenly.
    const { indicatorHeight } = context.computeHeights(
      context.indicatorContainer.children.length
    );
    indicatorChartOptions.chart.height = indicatorHeight;

    const ApexChartsCtor = context._ApexCharts || ApexCharts;
    const chartInstance = new ApexChartsCtor(indicatorDiv, indicatorChartOptions);
    chartInstance.render();
    context.indicatorChartMap[indicatorKey] = chartInstance;

    // A wheel gesture over a pane zooms the whole group, so the pane's own
    // per-frame `updated` has to drive the live tracking too. The tracker reads
    // the main chart's window and short-circuits on an unchanged one, so extra
    // panes cost a comparison, not extra redraws.
    if (typeof context._trackLiveRangeOn === "function") {
      context._trackLiveRangeOn(chartInstance);
    }

    // Whole-series pane decorations (see the registry header).
    IndicatorHandlers.decoratePane(indicatorKey, context, chartInstance);

    // Re-apportion heights now that the new pane exists in the map (shrinks the
    // main chart and evenly divides the indicator area across all panes).
    context.updateAllChartHeights();

    // Create the settings control for this oscillator.
    if (context.oscillatorSettings) {
      const settingsControl = context.oscillatorSettings.createSettingsControl(
        indicatorKey,
        context.indicatorContainer
      );
      if (settingsControl) {
        settingsControl.show();
      }
    }

    if (context.xaxis) {
      context.xaxis.ensureXAxisIsLast();
    }
  }

  /**
   * Recompute an already-active indicator's data over the current series and push
   * it into the EXISTING overlay series / oscillator pane / annotation, WITHOUT
   * tearing anything down. This is the data-only fast path for {@link
   * ../ApexStock.js#update} on a series change (theme changes still go through the
   * full {@link updateIndicator} rebuild, since they also restyle the pane chrome).
   *
   * - Overlay: rebuild its series and push via the main chart's `updateSeries`
   *   (the overlay was dropped when `update()` replaced the price series, so this
   *   re-adds it with fresh data in a single call rather than remove-then-add).
   * - Oscillator: the pane is a separate, still-alive ApexCharts instance, so
   *   `updateSeries` refreshes its data in place (no destroy/recreate/render).
   * - Custom (fibonacci): re-evaluate its annotation levels via the stored handle.
   *
   * @param {string} indicatorKey
   * @param {import("../ApexStock.js").default} context
   * @returns {boolean} true if updated in place; false if it must fall back to a
   *   full rebuild (unknown key, missing pane, or a builder that opted out).
   */
  static updateIndicatorDataInPlace(indicatorKey, context) {
    const key = indicatorKey.toLowerCase();
    const def = INDICATOR_REGISTRY[key];
    if (!def) return false;

    const params = context.oscillatorSettings
      ? context.oscillatorSettings.getIndicatorParams(key)
      : {};

    if (def.kind === "custom") {
      const handle = context.indicatorChartMap[key];
      if (handle && typeof handle.update === "function") handle.update();
      return true;
    }

    if (def.kind === "overlay") {
      const { series, replaceNames } = def.build(context, params);
      const current = context.chart.w.config.series;
      // In the place its old series held, so an overlay recomputed for new
      // params keeps its drawing order among the other overlays and a
      // comparison line; appended when it is not on the chart (update()
      // replaced the price series and dropped it).
      const at = current.findIndex((s) => replaceNames.includes(s.name));
      const retained = current.filter((s) => !replaceNames.includes(s.name));
      context.chart.updateSeries(
        at < 0
          ? [...retained, ...series]
          : [...retained.slice(0, at), ...series, ...retained.slice(at)]
      );
      return true;
    }

    // Oscillator (including volumes): refresh the live pane's data in place.
    const pane = context.indicatorChartMap[key];
    if (!pane || typeof pane === "boolean") return false;
    const common = buildCommonChartOptions(context);
    const opts = def.build(context, params, common);
    if (!opts || !opts.series) return false; // builder opted out -> full rebuild
    pane.updateSeries(opts.series);
    // New data can move a pane label (the drawdown "max"), so re-assert it.
    IndicatorHandlers.decoratePane(key, context, pane);
    return true;
  }

  /**
   * Removes an indicator from the chart.
   * @param {string} indicatorKey - The key/name of the indicator to remove.
   * @param {import("../ApexStock.js").default} context - The ApexStock instance.
   */
  static removeIndicator(indicatorKey, context) {
    indicatorKey = indicatorKey.toLowerCase();
    const def = INDICATOR_REGISTRY[indicatorKey];

    if (def && def.kind === "overlay") {
      const newSeries = context.chart.w.config.series.filter(
        (s) => !def.replaceNames.includes(s.name)
      );
      context.chart.updateSeries(newSeries);
      delete context.indicatorChartMap[indicatorKey];
    } else if (def && def.kind === "custom") {
      def.remove(context);
      delete context.indicatorChartMap[indicatorKey];
    } else {
      // Oscillator: tear down its separate chart and pane.
      const chartInstance = context.indicatorChartMap[indicatorKey];
      if (chartInstance && typeof chartInstance !== "boolean") {
        chartInstance.destroy();
        const children = Array.from(context.indicatorContainer.children);
        children.forEach((child) => {
          if (child.dataset.indicator === indicatorKey) {
            context.indicatorContainer.removeChild(child);
          }
        });
        delete context.indicatorChartMap[indicatorKey];

        if (context.activeOscillator === indicatorKey) {
          context.activeOscillator = null;
        }

        if (context.oscillatorSettings) {
          context.oscillatorSettings.hideSettings(indicatorKey);
        }

        context.updateAllChartHeights();
      }
    }

    if (context.xaxis) {
      context.xaxis.ensureXAxisIsLast();
    }
  }
}
