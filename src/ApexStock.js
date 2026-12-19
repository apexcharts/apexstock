import Indicators from "./indicators/Indicators";
import Utils from "./utils/Utils";
import DrawingTools from "./tools/drawing/DrawingTools";
import apexStockCSS from "ApexStock.css";
import Export from "./tools/export/Export";
import ChartSwitch from "./core/ChartSwitch";
import IndicatorHandlers from "./indicators/IndicatorHandlers";
import IndicatorStep from "./indicators/IndicatorStep";
import TradingOverlays from "./overlays/TradingOverlays";
import TradingOverlayInteractions from "./overlays/TradingOverlayInteractions";
import Annotations from "./overlays/Annotations";
import Comparison from "./overlays/Comparison";
import Drawings from "./overlays/Drawings";
import EventMarkers from "./overlays/EventMarkers";
import { registerDrawingTool as _registerDrawingTool } from "./tools/drawing/DrawingToolRegistry";
import ChartSync from "./core/ChartSync";
import XAxis from "./components/XAxis";
import Legend from "./components/Legend";
import EventEmitter from "./core/EventEmitter";
import StateSerializer from "./core/StateSerializer";
import RangeAnimator from "./core/RangeAnimator";
import PriceScale from "./core/PriceScale";
import ThemeManager from "./core/ThemeManager";
import ThemePresets from "./core/ThemePresets";
import Toolbar from "./core/Toolbar";
import DataReadout from "./core/DataReadout";
import LayoutManager from "./core/LayoutManager";
import ZoomControls from "./components/ZoomControls";
import OscillatorSettings from "./components/OscillatorSettings";
import SettingsControl from "./components/SettingsControl";
import { LicenseManager, planAtLeast, Watermark } from "apex-commons";

/** ApexStock is sold from the Premium plan up. */
const STOCK_REQUIRED_PLAN = "premium";
import { aggregateOHLC, INTERVALS } from "./utils/Aggregation";
import DataAdapter from "./utils/DataAdapter";
import DataExport from "./tools/export/DataExport";
import Statistics from "./analysis/Statistics";
import Measurement from "./analysis/Measurement";
import AnalysisPanel from "./components/AnalysisPanel";
import Drawdown from "./analysis/Drawdown";
import Align from "./analysis/Align";

/**
 * ApexStock — a financial-charting layer on top of ApexCharts. Renders an OHLC
 * main chart plus technical-indicator panes, drawing tools, and theming.
 */
export default class ApexStock {
  /**
   * Per-scope reference count for the shared `<style id="apexstock-css">` tag.
   * Keyed by the node the style is looked up on (the host `Document` or an
   * enclosing `ShadowRoot`) so the tag is injected once per scope and removed
   * only when the last instance sharing it is destroyed — preventing the
   * stylesheet from leaking into `<head>` across SPA navigation.
   * @type {WeakMap<Document | ShadowRoot, number>}
   */
  static _styleRefs = new WeakMap();

  /**
   * App-wide fallback ApexCharts constructor, set via
   * {@link ApexStock.setApexCharts}. Used when neither a per-instance
   * `options.ApexCharts` nor a global `window.ApexCharts` is available — the
   * bundler-friendly path for `import ApexCharts from "apexcharts"`.
   * @type {*}
   */
  static _defaultApexCharts = null;

  /**
   * Register the ApexCharts constructor once for all subsequently-created
   * instances, so bundler/framework users don't have to assign
   * `window.ApexCharts` themselves:
   *
   * ```js
   * import ApexCharts from "apexcharts";
   * import ApexStock from "apexstock";
   * ApexStock.setApexCharts(ApexCharts); // once at app startup
   * ```
   *
   * Resolution order per instance: `options.ApexCharts` (constructor) →
   * this default → the `ApexCharts` global. The global path still works
   * unchanged for `<script>`-tag users.
   * @param {*} ctor - The ApexCharts constructor.
   * @returns {void}
   */
  static setApexCharts(ctor) {
    ApexStock._defaultApexCharts = ctor;
  }

  /**
   * @param {HTMLElement} chartEl - The container element where the charts will be rendered.
   * @param {import("./types.js").StockChartOptions} chartOptions - ApexCharts options whose `series[0].data` holds the OHLC points.
   * @param {{ApexCharts?: *}} [options] - Optional injection: pass the imported
   *   ApexCharts constructor as `options.ApexCharts` instead of relying on the
   *   `window.ApexCharts` global (bundler/framework-friendly).
   */
  constructor(chartEl, chartOptions, options = {}) {
    // --- Validate the public boundary with clear, actionable errors ---
    // ApexStock is import-safe in Node/SSR (no DOM access happens at module
    // load), but it cannot *render* without a DOM. If a consumer constructs an
    // instance during server-side rendering, fail with a clear, actionable
    // message instead of a cryptic `document is not defined` deep in the stack.
    if (typeof document === "undefined" || typeof window === "undefined") {
      throw new Error(
        "[ApexStock] No DOM is available (window/document are undefined). ApexStock renders to the DOM and cannot run during server-side rendering — create the chart on the client (e.g. inside a browser-only effect/lifecycle, or after a dynamic client-only import)."
      );
    }
    if (!chartEl || typeof chartEl.appendChild !== "function") {
      throw new Error(
        "[ApexStock] A valid container DOM element must be provided as the first argument."
      );
    }
    // Resolve the ApexCharts constructor: per-instance injection wins, then the
    // app-wide default (ApexStock.setApexCharts), then the global. This lets
    // bundler users `import ApexCharts` and inject it instead of assigning
    // `window.ApexCharts`, while the global path keeps working for script tags.
    const ResolvedApexCharts =
      (options && options.ApexCharts) ||
      ApexStock._defaultApexCharts ||
      (typeof ApexCharts !== "undefined" ? ApexCharts : null);
    if (typeof ResolvedApexCharts !== "function") {
      throw new Error(
        "[ApexStock] ApexCharts was not found. Either load it as a global (`window.ApexCharts`), inject it via `new ApexStock(el, options, { ApexCharts })`, or register it once with `ApexStock.setApexCharts(ApexCharts)`. Install the `apexcharts` peer dependency first."
      );
    }
    /** @type {*} The resolved ApexCharts constructor used for all panes. */
    this._ApexCharts = ResolvedApexCharts;
    if (
      !chartOptions ||
      typeof chartOptions !== "object" ||
      !chartOptions.chart
    ) {
      throw new Error(
        "[ApexStock] `chartOptions` with a `chart` object is required."
      );
    }
    if (
      !Array.isArray(chartOptions.series) ||
      !chartOptions.series[0] ||
      !Array.isArray(chartOptions.series[0].data)
    ) {
      throw new Error(
        "[ApexStock] `chartOptions.series[0].data` must be an array of OHLC data points."
      );
    }

    this.chartEl = chartEl;
    this.chartOptions = chartOptions;
    // Analysis-engine defaults (annualization convention, drawdown basis, the
    // source field, the measurement and panel config). Assigned BEFORE the
    // managers below, because AnalysisPanel reads it in its constructor: a later
    // assignment silently dropped the whole `analysis.panel` config. Kept as
    // plain options rather than a manager, because the engine is pure and
    // stateless; only the panel holds state.
    this.analysisOptions = { ...((chartOptions && chartOptions.analysis) || {}) };

    // Per-pane layout options (currently `heightRatio`), keyed by indicator key.
    // Assigned here for the same reason as `analysisOptions`: the layout math
    // below reads it.
    this.paneOptions = { ...((chartOptions && chartOptions.panes) || {}) };

    /**
     * The type the chart was built with (the `chartType` option, resolved).
     * The switch starts from it; `chartSwitch.currentType` is the live one.
     * @type {import("./types.js").ChartType}
     */
    this.initialChartType = /** @type {import("./types.js").ChartType} */ (
      ChartSwitch.resolveType(chartOptions.chartType)
    );
    /**
     * The last `chartType` the page passed (at construction or to update()),
     * so an update() that sends the same value again (a framework wrapper
     * forwards the whole options object) does not undo a switch made from the
     * menu.
     * @type {import("./types.js").ChartType}
     * @private
     */
    this._pageChartType = this.initialChartType;
    /**
     * The unknown `chartType` values update() has warned about, so a wrapper
     * sending one on every render warns once.
     * @type {Set<string>|null}
     * @private
     */
    this._unknownChartTypes = null;
    /**
     * The page's options every chart type keeps (curve, tooltip, formatter,
     * data labels), noted by _notePageOptions.
     * @private
     */
    this._pageOptions = {};
    this._notePageOptions(chartOptions);
    this.totalHeight = chartOptions.chart.height || 350;
    this.Utils = Utils;
    this.xAxisHeight = 30; // Define xAxisHeight as a constant property

    // Public event bus (crosshairMove / click / rangeChange / indicatorToggle).
    // Created before render so consumers can subscribe immediately after
    // construction, before the first render() wires the underlying chart events.
    this._emitter = new EventEmitter();
    // Last x-window the live tracker drew (see _trackLiveRangeOn). Also written
    // by the settled zoom/scroll handlers so the two paths never duplicate work.
    /** @type {{min: number, max: number}|null} */
    this._liveWindow = null;

    // Whether render() has drawn the chart, and the window asked for before
    // it (see _requestRange), which render() applies.
    /** @private */
    this._rendered = false;
    /** @type {{minX: number, maxX: number}|null} @private */
    this._pendingRange = null;
    // Set while a window the chart already reported is put back after a
    // redraw reset it (see _restoreWindow).
    /** @private */
    this._quietRange = false;
    // Set while the indicator panes follow a window applyZoomToAllCharts
    // already reported (see handleZoom).
    /** @private */
    this._panesFollowing = false;

    // Animated visible-range changes (setVisibleRange / setState with
    // `animate: true`). Each frame goes through the same path as an instant
    // setVisibleRange; the zoom handlers report those frames as
    // `rangeChanging`, and the settled `rangeChange` fires once at the end.
    /** @private */
    this._rangeAnimator = new RangeAnimator({
      read: () => this._readZoomWindow(),
      apply: (w) => this.applyZoomToAllCharts(w),
      onComplete: () => this._emitRangeChange("zoom"),
    });

    // Document-level click handlers this instance adds (dropdown auto-close).
    // Tracked so destroy() can remove them and not leak across SPA unmounts.
    this._documentClickHandlers = [];

    chartOptions.chart.id = this.randomId();
    this.groupID = "group" + this.randomId();
    this.mainChartId = chartOptions.chart.id;

    this.chartEl.innerHTML = "";
    this.mainChartDiv = document.createElement("div");
    this.mainChartDiv.id = this.mainChartId;
    this.mainChartDiv.classList.add("apexstock-main-chart");

    // Apply correct height initially, accounting for xAxisHeight
    const initialMainChartHeight = this.totalHeight - this.xAxisHeight;
    this.mainChartDiv.style.height = initialMainChartHeight + "px";

    this.indicatorContainer = document.createElement("div");
    this.indicatorContainer.classList.add("apexstock-indicator-container");
    this.indicatorContainer.style.height = "0px";

    this.chartEl.appendChild(this.mainChartDiv);
    this.chartEl.appendChild(this.indicatorContainer);

    this.primaryToolbar = document.createElement("div");
    this.primaryToolbar.classList.add("apexstock-toolbar");
    this.primaryToolbarLeft = document.createElement("div");
    this.primaryToolbarLeft.classList.add("apexstock-toolbar-left");
    this.primaryToolbarRight = document.createElement("div");
    this.primaryToolbarRight.classList.add("apexstock-toolbar-right");

    this.primaryToolbar.appendChild(this.primaryToolbarLeft);
    this.primaryToolbar.appendChild(this.primaryToolbarRight);

    this.indicatorChartMap = {};
    // Per-indicator running state for the incremental appendData() path, keyed by
    // the (lowercased) registry indicator key. Seeded from the current series
    // when an indicator is added, cleared when it is removed, and dropped wholesale
    // when the series is fully replaced (update()). Bypasses the WeakMap memo on
    // Indicators.* so a live append never forces an O(n) full recompute.
    // Each entry: { key, params, state } (see IndicatorStep).
    this._indicatorState = {};
    // Trading overlays (price lines: order / stop-loss / take-profit / alert).
    // Manages its own annotation lifecycle; re-applied on re-render so the lines
    // persist across update(), theme change, and chart-type switch.
    this.tradingOverlays = new TradingOverlays(this);
    // Data-space annotations (y/x lines, bands, points, text). Like trading
    // overlays, re-applied on re-render so they persist.
    this.annotations = new Annotations(this);
    // Comparison instruments (multi-symbol overlay on a secondary y-axis).
    this.comparison = new Comparison(this);
    // Primary price-axis scale mode (linear / logarithmic / percent / indexed).
    // Re-asserted after comparison in every reapply chain so it patches the
    // right primary axis when a comparison secondary axis is present.
    this.priceScale = new PriceScale(this);
    // Primary-toolbar customization: hide built-in sections + inject custom
    // controls. Applied after render() populates the toolbar.
    this.toolbar = new Toolbar(this);
    // Programmatic, data-space drawings (trend/ray/level lines, zones). A facade
    // over the drawing layer; buffered before render(), flushed by reapply().
    this.drawings = new Drawings(this);
    // Time-anchored event markers (earnings/dividends/splits/news/custom) drawn
    // on an HTML overlay; reprojected on zoom/pan and rebuilt on re-render.
    this.eventMarkers = new EventMarkers(this);
    // On-chart data legend (OHLC + change + volume + overlay indicator values at
    // the crosshair). Opt-in via options.legend or showLegend().
    this.legend = new Legend(this);
    // Analysis layer: Measurement turns each `measure` drawing into a full
    // region readout and AnalysisPanel renders it. Constructed here (before
    // render) because the drawing layer asks Measurement for the label the
    // first time it paints a measure box.
    this.measurement = new Measurement(this);
    this.analysisPanel = new AnalysisPanel(this);
    this.FIBLEVELS = [0, 0.236, 0.382, 0.5, 0.618, 1];
    this.activeOscillator = null;

    // Initialize theme manager. A `theme.preset` selects a named preset (which
    // carries its own base mode); otherwise `theme.mode` picks plain light/dark.
    const themeOpt = (chartOptions && chartOptions.theme) || {};
    const themeName = themeOpt.mode || "light";
    this.themeManager = new ThemeManager(this, themeName);
    if (themeOpt.mode) this.themeManager.modeSource = "page";
    if (themeOpt.preset != null) {
      if (this.themeManager.applyPreset(themeOpt.preset)) {
        this.themeManager.modeSource = "preset";
      } else {
        Utils.warn(
          `Unknown theme preset "${themeOpt.preset}"; using "${themeName}".`
        );
      }
    }
    // The page's design system (only an add-on such as `apexstock/ignite-ui`
    // registers one). A mode nobody chose follows its variant (plan 36 D6),
    // and the grid and axis text the page passed outrank it.
    this.themeManager.notePageChartColors(chartOptions);
    this.themeManager.readDesignSystem(chartEl, themeOpt);
    this.themeManager.applyVariantMode();

    this.theme = this.themeManager.getTheme();
    this.isDarkTheme = this.theme === "dark";
    this.colors = this.themeManager.getColors();
    this.chartEl.parentNode.classList.add(`apexstock-theme-${this.theme}`);

    // The container's surface comes from the stylesheet, keyed off the theme
    // class. It used to be assigned inline from `colors.toolbar.background`,
    // which had three problems: the value is not preset-aware, an inline color
    // could not follow a later theme change (so a dark chart kept a white
    // container), and it was written onto `chartEl.parentNode` too, painting an
    // element the consumer owns and leaving it stale.

    const stockChartOptions =
      (chartOptions.plotOptions && chartOptions.plotOptions.stockChart) || {};
    // Sanitize the incoming OHLC data once at the boundary so the chart,
    // indicators, x-axis, and drawing-coordinate math all see clean, ordered
    // points. Write it back so ApexCharts renders the same normalized series.
    chartOptions.series[0].data = Utils.normalizeOHLC(
      chartOptions.series[0].data
    );
    this.series = chartOptions.series[0].data;

    // Initialize xaxis range from the series data
    this.initializeXAxisRange();

    this.SettingsControl = SettingsControl;

    // Indicator availability config (overlays / oscillators / merged indicators),
    // derived from the registry defaults plus the consumer's `indicators` option.
    // The resolution logic lives in IndicatorHandlers so it stays pure + testable.
    const indicatorConfig = IndicatorHandlers.resolveIndicatorConfig(
      stockChartOptions.indicators
    );
    this.overlays = indicatorConfig.overlays;
    this.oscillators = indicatorConfig.oscillators;
    this.indicators = indicatorConfig.indicators;

    this.volumesData = this.series
      .map((point) => (point.v ? { x: point.x, y: point.v } : null))
      .filter((x) => x !== null);

    const newChartOptions = Utils.extend(
      this.themeManager.getChartConfig(),
      chartOptions
    );
    const themeUpDown = this.themeManager.getUpDown();
    // The mode-dependent keys the page named itself. A runtime theme change
    // keeps them (an explicit option wins over the mode's defaults) and only
    // rewrites the ones ApexStock or ApexCharts set (see _updateMainChart).
    this._pageThemeKeys = {
      tooltipTheme: chartOptions.tooltip && chartOptions.tooltip.theme,
      foreColor: chartOptions.chart && chartOptions.chart.foreColor,
      palette: chartOptions.theme && chartOptions.theme.palette,
    };
    this.mainChartOptions = Utils.extend(
      {
        chart: {
          type: "candlestick",
          height: initialMainChartHeight,
          id: this.mainChartId,
          group: this.groupID,
          parentHeightOffset: 0,
          background: "transparent",
          toolbar: {
            show: false,
            autoSelected: "pan",
          },
          zoom: {
            enabled: true,
            type: "x",
            autoScaleYaxis: true,
            allowMouseWheelZoom: true,
          },
          animations: {
            enabled: false,
          },
          events: {
            zoomed: this.handleZoom.bind(this),
            scrolled: this.handleScroll.bind(this),
            beforeResetZoom: this.handleBeforeResetZoom.bind(this),
            mouseMove: (e, ctx, cfg) =>
              this._emitPointerEvent("crosshairMove", e, cfg),
            click: (e, ctx, cfg) => this._emitPointerEvent("click", e, cfg),
            // ApexCharts' own measure ruler (an opt-in feature bundle) fires
            // this. Re-emitted on the ApexStock bus with the region statistics
            // attached, so both gestures produce one consistent result. See
            // Measurement.labelForCoreRuler for why the core ruler is interop
            // rather than the foundation.
            measured: (ctx, payload) =>
              this.measurement.onCoreMeasured(payload),
          },
        },
        series: [{ name: "Price", data: this.series }],
        grid: {
          padding: {
            left: 0,
            right: 0,
          },
          borderColor: this.isDarkTheme ? "#404040" : "#e9ecef",
          strokeDashArray: 3,
        },
        tooltip: {
          theme: this.theme,
        },
        yaxis: {
          opposite: true,
          floating: true,
          tooltip: {
            enabled: true,
            offsetX: -5,
          },
          labels: {
            align: "right",
            offsetX: 10,
            offsetY: -8,
            style: {
              colors: this.isDarkTheme ? "#e0e0e0" : "#333",
            },
            formatter: (val) => {
              return Number(val).toFixed(2);
            },
          },
          // The color comes from the theme (syncChartOptionsToTheme below),
          // so a theme change repaints it.
          crosshairs: {
            stroke: {
              dashArray: 3,
            },
          },
        },
        xaxis: {
          show: false,
          tickAmount: 5,
          labels: {
            rotate: 0,
            show: false,
          },
          axisTicks: {
            show: false,
          },
          tooltip: {
            enabled: false,
          },
        },
        // Add candlestick colors for dark/light themes
        plotOptions: {
          candlestick: {
            colors: {
              upward: themeUpDown.up,
              downward: themeUpDown.down,
            },
          },
        },
        legend: { show: false },
      },
      newChartOptions
    );

    // ApexStock's own data legend (see Legend.js) replaces ApexCharts' native
    // legend, and `options.legend` configures IT. Force the native ApexCharts
    // legend off so a user `legend` config (e.g. position "top-left", which
    // ApexCharts rejects) never leaks through the merge above.
    this.mainChartOptions.legend = { show: false };

    // `priceScale`, `toolbar`, `analysis`, `panes`, `chartType` and
    // `eventMarkers` are ApexStock options (consumed by PriceScale, Toolbar,
    // the analysis engine, the layout, ChartSwitch and EventMarkers), not
    // ApexCharts ones; drop them so they never reach the ApexCharts config.
    delete this.mainChartOptions.priceScale;
    delete this.mainChartOptions.toolbar;
    delete this.mainChartOptions.analysis;
    delete this.mainChartOptions.panes;
    delete this.mainChartOptions.chartType;
    delete this.mainChartOptions.eventMarkers;

    // When the consumer has enabled ApexCharts' measure ruler, hand it the same
    // financial readout ApexStock's own measure drawing shows, so the two never
    // disagree. Untouched (and free) when the ruler is not enabled.
    const coreMeasure = this.mainChartOptions.chart.measure;
    if (coreMeasure && coreMeasure.enabled && coreMeasure.label == null) {
      coreMeasure.label = (payload) =>
        this.measurement.labelForCoreRuler(payload);
    }

    // Bake the active theme's chart colors (candles/grid/axis/background) into
    // mainChartOptions so the initial render and every later theme change paint
    // the preset (or the exact mode defaults when there is no preset).
    this.themeManager.syncChartOptionsToTheme(this.mainChartOptions);

    // A mode the design system's variant chose reaches the chart as a mode,
    // with a transparent plot so the ApexStock surface shows through (plan 36
    // D6b), and the tooltip theme, as a runtime theme change sends them. A
    // background the sync above kept (the page's, or a preset's) counts as
    // set; and a `--apx-surface` token paints the plot,
    // as it does after a runtime switch (the chart is not built yet to say so).
    if (this.themeManager.modeSource === "variant") {
      this.themeManager.syncChartModeToTheme(this.mainChartOptions, {
        tooltipTheme: !!this._pageThemeKeys.tooltipTheme,
        chartBackground: this.mainChartOptions.chart.background != null,
        tokenSurface: !!this.themeManager.cssTokens.surface,
      });
    }

    this.sanitizeTheme(this.mainChartOptions);

    const firstSeries = this.mainChartOptions.series[0];
    /**
     * The price series' name, which every chart type draws it under (the
     * construction series', or one a later `update()` passed).
     * @private
     */
    this._priceSeriesName = (firstSeries && firstSeries.name) ?? "Price";
    /**
     * The type the first render draws: the `chartType` option, or a type a
     * `setState()` before `render()` asked for (see _setFirstChartType).
     * @type {import("./types.js").ChartType}
     * @private
     */
    this._firstChartType = this.initialChartType;

    this.chart = new this._ApexCharts(
      this.mainChartDiv,
      this._firstChartOptions(this._firstChartType)
    );

    this.oscillatorSettings = new OscillatorSettings(this);

    // The drawdown pane measures on the chart's own drawdown basis, so the pane
    // and the range statistics can never disagree. Seeded into the live params
    // (not into OscillatorSettings' `defaultParams`) on purpose: that map drives
    // the settings UI, which renders every param as a number input, and the
    // basis is a string. So the pane gets its param, and no broken control.
    const ddBasis = this.analysisOptions.drawdownBasis;
    this.oscillatorSettings.indicatorParams.drawdown = {
      basis: ddBasis === "intrabar" ? "intrabar" : "close",
    };
  }

  /**
   * The options the main chart is first drawn with for a type.
   * mainChartOptions stays the candlestick base a theme change redraws from.
   * Another type is layered over a copy of it with the switch's own options
   * for that type, so the first render already draws it: no candlestick
   * render followed by a switch.
   * @param {import("./types.js").ChartType} type
   * @returns {object}
   * @private
   */
  _firstChartOptions(type) {
    if (type === "candlestick") return this.mainChartOptions;
    return Utils.extend(
      this.mainChartOptions,
      ChartSwitch.buildOptions(this, type, {
        series: this.series,
        name: this._priceSeriesName,
      })
    );
  }

  /**
   * Before {@link ApexStock#render}, make `type` the one the first render
   * draws (a `setState()` that carries a `chartType`; the switch that does
   * this after render does not exist yet). The main chart has not drawn, so
   * it is built again with that type's options. Leaves the `chartType` the
   * page passed as it is: a framework wrapper sending the same options again
   * does not undo the restored type.
   * Also takes an `update({ chartType })` made before render.
   * @param {*} type
   * @param {"api"|"state"} [source="state"] - What `chartTypeChange`
   *   reports the change as from.
   * @returns {boolean} Whether the type was taken (false after render, or
   *   for an unknown type, which warns).
   * @private
   */
  _setFirstChartType(type, source = "state") {
    if (this._rendered || this._destroyed) return false;
    const id = String(type).toLowerCase();
    if (!ChartSwitch.TYPES.includes(id)) {
      Utils.warn(
        `setState: unknown chartType "${type}"; the chart type is left as it is. Use one of: ${ChartSwitch.TYPES.join(", ")}.`
      );
      return false;
    }
    if (id === this._firstChartType) return true;
    this._firstChartType = /** @type {import("./types.js").ChartType} */ (id);
    this.chart = new this._ApexCharts(
      this.mainChartDiv,
      this._firstChartOptions(this._firstChartType)
    );
    // The type `getState()` reports changed, so a listener that follows it
    // hears of it, as it would after render().
    this._emitter.emit("chartTypeChange", {
      type: this._firstChartType,
      source,
    });
    return true;
  }

  /**
   * Register a license key globally (delegates to apex-commons `LicenseManager`).
   * An invalid, expired, or missing key causes the apex-commons watermark
   * overlay to be shown on the chart.
   * @param {string} key - License key in the form `APEX-{encoded}`.
   * @returns {void}
   */
  static setLicense(key) {
    LicenseManager.setLicense(key);
  }

  /**
   * Roll fine-grained OHLC candles up into a coarser time frame (e.g. 1m → 1h,
   * 1h → 1d). Pure helper — pass the result to `new ApexStock(...)` or
   * `update({ series })` to re-render at the chosen interval.
   * @param {import("./types.js").Series} series - OHLC points to aggregate.
   * @param {string} interval - one of {@link ApexStock.INTERVALS}.
   * @returns {import("./types.js").Series} Aggregated candles (new array).
   */
  static aggregateOHLC(series, interval) {
    return aggregateOHLC(series, interval);
  }

  /**
   * Convert an array of plain objects or tuples into the ApexStock OHLC point
   * shape `{ x, y: [open, high, low, close], v? }`. Field names are resolved by
   * case-insensitive alias (`date/time` -> x, `o` -> open, ...); pass a
   * `mapping` to override. Output is validated and time-sorted.
   * @param {Array<Object|Array>} rows
   * @param {Object.<string,string|number>} [mapping]
   * @returns {import("./types.js").Series}
   */
  static normalize(rows, mapping) {
    return DataAdapter.normalize(rows, mapping);
  }

  /**
   * Zip parallel column arrays (`{ open:[], high:[], low:[], close:[], ... }`)
   * into an OHLC series. Only `close` is required; missing OHLC columns are
   * derived from it.
   * @param {Object.<string, Array>} columns
   * @returns {import("./types.js").Series}
   */
  static fromArrays(columns) {
    return DataAdapter.fromArrays(columns);
  }

  /**
   * Parse CSV text into an OHLC series. Uses the header row (default) to
   * alias-resolve columns; pass `{ header:false }` for positional data and/or a
   * `mapping` to override.
   * @param {string} text
   * @param {{delimiter?:string, header?:boolean, mapping?:Object.<string,string|number>}} [options]
   * @returns {import("./types.js").Series}
   */
  static fromCSV(text, options) {
    return DataAdapter.fromCSV(text, options);
  }

  /**
   * The pure analysis engine, exposed so the statistics can be computed with no
   * chart at all (a server-side report, a test, a worker):
   *
   * ```js
   * ApexStock.stats.rangeStats(series, "2024-01-02", "2024-03-15");
   * ApexStock.stats.drawdown(series);
   * ApexStock.stats.align({ AAPL, SPY }, { join: "intersection" });
   * ```
   *
   * Two contracts worth knowing: values come back **unrounded** (the consumer
   * formats), and every percent-like value is in **percent units** (`20.42`
   * means +20.42%). Anything the data cannot support is `null`, never `0` or
   * `NaN`, and the assumptions made land in the result's `warnings`.
   *
   * @type {{
   *   rangeStats: typeof Statistics.rangeStats,
   *   returns: typeof Statistics.returns,
   *   volatility: typeof Statistics.volatility,
   *   annualize: typeof Statistics.annualize,
   *   inferPeriodsPerYear: typeof Statistics.inferPeriodsPerYear,
   *   resolveIndex: typeof Statistics.resolveIndex,
   *   resolveRange: typeof Statistics.resolveRange,
   *   drawdown: typeof Drawdown.compute,
   *   drawdownRange: typeof Drawdown.range,
   *   worstDrawdown: typeof Drawdown.worst,
   *   align: typeof Align.align,
   *   baseline: typeof Align.baseline,
   *   rebase: typeof Align.rebase,
   *   relative: typeof Align.relative
   * }}
   */
  static stats = {
    rangeStats: Statistics.rangeStats,
    returns: Statistics.returns,
    volatility: Statistics.volatility,
    annualize: Statistics.annualize,
    inferPeriodsPerYear: Statistics.inferPeriodsPerYear,
    resolveIndex: Statistics.resolveIndex,
    resolveRange: Statistics.resolveRange,
    drawdown: Drawdown.compute,
    drawdownRange: Drawdown.range,
    worstDrawdown: Drawdown.worst,
    align: Align.align,
    baseline: Align.baseline,
    rebase: Align.rebase,
    relative: Align.relative,
  };

  /**
   * The time-frame intervals accepted by {@link ApexStock.aggregateOHLC}.
   * @type {string[]}
   */
  static INTERVALS = INTERVALS;

  /**
   * The version of the state schema produced by {@link ApexStock#getState}.
   * @type {number}
   */
  static STATE_VERSION = StateSerializer.VERSION;

  /**
   * Normalize a (possibly older) state object from {@link ApexStock#getState}
   * to the current schema version. Useful when loading a persisted state before
   * calling {@link ApexStock#setState}; `setState` also migrates internally.
   * @param {*} state
   * @returns {import("./types.js").ApexStockState}
   */
  static migrateState(state) {
    return StateSerializer.migrate(state);
  }

  /**
   * Register a custom indicator globally so every ApexStock instance created
   * afterwards can use it via `updateIndicator(key)`, show it in the indicators
   * dropdown, and capture/restore it through `getState`/`setState`. Register
   * once at app startup, before constructing charts. See
   * {@link IndicatorHandlers.register} for the definition shape (declarative
   * `{ type, calc, ... }` or an advanced `{ kind, build/apply/remove }`), plus an
   * optional `stream` twin for incremental `appendData()` updates.
   * @param {string} name - Indicator key (case-insensitive).
   * @param {import("./types.js").IndicatorDefinition} def
   * @returns {string} The normalized (lowercased) key.
   */
  static registerIndicator(name, def) {
    return IndicatorHandlers.register(name, def);
  }

  /**
   * Register (or override) a named theme preset globally, usable on any instance
   * via `theme: { preset: name }` or `setThemePreset(name)`. A preset builds on
   * a base `mode` ("light" | "dark") and overrides a small set of colors:
   * `{ mode, up, down, grid, axis, background, accent }` (missing keys are
   * backfilled from the base mode). Four optional keys are never backfilled,
   * so a preset without them looks as before: `drawdown` (the drawdown pane),
   * `line` (the price in the line, step line and area types), `crosshair` (the
   * price chart's crosshairs and the panes' vertical one) and `fontFamily`
   * (the charts and toolbar, as `chart.fontFamily`). Options the page passes
   * win over each.
   * @param {string} name
   * @param {import("./core/ThemePresets.js").ThemePreset} def
   * @returns {object|null} the stored preset def, or null on invalid input.
   */
  static registerTheme(name, def) {
    return ThemePresets.register(name, def);
  }

  /** @returns {string[]} all known theme preset names (built-in + registered). */
  static getThemePresets() {
    return ThemePresets.names();
  }

  /**
   * Register a custom drawing tool globally so `addDrawing({ type: name, ... })`
   * can create it on any ApexStock instance. The tool supplies a
   * `render(data, helpers)` that returns an SVG element from the drawing's
   * data-space record; the drawing layer then reprojects, drags, and serializes
   * it like a built-in shape. Register once at app startup. A serialized drawing
   * of a custom type re-renders after reload only if the tool is registered
   * again first.
   * @param {string} name - Drawing type (case-insensitive); may not shadow a built-in.
   * @param {import("./tools/drawing/DrawingToolRegistry.js").DrawingToolDefinition} def
   * @returns {boolean} true if registered.
   */
  static registerDrawingTool(name, def) {
    return _registerDrawingTool(name, def);
  }

  /**
   * Link independent ApexStock instances so pan/zoom mirrors across them and a
   * crosshair on one draws a guide at the same x on the others. Built on the
   * event bus and `setVisibleRange` (not ApexCharts' native `group`), so the
   * charts stay independent and can be unlinked.
   * @param {ApexStock[]} instances - Two or more rendered instances.
   * @param {import("./core/ChartSync.js").SyncOptions} [options]
   * @returns {ChartSync} a handle with `disconnect()`.
   */
  static sync(instances, options) {
    return new ChartSync(instances, options);
  }

  /**
   * Subscribe to an ApexStock event. Safe to call any time after construction,
   * including before {@link ApexStock#render}.
   *
   * Events:
   * - `crosshairMove` / `click` — pointer over the price chart ({@link import("./types.js").CrosshairEvent}).
   * - `rangeChange` fires when the visible x-range changes via zoom/pan/reset,
   *   once per gesture ({@link import("./types.js").RangeChangeEvent}).
   * - `rangeChanging` fires on every frame of an in-progress zoom/pan, with the
   *   same payload, for overlays that must track the gesture.
   * - `indicatorToggle` — an indicator was added or removed ({@link import("./types.js").IndicatorToggleEvent}).
   * - `chartTypeChange` fires once per change of the chart type, with
   *   `{ type, source }` (`"menu"`, `"api"` or `"state"`; see
   *   {@link import("./types.js").ChartTypeChangeEvent}).
   *
   * @param {import("./types.js").ApexStockEventName|string} name
   * @param {(payload: *) => void} handler
   * @returns {() => void} An unsubscribe function.
   */
  on(name, handler) {
    return this._emitter.on(name, handler);
  }

  /**
   * Unsubscribe from an event. With a handler, removes just that handler;
   * without one, removes all handlers for `name`.
   * @param {import("./types.js").ApexStockEventName|string} name
   * @param {(payload: *) => void} [handler]
   * @returns {void}
   */
  off(name, handler) {
    this._emitter.off(name, handler);
  }

  /**
   * Subscribe to an event for a single emission.
   * @param {import("./types.js").ApexStockEventName|string} name
   * @param {(payload: *) => void} handler
   * @returns {() => void} An unsubscribe function.
   */
  once(name, handler) {
    return this._emitter.once(name, handler);
  }

  /**
   * Emit a (typically custom) event to subscribers. Built-in events are emitted
   * internally; this is exposed so consumers can bridge their own events through
   * the same bus.
   * @param {string} name
   * @param {*} [payload]
   * @returns {void}
   */
  emit(name, payload) {
    this._emitter.emit(name, payload);
  }

  /**
   * Build a {@link import("./types.js").CrosshairEvent} from an ApexCharts
   * pointer event and emit it. Skips all work when nothing is subscribed, since
   * `mouseMove` fires frequently.
   * @param {"crosshairMove"|"click"} name
   * @param {MouseEvent} e - The native DOM event.
   * @param {{dataPointIndex?: number, seriesIndex?: number}} cfg - ApexCharts event config.
   * @returns {void}
   * @private
   */
  _emitPointerEvent(name, e, cfg) {
    if (this._emitter.listenerCount(name) === 0) return;

    const dataPointIndex =
      cfg && Number.isInteger(cfg.dataPointIndex) ? cfg.dataPointIndex : -1;
    const seriesIndex =
      cfg && Number.isInteger(cfg.seriesIndex) && cfg.seriesIndex >= 0
        ? cfg.seriesIndex
        : 0;

    let x = null;
    let ohlc = null;
    let volume = null;
    const point =
      dataPointIndex >= 0 && this.series ? this.series[dataPointIndex] : null;
    if (point) {
      x = point.x;
      if (Array.isArray(point.y) && point.y.length >= 4) {
        ohlc = {
          open: point.y[0],
          high: point.y[1],
          low: point.y[2],
          close: point.y[3],
        };
      }
      volume = point.v != null ? point.v : null;
    }

    this._emitter.emit(name, {
      dataPointIndex,
      seriesIndex,
      x,
      ohlc,
      volume,
      nativeEvent: e,
    });
  }

  /**
   * Capture the chart's current state as a portable, schema-versioned JSON
   * object: the theme (mode and preset), the active chart type, the active
   * indicators with their params, the drawings (measurements included, since a
   * measurement is a drawing), the event markers, the data-space annotations,
   * the trading price lines, the price-scale mode, the comparison setup, and the
   * visible x-range. The result is plain JSON (no functions), safe to
   * `JSON.stringify` and persist per user/workspace. Restore it with
   * {@link ApexStock#setState}.
   *
   * Two things belong to the consumer and are captured by reference rather than
   * by value: a price line's interactive callbacks (`onCross`/`onMove`/
   * `onRemove`), and a comparison instrument's price data. Both are re-supplied
   * after a restore, the second in response to `comparisonRestoreNeeded`.
   * @returns {import("./types.js").ApexStockState}
   */
  getState() {
    return StateSerializer.capture(this);
  }

  /**
   * Restore a state previously produced by {@link ApexStock#getState} (any
   * supported version, migrated internally), or a partial one. Reconciles
   * everything {@link ApexStock#getState} captures. Call after
   * {@link ApexStock#render}.
   *
   * A key the state leaves out leaves that part of the chart as it is, so a
   * state can carry only what it changes: `{ zoom }` moves the window and
   * keeps every drawing, marker and pane. A key that is present replaces that
   * part: an empty array clears drawings, event markers, annotations, price
   * lines or indicators, and a null `priceScale`, `comparison` or `panes`
   * resets it. A state from `getState()` has every key, so it restores
   * everything, as before. Pass a partial state through
   * {@link ApexStock.migrateState} first to clear what it leaves out.
   *
   * Indicators and panes the state does not change stay standing: only an
   * indicator that is added, removed, given new params or moved in the order
   * is built again, and a pane height ratio is set only when it differs.
   *
   * The zoom is applied at once, stopping a range animation that is still
   * running. Pass `{ animate: true }` to animate to it instead.
   *
   * A restored comparison keeps any instrument whose data is still loaded and
   * emits `comparisonRestoreNeeded` with the names whose data is not, so
   * subscribe before calling this if you need to re-supply it:
   *
   * ```js
   * chart.on("comparisonRestoreNeeded", ({ names }) => {
   *   names.forEach((name) => chart.addComparison({ name, data: myCache[name] }));
   * });
   * chart.setState(saved);
   * ```
   *
   * @overload
   * @param {Partial<import("./types.js").ApexStockState>} state
   * @param {import("./types.js").RangeAnimationOptions & {animate?: false}} [options]
   * @returns {this} The chart, for chaining.
   */
  /**
   * Restore a state (full or partial, as with the overload above) and animate
   * to its zoom, through the same animation as
   * {@link ApexStock#setVisibleRange} with `animate: true`: `duration`,
   * `easing`, reduced motion, and cancellation all work the same way. The
   * rest of the state is applied first, at once; the animation then moves the
   * finished chart.
   *
   * ```js
   * // A preset that only moves the window:
   * await chart.setState({ zoom: { minX, maxX } }, { animate: true });
   * ```
   *
   * @overload
   * @param {Partial<import("./types.js").ApexStockState>} state
   * @param {import("./types.js").RangeAnimationOptions & {animate: true}} options
   * @returns {Promise<import("./types.js").RangeAnimationResult>} Resolves when
   *   the zoom animation ends or is cancelled; at once, with
   *   `completed: true`, when the state has no zoom.
   */
  /**
   * Restore a state, and with `animate: true` animate to its zoom and return a
   * promise of the result. See the two overloads above.
   *
   * @overload
   * @param {Partial<import("./types.js").ApexStockState>} state
   * @param {import("./types.js").RangeAnimationOptions} [options]
   * @returns {this | Promise<import("./types.js").RangeAnimationResult>}
   */
  /**
   * Implementation of the overloads above.
   * @param {Partial<import("./types.js").ApexStockState>} state
   * @param {import("./types.js").RangeAnimationOptions} [options]
   * @returns {this | Promise<import("./types.js").RangeAnimationResult>}
   */
  setState(state, options) {
    const pending = StateSerializer.apply(this, state, options);
    if (options && options.animate) {
      return pending || Promise.resolve({ completed: true, cancelledBy: null });
    }
    return this;
  }

  /**
   * Reflect the current active indicators (`indicatorChartMap`) onto the
   * Indicators toolbar dropdown (selected classes, `aria-selected`, trigger
   * label) and `this.activeOscillator`. Used after a programmatic change (e.g.
   * {@link ApexStock#setState}) so the toolbar UI matches the actual state.
   * No-op before {@link ApexStock#render} builds the dropdown.
   * @returns {void}
   * @private
   */
  _syncIndicatorSelectionUI() {
    let activeOscillator = null;
    const container =
      this.primaryToolbar &&
      this.primaryToolbar.querySelector(".apexstock-custom-options");
    const options = container
      ? container.querySelectorAll(".apexstock-custom-option")
      : [];
    options.forEach((opt) => {
      const key = opt.dataset.value;
      const active = !!this.indicatorChartMap[key];
      opt.classList.toggle("selected", active);
      opt.setAttribute("aria-selected", active ? "true" : "false");
      if (active && opt.dataset.type === "oscillator") activeOscillator = key;
    });
    this.activeOscillator = activeOscillator;

    const trigger =
      this.primaryToolbar &&
      this.primaryToolbar.querySelector(".apexstock-custom-select-trigger");
    if (trigger && container) {
      const selected = container.querySelectorAll(
        ".apexstock-custom-option.selected"
      );
      trigger.innerText =
        selected.length > 0
          ? `Indicators: ${Array.from(selected)
              .map((o) => o.innerText)
              .join(", ")}`
          : "Select Indicators";
    }
  }

  /**
   * List every available indicator (built-in + custom) with its metadata and
   * this instance's live state. Useful for building a custom indicator picker.
   * @returns {import("./types.js").IndicatorInfo[]} In registry order.
   */
  listIndicators() {
    return IndicatorHandlers.list().map((meta) => this._decorateIndicator(meta));
  }

  /**
   * Metadata + live state for a single indicator, or null if unknown.
   * @param {string} key - Indicator key (case-insensitive).
   * @returns {import("./types.js").IndicatorInfo|null}
   */
  getIndicator(key) {
    const meta = IndicatorHandlers.describe(key);
    return meta ? this._decorateIndicator(meta) : null;
  }

  /**
   * Decorate registry metadata with this instance's live state (active flag,
   * current params, streaming support).
   * @param {{key: string}} meta - Registry metadata from IndicatorHandlers.
   * @returns {import("./types.js").IndicatorInfo}
   * @private
   */
  _decorateIndicator(meta) {
    return {
      ...meta,
      active: !!this.indicatorChartMap[meta.key],
      streamable: IndicatorStep.isStreamable(meta.key),
      params: this.oscillatorSettings
        ? { ...this.oscillatorSettings.getIndicatorParams(meta.key) }
        : {},
    };
  }

  /**
   * Drop a present-but-nullish top-level `theme` before handing options to
   * ApexCharts. ApexCharts v5 dereferences `config.theme.mode` unconditionally,
   * and an explicit `theme: undefined` (e.g. `theme: someUnsetVar`) overwrites
   * its default rather than being back-filled — so it would throw. Deleting the
   * key lets ApexCharts apply its own default; a valid `theme` object is left
   * untouched.
   * @param {object} options - A chart-options object, mutated in place.
   * @returns {void}
   */
  sanitizeTheme(options) {
    if (options && "theme" in options && options.theme == null) {
      delete options.theme;
    }
  }

  /**
   * Note the options the page passed (at construction, to `update()` or to
   * `updateChartOptions()`) that every chart type keeps: the line curve
   * (`stroke.curve`), the tooltip's `custom`, `x.formatter` and `y`, the
   * price axis formatter (`yaxis.labels.formatter`, the first axis when it is
   * an array), and `dataLabels` (which then stand on every type, where
   * otherwise the switch turns them off). A key the options do not carry
   * keeps what was noted before.
   * Read by {@link ChartSwitch.buildOptions}; ApexStock's own axis formatter
   * and the price-scale modes' are never noted, so they never count as the
   * page's.
   * @param {object} [options]
   * @returns {void}
   * @private
   */
  _notePageOptions(options) {
    if (!this._pageOptions) this._pageOptions = {};
    if (!options || typeof options !== "object") return;
    const page = this._pageOptions;
    const stroke = options.stroke;
    if (stroke && typeof stroke === "object" && "curve" in stroke) {
      page.curve = stroke.curve;
    }
    const tt = options.tooltip;
    if (tt && typeof tt === "object") {
      if ("custom" in tt) page.tooltipCustom = tt.custom;
      if (tt.x && typeof tt.x === "object" && "formatter" in tt.x) {
        page.tooltipX = tt.x.formatter;
      }
      if ("y" in tt) page.tooltipY = tt.y;
    }
    const y = Array.isArray(options.yaxis) ? options.yaxis[0] : options.yaxis;
    const labels = y && y.labels;
    if (labels && typeof labels === "object" && "formatter" in labels) {
      page.yFormatter = labels.formatter;
    }
    if (options.dataLabels !== undefined) page.dataLabels = options.dataLabels;
  }

  handleWatermark() {
    const container = this.chartEl;

    if (!container) {
      return;
    }

    // Plan, never bare validity: a Pro or a free Community key is valid but
    // does not include ApexStock. The same `requires` goes to `Watermark`, so
    // the re-check after signature verification agrees with this render.
    const options = { requires: STOCK_REQUIRED_PLAN };
    if (planAtLeast(STOCK_REQUIRED_PLAN)) {
      Watermark.remove(container, options);
    } else {
      Watermark.add(container, options);
    }
  }

  /**
   * Initialize the xaxis range from the series data
   * @param {boolean} useCurrentZoom - Whether to use current zoom state if available
   */
  initializeXAxisRange(useCurrentZoom = false) {
    // If useCurrentZoom is true and there's a valid zoom state, preserve it
    if (useCurrentZoom) {
      const zoomState = this.getCurrentZoomState();
      if (zoomState && this.xaxisRange) {
        // Keep existing zoom state
        return;
      }
    }

    if (!this.series || this.series.length === 0) {
      this.xaxisRange = {
        min: 0,
        max: 0,
      };
      return;
    }

    // Extract timestamps from the series
    const timestamps = this.series.map((point) => {
      // Handle different timestamp formats
      if (typeof point.x === "number") {
        return point.x;
      } else if (point.x instanceof Date) {
        return point.x.getTime();
      } else {
        // Try to parse as date string
        return new Date(point.x).getTime();
      }
    });

    this.xaxisRange = {
      min: Math.min(...timestamps),
      max: Math.max(...timestamps),
    };
  }

  /**
   * Handle before reset zoom event from the chart
   */
  handleBeforeResetZoom(ctx, e) {
    // A reset by the user stops an animated range change where it is.
    if (this._rangeAnimator && !this._rangeAnimator.applying) {
      this._rangeAnimator.cancel("interaction");
    }
    // Reset to the original range from the data
    setTimeout(() => {
      this.initializeXAxisRange();

      // Update the custom x-axis if it exists
      if (this.xaxis) {
        this.xaxis.render();
      }

      this._emitRangeChange("reset");
    }, 0);
  }

  /**
   * Resolve a zoom/scroll-event x bound to a timestamp for the custom x-axis.
   *
   * ApexCharts reports `e.xaxis.min/max` in the axis's own value space, and the
   * declared `xaxis.type` is not a reliable discriminator (a category-style
   * candlestick axis can still report `type: "numeric"`). What IS reliable is
   * magnitude: on a category/index axis the bound is a small 1-based data index
   * (≤ the number of points), whereas on a numeric/datetime axis — what
   * numeric-timestamp `x` data produces — it is the x value itself, an epoch-ms
   * timestamp that dwarfs any index. So:
   *   - index-sized bound  -> look up `data[round(val - 1)].x`
   *   - timestamp-sized    -> the bound already IS the timestamp
   * The old code always did the index lookup, which on a numeric axis read past
   * the end of the array, yielded `NaN`, and froze the labels on scroll/zoom.
   *
   * @param {object} ctx - The ApexCharts context.
   * @param {number} val - `e.xaxis.min` or `e.xaxis.max`.
   * @param {number} fallback - Value to keep if resolution fails.
   * @returns {number} Timestamp in ms.
   */
  resolveXToTimestamp(ctx, val, fallback) {
    if (typeof val !== "number" || Number.isNaN(val)) return fallback;
    const data = ctx.w.config.series[0] && ctx.w.config.series[0].data;
    const isIndex = Array.isArray(data) && val <= data.length + 1;
    if (isIndex) {
      const point = data[Math.round(val - 1)];
      const ts = point ? new Date(point.x).getTime() : NaN;
      return Number.isNaN(ts) ? fallback : ts;
    }
    // numeric / datetime: the bound is already the x value (timestamp).
    const ts = new Date(val).getTime();
    return Number.isNaN(ts) ? fallback : ts;
  }

  /**
   * Handle zoom events from the chart
   * @param {Object} e - The zoom event data
   */
  handleZoom(ctx, e) {
    // The panes following a window applyZoomToAllCharts already reported.
    if (this._panesFollowing) return;
    if (e && e.xaxis) {
      // A frame of an animated range change reports like a gesture frame:
      // `rangeChanging` now, one `rangeChange` when the animation ends. Any
      // other zoom stops a running animation where it is.
      const animating = this._isAnimatingRange();
      if (!animating) this._watchRangeAnimation();

      this.xaxisRange.min = this.resolveXToTimestamp(
        ctx,
        e.xaxis.min,
        this.xaxisRange.min
      );
      this.xaxisRange.max = this.resolveXToTimestamp(
        ctx,
        e.xaxis.max,
        this.xaxisRange.max
      );

      // Usually a no-op: the live tracker has already drawn this window frame
      // by frame during the gesture. It does the work for the gestures that
      // produce no live frames at all (a toolbar or programmatic zoom, a reset).
      const moved = this._syncRangeChrome();

      // An animation frame, or a window put back after a redraw reset it
      // (see _restoreWindow), which was reported when it was first reached.
      if (animating || this._quietRange) {
        if (moved) {
          this._emitRangeChanging(this.xaxisRange.min, this.xaxisRange.max);
        }
        return;
      }
      this._emitRangeChange("zoom");
    }
  }

  /**
   * Put a window back after a redraw reset it (a chart-type switch, a theme
   * change). The chart showed it, and reported it, before the redraw, so
   * putting it back redraws the chrome (and fires `rangeChanging` if the
   * redraw had moved it) without a second `rangeChange`.
   * @param {{minX: number, maxX: number}} zoomState
   * @returns {void}
   * @private
   */
  _restoreWindow(zoomState) {
    const quiet = this._quietRange;
    this._quietRange = true;
    try {
      this.applyZoomToAllCharts(zoomState);
    } finally {
      this._quietRange = quiet;
    }
  }

  /**
   * Whether the chart events being handled come from a frame of an animated
   * range change (see {@link ApexStock#setVisibleRange}).
   * @returns {boolean}
   * @private
   */
  _isAnimatingRange() {
    return !!(this._rangeAnimator && this._rangeAnimator.applying);
  }

  /**
   * Stop a running range animation if something other than it moved the
   * window: a user zoom, pan, or reset, or another update. Cheap when nothing
   * is animating.
   * @returns {void}
   * @private
   */
  _watchRangeAnimation() {
    if (this._rangeAnimator) this._rangeAnimator.check();
  }

  /**
   * Stop a running range animation where it is. Its promise resolves with
   * `completed: false` and this reason.
   * @param {"replaced"|"interaction"|"destroyed"} reason
   * @returns {void}
   * @private
   */
  _stopRangeAnimation(reason) {
    if (this._rangeAnimator) this._rangeAnimator.cancel(reason);
  }

  /**
   * The main chart's x-window as it is drawn, in the axis's own value space
   * (what `zoomX` takes and `getCurrentZoomState` reports), or null before
   * render.
   * @returns {{minX: number, maxX: number}|null}
   * @private
   */
  _readZoomWindow() {
    const g = this.chart && this.chart.w && this.chart.w.globals;
    if (!g || !Number.isFinite(g.minX) || !Number.isFinite(g.maxX)) {
      return null;
    }
    if (g.minX >= g.maxX) return null;
    return { minX: g.minX, maxX: g.maxX };
  }

  /**
   * Handle scroll events from the chart
   * @param {Object} e - The scroll event data
   */
  handleScroll(ctx, e) {
    if (e && e.xaxis) {
      // A pan stops a running range animation where it is.
      this._watchRangeAnimation();
      this.xaxisRange.min = this.resolveXToTimestamp(
        ctx,
        e.xaxis.min,
        this.xaxisRange.min
      );
      this.xaxisRange.max = this.resolveXToTimestamp(
        ctx,
        e.xaxis.max,
        this.xaxisRange.max
      );

      // Usually a no-op: the live tracker has already drawn this window frame
      // by frame during the gesture. It does the work for the gestures that
      // produce no live frames at all (a toolbar or programmatic zoom, a reset).
      this._syncRangeChrome();

      this._emitRangeChange("pan");
    }
  }

  /**
   * Draw the chrome for the current `xaxisRange`, unless it is already drawn.
   * The single entry point for both the per-frame tracker and the settled
   * zoom/scroll handlers, so a gesture redraws once per frame and not once more
   * when it ends.
   * @returns {boolean} Whether the window had moved (and so a redraw happened).
   * @private
   */
  _syncRangeChrome() {
    const min = this.xaxisRange && this.xaxisRange.min;
    const max = this.xaxisRange && this.xaxisRange.max;
    const last = this._liveWindow;
    if (last && last.min === min && last.max === max) return false;
    this._liveWindow = { min, max };
    this._refreshRangeChrome();
    return true;
  }

  /**
   * Re-project everything ApexStock draws *around* the plot onto the current
   * `xaxisRange`: the custom x-axis, the fibonacci pane, and the draggable
   * price-line handles. Cheap (sub-millisecond) and idempotent, so it is safe
   * to call once per animation frame during a gesture.
   * @returns {void}
   * @private
   */
  _refreshRangeChrome() {
    if (this.xaxis) this.xaxis.render();

    const fib = this.indicatorChartMap["fibonacci retracements"];
    if (fib && typeof fib.update === "function") fib.update();

    // Pane labels that describe what is in view (the drawdown pane's "max",
    // by default). Each redraws only when its label actually changes.
    IndicatorHandlers.decoratePanesForRange(this);

    // Reposition draggable price-line handles for the new visible range.
    if (this.tradingInteractions) this.tradingInteractions.sync();
  }

  /**
   * Track the visible x-window *per animation frame*, not just when a gesture
   * settles.
   *
   * ApexCharts' `zoomed` callback is deliberately once-per-gesture: a wheel or
   * pinch zoom re-renders the plot every frame but defers `zoomed` until 150ms
   * after the last wheel event. Hanging the chrome off `zoomed` alone therefore
   * froze the x-axis, the event markers and any linked chart for the whole
   * gesture, then snapped them into place afterwards: the candles moved and
   * everything around them lagged behind. (Drag-panning never showed this,
   * because ApexCharts' pan path *does* fire `scrolled` per move.)
   *
   * `updated` does fire per frame, so it is the live signal. It also fires for
   * every other kind of update (new series, a theme rebuild, an append), hence
   * the window comparison: anything that did not move the x-window returns
   * immediately.
   *
   * The settled `rangeChange` event keeps its once-per-gesture semantics for
   * consumers; the per-frame signal is `rangeChanging`.
   *
   * @param {object} chart - An ApexCharts instance to listen on (the main chart
   *   or an oscillator pane; the window is always read from the main chart, so
   *   whichever pane the gesture happened over, the work happens once).
   * @returns {void}
   * @private
   */
  _trackLiveRangeOn(chart) {
    if (!chart || typeof chart.addEventListener !== "function") return;
    try {
      chart.addEventListener("updated", () => this._trackLiveRange());
    } catch (err) {
      // A build without the event API: the settled path still works.
      Utils.warn("Could not attach live range tracking:", err);
    }
  }

  /**
   * Read the main chart's current x-window and, if it moved, re-draw the chrome
   * and emit `rangeChanging`. See {@link ApexStock#_trackLiveRangeOn}.
   * @returns {void}
   * @private
   */
  _trackLiveRange() {
    if (this._destroyed || !this.chart || !this.chart.w) return;
    if (!this.xaxisRange) return;
    // A wheel or pinch frame (the only per-frame signal they give) stops a
    // running range animation; the animation's own frames do not.
    this._watchRangeAnimation();

    const g = this.chart.w.globals;
    const min = this.resolveXToTimestamp(this.chart, g.minX, NaN);
    const max = this.resolveXToTimestamp(this.chart, g.maxX, NaN);
    if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max) return;

    this.xaxisRange.min = min;
    this.xaxisRange.max = max;
    if (!this._syncRangeChrome()) return;
    this._emitRangeChanging(min, max);
  }

  /**
   * Emit the per-frame `rangeChanging` event. Gated on there being a subscriber,
   * since this runs once per animation frame during a gesture.
   * @param {number} min
   * @param {number} max
   * @returns {void}
   * @private
   */
  _emitRangeChanging(min, max) {
    if (!this._emitter || this._emitter.listenerCount("rangeChanging") === 0) {
      return;
    }
    this._emitter.emit("rangeChanging", { min, max, source: "live" });
  }

  /**
   * Emit the `rangeChange` event from the current `xaxisRange`. No-op when the
   * range is not yet initialized or nothing is subscribed.
   * @param {"zoom"|"pan"|"reset"} source - What triggered the change.
   * @returns {void}
   * @private
   */
  _emitRangeChange(source) {
    if (!this._emitter || this._emitter.listenerCount("rangeChange") === 0) {
      return;
    }
    if (!this.xaxisRange) return;
    this._emitter.emit("rangeChange", {
      min: this.xaxisRange.min,
      max: this.xaxisRange.max,
      source,
    });
  }

  /**
   * Render the main chart and initialize all sub-components (chart-type switch,
   * drawing tools, export, custom x-axis, zoom controls). Call once after
   * construction.
   * @returns {void}
   */
  render() {
    this._injectStyles();

    // Apply theme to chart container and toolbars
    this.themeManager.applyThemeStyles(this.chartEl, this.primaryToolbar);

    const drawn = this.chart.render();
    this._rendered = true;
    // Seed the live-window cache from the initial view, so the first `updated`
    // (the render itself) is not mistaken for a gesture.
    this._liveWindow = this.xaxisRange
      ? { min: this.xaxisRange.min, max: this.xaxisRange.max }
      : null;
    this._trackLiveRangeOn(this.chart);
    this.addCustomIndicatorDropdowns();

    // Initialize the ChartSwitch component
    this.chartSwitch = new ChartSwitch(this);

    // Initialize DrawingTools (stored so destroy() can tear it down; it owns
    // the overlay/event/interaction sub-managers that add global listeners).
    this.drawingTools = new DrawingTools(this);

    // Initialize Export (also exposes the toolbar download button).
    this.exporter = new Export(this, {
      filename: "my-stock-chart.png",
    });

    // Initialize the custom XAxis
    this.xaxis = new XAxis(this);

    // Initialize zoom controls
    this.zoomControls = new ZoomControls(this);

    // Initial update to ensure consistent heights
    this.updateAllChartHeights();

    this.handleWatermark();

    // Drag-to-reprice layer for draggable price lines (needs the rendered chart).
    this.tradingInteractions = new TradingOverlayInteractions(this);

    // Draw any price lines added before render() (and sync the drag handles).
    this.tradingOverlays.reapply();
    // Draw any annotations added before render().
    this.annotations.reapply();
    // Draw any comparison instruments added before render().
    this.comparison.reapply();
    // Apply the configured price-scale mode (after comparison so it patches the
    // correct primary axis).
    this.priceScale.reapply();
    // Flush any drawings added before the drawing layer existed.
    this.drawings.reapply();
    // Draw any event markers added before render().
    this.eventMarkers.reapply();
    // Show the data legend if enabled via options.legend.
    this.legend.reapply();
    // Re-resolve measurements against the (re-)rendered chart, and repaint the
    // analysis panel. After drawings.reapply(), which flushes buffered ones.
    this.measurement.reapply();
    this.analysisPanel.reapply();
    // Apply toolbar customization now that every built-in control exists.
    this.toolbar.reapply();

    // A window asked for before render() (setVisibleRange, setState) is the
    // one the chart shows once ApexCharts has drawn it, unless a newer one is
    // asked for in the meantime.
    const pending = this._pendingRange;
    this._pendingRange = null;
    if (pending) {
      const seq = this._zoomRequest ? this._zoomRequest.seq : 0;
      Promise.resolve(drawn).then(
        () => {
          const latest = this._zoomRequest;
          if (this._destroyed || (latest ? latest.seq : 0) !== seq) return;
          this.applyZoomToAllCharts(pending);
        },
        () => {}
      );
    }
  }

  /**
   * Inject the shared `<style id="apexstock-css">` into the chart's root — the
   * host document's `<head>`, or the enclosing `ShadowRoot`. Deduped by id so
   * it is added once per scope no matter how many charts mount, and reference-
   * counted (see {@link ApexStock._styleRefs}) so {@link ApexStock#destroy} can
   * remove it once the last chart in that scope is gone. Idempotent per
   * instance.
   * @returns {void}
   */
  _injectStyles() {
    if (this._styleScope) return; // already counted for this instance

    let rootNode = this.chartEl.getRootNode && this.chartEl.getRootNode();
    let inShadowRoot = Utils.is("ShadowRoot", rootNode);
    let doc = this.chartEl.ownerDocument;

    // The node we both look the style up on and key the refcount by.
    let scope = inShadowRoot ? rootNode : doc;

    let css = scope.getElementById("apexstock-css");
    if (!css) {
      css = document.createElement("style");
      css.id = "apexstock-css";
      css.textContent = apexStockCSS;

      if (inShadowRoot) {
        // We are in Shadow DOM, add to shadow root
        rootNode.prepend(css);
      } else {
        // Add to <head> of element's document
        doc.head.appendChild(css);
      }
    }

    ApexStock._styleRefs.set(scope, (ApexStock._styleRefs.get(scope) || 0) + 1);
    this._styleScope = scope;
  }

  /**
   * Release this instance's reference to the shared stylesheet and, when no
   * instances remain in the same scope, remove the injected `<style>` so it
   * does not linger in `<head>` after the chart is torn down (e.g. SPA
   * navigation). Idempotent — safe to call more than once.
   * @returns {void}
   */
  _removeStyles() {
    let scope = this._styleScope;
    if (!scope) return;
    this._styleScope = null;

    let count = (ApexStock._styleRefs.get(scope) || 1) - 1;
    if (count > 0) {
      ApexStock._styleRefs.set(scope, count);
      return;
    }

    ApexStock._styleRefs.delete(scope);
    let css = scope.getElementById && scope.getElementById("apexstock-css");
    if (css && css.parentNode) {
      css.parentNode.removeChild(css);
    }
  }

  /**
   * Apply new options/data to the chart, preserving active indicators, zoom
   * state, theme, and chart type across the update.
   * @param {Partial<import("./types.js").StockChartOptions>} newOptions
   * @returns {void}
   */
  update(newOptions) {
    // Before the axes are copied in below, which would read ApexStock's own
    // axis formatter as the page's.
    this._notePageOptions(newOptions);

    // A `chartType` that differs from the one the page passed last switches
    // the type on screen once the update is applied (below), as the menu does.
    // The same value again is not a request: it leaves a menu switch alone.
    // An unknown one is ignored, with one warning per value: a framework
    // wrapper sends it again on every render, and it must not switch the
    // chart to candlestick (what an unknown type means at construction).
    let pageType = null;
    const asked = newOptions.chartType;
    if (asked !== undefined) {
      const known =
        asked == null ||
        asked === "" ||
        ChartSwitch.TYPES.includes(String(asked).toLowerCase());
      if (known) {
        const type = ChartSwitch.resolveType(asked);
        if (type !== this._pageChartType) {
          this._pageChartType = type;
          pageType = type;
        }
      } else {
        if (!this._unknownChartTypes) this._unknownChartTypes = new Set();
        const key = String(asked);
        if (!this._unknownChartTypes.has(key)) {
          this._unknownChartTypes.add(key);
          Utils.warn(
            `update: unknown chartType "${key}"; the chart type is left as it is. Use one of: ${ChartSwitch.TYPES.join(", ")}.`
          );
        }
      }
    }

    // A price series name passed here is the one every chart type draws the
    // price under from now on, as one passed at construction is.
    const passedSeries = newOptions.series && newOptions.series[0];
    if (passedSeries && passedSeries.name != null) {
      const priceName = passedSeries.name;
      this._priceSeriesName = priceName;
      if (this.chartSwitch) this.chartSwitch.priceSeriesName = priceName;
      const base = this.mainChartOptions && this.mainChartOptions.series;
      if (Array.isArray(base) && base[0]) {
        base[0] = { ...base[0], name: priceName };
      }
    }

    // Candle colors passed here hold until an update without them puts the
    // theme colors back (below), so they are dropped first and recorded once
    // the theme for this call is known.
    this.themeManager.explicitUpDown = null;

    // Read the design system again, so a stylesheet swap or an add-on loaded
    // after construction applies, and a mode nobody chose follows its variant.
    const tm = this.themeManager;
    const hadDesignSystem = !!tm.designSystem;
    const paneFont = this._paneFont();
    tm.readDesignSystem(this.chartEl, newOptions.theme);
    tm.notePageChartColors(newOptions);
    tm.notePageFont(newOptions);
    const pageMode = newOptions.theme && newOptions.theme.mode;
    const variantMode = pageMode ? null : tm.variantMode();
    const wantMode = pageMode || variantMode;

    // Store current state
    const activeIndicators = Object.keys(this.indicatorChartMap);
    const activeOscillator = this.activeOscillator;
    let currentZoomState = this.getCurrentZoomState();
    let themeConfig = this.themeManager.getChartConfig();

    // Collapse comparison to a single axis before the series-replacing
    // updateOptions below; it is rebuilt from source after the refresh.
    const cmpActive = this.comparison && this.comparison.isActive();
    if (cmpActive) this.comparison.suspend();

    // Indicators derive from the series data and theme colors; track whether
    // either actually changed so we can skip the (expensive) indicator rebuild
    // on option-only updates.
    let themeChanged = false;
    let seriesChanged = false;

    // Handle theme if it's being updated
    if (wantMode && wantMode !== this.theme) {
      themeChanged = true;
      if (this.chartSwitch) {
        this.chartSwitch.updateTheme(wantMode);
      }

      // Update theme manager
      this.themeManager.setTheme(wantMode);
      this.theme = this.themeManager.getTheme();
      this.isDarkTheme = this.theme === "dark";
      this.colors = this.themeManager.getColors();

      themeConfig = this.themeManager.getChartConfig();

      // Apply theme to all UI elements. This also mirrors the theme class onto
      // the wrapper, so there is nothing to do for it here.
      this.themeManager.applyThemeStyles(this.chartEl, this.primaryToolbar);
    } else if (hadDesignSystem || tm.designSystem) {
      // The same mode, but the design system came, went or changed its colors.
      this.themeManager.applyThemeStyles(this.chartEl, this.primaryToolbar);
    } else if (newOptions.chart && newOptions.chart.fontFamily) {
      // A font of the page's own reaches the toolbar too, over a preset's.
      tm.applyFontFamily([this.chartEl, this.primaryToolbar]);
    }
    if (pageMode) tm.modeSource = "page";
    else if (variantMode)
      tm.modeSource = wantMode === "dark" ? "variant" : "default";

    // Update internal series data if new series is provided
    if (
      newOptions.series &&
      newOptions.series[0] &&
      newOptions.series[0].data
    ) {
      seriesChanged = true;
      // Normalize the replacement series too (same contract as the constructor)
      // and write it back so the chart update receives the cleaned points.
      newOptions.series[0].data = Utils.normalizeOHLC(
        newOptions.series[0].data
      );
      this.series = newOptions.series[0].data;

      // The series identity changed: drop all streaming state. refreshIndicators
      // below re-seeds each active indicator from the new data.
      this.resetIndicatorState();

      // Update volumes data if available in the new series
      this.volumesData = this.series
        .map((point) => (point.v ? { x: point.x, y: point.v } : null))
        .filter((x) => x !== null);

      // The primary is one of the aligned comparison instruments; a new series
      // means a new shared grid.
      if (this.comparison) this.comparison.invalidate();
    }

    // Force update yaxis label colors based on theme. The live axes go into a
    // copy: written into the caller's object, a later update() with the same
    // object would note today's colors as the page's own and pin them.
    if (!newOptions.yaxis) {
      newOptions = { ...newOptions };
      newOptions.yaxis = this.chart.w.config.yaxis.map((axis) => ({
        ...axis,
        labels: {
          ...axis.labels,
          style: {
            ...axis.labels?.style,
            colors: themeConfig.yaxis.labels.style.colors,
          },
        },
      }));
    }

    // Colors the page passes win over the theme's for every surface that
    // matches the candles (legend, analysis panel), not only the candles.
    const passedUpDown =
      newOptions.plotOptions &&
      newOptions.plotOptions.candlestick &&
      newOptions.plotOptions.candlestick.colors;
    if (passedUpDown) {
      const base = this.themeManager.getThemeUpDown();
      this.themeManager.explicitUpDown = {
        up: passedUpDown.upward || base.up,
        down: passedUpDown.downward || base.down,
      };
    }

    // Merge options with theme configuration
    const updatedOptions = Utils.extend(
      this.themeManager.getChartConfig(),
      newOptions
    );

    // `eventMarkers` configures ApexStock's markers (applied by the
    // eventMarkers.reapply() below), not the ApexCharts chart.
    if (newOptions.eventMarkers) {
      this.eventMarkers.setOptions(newOptions.eventMarkers);
    }
    delete updatedOptions.eventMarkers;
    // `chartType` is ApexStock's (applied below), not an ApexCharts option.
    delete updatedOptions.chartType;

    // Update candlestick colors for dark/light themes if not specified in newOptions
    if (!passedUpDown) {
      if (!updatedOptions.plotOptions) updatedOptions.plotOptions = {};
      if (!updatedOptions.plotOptions.candlestick)
        updatedOptions.plotOptions.candlestick = {};

      // Preset up/down when a preset is active, else the mode defaults.
      const { up, down } = this.themeManager.getUpDown();
      updatedOptions.plotOptions.candlestick.colors = {
        upward: up,
        downward: down,
      };
    }

    // The y crosshair, as the theme, design system or a color passed now or
    // before resolves it. The axes above carry the one the chart was last
    // given, so it is written over them on every update. mainChartOptions
    // takes it too: a comparison rebuilds the price axis from there.
    this.themeManager.syncCrosshairToTheme(updatedOptions);
    this.themeManager.syncCrosshairToTheme(this.mainChartOptions);

    // A mode change carries the plot background and tooltip theme with it,
    // as updateTheme() does (see ThemeManager.syncChartModeToTheme), and the
    // page's own mode-dependent keys, unless this call names them.
    let keep;
    if (themeChanged) {
      const page = this._pageThemeKeys || {};
      keep = {
        tooltipTheme:
          (newOptions.tooltip && newOptions.tooltip.theme) || page.tooltipTheme,
        foreColor:
          (newOptions.chart && newOptions.chart.foreColor) || page.foreColor,
        palette: (newOptions.theme && newOptions.theme.palette) || page.palette,
      };
      this.themeManager.syncChartModeToTheme(updatedOptions, {
        tooltipTheme: !!keep.tooltipTheme,
        chartBackground: !!(
          newOptions.chart && newOptions.chart.background != null
        ),
        tokenSurface: this._hasTokenSurface(),
      });
      if (keep.tooltipTheme) updatedOptions.tooltip.theme = keep.tooltipTheme;
      if (keep.foreColor) updatedOptions.chart.foreColor = keep.foreColor;
      if (keep.palette) updatedOptions.theme.palette = keep.palette;
    }

    // Update the chart with new options
    this.sanitizeTheme(updatedOptions);
    const updated = this._updateMainChart(
      updatedOptions,
      true,
      true,
      true,
      keep
    );
    if (themeChanged) this._syncCoreTooltipTheme(updated);

    // Reinitialize xaxis range with new data
    this.initializeXAxisRange();

    // Rebuild active indicators only when their inputs (series data or theme
    // colors) changed. Option-only updates leave them untouched, since the
    // updateOptions call above does not replace the chart series.
    //   - series-only change -> update indicator DATA in place (no pane teardown),
    //   - theme change (with or without series) -> full rebuild so the pane chrome
    //     (stroke/grid/colors) is restyled too.
    if (seriesChanged && !themeChanged) {
      this.refreshIndicatorsInPlace(activeIndicators);
    } else if (seriesChanged || themeChanged) {
      this.refreshIndicators(activeIndicators);
    }
    // A pane that was not rebuilt takes a new `chart.fontFamily` here.
    if (!themeChanged) this._syncPaneFont(paneFont);

    // Re-apply trading price lines: updateOptions can drop or stale dynamically
    // added annotations, and a theme change must recolor them.
    this.tradingOverlays.reapply();
    this.annotations.reapply();
    if (cmpActive) this.comparison.reapply();
    // Re-assert the price-scale mode for the rebuilt axis.
    this.priceScale.reapply();
    // Reposition event markers for the new axis geometry.
    this.eventMarkers.reapply();
    // Re-establish the data legend for the new geometry/theme.
    this.legend.reapply();
    // The series may have been replaced, so drop the resolved-measurement cache
    // and repaint the panel from the new data.
    this.measurement.reapply();
    this.analysisPanel.reapply();

    // Restore active oscillator state
    this.activeOscillator = activeOscillator;

    // Apply zoom if there was an active zoom state and preserve it if possible
    if (
      currentZoomState &&
      currentZoomState.minX !== undefined &&
      currentZoomState.maxX !== undefined
    ) {
      // Check if the new data range is compatible with the previous zoom
      const dataLength = this.series.length;
      if (currentZoomState.maxX < dataLength) {
        this.applyZoomToAllCharts(currentZoomState);
      } else {
        // If previous zoom is out of bounds for new data, adjust to fit
        const adjustedZoom = {
          minX: Math.min(currentZoomState.minX, dataLength - 1),
          maxX: Math.min(currentZoomState.maxX, dataLength - 1),
        };
        this.applyZoomToAllCharts(adjustedZoom);
      }
    }

    // Update XAxis with new theme if applicable
    if (this.xaxis) {
      if (newOptions.theme && newOptions.theme.mode) {
        // Store reference to the old xaxis instance
        const oldXAxis = this.xaxis;

        // Create a new XAxis instance with updated theme context
        this.xaxis = new XAxis(this);

        // Clean up old instance if possible
        if (oldXAxis && typeof oldXAxis.destroy === "function") {
          oldXAxis.destroy();
        }
      }

      // Render the XAxis (either existing or newly created)
      this.xaxis.render();
    }

    // Update heights to ensure consistent layout
    this.updateAllChartHeights();

    // Redraw the type on screen over the candlestick update above, or switch
    // to a `chartType` this call asked for.
    // A `chartType` that changes the type is reported as from the api.
    const cs = this.chartSwitch;
    if (cs) {
      const from = cs.currentType;
      const type = pageType || from;
      if (type !== "candlestick" || from !== "candlestick") {
        cs._redraw(type);
        if (cs.currentType === type) cs._emitChange(from, type, "api");
      }
    } else if (pageType) {
      // Before render() there is no switch yet: the type is the one the first
      // render draws, as for a setState() then. Reported as from the api.
      this._setFirstChartType(pageType, "api");
    }

    this.handleWatermark();
  }

  /**
   * Tear down sub-components and their listeners.
   * @returns {void}
   */
  /**
   * Tear down the chart and release every resource it holds: the underlying
   * ApexCharts instances (main + oscillator panes), all managers (which remove
   * their window/document listeners and observers), the shared stylesheet
   * reference, this instance's own document listeners, and all event
   * subscriptions. The toolbar beside the chart element and the theme classes
   * on it and its wrapper are taken off too, so a chart mounted again on the
   * same element starts clean. Idempotent and safe to call before
   * {@link render} or twice (e.g. React StrictMode double-invoke). Guarantees
   * no listener/DOM leak on SPA unmount.
   * @returns {void}
   */
  destroy() {
    if (this._destroyed) return;
    // Before anything is torn down, so no animation frame draws into a chart
    // that is going away.
    this._stopRangeAnimation("destroyed");
    this._destroyed = true;

    const safe = (fn) => {
      try {
        fn();
      } catch (err) {
        Utils.error("Error during destroy():", err);
      }
    };

    // Managers first (they read chart DOM), then the ApexCharts instances.
    if (this.tradingInteractions) safe(() => this.tradingInteractions.destroy());
    if (this.tradingOverlays) safe(() => this.tradingOverlays.destroy());
    if (this.annotations) safe(() => this.annotations.destroy());
    if (this.comparison) safe(() => this.comparison.destroy());
    if (this.priceScale) safe(() => this.priceScale.destroy());
    if (this.toolbar) safe(() => this.toolbar.destroy());
    if (this.drawings) safe(() => this.drawings.destroy());
    if (this.eventMarkers) safe(() => this.eventMarkers.destroy());
    if (this.legend) safe(() => this.legend.destroy());
    if (this.measurement) safe(() => this.measurement.destroy());
    if (this.analysisPanel) safe(() => this.analysisPanel.destroy());
    if (this.drawingTools && typeof this.drawingTools.destroy === "function") {
      safe(() => this.drawingTools.destroy());
    }
    if (this.chartSwitch && typeof this.chartSwitch.destroy === "function") {
      safe(() => this.chartSwitch.destroy());
    }
    if (this.xaxis && typeof this.xaxis.destroy === "function") {
      safe(() => this.xaxis.destroy());
    }
    if (this.zoomControls && typeof this.zoomControls.destroy === "function") {
      safe(() => this.zoomControls.destroy());
    }
    if (
      this.oscillatorSettings &&
      typeof this.oscillatorSettings.destroy === "function"
    ) {
      safe(() => this.oscillatorSettings.destroy());
    }

    // Destroy the oscillator-pane ApexCharts instances, then the main chart.
    // ApexCharts.destroy() removes its own listeners, ResizeObserver, and DOM.
    Object.values(this.indicatorChartMap || {}).forEach((c) => {
      if (c && typeof c.destroy === "function") safe(() => c.destroy());
    });
    this.indicatorChartMap = {};
    this._liveWindow = null;
    if (this.chart && typeof this.chart.destroy === "function") {
      safe(() => this.chart.destroy());
    }

    // Remove this instance's own document-level click handlers.
    if (this._documentClickHandlers) {
      this._documentClickHandlers.forEach((h) =>
        safe(() => document.removeEventListener("click", h))
      );
      this._documentClickHandlers = [];
    }

    // Drop our reference to the shared stylesheet; removes it from the DOM
    // once the last instance in this scope is gone.
    safe(() => this._removeStyles());

    // Drop all event subscriptions so handlers cannot fire post-teardown and
    // consumer closures are not retained.
    if (this._emitter) safe(() => this._emitter.clear());

    // Detach any remaining chrome and release references for GC.
    if (this.chartEl) safe(() => (this.chartEl.innerHTML = ""));
    // The toolbar sits beside the chart element, in the page's own element,
    // and the theme classes went on both: a chart mounted again on the same
    // element (React StrictMode, a Vue v-if) stacked a second toolbar under
    // the dead one, whose menus no longer reached any chart.
    safe(() => this._detachChrome());
    this.chart = null;
    this.drawingTools = null;
  }

  /**
   * Take what the chart put outside its own element off the page: the
   * toolbar, and the theme class mirrored onto the wrapper (kept while another
   * chart's toolbar still sits in the same wrapper, since it styles that
   * chart too). Also drops the chart's own classes from the element.
   * @returns {void}
   * @private
   */
  _detachChrome() {
    const bar = this.primaryToolbar;
    if (bar && bar.parentNode) bar.parentNode.removeChild(bar);
    const themes = ["apexstock-theme-light", "apexstock-theme-dark"];
    const el = this.chartEl;
    if (el && el.classList) el.classList.remove("apexstock-chart", ...themes);
    const wrapper = el && el.parentNode;
    if (!wrapper || !wrapper.classList) return;
    const shared = Array.from(wrapper.children || []).some(
      (c) => c.classList && c.classList.contains("apexstock-toolbar")
    );
    if (!shared) wrapper.classList.remove(...themes);
  }

  randomId() {
    return (Math.random() + 1).toString(36).substring(4);
  }

  addCustomIndicatorDropdowns() {
    // Create a single Indicators dropdown combining both overlays and oscillators
    this.createIndicatorDropdown("Indicators", {
      ...this.overlays,
      ...this.oscillators,
    });

    // Add the dropdown to the toolbar
    this.chartEl.parentNode.insertBefore(this.primaryToolbar, this.chartEl);
  }

  createIndicatorDropdown(title, indicators) {
    const wrapper = document.createElement("div");
    wrapper.classList.add("apexstock-custom-select-wrapper");

    const trigger = document.createElement("div");
    trigger.classList.add("apexstock-custom-select-trigger");
    trigger.innerText = `Select ${title}`;
    trigger.setAttribute("role", "button");
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-expanded", "false");

    wrapper.appendChild(trigger);

    const optionsContainer = document.createElement("div");
    optionsContainer.classList.add("apexstock-custom-options");
    optionsContainer.setAttribute("role", "listbox");
    optionsContainer.setAttribute("aria-label", title);

    // Selection logic shared by mouse click and keyboard (Enter/Space). Overlays
    // and oscillators both toggle independently (checkbox behavior), so multiple
    // oscillator panes can be stacked at once (e.g. RSI + MACD + Volume). Also
    // refreshes the trigger label and keeps `aria-selected` in sync.
    const toggleOption = (option) => {
      const optionValue = option.dataset.value;
      const isOscillatorOption = option.dataset.type === "oscillator";

      if (option.classList.contains("selected")) {
        option.classList.remove("selected");
        this.removeIndicator(optionValue);
        // Best-effort bookkeeping: only clear if this was the tracked one.
        if (isOscillatorOption && this.activeOscillator === optionValue) {
          this.activeOscillator = null;
        }
      } else {
        option.classList.add("selected");
        this.updateIndicator(optionValue);
        // Track the most-recently-added oscillator (multiple may be active).
        if (isOscillatorOption) this.activeOscillator = optionValue;
      }

      const selectedOptions = optionsContainer.querySelectorAll(
        ".apexstock-custom-option.selected"
      );
      trigger.innerText =
        selectedOptions.length > 0
          ? `${title}: ${Array.from(selectedOptions)
              .map((opt) => opt.innerText)
              .join(", ")}`
          : `Select ${title}`;

      optionsContainer
        .querySelectorAll(".apexstock-custom-option")
        .forEach((opt) => {
          opt.setAttribute(
            "aria-selected",
            opt.classList.contains("selected") ? "true" : "false"
          );
        });
    };

    // Grouped entries (analysis panes) get a heading above the first of their
    // group, so they read as a separate section without a separate control. An
    // ungrouped list renders exactly as before: no headings at all.
    let lastGroup = null;
    Object.keys(indicators).forEach((key) => {
      const group = IndicatorHandlers.groupOf(key);
      if (group && group !== lastGroup) {
        const heading = document.createElement("div");
        heading.classList.add("apexstock-custom-option-group");
        heading.setAttribute("role", "presentation");
        heading.innerText = group.replace(/^./, (c) => c.toUpperCase());
        optionsContainer.appendChild(heading);
      }
      lastGroup = group;

      const displayName =
        key === "rsi" || key === "macd"
          ? key.toUpperCase()
          : key
              .replace(/([A-Z])/g, " $1")
              .replace(/^./, (str) => str.toUpperCase());
      const option = document.createElement("div");
      option.classList.add("apexstock-custom-option");
      option.dataset.value = key;
      option.setAttribute("role", "option");
      option.setAttribute("aria-selected", "false");
      // Roving tabindex: the active option becomes 0 while the listbox is open.
      option.setAttribute("tabindex", "-1");

      // Determine if this is an oscillator or overlay
      const isOscillator = Object.keys(this.oscillators).includes(key);
      option.dataset.type = isOscillator ? "oscillator" : "overlay";

      option.innerText = displayName;
      optionsContainer.appendChild(option);

      option.addEventListener("click", () => toggleOption(option));
    });

    wrapper.appendChild(optionsContainer);

    // --- Keyboard support (ARIA listbox pattern) ---
    const getOptions = () =>
      Array.from(optionsContainer.querySelectorAll(".apexstock-custom-option"));
    const isOpen = () => optionsContainer.style.display === "block";

    // Roving tabindex: only the active option is in the tab order; focus it.
    const focusOption = (idx) => {
      const opts = getOptions();
      if (!opts.length) return;
      const i = Math.max(0, Math.min(idx, opts.length - 1));
      opts.forEach((o, n) => o.setAttribute("tabindex", n === i ? "0" : "-1"));
      opts[i].focus();
    };

    let dropdownTimeout = null;
    const closeDropdown = (returnFocus) => {
      optionsContainer.style.display = "none";
      trigger.setAttribute("aria-expanded", "false");
      if (returnFocus) trigger.focus();
    };
    const openDropdown = (focusActive) => {
      optionsContainer.style.display = "block";
      trigger.setAttribute("aria-expanded", "true");
      if (focusActive) {
        const opts = getOptions();
        const sel = opts.findIndex((o) => o.classList.contains("selected"));
        focusOption(sel >= 0 ? sel : 0);
      }
    };

    // Trigger is operable via mouse and keyboard.
    trigger.setAttribute("tabindex", "0");
    trigger.addEventListener("click", () => {
      if (isOpen()) closeDropdown();
      else openDropdown(false);
    });
    trigger.addEventListener("keydown", (e) => {
      switch (e.key) {
        case "Enter":
        case " ":
          e.preventDefault();
          if (isOpen()) closeDropdown();
          else openDropdown(true);
          break;
        case "ArrowDown":
          e.preventDefault();
          openDropdown(true);
          break;
        case "Escape":
          if (isOpen()) {
            e.preventDefault();
            closeDropdown();
          }
          break;
      }
    });

    // Arrow / Home / End / Enter / Space / Escape / Tab within the listbox.
    optionsContainer.addEventListener("keydown", (e) => {
      const opts = getOptions();
      const current = opts.indexOf(document.activeElement);
      switch (e.key) {
        case "ArrowDown":
          e.preventDefault();
          focusOption(current + 1);
          break;
        case "ArrowUp":
          e.preventDefault();
          focusOption(current - 1);
          break;
        case "Home":
          e.preventDefault();
          focusOption(0);
          break;
        case "End":
          e.preventDefault();
          focusOption(opts.length - 1);
          break;
        case "Enter":
        case " ":
          e.preventDefault();
          if (current >= 0) toggleOption(opts[current]);
          break;
        case "Escape":
          e.preventDefault();
          closeDropdown(true);
          break;
        case "Tab":
          closeDropdown();
          break;
      }
    });

    // Add mouseleave event to the wrapper
    wrapper.addEventListener("mouseleave", () => {
      // Clear any existing timeout
      if (dropdownTimeout) {
        clearTimeout(dropdownTimeout);
      }
      // Set new timeout to close dropdown after 2 seconds
      if (optionsContainer.style.display === "block") {
        dropdownTimeout = setTimeout(closeDropdown, 1200);
      }
    });

    // Cancel the timeout if user returns to the dropdown before it closes
    wrapper.addEventListener("mouseenter", () => {
      if (dropdownTimeout) {
        clearTimeout(dropdownTimeout);
        dropdownTimeout = null;
      }
    });

    // Keep click listener for immediate closing when clicking elsewhere.
    // Tracked so destroy() can remove it (otherwise it leaks the instance).
    const onDocClick = (e) => {
      if (!wrapper.contains(e.target)) {
        closeDropdown();
        if (dropdownTimeout) {
          clearTimeout(dropdownTimeout);
          dropdownTimeout = null;
        }
      }
    };
    document.addEventListener("click", onDocClick);
    this._documentClickHandlers.push(onDocClick);

    this.primaryToolbarLeft.appendChild(wrapper);
    return wrapper;
  }

  computeHeights(newIndicatorCount, weights) {
    return LayoutManager.computeHeights({
      totalHeight: this.totalHeight,
      xAxisHeight: this.xAxisHeight,
      indicatorCount: newIndicatorCount,
      weights,
    });
  }

  /**
   * How much of the indicator area one pane should get, relative to the others:
   * the `panes` option first, then the indicator's registry default, then 1.
   * @param {string} key - Indicator key (a pane's `data-indicator`).
   * @returns {number}
   * @private
   */
  _paneWeight(key) {
    const configured = this.paneOptions && this.paneOptions[key];
    const fromOption = configured && configured.heightRatio;
    if (Number.isFinite(+fromOption) && +fromOption > 0) return +fromOption;
    const fromRegistry = IndicatorHandlers.heightRatioOf(key);
    return fromRegistry == null ? 1 : fromRegistry;
  }

  /** The pane weights in DOM order, for {@link computeHeights}. @private */
  _paneWeights() {
    return Array.from(this.indicatorContainer.children).map((div) =>
      this._paneWeight(div.dataset.indicator)
    );
  }

  /**
   * Set one pane's share of the indicator area and re-apportion the heights.
   * `heightRatio` is relative, not absolute: two panes at 1 and 2 split the area
   * one-third / two-thirds. Pass null to fall back to the pane's default.
   * @param {string} key - Indicator key (e.g. "drawdown", "rsi").
   * @param {number|null} heightRatio
   * @returns {this}
   */
  setPaneHeightRatio(key, heightRatio) {
    const k = String(key || "").toLowerCase();
    if (!k) return this;
    if (heightRatio == null) {
      delete this.paneOptions[k];
    } else if (Number.isFinite(+heightRatio) && +heightRatio > 0) {
      this.paneOptions[k] = {
        ...(this.paneOptions[k] || {}),
        heightRatio: +heightRatio,
      };
    } else {
      Utils.warn("setPaneHeightRatio: heightRatio must be a positive number.");
      return this;
    }
    if (this.indicatorContainer) this.updateAllChartHeights();
    return this;
  }

  /**
   * The configured pane height ratios (only the ones that differ from their
   * defaults), as captured by `getState()`.
   * @returns {Object.<string, {heightRatio: number}>}
   */
  getPaneHeightRatios() {
    const out = {};
    Object.keys(this.paneOptions || {}).forEach((k) => {
      const r = this.paneOptions[k] && this.paneOptions[k].heightRatio;
      if (Number.isFinite(+r) && +r > 0) out[k] = { heightRatio: +r };
    });
    return out;
  }

  updateAllChartHeights() {
    const indicatorCount = this.indicatorContainer.children.length;

    if (indicatorCount === 0) {
      // No indicators - give full height to main chart minus xAxisHeight
      const mainChartHeight = this.totalHeight - this.xAxisHeight;

      this.mainChartDiv.style.height = mainChartHeight + "px";
      this.indicatorContainer.style.height = "0px";
      this.indicatorContainer.style.marginTop = "0px";

      this.chart.updateOptions(
        { chart: { height: mainChartHeight } },
        false,
        false,
        false
      );

      // Update XAxis position
      if (this.xaxis) {
        this.xaxis.updateHeight();
        this.xaxis.ensureXAxisIsLast();
      }
      return;
    }

    // Calculate heights with indicators, in proportion to each pane's weight.
    const { newMainHeight, indicatorContainerHeight, indicatorHeights } =
      this.computeHeights(indicatorCount, this._paneWeights());

    const INDICATOR_CHART_TOP_OFFSET = LayoutManager.INDICATOR_CHART_TOP_OFFSET;
    // Update main chart height
    this.mainChartDiv.style.height =
      newMainHeight + INDICATOR_CHART_TOP_OFFSET * 2 + "px";
    this.indicatorContainer.style.height = indicatorContainerHeight + "px";
    // The container itself is pulled up onto the main chart's extra height,
    // and its own formatting context keeps the panes' margins inside it. The
    // pull used to be the first pane's margin, collapsing through the
    // container, which only a plain block host does: in a flex or grid host
    // it stayed inside, so the widget grew by twice the offset and a blank
    // band opened above the x-axis.
    this.indicatorContainer.style.display = "flow-root";
    this.indicatorContainer.style.marginTop =
      INDICATOR_CHART_TOP_OFFSET * -2 + "px";

    this.chart.updateOptions(
      { chart: { height: newMainHeight + INDICATOR_CHART_TOP_OFFSET * 2 } },
      false,
      false,
      false
    );

    // Update each indicator's height
    for (let i = 0; i < indicatorCount; i++) {
      const indicatorDiv = this.indicatorContainer.children[i];
      const indicatorHeight = indicatorHeights[i];
      indicatorDiv.style.height = indicatorHeight + "px";
      indicatorDiv.style.top = INDICATOR_CHART_TOP_OFFSET + "px";
      // Each pane after the first overlaps the one before it; the first is
      // pulled up with the container (above).
      indicatorDiv.style.marginTop =
        i === 0 ? "0px" : INDICATOR_CHART_TOP_OFFSET * -2 + "px";
      indicatorDiv.style.position = "relative";
      const key = indicatorDiv.dataset.indicator;

      if (
        this.indicatorChartMap[key] &&
        typeof this.indicatorChartMap[key].updateOptions === "function"
      ) {
        this.indicatorChartMap[key].updateOptions(
          { chart: { height: indicatorHeight } },
          false,
          false,
          false
        );
      }
    }

    // Update XAxis position
    if (this.xaxis) {
      this.xaxis.updateHeight();
      this.xaxis.ensureXAxisIsLast();
    }

    this.updateOscillatorSettings();
  }

  isOverlay(indicatorKey) {
    return Object.keys(this.overlays).includes(indicatorKey.toLowerCase());
  }

  /**
   * Get the current visible x-axis range to apply to new charts.
   * @returns {import("./types.js").ZoomState|null} `{minX, maxX}`, or null if the chart is not yet rendered.
   */
  getCurrentZoomState() {
    // If chart is not rendered yet, return null
    if (!this.chart || !this.chart.w) {
      return null;
    }

    const w = this.chart.w;

    // Get the current visible range
    let minX = 0;
    let maxX = w.globals.dataPoints - 1;

    // If chart is zoomed, use those values
    if (
      w.globals.isRangeBar ||
      w.globals.isTimelineBar ||
      w.config.chart.type === "rangeBar" ||
      w.config.chart.type === "candlestick"
    ) {
      minX = w.globals.minX;
      maxX = w.globals.maxX;
    } else if (
      w.globals.dataPoints > 0 &&
      w.globals.selectedDataPoints &&
      w.globals.selectedDataPoints[0] &&
      w.globals.selectedDataPoints[0].length
    ) {
      // In case of selection
      minX = Math.min(...w.globals.selectedDataPoints[0]);
      maxX = Math.max(...w.globals.selectedDataPoints[0]);
    } else if (w.globals.minX !== Infinity && w.globals.maxX !== -Infinity) {
      // For zoomed charts
      minX = w.globals.minX;
      maxX = w.globals.maxX;
    }

    return {
      minX,
      maxX,
    };
  }

  /**
   * Tear down and rebuild the given indicators so they reflect new data or
   * theme colors. The teardown is required because {@link updateIndicator}
   * toggles: calling it on an already-active indicator would remove it.
   * @param {string[]} indicatorKeys - Keys of currently active indicators.
   * @returns {void}
   */
  refreshIndicators(indicatorKeys) {
    indicatorKeys.forEach((indicator) => {
      this.removeIndicator(indicator);
    });
    indicatorKeys.forEach((indicator) => {
      this.updateIndicator(indicator);
    });
  }

  /**
   * Refresh the given indicators' DATA over the current series without tearing
   * anything down: overlays are rebuilt onto the main chart, oscillator panes are
   * updated in place (no destroy/recreate/render), and fibonacci re-evaluates.
   * This is the fast path for {@link update} on a series-only change; it preserves
   * zoom and re-seeds the streaming state from the new data. Any indicator that
   * cannot be updated in place (e.g. a builder that opted out) falls back to a
   * full {@link updateIndicator} rebuild.
   * @param {string[]} indicatorKeys - Keys of currently active indicators.
   * @returns {void}
   */
  refreshIndicatorsInPlace(indicatorKeys) {
    const zoomState = this.getCurrentZoomState();
    indicatorKeys.forEach((indicator) => {
      const ok = IndicatorHandlers.updateIndicatorDataInPlace(indicator, this);
      if (!ok) {
        // Could not update in place: rebuild this one the heavy way.
        this.removeIndicator(indicator);
        this.updateIndicator(indicator);
      }
      // Re-seed the incremental streaming state from the new series.
      this.seedIndicatorState(indicator);
    });
    if (this.xaxis && typeof this.xaxis.ensureXAxisIsLast === "function") {
      this.xaxis.ensureXAxisIsLast();
    }
    if (zoomState) {
      this.applyZoomToAllCharts(zoomState);
    }
    if (this.xaxis && typeof this.xaxis.updateEventListeners === "function") {
      this.xaxis.updateEventListeners();
    }
  }

  /**
   * Seed (or re-seed) the incremental streaming state for one indicator from the
   * current `this.series`, bypassing the memoized full-compute cache. No-op for
   * indicators without a streaming twin (ichimoku, fibonacci, volumes), whose
   * stale state (if any) is dropped.
   * @param {string} indicatorKey - Registry indicator key (any casing).
   * @returns {void}
   */
  seedIndicatorState(indicatorKey) {
    const key = (indicatorKey || "").toLowerCase();
    const params = this.oscillatorSettings
      ? this.oscillatorSettings.getIndicatorParams(key)
      : {};
    const resolved = IndicatorStep.resolve(key, params);
    if (!resolved) {
      delete this._indicatorState[key];
      return;
    }
    this._indicatorState[key] = {
      key: resolved.key,
      params: resolved.params,
      kind: resolved.kind,
      render: resolved.render,
      // `state` is the committed running state covering this.series[0 .. len-1].
      state: IndicatorStep.seed(resolved.key, this.series, resolved.params),
      len: this.series.length,
      // Stashed commit state for an in-progress forming bar (O(1) close).
      formingState: null,
      formingLen: -1,
    };
  }

  /**
   * Drop the streaming state for one indicator (on removal/toggle-off).
   * @param {string} indicatorKey - Registry indicator key (any casing).
   * @returns {void}
   */
  clearIndicatorState(indicatorKey) {
    delete this._indicatorState[(indicatorKey || "").toLowerCase()];
  }

  /**
   * Drop all streaming state. Used when the series is fully replaced so the next
   * append re-seeds from the new data (the active indicators are re-added by
   * {@link refreshIndicators}, which re-seeds each).
   * @returns {void}
   */
  resetIndicatorState() {
    this._indicatorState = {};
  }

  /**
   * Step one indicator to the value at this.series' last bar, bypassing the
   * memoized full compute. `entry.state` is the committed running state covering
   * this.series[0 .. entry.len-1]; this advances it to cover the last bar when
   * `commit` is true (a closed bar) and leaves it untouched for a forming bar so
   * the next forming tick re-steps from the same base.
   *
   * To keep a forming-bar *close* O(1): when we step a forming bar we stash the
   * state that WOULD commit it (`entry.formingState`, covering one more bar). When
   * that bar later closes (a new bar arrives so `entry.len` lags by exactly one),
   * we promote the stash instead of re-seeding. The O(n) re-seed is now only a
   * safety net for a genuinely broken invariant (e.g. after a maxPoints trim).
   * @param {{ key: string, params: any, state: any, len: number, formingState: any, formingLen: number }} entry
   * @param {boolean} commit
   * @returns {*} the indicator value at the last bar.
   */
  _stepIndicatorEntry(entry, commit) {
    const L = this.series.length;
    // A forming bar just closed (state lags by one): promote its stashed commit
    // state in O(1) rather than recomputing the whole prefix.
    if (
      entry.len === L - 2 &&
      entry.formingState !== null &&
      entry.formingState !== undefined &&
      entry.formingLen === L - 1
    ) {
      entry.state = entry.formingState;
      entry.len = L - 1;
      entry.formingState = null;
      entry.formingLen = -1;
    }
    // Safety net: state does not cover [0 .. L-2] -> full re-seed.
    if (entry.len !== L - 1) {
      entry.state = IndicatorStep.seed(
        entry.key,
        this.series.slice(0, L - 1),
        entry.params
      );
      entry.len = L - 1;
      entry.formingState = null;
      entry.formingLen = -1;
    }
    const { value, state } = IndicatorStep.step(
      entry.key,
      entry.state,
      this.series,
      entry.params
    );
    if (commit) {
      entry.state = state;
      entry.len = L;
      entry.formingState = null;
      entry.formingLen = -1;
    } else {
      // Forming bar: remember the state that would commit it for an O(1) close.
      entry.formingState = state;
      entry.formingLen = L;
    }
    return value;
  }

  /**
   * Incrementally append one or more OHLC bars (or replace the forming last bar)
   * without the full teardown/rebuild that {@link update} performs. Price candles,
   * every streamable overlay and oscillator pane, the volume pane, the x-axis, and
   * the view are updated in O(active indicators x small tail) instead of
   * O(full history): no normalizeOHLC over all bars, no memoized full indicator
   * recompute, and no pane destroy/recreate. The price is redrawn as the type on
   * screen: candles and OHLC bars directly, line, step line, area and column
   * from the closes, Heikin-Ashi and Renko rebuilt from the bars.
   *
   * @param {import("./types.js").OHLCPoint | import("./types.js").OHLCPoint[]} pointOrPoints
   *   One bar, or a batch, in the canonical `{ x, y:[o,h,l,c], v? }` shape.
   * @param {Object} [options]
   * @param {"follow"|"preserve"} [options.view="follow"] `follow` rides the right
   *   edge (shifts a zoomed window to include the new bar); `preserve` keeps the
   *   current zoom window unchanged.
   * @param {number} [options.maxPoints] Rolling-window cap: trims the oldest bars
   *   from the front so the buffer stays fixed-width. Running indicators keep their
   *   carried state (values reflect all history seen, not the trimmed window), so
   *   they intentionally differ from a cold reload of the truncated buffer.
   * @param {boolean} [options.updateLast=false] When the incoming `x` equals the
   *   last bar's `x`, replace it (a forming candle receiving ticks) instead of
   *   appending. With `updateLast`, a new-`x` bar is treated as still forming.
   * @returns {this}
   */
  appendData(pointOrPoints, options = {}) {
    if (!this.chart || !this.chart.w) {
      Utils.warn("appendData: chart is not rendered; ignoring.");
      return this;
    }
    const view = options.view === "preserve" ? "preserve" : "follow";
    const updateLast = !!options.updateLast;
    const maxPoints = options.maxPoints;

    let incoming = Array.isArray(pointOrPoints)
      ? pointOrPoints
      : [pointOrPoints];
    incoming = Utils.normalizeOHLC(incoming);
    if (!incoming.length) {
      Utils.warn("appendData: no valid points to append; ignoring.");
      return this;
    }

    // Capture the pre-append view so the policy can decide whether to follow or
    // preserve. "Zoomed" = the visible window sits inside the old data extent.
    const oldFirstX = this.series.length ? this.series[0].x : null;
    const oldLastX = this.series.length
      ? this.series[this.series.length - 1].x
      : null;
    const zoomState = this.getCurrentZoomState();
    const wasZoomed = !!(
      zoomState &&
      oldFirstX != null &&
      (zoomState.minX > oldFirstX || zoomState.maxX < oldLastX)
    );

    // A volume pane only consumes per-bar volume; it is not derived.
    const volumePane = this.indicatorChartMap["volumes"];
    const hasVolumePane = volumePane && typeof volumePane !== "boolean";

    // Per-series deltas to apply once at the end. `committed` (a closed bar) vs a
    // forming bar is the same for every bar in one call (single updateLast flag).
    const overlayDeltas = {}; // seriesName -> [{ op, point }]
    const paneDeltas = {}; // registryKey -> { seriesName -> [{ op, point }] }
    const volumeDeltas = []; // [{ op, point }]
    const pushDelta = (bucket, name, op, point) => {
      (bucket[name] = bucket[name] || []).push({ op, point });
    };

    const streamableKeys = Object.keys(this._indicatorState);
    let applied = 0;

    for (const bar of incoming) {
      const last = this.series[this.series.length - 1];
      const sameX = last && bar.x === last.x;
      let op;
      if (updateLast && sameX) {
        this.series[this.series.length - 1] = bar;
        op = "replace";
      } else if (last && bar.x <= last.x) {
        Utils.warn(
          "appendData: ignoring out-of-order/duplicate x (" + bar.x + ")."
        );
        continue;
      } else {
        this.series.push(bar);
        op = "append";
      }
      applied++;
      const commit = op === "append" && !updateLast;

      // Volume buffer + pane delta.
      if (bar.v != null) {
        const vPoint = { x: bar.x, y: bar.v };
        if (op === "replace" && this.volumesData.length) {
          this.volumesData[this.volumesData.length - 1] = vPoint;
        } else {
          this.volumesData.push(vPoint);
        }
        if (hasVolumePane) volumeDeltas.push({ op, point: vPoint });
      }

      // Indicators: step each streamable active indicator and record its points.
      for (const regKey of streamableKeys) {
        const entry = this._indicatorState[regKey];
        const value = this._stepIndicatorEntry(entry, commit);
        const rendered = entry.render(value, bar.x);
        if (entry.kind === "overlay") {
          for (const { name, point } of rendered) {
            pushDelta(overlayDeltas, name, op, point);
          }
        } else {
          paneDeltas[regKey] = paneDeltas[regKey] || {};
          for (const { name, point } of rendered) {
            pushDelta(paneDeltas[regKey], name, op, point);
          }
        }
      }

      // Fire price-line cross/alert callbacks for a newly-closed bar.
      if (commit) this.tradingOverlays.checkCrossings(null, bar);
    }

    if (!applied) return this; // every incoming bar was rejected

    // this.series was mutated in place, so its identity-keyed memo is now stale.
    // Drop it: the streaming steppers already bypass the memo, but any later full
    // compute on this array (ichimoku below, or a theme-driven refresh) must not
    // read a stale, shorter cached result.
    Indicators.invalidate(this.series);
    // Same for the analysis memo (range statistics, returns, drawdown), which is
    // keyed on the same series identity.
    Statistics.invalidate(this.series);
    // Resolved measurements cache the bar pair they span; a new bar can change
    // what a range resolves to, so they recompute on the next redraw.
    if (this.measurement) this.measurement.reapply();
    // The primary is one of the aligned comparison instruments, so a new bar
    // moves the shared grid (and, under `baseline: "visible"`, the baseline).
    if (this.comparison) this.comparison.invalidate();

    // Rolling-window trim: drop the oldest bars uniformly from every buffer and
    // shift each indicator's committed length so its invariant still holds.
    let drop = 0;
    if (maxPoints && this.series.length > maxPoints) {
      drop = this.series.length - maxPoints;
      this.series.splice(0, drop);
      const vDrop = Math.min(drop, this.volumesData.length);
      if (vDrop) this.volumesData.splice(0, vDrop);
      for (const regKey of streamableKeys) {
        const e = this._indicatorState[regKey];
        e.len = Math.max(0, e.len - drop);
        // Front-trim shifts indices; drop the forming stash (it falls back to a
        // one-time re-seed if a forming bar closes right after a trim).
        e.formingState = null;
        e.formingLen = -1;
      }
    }

    // Helper: apply this call's deltas (then the front trim) to a data array.
    const applyDeltas = (data, deltas) => {
      for (const { op, point } of deltas) {
        if (op === "replace" && data.length) data[data.length - 1] = point;
        else data.push(point);
      }
      if (drop) data.splice(0, Math.min(drop, data.length));
      return data;
    };

    // ── Main chart: price + overlays (streamable patched, ichimoku recomputed) ──
    const ichimokuActive = !!this.indicatorChartMap["ichimoku cloud indicator"];
    let ichimoku = null;
    if (ichimokuActive) ichimoku = this.calculateIchimoku(this.series);
    // The price series is always at index 0 (overlays are appended after it),
    // so identify it by POSITION, not by the name "Price" — a user-named series
    // (e.g. a ticker) must still stream. The raw candlestick/OHLC views map
    // 1:1 onto this.series. Every other type draws data derived from it
    // (closes for line, step line, area and column; Heikin-Ashi and Renko
    // bricks), rebuilt here the way a switch to that type builds it, so a
    // chart built or switched to a line keeps moving with the stream.
    const displayType = this.chartSwitch
      ? this.chartSwitch.currentType
      : "candlestick";
    const priceIsRawCandles =
      displayType === "candlestick" || displayType === "ohlc";
    const priceData = () => {
      if (priceIsRawCandles) return this.series;
      const cs = this.chartSwitch;
      return ChartSwitch.buildOptions(this, displayType, {
        series: this.series,
        name: cs.priceSeriesName,
        renkoBrickSize: cs.renkoBrickSize,
      }).series[0].data;
    };
    const newMainSeries = this.chart.w.config.series.map((s, idx) => {
      if (idx === 0) return { ...s, data: priceData() };
      if (overlayDeltas[s.name]) {
        return {
          ...s,
          data: applyDeltas(s.data.slice(), overlayDeltas[s.name]),
        };
      }
      if (ichimoku && s.name === "Tenkan-sen") {
        return {
          ...s,
          data: ichimoku.tenkan.map((v, i) => ({
            x: this.series[i].x,
            y: v.y,
          })),
        };
      }
      if (ichimoku && s.name === "Kijun-sen") {
        return {
          ...s,
          data: ichimoku.kijun.map((v, i) => ({ x: this.series[i].x, y: v.y })),
        };
      }
      return s;
    });
    this.chart.updateSeries(newMainSeries);

    // ── Oscillator panes (one updateSeries per active pane instance) ────────────
    for (const regKey of Object.keys(paneDeltas)) {
      const pane = this.indicatorChartMap[regKey];
      if (!pane || typeof pane === "boolean") continue;
      const newPaneSeries = pane.w.config.series.map((s) => {
        const d = paneDeltas[regKey][s.name];
        return d ? { ...s, data: applyDeltas(s.data.slice(), d) } : s;
      });
      pane.updateSeries(newPaneSeries);
    }

    // ── Volume pane ─────────────────────────────────────────────────────────────
    if (hasVolumePane && (volumeDeltas.length || drop)) {
      const newVolSeries = volumePane.w.config.series.map((s) =>
        s.name === "Volumes"
          ? { ...s, data: applyDeltas(s.data.slice(), volumeDeltas) }
          : s
      );
      volumePane.updateSeries(newVolSeries);
    }

    // ── Fibonacci annotation: re-evaluate its levels against the new range ───────
    const fib = this.indicatorChartMap["fibonacci retracements"];
    if (fib && typeof fib.update === "function") fib.update();

    // ── Custom indicators without a streaming twin ───────────────────────────────
    // Streamable indicators (built-in or custom-with-stream) were patched above.
    // A custom indicator registered without a `stream` twin is not in
    // `_indicatorState`, so recompute it in place from the full series to keep it
    // exact. O(full) per append, but only runs while such an indicator is active.
    for (const key of Object.keys(this.indicatorChartMap)) {
      if (!this.indicatorChartMap[key]) continue;
      if (!IndicatorHandlers.isCustomRegistered(key)) continue;
      if (IndicatorStep.isStreamable(key)) continue;
      IndicatorHandlers.updateIndicatorDataInPlace(key, this);
    }

    // ── X-axis + view policy ────────────────────────────────────────────────────
    this.initializeXAxisRange();
    const lastX = this.series[this.series.length - 1].x;
    if (view === "follow") {
      if (wasZoomed) {
        const width = zoomState.maxX - zoomState.minX;
        this.applyZoomToAllCharts({ minX: lastX - width, maxX: lastX });
      }
      // Not zoomed: the full view already includes the new bar.
    } else if (wasZoomed) {
      // preserve: keep the exact prior window even if the new bar is off-screen.
      this.applyZoomToAllCharts(zoomState);
    }

    // ── Pane decorations that describe the data ─────────────────────────────────
    // e.g. the drawdown pane's "max" label, which a new bar can move. After the
    // view policy, so a label that follows the visible window reads the window
    // the new bar left. Only the panes whose registry entry declares a
    // `decorate` do any work.
    for (const regKey of Object.keys(paneDeltas)) {
      const pane = this.indicatorChartMap[regKey];
      if (!pane || typeof pane === "boolean") continue;
      IndicatorHandlers.decoratePane(regKey, this, pane);
    }

    // The y-range may have shifted with the new bars; reposition drag handles.
    if (this.tradingInteractions) this.tradingInteractions.sync();

    return this;
  }

  /**
   * Add a trading price line (a horizontal y-axis annotation on the main chart).
   * @param {import("./overlays/TradingOverlays.js").PriceLineConfig} config
   * @returns {string|null} the line id, or null on invalid input.
   */
  addPriceLine(config) {
    return this.tradingOverlays.add(config);
  }

  /**
   * Add an order line. Pass `side: "buy" | "sell"` to color it accordingly.
   * @param {import("./overlays/TradingOverlays.js").PriceLineConfig} [config]
   * @returns {string|null}
   */
  addOrderLine(config = {}) {
    return this.tradingOverlays.add({ ...config, type: "order" });
  }

  /**
   * Add a stop-loss line.
   * @param {import("./overlays/TradingOverlays.js").PriceLineConfig} [config]
   * @returns {string|null}
   */
  addStopLoss(config = {}) {
    return this.tradingOverlays.add({ ...config, type: "stop-loss" });
  }

  /**
   * Add a take-profit line.
   * @param {import("./overlays/TradingOverlays.js").PriceLineConfig} [config]
   * @returns {string|null}
   */
  addTakeProfit(config = {}) {
    return this.tradingOverlays.add({ ...config, type: "take-profit" });
  }

  /**
   * Add a price alert line.
   * @param {import("./overlays/TradingOverlays.js").PriceLineConfig} [config]
   * @returns {string|null}
   */
  addAlert(config = {}) {
    return this.tradingOverlays.add({ ...config, type: "alert" });
  }

  /**
   * Patch an existing price line (e.g. reprice or relabel).
   * @param {string} id
   * @param {Partial<import("./overlays/TradingOverlays.js").PriceLineConfig>} patch
   * @returns {boolean} false if no such line.
   */
  updatePriceLine(id, patch) {
    return this.tradingOverlays.update(id, patch);
  }

  /**
   * Remove a price line by id.
   * @param {string} id
   * @returns {boolean} false if no such line.
   */
  removePriceLine(id) {
    return this.tradingOverlays.remove(id);
  }

  /** Remove every trading price line. @returns {void} */
  clearPriceLines() {
    this.tradingOverlays.clear();
  }

  /**
   * @param {string} id
   * @returns {object|null} a copy of the line's config, or null.
   */
  getPriceLine(id) {
    return this.tradingOverlays.get(id);
  }

  /** @returns {object[]} copies of all price-line configs. */
  getPriceLines() {
    return this.tradingOverlays.getAll();
  }

  /**
   * Add a data-space annotation: a horizontal/vertical line or band, a point
   * marker, or a text label placed at data coordinates (price/time). Distinct
   * from the freehand drawing tools (screen space) and the trading price lines.
   * Annotations persist across update/theme/chart-type switches.
   *
   * @param {import("./overlays/Annotations.js").AnnotationConfig} config
   *   `{ type: "yLine"|"yBand"|"xLine"|"xBand"|"point"|"text", ... }`.
   * @returns {string|null} the annotation id, or null on invalid input.
   */
  addAnnotation(config) {
    return this.annotations.add(config);
  }

  /**
   * Patch an existing annotation.
   * @param {string} id
   * @param {object} patch
   * @returns {boolean} false if no such annotation.
   */
  updateAnnotation(id, patch) {
    return this.annotations.update(id, patch);
  }

  /**
   * Remove an annotation by id.
   * @param {string} id
   * @returns {boolean} false if no such annotation.
   */
  removeAnnotation(id) {
    return this.annotations.remove(id);
  }

  /** Remove every annotation added via {@link addAnnotation}. */
  clearAnnotations() {
    this.annotations.clear();
  }

  /**
   * @param {string} id
   * @returns {object|null} a copy of the annotation config, or null.
   */
  getAnnotation(id) {
    return this.annotations.get(id);
  }

  /** @returns {object[]} copies of all annotation configs. */
  getAnnotations() {
    return this.annotations.getAll();
  }

  /**
   * Add (or replace, if `id` already exists) an event marker: a time-anchored
   * flag (earnings, dividend, split, news, or custom) that floats along the
   * x-axis with a card on hover and keyboard focus. Markers reproject through
   * zoom/pan and persist across update/theme/chart-type switches; they are
   * captured by {@link getState} and restored by {@link setState}.
   *
   * The card shows the label, the date (see `dateFormatter`) and the optional
   * `description`, as text. The markers are one tab stop: arrow keys move
   * between them in date order, Home and End jump to the ends, Enter or Space
   * fires `eventMarkerClick`, Escape hides the card. Each badge is a button
   * named "<label>, <date>[, <description>]". The chart-level `eventMarkers`
   * option adds clustering and a shared date formatter
   * ({@link setEventMarkerOptions}).
   *
   * @param {import("./overlays/EventMarkers.js").EventMarkerConfig} config
   *   `{ x, type?, label?, description?, color?, glyph?, position?,
   *   dateFormatter?, meta? }`.
   * @returns {string|null} the marker id, or null on invalid input.
   */
  addEventMarker(config) {
    return this.eventMarkers.add(config);
  }

  /**
   * Patch an existing event marker.
   * @param {string} id
   * @param {Partial<import("./overlays/EventMarkers.js").EventMarkerConfig>} patch
   * @returns {boolean} false if no such marker.
   */
  updateEventMarker(id, patch) {
    return this.eventMarkers.update(id, patch);
  }

  /**
   * Change the chart-level `eventMarkers` options after construction and
   * redraw the markers. Keys you pass replace the current ones; keys you leave
   * out keep their value. The same object is accepted at construction
   * (`new ApexStock(el, { eventMarkers: { ... } })`) and by `update()`.
   *
   * - `cluster` (default `false`): `true` or `{ distance?, color? }` merges
   *   markers whose badges would overlap at the current zoom into one badge
   *   showing the count, re-clustered on every zoom, pan and resize. Its card
   *   lists the members; clicking it, or Enter or Space on it, fires
   *   `eventMarkerClusterClick` with `{ ids, markers, min, max, nativeEvent }`
   *   (zoom in with `setVisibleRange(min, max)`).
   * - `dateFormatter(x, marker)`: the date every card and accessible name
   *   shows. A marker's own `dateFormatter` wins. Default: the ISO day in UTC.
   *
   * @param {import("./overlays/EventMarkers.js").EventMarkerOptions} options
   * @returns {this}
   */
  setEventMarkerOptions(options) {
    this.eventMarkers.setOptions(options);
    this.eventMarkers.reapply();
    return this;
  }

  /**
   * Remove an event marker by id.
   * @param {string} id
   * @returns {boolean} false if no such marker.
   */
  removeEventMarker(id) {
    return this.eventMarkers.remove(id);
  }

  /** Remove every event marker added via {@link addEventMarker}. */
  clearEventMarkers() {
    this.eventMarkers.clear();
  }

  /**
   * @param {string} id
   * @returns {import("./overlays/EventMarkers.js").EventMarker|null} a copy of
   *   the marker config, or null.
   */
  getEventMarker(id) {
    return this.eventMarkers.get(id);
  }

  /** @returns {import("./overlays/EventMarkers.js").EventMarker[]} copies of all event-marker configs. */
  getEventMarkers() {
    return this.eventMarkers.getAll();
  }

  /**
   * Show the on-chart data legend: a corner panel that reads out the
   * instrument's OHLC, change, and volume at the crosshair (falling back to the
   * latest bar), plus the value of each main-chart overlay indicator. The panel
   * is `pointer-events:none` and updates live via the `crosshairMove` event.
   *
   * @param {import("./components/Legend.js").LegendOptions} [opts]
   *   `{ position?, showVolume?, showChange?, showIndicators? }`.
   * @returns {ApexStock} this, for chaining.
   */
  showLegend(opts) {
    this.legend.show(opts);
    return this;
  }

  /** Hide the data legend. @returns {ApexStock} this, for chaining. */
  hideLegend() {
    this.legend.hide();
    return this;
  }

  /**
   * Toggle the data legend.
   * @returns {boolean} the new visibility.
   */
  toggleLegend() {
    return this.legend.toggle();
  }

  /** @returns {boolean} whether the data legend is currently shown. */
  isLegendVisible() {
    return this.legend.isVisible();
  }

  /**
   * Add a programmatic, data-space drawing: a trend line, ray, horizontal price
   * level, vertical time marker, or rectangle/zone, anchored to price/time so it
   * re-projects through zoom/pan/resize like a mouse-drawn shape. Drawings are
   * captured by {@link ApexStock#getState} and restored by
   * {@link ApexStock#setState}.
   *
   * @param {import("./overlays/Drawings.js").DrawingConfig} config
   *   `{ type, points: [{x, y}], color?, width?, fill?, dashArray?, ... }`.
   * @returns {string|null} the drawing id, or null on invalid input.
   */
  addDrawing(config) {
    return this.drawings.add(config);
  }

  /**
   * Patch an existing drawing (geometry and/or style).
   * @param {string} id
   * @param {Partial<import("./overlays/Drawings.js").DrawingConfig>} patch
   * @returns {boolean} false if no such drawing.
   */
  updateDrawing(id, patch) {
    return this.drawings.update(id, patch);
  }

  /**
   * Remove a drawing by id.
   * @param {string} id
   * @returns {boolean} false if no such drawing.
   */
  removeDrawing(id) {
    return this.drawings.remove(id);
  }

  /** Remove every drawing (mouse-drawn shapes included). */
  clearDrawings() {
    this.drawings.clear();
  }

  /**
   * @param {string} id
   * @returns {object|null} a copy of the drawing config, or null.
   */
  getDrawing(id) {
    return this.drawings.get(id);
  }

  /** @returns {object[]} copies of all drawing configs (mouse-drawn included). */
  getDrawings() {
    return this.drawings.getAll();
  }

  /**
   * Add a comparison instrument (e.g. another ticker) overlaid on the chart as a
   * line on a secondary y-axis, to compare its movement against the primary
   * symbol. See {@link ApexStock#setComparisonMode} for absolute vs. percent.
   * @param {import("./overlays/Comparison.js").ComparisonConfig} config
   *   `{ name, data: [{x, y}], color? }` (OHLC arrays use the close).
   * @returns {string|null} the instrument name, or null on invalid input.
   */
  addComparison(config) {
    return this.comparison.add(config);
  }

  /**
   * Remove a comparison instrument by name.
   * @param {string} name
   * @returns {boolean} false if no such instrument.
   */
  removeComparison(name) {
    return this.comparison.remove(name);
  }

  /** Remove every comparison instrument (restores the single price axis). */
  clearComparisons() {
    this.comparison.clear();
  }

  /** @returns {object[]} the current comparison instruments. */
  getComparisons() {
    return this.comparison.getAll();
  }

  /**
   * Set the comparison normalization mode.
   *
   * - `"percent"` (default): percent change from the baseline.
   * - `"absolute"`: raw prices.
   * - `"indexed"`: the baseline reads `indexBase` (default 100), the
   *   "100 = starting value" view.
   * - `"relative"`: `percentChange(asset) - percentChange(benchmark)`, in
   *   percentage points. Zero means "kept pace".
   * - `"ratio"`: `asset / benchmark`, rebased to `indexBase`.
   *
   * The last two read {@link ApexStock#setComparisonBenchmark}.
   * @param {import("./types.js").ComparisonMode} mode
   * @returns {this}
   */
  setComparisonMode(mode) {
    this.comparison.setMode(mode);
    return this;
  }

  /** @returns {import("./types.js").ComparisonMode} the current comparison mode. */
  getComparisonMode() {
    return this.comparison.getMode();
  }

  /**
   * Set the benchmark instrument for `relative` and `ratio` mode. The benchmark
   * is a **role**, not a ticker: pass the name of any added instrument, or
   * `"__primary__"` (the default) for the chart's own symbol. Removing the
   * instrument that fills the role hands it back to the primary.
   * @param {string} name
   * @returns {this}
   */
  setComparisonBenchmark(name) {
    this.comparison.setBenchmark(name);
    return this;
  }

  /** @returns {string} the benchmark instrument's name, or `"__primary__"`. */
  getComparisonBenchmark() {
    return this.comparison.getBenchmark();
  }

  /**
   * Patch how comparison instruments are aligned and rebased (`join`, `fill`,
   * `baseline`, `indexBase`, `source`, `rebaseRatio`, `resample`) and re-render.
   * Unknown values are warned about and ignored, so a typo cannot silently
   * change what the numbers mean.
   * @param {import("./types.js").ComparisonOptions} patch
   * @returns {this}
   */
  setComparisonOptions(patch) {
    this.comparison.setOptions(patch);
    return this;
  }

  /** @returns {import("./types.js").ComparisonOptions} the current alignment options. */
  getComparisonOptions() {
    return this.comparison.getOptions();
  }

  /**
   * The comparison leaderboard: one row per instrument (the primary included),
   * with change, excess return vs the benchmark, high/low, volatility, worst
   * drawdown, rank, and grid coverage. Everything a "who's up more" table needs,
   * already computed.
   *
   * The window runs from the baseline to the last observation, so with
   * `baseline: "visible"` the rows follow the zoom; pass `from`/`to` (x values)
   * to scope it explicitly.
   * @param {{from?: number|Date|string, to?: number|Date|string}} [opts]
   * @returns {import("./types.js").ComparisonRow[]} empty when no instrument is added.
   */
  getComparisonStats(opts) {
    return this.comparison.getStats(opts);
  }

  /**
   * Set the primary price-axis scale mode. Purely an axis presentation change:
   * indicators, drawings, annotations, and trading price lines stay in true
   * price space and are unaffected.
   *
   * - `"linear"` — raw price, evenly spaced (default).
   * - `"logarithmic"` — log-distributed price axis; `opts.logBase` (default 10).
   * - `"percent"` — labelled as % change from a baseline (`opts.base`, default
   *   the first data point's close).
   * - `"indexed"` — labelled as an index where the baseline = `opts.indexBase`
   *   (default 100).
   *
   * Fires `priceScaleChange`.
   *
   * @param {"linear"|"logarithmic"|"percent"|"indexed"} mode
   * @param {{base?:number|null, logBase?:number, indexBase?:number}} [opts]
   * @returns {this}
   */
  setPriceScale(mode, opts) {
    this.priceScale.setMode(mode, opts);
    return this;
  }

  /**
   * @returns {{mode:"linear"|"logarithmic"|"percent"|"indexed", base:number|null, logBase:number, indexBase:number}}
   *   the current price-scale configuration.
   */
  getPriceScale() {
    return this.priceScale.get();
  }

  /**
   * Add, remove, or reconfigure a technical indicator, preserving zoom state.
   *
   * - `updateIndicator(key)` — **toggles** the indicator on/off.
   * - `updateIndicator(key, params)` — sets the indicator's params, ensures it
   *   is active, and applies the change in place (never toggles it off). E.g.
   *   `updateIndicator("rsi", { period: 21 })`. Equivalent to
   *   {@link ApexStock#setIndicatorParams}.
   *
   * @param {string} indicatorKey - Indicator name (e.g. "rsi", "moving average").
   * @param {object} [params] - When provided, sets params + ensures active (no toggle).
   * @returns {this|void}
   */
  updateIndicator(indicatorKey, params) {
    // Params overload: set params + ensure active, without toggle semantics.
    if (params && typeof params === "object") {
      return this.setIndicatorParams(indicatorKey, params);
    }

    // Store current zoom state before updating
    const zoomState = this.getCurrentZoomState();

    const key = (indicatorKey || "").toLowerCase();
    const wasActive = !!this.indicatorChartMap[key];

    // Collapse comparison to a single axis first: adding an overlay series while
    // a multi-axis binding is live would trip ApexCharts' bound/unbound check.
    const cmpActive = this.comparison && this.comparison.isActive();
    if (cmpActive) this.comparison.suspend();

    // Update the indicator
    IndicatorHandlers.updateIndicator(indicatorKey, this);

    // Maintain the incremental streaming state for the append path. updateIndicator
    // toggles, so seed when the indicator is now active and clear when it was
    // toggled off.
    if (this.indicatorChartMap[key]) {
      this.seedIndicatorState(key);
    } else {
      this.clearIndicatorState(key);
    }

    // Emit the add transition. The toggle-off path routes through
    // removeIndicator() (invoked by IndicatorHandlers.updateIndicator), which
    // emits the removal itself — so only the off->on case is emitted here to
    // avoid a duplicate.
    if (!wasActive && this.indicatorChartMap[key]) {
      this._emitter.emit("indicatorToggle", { key, active: true });
    }

    // Rebind the comparison axes now that the overlay set has changed.
    if (cmpActive) this.comparison.reapply();

    // Apply zoom state to all charts if we have valid zoom information
    if (zoomState) {
      this.applyZoomToAllCharts(zoomState);
    }

    // Update XAxis event listeners to include the new indicator chart
    if (this.xaxis && typeof this.xaxis.updateEventListeners === "function") {
      this.xaxis.updateEventListeners();
    }
  }

  /**
   * Set an indicator's parameters programmatically (e.g. change RSI's period),
   * ensuring the indicator is active and applying the change in place — without
   * the toggle semantics of {@link ApexStock#updateIndicator}. If the indicator
   * is not active it is added with these params; if it is active its data (and
   * streaming state) are recomputed in place, preserving zoom.
   *
   * @param {string} indicatorKey - Indicator name (e.g. "rsi", "moving average").
   * @param {object} params - Params to merge (e.g. `{ period: 21 }`).
   * @returns {this}
   */
  setIndicatorParams(indicatorKey, params) {
    const key = (indicatorKey || "").toLowerCase();
    if (!params || typeof params !== "object" || !this.oscillatorSettings) {
      return this;
    }

    // Merge the new params over the current (or default) ones.
    const current =
      this.oscillatorSettings.indicatorParams[key] ||
      this.oscillatorSettings.defaultParams[key] ||
      {};
    this.oscillatorSettings.indicatorParams[key] = { ...current, ...params };

    // Not active yet: activate it (toggle-on) with the new params.
    if (!this.indicatorChartMap[key]) {
      this.updateIndicator(key);
      return this;
    }

    // Active: recompute its data in place (no teardown), re-seed the streaming
    // state, and preserve zoom.
    if (!this._updateIndicatorInPlace(key)) {
      // Could not update in place: rebuild via remove + add.
      const zoomState = this.getCurrentZoomState();
      this.removeIndicator(key);
      this.updateIndicator(key);
      this.seedIndicatorState(key);
      if (zoomState) this.applyZoomToAllCharts(zoomState);
    }
    return this;
  }

  /**
   * Recompute an active indicator from its current params in place, with no
   * teardown: its pane (or overlay series) stays where it is, its streaming
   * state is re-seeded and the zoom is kept.
   * @param {string} key - Indicator key, lowercased.
   * @returns {boolean} false when it cannot be updated in place, in which case
   *   nothing was changed and it has to be rebuilt.
   * @private
   */
  _updateIndicatorInPlace(key) {
    const zoomState = this.getCurrentZoomState();
    if (!IndicatorHandlers.updateIndicatorDataInPlace(key, this)) return false;
    this.seedIndicatorState(key);
    if (zoomState) this.applyZoomToAllCharts(zoomState);
    return true;
  }

  /**
   * Remove a technical indicator pane/overlay, preserving zoom state.
   * @param {string} indicatorKey - Indicator name (e.g. "rsi", "moving average").
   * @returns {void}
   */
  removeIndicator(indicatorKey) {
    // Store current zoom state before removing
    const zoomState = this.getCurrentZoomState();

    const key = (indicatorKey || "").toLowerCase();
    const wasActive = !!this.indicatorChartMap[key];

    const cmpActive = this.comparison && this.comparison.isActive();
    if (cmpActive) this.comparison.suspend();

    // Remove the indicator
    IndicatorHandlers.removeIndicator(indicatorKey, this);

    // Drop any incremental streaming state for the removed indicator.
    this.clearIndicatorState(indicatorKey);

    // Emit the removal only if something was actually removed.
    if (wasActive && !this.indicatorChartMap[key]) {
      this._emitter.emit("indicatorToggle", { key, active: false });
    }

    // Rebind the comparison axes now that the overlay set has changed.
    if (cmpActive) this.comparison.reapply();

    // Apply zoom state to remaining charts if we have valid zoom information
    if (zoomState) {
      this.applyZoomToAllCharts(zoomState);
    }

    // Update XAxis event listeners to reflect removed indicator chart
    if (this.xaxis && typeof this.xaxis.updateEventListeners === "function") {
      this.xaxis.updateEventListeners();
    }

    if (this.oscillatorSettings) {
      this.oscillatorSettings.removeSettingsElement(indicatorKey);
    }
  }

  /**
   * Apply saved zoom state to all charts
   *
   * Each call is a request numbered in order ({@link ApexStock#_zoomRequest}).
   * A newer request made while this one runs (a `rangeChanging` listener that
   * calls `setVisibleRange` from the main chart's zoom event) has already
   * zoomed every chart, so this one stops instead of zooming the panes back
   * to its own window, which the chart group then pulled the main chart to.
   *
   * The main chart's zoom event reports the window (`rangeChange`, or
   * `rangeChanging` for an animation frame). The panes only follow it, so
   * their zoom events, and the main chart's echo of them through the chart
   * group, are not reported again: one call, one event.
   * @param {Object} zoomState - The zoom state with minX and maxX
   */
  applyZoomToAllCharts(zoomState) {
    if (!zoomState) return;
    const seq = (this._zoomRequest ? this._zoomRequest.seq : 0) + 1;
    /**
     * The latest window asked for through here, numbered, so work that
     * finishes later (a chart-type switch restoring its zoom) can tell whether
     * a newer window was asked for meanwhile.
     * @type {{seq: number, minX: number, maxX: number}}
     * @private
     */
    this._zoomRequest = { seq, minX: zoomState.minX, maxX: zoomState.maxX };

    // First apply to main chart
    if (this.chart) {
      this.chart.zoomX(zoomState.minX, zoomState.maxX);
    }

    // Then apply to all indicator charts
    const following = this._panesFollowing;
    this._panesFollowing = true;
    try {
      for (const chart of Object.values(this.indicatorChartMap)) {
        if (this._zoomRequest.seq !== seq) return;
        if (chart && typeof chart.zoomX === "function") {
          chart.zoomX(zoomState.minX, zoomState.maxX);
        }
      }
    } finally {
      this._panesFollowing = following;
    }
  }

  /**
   * Read a structured snapshot of the chart at a data-point index: OHLC,
   * volume, change vs the previous close, and every active indicator's value
   * (main-chart overlays and oscillator panes). The programmatic complement to
   * the on-chart legend and the `crosshairMove` event — pass the event's
   * `dataPointIndex` here to build a custom legend/readout. Values are plain
   * numbers (unformatted); unavailable ones are `null` or omitted.
   * @param {number} [index] - Data-point index; defaults to (and clamps to) the latest bar.
   * @returns {import("./core/DataReadout.js").Readout|null} null if there is no data.
   */
  getDataAt(index) {
    return DataReadout.at(this, index);
  }

  /**
   * Merge the instance's `analysis` options under a per-call override.
   * @param {object} [opts]
   * @returns {object}
   * @private
   */
  _analysisOpts(opts) {
    return { ...(this.analysisOptions || {}), ...(opts || {}) };
  }

  /**
   * Every statistic for a selected region of the chart: the change (absolute and
   * percent), the duration, the true high and low, the averages, the volatility,
   * and the deepest drawdown *within* the region.
   *
   * ```js
   * chart.getRangeStats(0, 42);                          // by bar index
   * chart.getRangeStats("2024-01-02", "2024-03-15");     // by date
   * // The bars on screen, by index: a window edge is an instant, which at a
   * // midnight would read as a whole day (`data` = your series, x in ms).
   * const { min, max } = chart.getVisibleRange();
   * const first = data.findIndex((p) => p.x >= min);
   * const last = data.findLastIndex((p) => p.x <= max);
   * chart.getRangeStats(first, last, { by: "index" });
   * ```
   *
   * Endpoints may be given in either order as a bar index, an epoch-ms x value,
   * a `Date`, or a date string; a bare number is read as a bar index when it is
   * a valid one and as an x value otherwise (pass `{ by: "index" }` or
   * `{ by: "x" }` to be explicit). On a series with no intraday bars a date
   * endpoint (an ISO date with no time, or a date at UTC or local midnight) is
   * matched by calendar day: the start is the first bar on or after its day
   * and the end the last bar on or before its day, a bar's day being the one
   * the x-axis prints. So `getRangeStats("2008-01-01", "2008-12-31")` covers
   * exactly the bars the axis dates in 2008, in every time zone, and a range
   * never takes a bar from another day. Any other endpoint (a time of day, an
   * intraday series) resolves by instant: the bar within half a bar spacing
   * of it, else the first bar on or after the start and the last bar on or
   * before the end (see `ApexStock.stats.resolveRange`). Values are unrounded and
   * every percent-like figure is in percent units. Anything the data cannot
   * support is `null`, with the reason in `warnings`. Notably `annualized` is
   * omitted for spans under `minAnnualizeDays` (default 30) rather than
   * extrapolated, a return touching a price at or below zero is left out of
   * the volatility, and `change.percent` is null for a range that starts at or
   * below zero.
   *
   * @param {number|string|Date} from
   * @param {number|string|Date} to
   * @param {Object} [opts] - Overrides the instance's `analysis` options.
   * @param {"close"|"open"|"high"|"low"} [opts.source="close"]
   * @param {"close"|"intrabar"} [opts.drawdownBasis="close"]
   * @param {number} [opts.periodsPerYear] - Annualization convention (e.g. 252).
   * @param {number} [opts.minAnnualizeDays=30]
   * @param {"auto"|"index"|"x"} [opts.by="auto"]
   * @returns {import("./analysis/Statistics.js").RangeStats|null} null when there
   *   is no data, the endpoints cannot be resolved, or no bar falls inside the
   *   range (the empty range).
   */
  getRangeStats(from, to, opts) {
    const opt = this._analysisOpts(opts);
    return Statistics.rangeStats(this.series, from, to, opt);
  }

  /**
   * Measure a region of the chart: create a persistent measurement between two
   * points and return its statistics.
   *
   * The measurement is a real `measure` drawing, so it renders on the chart,
   * can be selected and dragged, reprojects through zoom and pan, and persists
   * through `getState()` / `setState()` exactly like a hand-drawn one. The
   * analysis panel picks it up automatically.
   *
   * ```js
   * const { id, stats } = chart.measureRange("2024-01-02", "2024-03-15");
   * stats.change.percent;      // +20.42
   * stats.drawdown.max;        // -6.4
   * chart.clearMeasurement(id);
   * ```
   *
   * Endpoints accept the same forms as {@link ApexStock#getRangeStats} and
   * resolve the same way (a date by calendar day on a daily or coarser
   * series, anything else by instant). Fires `rangeMeasured` with
   * `source: "api"`. The on-chart label can be replaced with
   * `analysis.measure.label(stats, { selection, drawing })`, which receives
   * these same complete statistics (drawdown, return, dates).
   *
   * @param {number|string|Date} from
   * @param {number|string|Date} to
   * @param {object} [opts] - Drawing style (`color`, `upColor`, `downColor`,
   *   `fillOpacity`, `showLabel`, `locked`, `meta`, ...), plus `by` to steer how
   *   a numeric endpoint is read. Statistics conventions (`periodsPerYear`,
   *   `minAnnualizeDays`, `drawdownBasis`, `source`) are deliberately NOT
   *   per-measurement: they come from the chart's `analysis` options, so a
   *   measurement restored from state cannot disagree with the chart it is on.
   *   Use {@link ApexStock#getRangeStats} for a one-off with different
   *   conventions.
   * @returns {{id: string, stats: import("./analysis/Statistics.js").RangeStats}|null}
   *   null when there is no data, the endpoints cannot be resolved, or no bar
   *   falls between them.
   */
  measureRange(from, to, opts) {
    return this.measurement.measure(from, to, opts);
  }

  /**
   * Every measurement currently on the chart, with its statistics, in drawing
   * order.
   * @returns {import("./analysis/Measurement.js").MeasurementInfo[]}
   */
  getMeasurements() {
    return this.measurement.getAll();
  }

  /**
   * One measurement by id.
   * @param {string} id
   * @returns {import("./analysis/Measurement.js").MeasurementInfo|null}
   */
  getMeasurement(id) {
    return this.measurement.get(id);
  }

  /**
   * Remove one measurement, or every measurement when `id` is omitted. Other
   * drawing types are never touched. Fires `measurementRemoved` per removal.
   * @param {string} [id]
   * @returns {number} how many measurements were removed.
   */
  clearMeasurement(id) {
    return this.measurement.clear(id);
  }

  /**
   * Show the analysis panel: the on-chart readout of the active measurement's
   * region statistics.
   *
   * The panel is automatic by default (it appears when a measurement exists and
   * disappears when the last one is cleared), so this is only needed to pin it
   * open, move it, or change which metrics it shows. `analysis: { panel: false }`
   * at construction opts out entirely, for apps that render their own panel
   * from {@link ApexStock#getRangeStats}.
   *
   * @param {import("./components/AnalysisPanel.js").AnalysisPanelOptions} [opts]
   * @returns {this}
   */
  showAnalysisPanel(opts) {
    this.analysisPanel.show(opts);
    return this;
  }

  /** Hide the analysis panel until `showAnalysisPanel()` is called again. @returns {this} */
  hideAnalysisPanel() {
    this.analysisPanel.hide();
    return this;
  }

  /** @returns {boolean} whether the analysis panel is currently visible. */
  isAnalysisPanelVisible() {
    return this.analysisPanel.isVisible();
  }

  /**
   * The chart's drawdown: how far below its own running peak the instrument has
   * fallen at every bar, plus the deepest drawdown, the current one, and each
   * drawdown episode with its decline, recovery, and underwater durations kept
   * separate (`barsToTrough`, `barsToRecovery`, `barsUnderwater`).
   *
   * Values are percentages at or below zero, with no floor at -100%: a price
   * below zero (a futures contract that settled negative) is a drawdown below
   * -100%, reported as is. `basis: "intrabar"` measures each
   * bar's low against the running high instead of close-against-close, which is
   * the more conservative figure. It defaults to the chart's
   * `analysis.drawdownBasis`, so this, the range statistics, and the drawdown
   * pane all report the same thing.
   *
   * @param {{basis?: "close"|"intrabar"}} [opts]
   * @returns {import("./analysis/Drawdown.js").DrawdownResult}
   */
  getDrawdown(opts) {
    const o = this._analysisOpts(opts);
    // The chart-level convention is spelled `drawdownBasis` (it sits alongside
    // `source` and `periodsPerYear` in `analysis`), while the engine takes
    // `basis`. Translate, with an explicit per-call `basis` winning.
    return Drawdown.compute(this.series, {
      basis: o.basis || o.drawdownBasis,
    });
  }

  /**
   * Get the currently visible x-axis range (the same values reported by the
   * `rangeChange` event). Useful for lazy-loading data for the visible window or
   * synchronizing an external control.
   * @returns {{min: number, max: number}|null} Timestamps/category values, or null if not ready.
   */
  getVisibleRange() {
    if (
      !this.xaxisRange ||
      !Number.isFinite(this.xaxisRange.min) ||
      !Number.isFinite(this.xaxisRange.max)
    ) {
      return null;
    }
    return { min: this.xaxisRange.min, max: this.xaxisRange.max };
  }

  /**
   * Set the visible x-axis range across the main chart and every indicator pane
   * (zooms/pans to `[min, max]`) at once. Fires one `rangeChange` event, like an
   * interactive zoom, however many panes there are. Pass the whole data extent
   * to effectively reset the zoom. Stops a range animation that is still
   * running. Before {@link ApexStock#render}, it sets the window the first
   * render shows. Pass `{ animate: true }` to travel to the range instead.
   *
   * ```js
   * chart.setVisibleRange(Date.UTC(2024, 0, 1), Date.UTC(2024, 5, 30));
   * ```
   *
   * @overload
   * @param {number} min - Range start (timestamp/category value).
   * @param {number} max - Range end.
   * @param {import("./types.js").RangeAnimationOptions & {animate?: false}} [options]
   * @returns {this} The chart, for chaining.
   */
  /**
   * Animate the visible x-axis range of the main chart and every indicator
   * pane from where it is to `[min, max]`, over `duration` ms (default 600)
   * with `easing` (default `"easeInOut"`; also `"linear"`, `"easeIn"`,
   * `"easeOut"`, or a function of progress 0..1). The chart draws once per
   * animation frame and the span changes geometrically, so a long zoom-out runs
   * at a steady perceived rate. Every frame fires `rangeChanging`, and
   * `rangeChange` fires once when the window arrives.
   *
   * - The window is set at once (and the promise resolves at once) when the
   *   reader asks for reduced motion (`prefers-reduced-motion: reduce`), when
   *   the duration is 0, or when the window is already there. Before
   *   {@link ApexStock#render} the promise resolves at once and the window is
   *   the one the first render shows.
   * - It ends once its last frame is drawn: on a chart whose frames are slow
   *   to draw, a slow frame or two after `duration`.
   * - A newer `setVisibleRange` or `setState` zoom cancels it
   *   (`cancelledBy: "replaced"`), as does anything else that moves the window,
   *   such as a zoom, pan, or reset by the user (`"interaction"`), and
   *   {@link ApexStock#destroy} (`"destroyed"`). The window stays where the
   *   animation left it. The promise never rejects.
   *
   * Each frame costs what one frame of a wheel zoom costs: one update of the
   * main chart and of every pane. On a large series, `chart.dataReducer` cuts
   * that cost the most.
   *
   * ```js
   * const { completed } = await chart.setVisibleRange(min, max, {
   *   animate: true,
   *   duration: 900,
   * });
   * ```
   *
   * @overload
   * @param {number} min - Range start (timestamp/category value).
   * @param {number} max - Range end.
   * @param {import("./types.js").RangeAnimationOptions & {animate: true}} options
   * @returns {Promise<import("./types.js").RangeAnimationResult>} Resolves when
   *   the animation ends or is cancelled. An invalid range resolves
   *   `{ completed: false, cancelledBy: null }` at once.
   */
  /**
   * Set the visible x-axis range at once, or with `animate: true` animate to
   * it and return a promise of the result. See the two overloads above.
   *
   * @overload
   * @param {number} min - Range start (timestamp/category value).
   * @param {number} max - Range end.
   * @param {import("./types.js").RangeAnimationOptions} [options]
   * @returns {this | Promise<import("./types.js").RangeAnimationResult>}
   */
  /**
   * Implementation of the overloads above.
   * @param {number} min
   * @param {number} max
   * @param {import("./types.js").RangeAnimationOptions} [options]
   * @returns {this | Promise<import("./types.js").RangeAnimationResult>}
   */
  setVisibleRange(min, max, options) {
    const animate = !!(options && options.animate);
    if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max) {
      Utils.warn("setVisibleRange: expected finite min < max.");
      return animate
        ? Promise.resolve({ completed: false, cancelledBy: null })
        : this;
    }
    if (animate) {
      if (this._destroyed) {
        return Promise.resolve({ completed: false, cancelledBy: "destroyed" });
      }
      if (!this._rendered) {
        this._requestRange(min, max);
        return Promise.resolve({ completed: true, cancelledBy: null });
      }
      return this._rangeAnimator.start({ minX: min, maxX: max }, options);
    }
    this._requestRange(min, max);
    return this;
  }

  /**
   * Set the visible window at once: now, or, before {@link ApexStock#render},
   * as the window the first render shows (ApexCharts cannot zoom a chart it
   * has not drawn, and threw when asked to). Replaces a window still being
   * animated to.
   * @param {number} min
   * @param {number} max
   * @returns {void}
   * @private
   */
  _requestRange(min, max) {
    // A new window replaces one still being animated to.
    this._stopRangeAnimation("replaced");
    if (!this._rendered) {
      this._pendingRange = { minX: min, maxX: max };
      return;
    }
    // zoomX dispatches ApexCharts' "zoomed" event -> handleZoom, which updates
    // xaxisRange, re-renders the custom axis, and emits `rangeChange`.
    this.applyZoomToAllCharts({ minX: min, maxX: max });
  }

  /**
   * Lazily create the (headless) image/PDF exporter so programmatic export works
   * even before/without render(). render() creates the button-bearing one.
   * @returns {Export}
   * @private
   */
  _ensureExporter() {
    if (!this.exporter) {
      this.exporter = new Export(this, {
        filename: "my-stock-chart.png",
        button: false,
      });
    }
    return this.exporter;
  }

  /**
   * Unified export: one entry point for every output format, returning a Promise
   * of a consistent result. Image formats (`png`/`svg`) and `pdf` resolve with a
   * `Blob` + object `url`; data formats (`csv`/`json`) resolve with the same plus
   * the serialized `text`. `png` falls back to `svg` on browsers that block
   * raster capture (flagged `fallback: true`). Pass `download: true` to also save
   * a file.
   *
   * `include` carries the analysis into the export, meaning something slightly
   * different in each medium because a spreadsheet and a report need different
   * things: for `csv`/`json` it adds per-bar columns (`"indicators"`,
   * `"analysis"`), and for `pdf` it sets a text summary below the chart
   * (`"analysis"`).
   *
   * @param {Object} [options]
   * @param {"png"|"svg"|"pdf"|"csv"|"json"} [options.format="png"]
   * @param {number} [options.scale] - Image/PDF resolution multiplier.
   * @param {"all"|"visible"} [options.range] - Data range (csv/json), and which
   *   window the PDF summary describes (defaults to the visible one there).
   * @param {Array<"ohlc"|"indicators"|"analysis">|string} [options.include] -
   *   Extra content: per-bar columns for csv/json, the summary block for pdf.
   * @param {string[]} [options.summary] - PDF only: your own summary lines.
   * @param {boolean} [options.includeVolume] - Volume column (csv/json).
   * @param {boolean} [options.raw] - Raw `x` instead of ISO time (csv/json).
   * @param {boolean} [options.pretty] - Pretty-print JSON.
   * @param {boolean} [options.download] - Also trigger a file download.
   * @param {string} [options.filename] - Download filename (extension added).
   * @returns {Promise<{format:string, blob: Blob, url: string, text?: string, fallback?: boolean}>}
   */
  export(options = {}) {
    const format = String(options.format || "png").toLowerCase();

    if (format === "csv" || format === "json") {
      const text = this.exportData({ ...options, format, download: false });
      const mime = format === "json" ? "application/json" : "text/csv";
      let blob = null;
      let url = null;
      try {
        blob = new Blob([text], { type: `${mime};charset=utf-8` });
        if (typeof URL !== "undefined" && URL.createObjectURL) {
          url = URL.createObjectURL(blob);
        }
      } catch {
        /* non-DOM environment: return the text only */
      }
      if (options.download) {
        this._downloadText(
          text,
          options.filename || `apexstock-export.${format}`,
          mime
        );
      }
      return Promise.resolve({ format, text, blob, url });
    }

    if (format === "png" || format === "svg") {
      return this.exportImage({ ...options, format });
    }

    if (format === "pdf") {
      return this._ensureExporter().capturePdf(options);
    }

    return Promise.reject(
      new Error(
        `export: unsupported format "${format}". Use "png", "svg", "pdf", "csv", or "json".`
      )
    );
  }

  /**
   * Export the OHLC data as CSV or JSON text (for a "download data" button,
   * reporting, or persistence). Columns: `time, open, high, low, close[,
   * volume]`; `time` is ISO-8601 for numeric timestamps (pass `{ raw: true }`
   * to keep the raw value). The CSV round-trips through
   * {@link ApexStock.fromCSV}.
   *
   * @param {Object} [options]
   * @param {"csv"|"json"} [options.format="csv"]
   * @param {"all"|"visible"} [options.range="all"] - `"visible"` exports only
   *   the points inside the current visible x-range (falls back to all when the
   *   range isn't known yet).
   * @param {boolean} [options.includeVolume] - Force the volume column on/off
   *   (defaults to on when any point has a `v`).
   * @param {Array<"ohlc"|"indicators"|"analysis">|string} [options.include=["ohlc"]]
   *   Extra column groups appended after the OHLC spine (which is always
   *   present, so the CSV keeps round-tripping through `fromCSV`):
   *   `"indicators"` adds one column per active indicator series (main-chart
   *   overlays *and* oscillator panes), null through each one's warm-up;
   *   `"analysis"` adds `return` (percent change from the previous bar) and
   *   `drawdown` (percent below the running peak, per `analysis.drawdownBasis`).
   *   Range statistics are a summary, not a per-bar value, so they are not
   *   columns: read them from {@link ApexStock#getRangeStats}.
   * @param {boolean} [options.raw] - Emit raw `x` instead of ISO time.
   * @param {boolean} [options.pretty] - Pretty-print JSON (default true).
   * @param {boolean} [options.download] - Also trigger a file download.
   * @param {string} [options.filename] - Download filename (extension added).
   * @returns {string} The serialized text.
   */
  exportData(options = {}) {
    const format = String(options.format || "csv").toLowerCase();
    const all = Array.isArray(this.series) ? this.series : [];

    // Resolve the exported bars as INDICES into the full series, so the extra
    // columns (which are indexed by bar) can be sliced the same way.
    let indices = all.map((_, i) => i);
    if (options.range === "visible") {
      const inView = this._visibleBarIndices();
      if (inView) indices = inView;
    }

    const series = indices.map((i) => all[i]);
    const columns = this._exportColumns(options.include, all.length).map(
      (c) => ({
        name: c.name,
        values: indices.map((i) => c.values[i]),
      })
    );
    const opts = columns.length ? { ...options, columns } : options;

    const text =
      format === "json"
        ? DataExport.toJSON(series, opts)
        : DataExport.toCSV(series, opts);

    if (options.download) {
      const ext = format === "json" ? "json" : "csv";
      const mime = format === "json" ? "application/json" : "text/csv";
      this._downloadText(
        text,
        options.filename || `apexstock-data.${ext}`,
        mime
      );
    }
    return text;
  }

  /**
   * The indexes of the bars drawn in the visible window: every bar whose x
   * lies between its edges, inclusive. The edges are instants, so a bar
   * counts by where it is drawn, never by its calendar day (the rule a date
   * passed to {@link getRangeStats} follows). The data export and the PDF
   * summary of the visible window both use it, so they describe the same bars.
   * @returns {number[]|null} Ascending indexes (empty when no bar is in view),
   *   or null when there is no window yet.
   * @private
   */
  _visibleBarIndices() {
    const r = this.getVisibleRange();
    if (!r) return null;
    const all = Array.isArray(this.series) ? this.series : [];
    const toTs = (x) => (typeof x === "number" ? x : new Date(x).getTime());
    const out = [];
    for (let i = 0; i < all.length; i++) {
      const t = toTs(all[i].x);
      if (t >= r.min && t <= r.max) out.push(i);
    }
    return out;
  }

  /**
   * Build the extra export columns for an `include` selection. Indicator columns
   * come from the live chart state; analysis columns from the same engine
   * `getRangeStats` uses, so an exported number matches an on-chart one.
   * @param {Array<string>|string|undefined} include
   * @param {number} length - Full series length (columns are bar-indexed).
   * @returns {Array<{name:string, values:Array<number|null>}>}
   * @private
   */
  _exportColumns(include, length) {
    const want = new Set(
      (Array.isArray(include) ? include : include ? [include] : []).map((v) =>
        String(v).toLowerCase()
      )
    );
    if (!want.size) return [];

    const unknown = [...want].filter(
      (v) => v !== "ohlc" && v !== "indicators" && v !== "analysis"
    );
    if (unknown.length) {
      Utils.warn(
        `exportData: unknown include ${unknown.map((u) => `"${u}"`).join(", ")}. Expected "ohlc", "indicators", or "analysis".`
      );
    }

    const columns = [];
    if (want.has("indicators")) {
      columns.push(...DataReadout.columns(this, length));
    }
    if (want.has("analysis")) {
      const opt = this._analysisOpts();
      const { values: returns } = Statistics.returns(this.series, {
        mode: "simple",
        source: opt.source,
      });
      const dd = Drawdown.compute(this.series, opt);
      columns.push({ name: "return", values: returns });
      columns.push({ name: "drawdown", values: dd.values });
    }
    return columns;
  }

  /**
   * Export the chart as an image. PNG rasterizes a serialized snapshot of the
   * chart; browsers that block `<foreignObject>` rasterization fall back to SVG
   * (flagged as `fallback: true`). SVG is always available.
   *
   * @param {Object} [options]
   * @param {"png"|"svg"} [options.format="png"]
   * @param {number} [options.scale] - Output scale (resolution multiplier).
   * @param {boolean} [options.download] - Also trigger a file download.
   * @param {string} [options.filename] - Download filename (extension added).
   * @returns {Promise<{format:"png"|"svg", blob: Blob, url: string, fallback?: boolean}>}
   */
  exportImage(options = {}) {
    return this._ensureExporter().capture(options);
  }

  /** Trigger a browser download of text content. @private */
  _downloadText(text, filename, mime) {
    const blob = new Blob([text], { type: `${mime};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  /**
   * Updates the chart theme
   * @param {string} newTheme - The new theme ('light' or 'dark')
   */
  updateTheme(newTheme) {
    if (newTheme !== "light" && newTheme !== "dark") {
      Utils.warn('Invalid theme. Use "light" or "dark".');
      return;
    }

    // The page chose the mode now, so the design system's variant no longer
    // moves it.
    this.themeManager.modeSource = "page";

    // No-op only when already on that plain mode (a preset shares a base mode,
    // so switching from a preset to its mode must still clear the preset).
    if (this.theme === newTheme && !this.themeManager.getPreset()) return;

    // The window on screen, which the redraw below resets and which is put
    // back after it.
    const windowBefore = this._readZoomWindow();

    // Collapse comparison to a single axis before the series-replacing
    // updateOptions below; rebuilt (with re-read theme colors) afterwards.
    const cmpActive = this.comparison && this.comparison.isActive();
    if (cmpActive) this.comparison.suspend();

    this.themeManager.setTheme(newTheme);
    this._applyThemeChange(cmpActive, windowBefore);
  }

  /**
   * Switch to a named theme preset (a curated look layered on light/dark; see
   * `ApexStock.getThemePresets()` for the built-ins, `ApexStock.registerTheme`
   * to add your own). The preset carries its own base mode.
   * @param {string} name
   * @returns {this}
   */
  setThemePreset(name) {
    if (!ThemePresets.has(name)) {
      Utils.warn(`Unknown theme preset: ${name}`);
      return this;
    }
    const windowBefore = this._readZoomWindow();
    const cmpActive = this.comparison && this.comparison.isActive();
    if (cmpActive) this.comparison.suspend();

    this.themeManager.applyPreset(name);
    this.themeManager.modeSource = "preset";
    this._applyThemeChange(cmpActive, windowBefore);
    return this;
  }

  /** @returns {string|null} the active theme preset name, or null for a plain mode. */
  getThemePreset() {
    return this.themeManager.getPreset();
  }

  /**
   * Add (or replace, by `id`) a custom control in the primary toolbar. A button
   * is created from `title`/`icon`/`html` with an `onClick(chart, event)`
   * handler, or pass a ready-made `element`. `position` is `"left"` /
   * `"left-start"` / `"right"` (default `"right"`); `order` sorts within a side.
   * @param {import("./core/Toolbar.js").ToolbarItem} def
   * @returns {string|null} the item id, or null on invalid input.
   */
  addToolbarItem(def) {
    return this.toolbar.addItem(def);
  }

  /**
   * Remove a custom toolbar item.
   * @param {string} id
   * @returns {boolean} false if no such item.
   */
  removeToolbarItem(id) {
    return this.toolbar.removeItem(id);
  }

  /** @returns {Array<{id:string, title:string|undefined, position:string}>} custom toolbar items. */
  getToolbarItems() {
    return this.toolbar.getItems();
  }

  /**
   * Shared theme-change application for {@link updateTheme} and
   * {@link setThemePreset}: sync mainChartOptions colors, restyle the chrome,
   * push the config, and rebuild indicators/overlays for the new palette.
   * @param {boolean} cmpActive - Whether comparison was active (and suspended).
   * @param {{minX: number, maxX: number}|null} [windowBefore] - The window on
   *   screen before the change, put back once the chart is redrawn.
   * @private
   */
  _applyThemeChange(cmpActive, windowBefore = null) {
    // The page's design system, read again for the new mode's colors.
    this.themeManager.readDesignSystem(this.chartEl);
    this.theme = this.themeManager.getTheme();
    this.isDarkTheme = this.theme === "dark";
    this.colors = this.themeManager.getColors();
    // The candles go back to the theme's colors here (mainChartOptions never
    // holds the ones passed to update()), so the surfaces that match them do.
    this.themeManager.explicitUpDown = null;

    // Keep mainChartOptions' baked colors in sync so the extend below (which
    // lets mainChartOptions win) applies the new theme/preset palette.
    this.themeManager.syncChartOptionsToTheme(this.mainChartOptions);
    // And the mode itself (top-level theme.mode, tooltip theme, plot
    // background), which ApexCharts re-derives its tooltip and foreColor from.
    this.themeManager.syncChartModeToTheme(this.mainChartOptions, {
      tooltipTheme: !!(this._pageThemeKeys && this._pageThemeKeys.tooltipTheme),
      tokenSurface: this._hasTokenSurface(),
    });
    this.themeManager.applyThemeStyles(this.chartEl, this.primaryToolbar);

    // Get theme configuration with preserved axis settings
    const themeConfig = this.themeManager.getChartConfig();
    const payload = Utils.extend(themeConfig, this.mainChartOptions);
    // ApexCharts before 8.7 writes its mode defaults into the objects it is
    // given. `chart` and `tooltip` are already fresh here (getChartConfig has
    // both); a copy of `theme` keeps them out of mainChartOptions too.
    payload.theme = { ...payload.theme };
    // mainChartOptions is the candlestick base, so the type on screen goes on
    // top: without it a line chart came back as candles after a theme change,
    // with the menu still on Line.
    if (this.chartSwitch) this.chartSwitch.applyCurrentType(payload);
    // And the height the layout gave it (updateAllChartHeights), not the one
    // in mainChartOptions: that is the whole widget's, so a chart with no pane
    // grew by the x-axis strip's height, and the bottom of the plot (its
    // lowest label, bottom event markers) went under the strip.
    const laidOut =
      this.chart && this.chart.w && this.chart.w.config.chart.height;
    if (Number.isFinite(laidOut)) {
      payload.chart = { ...payload.chart, height: laidOut };
    }

    // Update chart with preserved configurations
    const updated = this._updateMainChart(
      payload,
      false,
      false,
      false,
      this._pageThemeKeys
    );
    this._syncCoreTooltipTheme(updated);

    // Put back the window the chart showed before the change, now, so the
    // panes rebuilt below take it too. The redraw above draws the whole
    // series; the window used to be read only after the rebuild, so the full
    // extent was put back and reported: a theme change, a preset switch and a
    // setState() that carried only a theme all lost the reader's zoom. The
    // window does not change, so nothing below reports it as a change.
    const quiet = this._quietRange;
    if (windowBefore) {
      this._restoreWindow(windowBefore);
      this._quietRange = true;
    }

    // Update all indicators by re-adding them with new theme colors
    const activeIndicators = Object.keys(this.indicatorChartMap);
    const activeOscillator = this.activeOscillator;

    try {
      // Rebuild active indicators so they pick up the new theme colors.
      this.refreshIndicators(activeIndicators);

      // Recolor trading price lines for the new theme.
      this.tradingOverlays.reapply();
      this.annotations.reapply();
      if (cmpActive) this.comparison.reapply();
      // Re-assert the price-scale mode (re-read theme axis colors keep it intact).
      this.priceScale.reapply();
      // Reposition event markers for the new axis geometry.
      this.eventMarkers.reapply();
      // Re-establish the data legend with the new theme palette.
      this.legend.reapply();
      // The analysis panel bakes the palette into inline styles, so it is rebuilt.
      this.measurement.reapply();
      this.analysisPanel.reapply();
    } finally {
      this._quietRange = quiet;
    }

    // Restore active oscillator state
    this.activeOscillator = activeOscillator;

    // No window to put back (the chart has not drawn): keep what it shows.
    if (!windowBefore) {
      const zoomState = this.getCurrentZoomState();
      if (zoomState) this.applyZoomToAllCharts(zoomState);
    }

    // Sub-controls only understand the base mode.
    const mode = this.theme;
    if (
      this.zoomControls &&
      typeof this.zoomControls.updateTheme === "function"
    ) {
      this.zoomControls.updateTheme(mode);
    }

    if (
      this.chartSwitch &&
      typeof this.chartSwitch.updateTheme === "function"
    ) {
      this.chartSwitch.updateTheme(mode);
    }

    if (this.oscillatorSettings) {
      this.oscillatorSettings.updateTheme(mode);
    }
  }

  /**
   * Whether ApexCharts painted the main plot from a `--apx-surface` token.
   * @returns {boolean}
   * @private
   */
  _hasTokenSurface() {
    const w = this.chart && this.chart.w;
    return !!(w && w.globals && w.globals.tokenSurface);
  }

  /**
   * updateOptions on the main chart for a payload that may carry `theme.mode`.
   * ApexCharts derives the mode's tooltip theme, foreColor and palette from a
   * payload with a `theme` key, and before 8.1 it overwrites values the page
   * passed (7.x all three, 8.0 the tooltip theme), so a page's own choice was
   * lost on every runtime theme change. `keep` (the keys the page named) is
   * put back on the derived options before they are applied, in the same
   * render. Where the core already keeps them this changes nothing.
   * @param {object} options - The updateOptions payload.
   * @param {boolean} redraw
   * @param {boolean} animate
   * @param {boolean} updateSyncedCharts
   * @param {{tooltipTheme?: string, foreColor?: string, palette?: string}} [keep]
   * @returns {unknown} the updateOptions result.
   * @private
   */
  _updateMainChart(options, redraw, animate, updateSyncedCharts, keep = {}) {
    const chart = this.chart;
    const th = chart && chart.theme;
    if (
      !options ||
      !options.theme ||
      !(keep.tooltipTheme || keep.foreColor || keep.palette) ||
      !th ||
      typeof th.updateThemeOptions !== "function" ||
      Object.prototype.hasOwnProperty.call(th, "updateThemeOptions")
    ) {
      return chart.updateOptions(options, redraw, animate, updateSyncedCharts);
    }
    const derive = th.updateThemeOptions;
    th.updateThemeOptions = function (opts) {
      const out = derive.call(this, opts);
      if (!out) return out;
      if (keep.tooltipTheme && out.tooltip) {
        out.tooltip.theme = keep.tooltipTheme;
      }
      if (keep.foreColor && out.chart) out.chart.foreColor = keep.foreColor;
      if (keep.palette && out.theme) out.theme.palette = keep.palette;
      return out;
    };
    try {
      return chart.updateOptions(options, redraw, animate, updateSyncedCharts);
    } finally {
      delete th.updateThemeOptions;
    }
  }

  /**
   * ApexCharts before 7.7.0 keeps the `tooltip` config object its Tooltip
   * module was built with, while updateOptions replaces `w.config.tooltip`, so
   * the OHLC tooltip kept the construction theme through every theme change.
   * Point it at the live config and restyle the element it already drew, now
   * and once the update settles. A no-op on 7.7.0+, which reads the live
   * config through an accessor (no own `tConfig` property).
   * @param {Promise<unknown>|undefined} [pending] - The updateOptions result.
   * @returns {void}
   * @private
   */
  _syncCoreTooltipTheme(pending) {
    const sync = () => {
      const w = this.chart && this.chart.w;
      const tt = w && w.globals && w.globals.tooltip;
      if (!tt || !Object.prototype.hasOwnProperty.call(tt, "tConfig")) return;
      tt.tConfig = w.config.tooltip;
      const el =
        typeof tt.getElTooltip === "function" ? tt.getElTooltip() : null;
      if (el) {
        el.classList.remove("apexcharts-theme-light", "apexcharts-theme-dark");
        el.classList.add(
          `apexcharts-theme-${w.config.tooltip.theme || "light"}`
        );
      }
    };
    sync();
    if (pending && typeof pending.then === "function") {
      pending.then(sync, () => {});
    }
  }

  /**
   * Gets the current theme.
   * @returns {import("./types.js").ThemeMode} Current theme ('light' or 'dark').
   */
  getTheme() {
    return this.themeManager.getTheme();
  }

  /**
   * Update the positions of oscillator settings controls
   * Called after height changes, indicator additions/removals
   */
  updateOscillatorSettings() {
    if (
      this.oscillatorSettings &&
      typeof this.oscillatorSettings.updatePositions === "function"
    ) {
      // Use setTimeout to allow chart layout to finalize
      setTimeout(() => {
        this.oscillatorSettings.updatePositions();
      }, 150);
    }
  }

  /**
   * The font the indicator panes are built with (see
   * `ThemeManager#paneTheme`), or undefined for ApexCharts' own.
   * @returns {string|undefined}
   * @private
   */
  _paneFont() {
    const tm = this.themeManager;
    return tm && typeof tm.paneTheme === "function"
      ? tm.paneTheme().fontFamily
      : undefined;
  }

  /**
   * Send the panes standing on screen the font they are built with now, when
   * it is no longer `before` (a `chart.fontFamily` passed to `update()` or
   * `updateChartOptions()`). A pane built after this takes it from
   * `ThemeManager#paneTheme` anyway.
   * @param {string|undefined} before - {@link _paneFont} before the change.
   * @private
   */
  _syncPaneFont(before) {
    const font = this._paneFont();
    if (!font || font === before || !this.indicatorContainer) return;
    for (const div of Array.from(this.indicatorContainer.children)) {
      const pane = this.indicatorChartMap[div.dataset.indicator];
      if (pane && typeof pane.updateOptions === "function") {
        pane.updateOptions(
          { chart: { fontFamily: font } },
          false,
          false,
          false
        );
      }
    }
  }

  /**
   * Updates chart options and applies theme changes if needed.
   * @param {Partial<import("./types.js").StockChartOptions>} newOptions - New chart options.
   * @returns {void}
   */
  updateChartOptions(newOptions) {
    this._notePageOptions(newOptions);
    const paneFont = this._paneFont();
    this.themeManager.notePageFont(newOptions);
    if (newOptions.theme && newOptions.theme.mode !== this.theme) {
      this.updateTheme(newOptions.theme.mode);
    }
    this._syncPaneFont(paneFont);

    this.chart.updateOptions(newOptions, false, false, false);

    // Update any other chart-related properties as needed
    if (newOptions.chart && newOptions.chart.height) {
      this.totalHeight = newOptions.chart.height;
      this.updateAllChartHeights();
    }
  }

  calculateMovingAverage(series, period) {
    return Indicators.calculateMovingAverage(series, period);
  }

  calculateRSI(series, period) {
    return Indicators.calculateRSI(series, period);
  }

  calculateBollingerBands(series, period, stdDev) {
    return Indicators.calculateBollingerBands(series, period, stdDev);
  }

  calculateMACD(series, fastPeriod, slowPeriod, signalPeriod) {
    return Indicators.calculateMACD(
      series,
      fastPeriod,
      slowPeriod,
      signalPeriod
    );
  }

  calculateEMA(series, period) {
    return Indicators.calculateEMA(series, period);
  }

  calculateFibonacciRetracements(series) {
    return Indicators.calculateFibonacciRetracements(series);
  }

  calculatePVT(series) {
    return Indicators.calculatePVT(series);
  }

  calculateVWAP(series, source) {
    return Indicators.calculateVWAP(series, source);
  }

  calculateATR(series, period) {
    return Indicators.calculateATR(series, period);
  }

  calculateDonchian(series, period) {
    return Indicators.calculateDonchian(series, period);
  }

  calculateKeltner(series, emaPeriod, atrPeriod, multiplier) {
    return Indicators.calculateKeltner(series, emaPeriod, atrPeriod, multiplier);
  }

  calculateFibonacciRetracementsForRange(series, startIndex, endIndex) {
    return Indicators.calculateFibonacciRetracementsForRange(
      series,
      startIndex,
      endIndex
    );
  }

  calculateStochastic(series, period, smoothPeriod) {
    return Indicators.calculateStochastic(series, period, smoothPeriod);
  }

  calculateStdDevIndicator(series, period) {
    return Indicators.calculateStdDevIndicator(series, period);
  }

  calculateADX(series, period) {
    return Indicators.calculateADX(series, period);
  }

  calculateChaikinOsc(series, shortPeriod, longPeriod) {
    return Indicators.calculateChaikinOsc(series, shortPeriod, longPeriod);
  }

  calculateEMAFromArray(arr, period) {
    return Indicators.calculateEMAFromArray(arr, period);
  }

  calculateSMAFromArray(arr, period) {
    return Indicators.calculateSMAFromArray(arr, period);
  }

  calculateBBPercent(series, lower, upper) {
    return Indicators.calculateBBPercent(series, lower, upper);
  }

  calculateBBWidth(series, middle, upper, lower) {
    return Indicators.calculateBBWidth(series, middle, upper, lower);
  }

  calculateLinearRegression(series, period) {
    return Indicators.calculateLinearRegression(series, period);
  }

  calculateIchimoku(series) {
    return Indicators.calculateIchimoku(series);
  }

  calculateAcceleratorOsc(series, period) {
    return Indicators.calculateAcceleratorOsc(series, period);
  }

  calculateCCI(series, period) {
    return Indicators.calculateCCI(series, period);
  }

  calculateTSI(series, longPeriod, shortPeriod) {
    return Indicators.calculateTSI(series, longPeriod, shortPeriod);
  }
}
