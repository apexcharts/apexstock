import SettingsControl from "../components/SettingsControl";
import XAxis from "../components/XAxis";
import Utils from "../utils/Utils";
import ThemeManager from "./ThemeManager";

/** The chart types the switch offers, in menu order. */
const CHART_TYPES = [
  {
    id: "candlestick",
    name: "Candlestick",
    icon: `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <line x1="6" y1="5" x2="6" y2="19" />
      <rect x="4" y="7" width="4" height="6" fill="currentColor" />
      <line x1="12" y1="5" x2="12" y2="19" />
      <rect x="10" y="12" width="4" height="4" fill="currentColor" />
      <line x1="18" y1="5" x2="18" y2="19" />
      <rect x="16" y="9" width="4" height="5" fill="currentColor" />
    </svg>`,
  },
  {
    id: "heikinashi",
    name: "Heikin-Ashi",
    icon: `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <line x1="5" y1="6" x2="5" y2="13" />
      <rect x="10" y="7" width="4" height="5" fill="currentColor" />
      <line x1="12" y1="8" x2="12" y2="15" />
      <rect x="3" y="9" width="4" height="5" fill="currentColor" />
      <line x1="19" y1="10" x2="19" y2="17" />
      <rect x="17" y="11" width="4" height="5" fill="currentColor" />
    </svg>`,
  },
  {
    id: "renko",
    name: "Renko",
    icon: `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <rect x="3" y="5" width="4" height="4" fill="currentColor" />
      <rect x="7" y="8" width="4" height="4" fill="currentColor" />
      <rect x="11" y="11" width="4" height="4" fill="currentColor" />
      <rect x="15" y="14" width="4" height="4" fill="currentColor" />
    </svg>`,
  },
  {
    id: "ohlc",
    name: "OHLC",
    icon: `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <line x1="6" y1="5" x2="6" y2="19" />
      <line x1="4" y1="7" x2="6" y2="7" />
      <line x1="6" y1="13" x2="8" y2="13" />
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="10" y1="10" x2="12" y2="10" />
      <line x1="12" y1="16" x2="14" y2="16" />
      <line x1="18" y1="5" x2="18" y2="19" />
      <line x1="16" y1="8" x2="18" y2="8" />
      <line x1="18" y1="14" x2="20" y2="14" />
    </svg>`,
  },
  {
    id: "stepline",
    name: "Step Line",
    icon: `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M3 13h4v-4h4v-4h4v8h6" />
    </svg>`,
  },
  {
    id: "line",
    name: "Line",
    icon: `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M3 17l6-6 4 4 8-8"/>
    </svg>`,
  },
  {
    id: "area",
    name: "Area",
    icon: `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M3 17l6-6 4 4 8-8v10H3z" fill="currentColor" fill-opacity="0.2"/>
      <path d="M3 17l6-6 4 4 8-8"/>
    </svg>`,
  },
  {
    id: "bar",
    name: "Column",
    icon: `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <rect x="4" y="8" width="4" height="8" fill="currentColor" stroke="none"/>
      <rect x="10" y="7" width="4" height="9" fill="currentColor" stroke="none"/>
      <rect x="16" y="11" width="4" height="5" fill="currentColor" stroke="none"/>
    </svg>`,
  },
];

/** Types drawn as candles (from the OHLC points or a transform of them). */
const BOX_TYPES = ["candlestick", "heikinashi", "renko", "ohlc"];

/** Types that draw the close as one value per bar, and take a preset's `line`. */
const LINE_TYPES = ["line", "stepline", "area"];

/**
 * ChartSwitch component for ApexStock
 * Allows switching between different chart types (line, area, candle, column, heikin-ashi, renko)
 */
export default class ChartSwitch {
  /**
   * Every type the switch offers, and the values the `chartType` option takes:
   * `"candlestick"`, `"heikinashi"`, `"renko"`, `"ohlc"`, `"stepline"`,
   * `"line"`, `"area"` and `"bar"` (the menu's Column).
   * @type {import("../types.js").ChartType[]}
   */
  static TYPES = /** @type {import("../types.js").ChartType[]} */ (
    CHART_TYPES.map((t) => t.id)
  );

  /**
   * Resolve a `chartType` option to a type the switch offers. Case does not
   * matter. Unset gives `"candlestick"`; an unknown value warns and does too.
   * @param {*} type
   * @returns {import("../types.js").ChartType}
   */
  static resolveType(type) {
    if (type == null || type === "") return "candlestick";
    const id = String(type).toLowerCase();
    if (ChartSwitch.TYPES.includes(id)) {
      return /** @type {import("../types.js").ChartType} */ (id);
    }
    Utils.warn(
      `Unknown chartType "${type}"; using "candlestick". Use one of: ${ChartSwitch.TYPES.join(", ")}.`
    );
    return "candlestick";
  }

  /**
   * @param {ApexCharts} chart - The ApexCharts instance
   * @param {HTMLElement} chartEl - The container element
   * @param {Array} series - The data series
   */
  constructor(ctx) {
    this.ctx = ctx;
    this.chart = ctx.chart;
    this.chartEl = ctx.chartEl;
    this.series = ctx.series;
    this.chartTypes = CHART_TYPES.map((t) => ({ ...t }));
    /**
     * The type on screen. It starts as the type the first render drew (the
     * `chartType` option, or a type a `setState()` before `render()` asked
     * for), so the menu shows it selected and a later switch starts from it.
     * @type {import("../types.js").ChartType}
     */
    this.currentType =
      ctx._firstChartType || ctx.initialChartType || "candlestick";
    this.originalSeries = [...this.series];

    // The price series can carry any user-supplied name (e.g. a ticker symbol).
    // Capture it so switching chart type preserves it, and so the price series
    // is identified by POSITION (index 0) rather than a hard-coded "Price"
    // name below. Matching by name treated any other name as an indicator to
    // keep, leaving the original candles on the chart alongside the new series.
    // A chart built as Heikin-Ashi or Renko names its first series after the
    // transform, so the name the constructor resolved comes first.
    this.priceSeriesName =
      ctx._priceSeriesName ??
      this.chart?.w?.config?.series?.[0]?.name ??
      "Price";

    // Default Renko brick size (in percentage)
    this.renkoBrickSize = 0.3;
    this.renkoSettingsControl = null;
    /**
     * The chart-type menu's listbox, once init() builds it.
     * @type {HTMLElement|null}
     * @private
     */
    this.dropdownEl = null;

    this.init();

    // A chart built as Renko shows its brick-size control from the start, as
    // a switch to Renko does.
    if (this.currentType === "renko") {
      this.initializeRenkoSettings();
      this.renkoSettingsControl.show();
    }
  }

  initializeRenkoSettings() {
    // Create the settings control only if it doesn't exist
    if (!this.renkoSettingsControl) {
      this.renkoSettingsControl = new SettingsControl(this.ctx.chartEl, {
        position: "top-left",
        theme: this.ctx.theme,
        controls: [
          {
            id: "brick-size",
            type: "number",
            label: "Brick Size (%)",
            value: this.renkoBrickSize,
            defaultValue: 0.3,
            min: 0.01,
            max: 10,
            step: 0.01,
            helpText: "Size of each brick as percentage of price",
          },
        ],
        onChange: (controlId, value) => {
          if (controlId === "brick-size") {
            this.renkoBrickSize = value;

            // Redraw the Renko chart with new brick size if currently selected
            if (this.currentType === "renko") this._redraw("renko");
          }
        },
      });
    }
  }

  /**
   * Convert regular candle data to Heikin-Ashi format
   * @param {Array} series - Array of candlestick data points
   * @returns {Array} - Transformed Heikin-Ashi data
   */
  _convertToHeikinAshi(series) {
    if (!series || series.length === 0) return [];

    const result = [];
    let prevHA = null;

    for (let i = 0; i < series.length; i++) {
      const curr = series[i];
      const timestamp = curr.x;
      const [open, high, low, close] = curr.y;

      let haOpen, haClose, haHigh, haLow;

      // Calculate Heikin-Ashi values
      if (prevHA === null) {
        // First candle
        haOpen = (open + close) / 2;
        haClose = (open + high + low + close) / 4;
        haHigh = Math.max(high, haOpen, haClose);
        haLow = Math.min(low, haOpen, haClose);
      } else {
        // Subsequent candles
        haOpen = (prevHA.open + prevHA.close) / 2;
        haClose = (open + high + low + close) / 4;
        haHigh = Math.max(high, haOpen, haClose);
        haLow = Math.min(low, haOpen, haClose);
      }

      const haPoint = {
        x: timestamp,
        y: [haOpen, haHigh, haLow, haClose],
        open: haOpen,
        close: haClose,
      };

      result.push(haPoint);
      prevHA = haPoint;
    }

    return result;
  }

  /**
   * Convert regular candle data to Renko format, one slot per original bar.
   *
   * Bricks form from the closes, `brickSize` percent of the first close each:
   * a move of one brick or more in the current direction adds that many, a
   * move of two or more against it reverses. The bricks a bar forms are drawn
   * from that bar's slot on, one brick per slot, into the empty slots before
   * the next bar that forms any. When a bar forms more bricks than that leaves
   * room for, the last slot it has holds the rest as one candle spanning them,
   * so the bricks never fall behind the bars they formed on and the last one
   * always ends within a brick of the last close. (Spilling every brick into
   * the next free slot let a volatile series fall weeks behind, and the bricks
   * past the last slot were dropped: on 40 years of daily WTI closes the last
   * brick read $20.96 against a last close of $89.53.)
   *
   * @param {Array} series - Array of candlestick data points
   * @param {number} brickSize - Brick size in percentage of the price
   * @returns {Array} - Transformed Renko data with same length as original series
   */
  _convertToRenko(series, brickSize = 1) {
    if (!series || series.length === 0) return [];

    const n = series.length;
    const empty = (i) => ({ x: series[i].x, y: null, open: null, close: null });
    const candle = (i, open, close) => ({
      x: series[i].x,
      y: [open, Math.max(open, close), Math.min(open, close), close],
      open,
      close,
    });
    const result = new Array(n).fill(null);

    // Get initial price from the first candle close
    const firstClose = series[0].y[3];
    result[0] = candle(0, firstClose, firstClose);

    // Brick size as a percentage of the first close. A first close at or
    // below zero (a contract that settled negative) sizes it from the size of
    // the price instead; with no usable size there are no bricks to draw.
    let base = Math.abs(firstClose);
    if (!(base > 0) || !Number.isFinite(base)) {
      const usable = series.find(
        (p) => p && p.y && Number.isFinite(p.y[3]) && p.y[3] !== 0
      );
      base = usable ? Math.abs(usable.y[3]) : 0;
    }
    const absoluteBrickSize = (brickSize / 100) * base;
    if (!(absoluteBrickSize > 0) || !Number.isFinite(absoluteBrickSize)) {
      for (let i = 1; i < n; i++) result[i] = empty(i);
      return result;
    }

    // Draw one bar's bricks into its `room` slots (see above).
    const place = (group, room) => {
      const { at, bricks } = group;
      const singles = bricks.length <= room ? bricks.length : room - 1;
      for (let k = 0; k < singles; k++) {
        result[at + k] = candle(at + k, bricks[k][0], bricks[k][1]);
      }
      if (singles < bricks.length) {
        const slot = at + singles;
        result[slot] = candle(
          slot,
          bricks[singles][0],
          bricks[bricks.length - 1][1]
        );
      }
    };

    let currentBrickClose = firstClose;
    let lastDirection = 0; // 0: initial, 1: up, -1: down
    let pending = null; // the last bar that formed bricks, not yet drawn

    for (let i = 1; i < n; i++) {
      const currClose = series[i].y[3];
      if (!Number.isFinite(currClose)) continue;
      const priceDiff = currClose - currentBrickClose;
      if (Math.abs(priceDiff) < absoluteBrickSize) continue;

      const numBricks = Math.floor(Math.abs(priceDiff) / absoluteBrickSize);
      const direction = priceDiff > 0 ? 1 : -1;
      // A move in the same direction adds its bricks; a reversal needs at
      // least two bricks' worth.
      const forms =
        lastDirection === 0 || direction === lastDirection || numBricks >= 2;
      if (forms) {
        const bricks = [];
        for (let j = 0; j < numBricks; j++) {
          const open = currentBrickClose;
          currentBrickClose = open + direction * absoluteBrickSize;
          bricks.push([open, currentBrickClose]);
        }
        if (pending) place(pending, i - pending.at);
        pending = { at: i, bricks };
      }
      lastDirection = direction;
    }
    if (pending) place(pending, n - pending.at);

    // Bars without a brick keep their timestamp with no price action.
    for (let i = 0; i < n; i++) {
      if (result[i] === null) result[i] = empty(i);
    }
    return result;
  }

  /**
   * Generate tooltip content for box-style charts (candlestick, Heikin-Ashi, Renko)
   * @param {Object} w - ApexCharts w object
   * @param {number} seriesIndex - Series index
   * @param {number} dataPointIndex - Data point index
   * @param {Array} labels - Array of labels for OHLC values
   * @param {string} chartType - Chart type
   * @returns {string} - HTML content for tooltip
   */
  _getBoxTooltip(w, seriesIndex, dataPointIndex, labels, chartType) {
    const o = w.globals.seriesCandleO[seriesIndex][dataPointIndex];
    const h = w.globals.seriesCandleH[seriesIndex][dataPointIndex];
    const m = w.globals.seriesCandleM
      ? w.globals.seriesCandleM[seriesIndex][dataPointIndex]
      : null;
    const l = w.globals.seriesCandleL[seriesIndex][dataPointIndex];
    const c = w.globals.seriesCandleC[seriesIndex][dataPointIndex];

    if (
      o === null ||
      o === undefined ||
      h === null ||
      l === null ||
      c === null
    ) {
      return ""; // Return empty tooltip for null values
    }

    if (
      w.config.series[seriesIndex].type &&
      w.config.series[seriesIndex].type !== chartType
    ) {
      return `<div class="apexcharts-custom-tooltip">
        ${
          w.config.series[seriesIndex].name
            ? w.config.series[seriesIndex].name
            : "series-" + (seriesIndex + 1)
        }: <strong>${w.globals.series[seriesIndex][dataPointIndex]}</strong>
      </div>`;
    } else {
      return (
        `<div class="apexcharts-tooltip-box apexcharts-tooltip-${w.config.chart.type}">` +
        `<div>${labels[0]}: <span class="value">` +
        o.toFixed(2) +
        "</span></div>" +
        `<div>${labels[1]}: <span class="value">` +
        h.toFixed(2) +
        "</span></div>" +
        (m
          ? `<div>${labels[2]}: <span class="value">` +
            m.toFixed(2) +
            "</span></div>"
          : "") +
        `<div>${labels[3]}: <span class="value">` +
        l.toFixed(2) +
        "</span></div>" +
        `<div>${labels[4]}: <span class="value">` +
        c.toFixed(2) +
        "</span></div>" +
        "</div>"
      );
    }
  }

  /**
   * The ApexCharts options that draw the price as `type`: the series, the
   * ApexCharts chart type, the tooltip, the candle colors, the line curve and
   * the fill. The one source for a switch, for the first render (the
   * `chartType` option) and for a theme change, so all three draw a type the
   * same way.
   *
   * - The curve is the page's `stroke.curve` when it set one, else
   *   `"monotoneCubic"` (a step line always steps).
   * - The tooltip is the page's `tooltip.custom` when it set one, else the
   *   OHLC box for the candle types and {@link ChartSwitch.valueTooltip} for
   *   the others.
   * - The line, step line and area take a preset's `line` color as
   *   `colors`, unless the page passed `colors`; a payload after one was sent
   *   and no longer applies carries `colors: undefined`
   *   ({@link ThemeManager#lineColors}).
   * @param {object} ctx - The ApexStock instance.
   * @param {string} type - One of {@link ChartSwitch.TYPES}.
   * @param {{series: Array, name?: string, indicators?: Array, renkoBrickSize?: number}} src
   *   The OHLC points, the price series' name, the overlay series to keep
   *   after it, and the Renko brick size in percent.
   * @returns {object} An ApexCharts options object.
   */
  static buildOptions(ctx, type, src) {
    const points = src.series || [];
    const name = src.name ?? "Price";
    const brick = src.renkoBrickSize ?? 0.3;
    const closes = () => points.map((p) => ({ x: p.x, y: p.y[3] }));
    const proto = ChartSwitch.prototype;

    let price;
    if (type === "heikinashi") {
      price = {
        name: "Heikin-Ashi",
        type: "candlestick",
        data: proto._convertToHeikinAshi(points),
      };
    } else if (type === "renko") {
      price = {
        name: "Renko",
        type: "candlestick",
        data: proto._convertToRenko(points, brick),
      };
    } else if (type === "line" || type === "stepline") {
      price = { name, type: "line", data: closes() };
    } else if (type === "area" || type === "bar") {
      price = { name, type, data: closes() };
    } else {
      // candlestick and ohlc draw the OHLC points as they are.
      price = { name, type: "candlestick", data: points };
    }

    const tm = ctx && ctx.themeManager;
    // The switch has its own green and red in a plain mode; a preset and
    // colors passed to update() win over them, as on the candles.
    const upDown = tm
      ? tm.getUpDown(ThemeManager.SWITCH_UP_DOWN)
      : ThemeManager.SWITCH_UP_DOWN;
    const page = (ctx && ctx._pageOptions) || {};

    const options = {
      series: [price, ...(src.indicators || [])],
      chart: {
        type: BOX_TYPES.includes(type)
          ? "candlestick"
          : type === "stepline"
            ? "line"
            : type,
      },
      tooltip: { custom: ChartSwitch.tooltipFor(ctx, type) },
      plotOptions: {
        candlestick: {
          type,
          colors: { upward: upDown.up, downward: upDown.down },
        },
      },
      stroke: {
        curve:
          type === "stepline"
            ? "stepline"
            : page.curve != null
              ? page.curve
              : "monotoneCubic",
      },
      fill: {
        opacity: type === "area" ? 0.3 : 1,
      },
    };
    if (tm && typeof tm.lineColors === "function") {
      Object.assign(options, tm.lineColors(LINE_TYPES.includes(type)));
    }

    // No value label on every bar: ApexCharts turns data labels on for a
    // column chart by default, which on a price series printed a number over
    // each of thousands of bars and froze the page while it drew them.
    // `dataLabels` the page passed (at construction or to update()) stand.
    if (!("dataLabels" in page)) options.dataLabels = { enabled: false };

    // Renko leaves bars without a brick, so it draws nulls.
    if (type === "renko") {
      options.plotOptions.candlestick.renkoBrickSize = brick;
      options.plotOptions.candlestick.handleNulls = true;
      options.tooltip.x = {
        format: "dd MMM yyyy",
        formatter: function (val) {
          return new Date(val).toLocaleString();
        },
      };
    }
    return options;
  }

  /**
   * The `tooltip.custom` a type draws with: the page's own when it passed one
   * (it always wins), else the OHLC box for the candle types and
   * {@link ChartSwitch.valueTooltip} for line, step line, area and column.
   * @param {object} ctx - The ApexStock instance.
   * @param {string} type
   * @returns {Function|Function[]}
   * @private
   */
  static tooltipFor(ctx, type) {
    const own = ctx && ctx._pageOptions && ctx._pageOptions.tooltipCustom;
    if (typeof own === "function" || Array.isArray(own)) return own;

    let labels = ["Open", "High", "", "Low", "Close"];
    if (type === "heikinashi") {
      labels = ["HA-Open", "HA-High", "", "HA-Low", "HA-Close"];
    } else if (type === "renko") {
      labels = ["Renko-Open", "Renko-High", "", "Renko-Low", "Renko-Close"];
    }

    return ({ seriesIndex, dataPointIndex, w }) => {
      if (!BOX_TYPES.includes(type)) {
        return ChartSwitch.valueTooltip(ctx, w, seriesIndex, dataPointIndex);
      }
      // No tooltip on a Renko bar that has no brick.
      if (
        type === "renko" &&
        !w.globals.seriesCandleO[seriesIndex][dataPointIndex]
      ) {
        return "";
      }
      return ChartSwitch.prototype._getBoxTooltip(
        w,
        seriesIndex,
        dataPointIndex,
        labels,
        "candlestick"
      );
    };
  }

  /**
   * The tooltip of a type that draws one value per bar (line, step line, area,
   * column): the bar's date over the series name and value. The date is the
   * page's `tooltip.x.formatter` when it passed one, else the bar's date as
   * the x-axis crosshair label prints it. The value goes through
   * {@link ChartSwitch.valueFormatter}, else two decimals.
   * @param {object} ctx - The ApexStock instance.
   * @param {object} w - The ApexCharts `w` object.
   * @param {number} seriesIndex
   * @param {number} dataPointIndex
   * @returns {string} The tooltip HTML, or "" for a bar with no value.
   * @private
   */
  static valueTooltip(ctx, w, seriesIndex, dataPointIndex) {
    const g = w.globals;
    const row = g.series && g.series[seriesIndex];
    const value = row ? row[dataPointIndex] : null;
    if (value == null || !Number.isFinite(Number(value))) return "";

    const args = { series: g.series, seriesIndex, dataPointIndex, w };
    const page = (ctx && ctx._pageOptions) || {};
    const x = ChartSwitch.barX(ctx, w, seriesIndex, dataPointIndex);
    const date =
      typeof page.tooltipX === "function"
        ? page.tooltipX(x, args)
        : ChartSwitch.formatBarDate(ctx, x);
    const format = ChartSwitch.valueFormatter(ctx, w, seriesIndex);
    const text = format ? format(value, args) : Number(value).toFixed(2);
    const s = (w.config.series && w.config.series[seriesIndex]) || {};
    const name = s.name ? s.name : "series-" + (seriesIndex + 1);

    return (
      '<div class="apexcharts-custom-tooltip apexstock-value-tooltip">' +
      (date != null && date !== ""
        ? `<div class="apexstock-tooltip-date">${date}</div>`
        : "") +
      `<div>${name}: <strong>${text}</strong></div>` +
      "</div>"
    );
  }

  /**
   * The x of a hovered bar: the data point's own `x` (so a decimated series
   * still reads the right bar), else ApexCharts' parsed x, else the OHLC
   * point at that index.
   * @param {object} ctx - The ApexStock instance.
   * @param {object} w - The ApexCharts `w` object.
   * @param {number} seriesIndex
   * @param {number} dataPointIndex
   * @returns {*}
   * @private
   */
  static barX(ctx, w, seriesIndex, dataPointIndex) {
    const s = w.config.series && w.config.series[seriesIndex];
    const point = s && Array.isArray(s.data) ? s.data[dataPointIndex] : null;
    if (point && typeof point === "object" && !Array.isArray(point)) {
      if (point.x != null) return point.x;
    }
    const xs = w.globals.seriesX && w.globals.seriesX[seriesIndex];
    if (xs && xs[dataPointIndex] != null) return xs[dataPointIndex];
    const bar = ctx && ctx.series && ctx.series[dataPointIndex];
    return bar ? bar.x : null;
  }

  /**
   * A bar's date as the x-axis crosshair label prints it (the same format and
   * the same clock, see {@link XAxis#formatAxisDate}), so the tooltip and the
   * label never disagree: a daily bar stamped at UTC midnight shows its own
   * day in every time zone. A value that is not a date prints as it is.
   * @param {object} ctx - The ApexStock instance.
   * @param {*} x
   * @returns {string}
   * @private
   */
  static formatBarDate(ctx, x) {
    if (x == null) return "";
    const date = x instanceof Date ? x : new Date(x);
    if (Number.isNaN(date.getTime())) return String(x);
    const axis = ctx && ctx.xaxis;
    if (
      axis &&
      typeof axis.formatAxisDate === "function" &&
      typeof axis.crosshairFormat === "function"
    ) {
      return axis.formatAxisDate(date, axis.crosshairFormat());
    }
    const format = "MMM DD, YYYY";
    return XAxis.prototype.formatDate(
      date,
      format,
      XAxis.isUTCDay(date, format)
    );
  }

  /**
   * The formatter for a value in the line tooltip, or null for two decimals:
   * the page's `tooltip.y.formatter` (one per series when it is an array),
   * else the formatter of the axis a comparison line sits on, else the
   * page's `yaxis.labels.formatter`. ApexStock's own axis formatters (its
   * default and the price-scale modes) are not the page's and do not count.
   * @param {object} ctx - The ApexStock instance.
   * @param {object} w - The ApexCharts `w` object.
   * @param {number} seriesIndex
   * @returns {Function|null}
   * @private
   */
  static valueFormatter(ctx, w, seriesIndex) {
    const page = (ctx && ctx._pageOptions) || {};
    const ty = Array.isArray(page.tooltipY)
      ? page.tooltipY[seriesIndex]
      : page.tooltipY;
    if (ty && typeof ty.formatter === "function") return ty.formatter;

    // A comparison line sits on its own axis, labelled for its mode.
    const map = w.globals.seriesYAxisReverseMap;
    const axisIndex = map && map[seriesIndex] != null ? map[seriesIndex] : 0;
    if (axisIndex > 0) {
      const axis = Array.isArray(w.config.yaxis)
        ? w.config.yaxis[axisIndex]
        : null;
      const f = axis && axis.labels && axis.labels.formatter;
      if (typeof f === "function") return f;
    }
    return typeof page.yFormatter === "function" ? page.yFormatter : null;
  }

  /**
   * Initialize the chart type dropdown
   */
  init() {
    // Create the dropdown wrapper
    const chartSwitchWrapper = document.createElement("div");
    chartSwitchWrapper.classList.add("apexstock-chart-type-wrapper");

    // Create the trigger button
    const trigger = document.createElement("button");
    trigger.classList.add("apexstock-chart-type-trigger");
    trigger.innerHTML =
      '<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg>';
    trigger.title = "Change Chart Type";

    chartSwitchWrapper.appendChild(trigger);

    // Create the dropdown container
    const dropdown = document.createElement("div");
    dropdown.classList.add("apexstock-chart-type-dropdown");
    dropdown.setAttribute("role", "listbox");
    dropdown.setAttribute("aria-label", "Chart type");

    // The trigger is a <button> (already focusable; Enter/Space natively fire
    // click), so we only add the ARIA state + ArrowDown/Escape below.
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-expanded", "false");

    // Select a chart type (shared by mouse click and keyboard). The switch
    // marks the selection itself, so a programmatic switch shows it too.
    this.dropdownEl = dropdown;
    const selectType = (option) => {
      this._change(option.dataset.type, "menu");
    };

    // Add chart type options to dropdown
    this.chartTypes.forEach((type) => {
      const option = document.createElement("div");
      option.classList.add("apexstock-chart-type-option");
      option.dataset.type = type.id;
      option.setAttribute("role", "option");
      option.setAttribute("tabindex", "-1");
      option.innerHTML = `<span class="chart-icon">${type.icon}</span><span class="chart-text">${type.name}</span>`;

      // Highlight the currently selected chart type
      const isActive = type.id === this.currentType;
      if (isActive) option.classList.add("active");
      option.setAttribute("aria-selected", isActive ? "true" : "false");

      option.addEventListener("click", () => {
        selectType(option);
        closeDropdown();
      });

      dropdown.appendChild(option);
    });

    chartSwitchWrapper.appendChild(dropdown);

    // --- Open/close + keyboard (ARIA listbox pattern) ---
    const getOptions = () =>
      Array.from(dropdown.querySelectorAll(".apexstock-chart-type-option"));
    const isOpen = () => dropdown.style.display === "block";
    const focusOption = (idx) => {
      const opts = getOptions();
      if (!opts.length) return;
      const i = Math.max(0, Math.min(idx, opts.length - 1));
      opts.forEach((o, n) => o.setAttribute("tabindex", n === i ? "0" : "-1"));
      opts[i].focus();
    };
    const closeDropdown = (returnFocus) => {
      dropdown.style.display = "none";
      trigger.setAttribute("aria-expanded", "false");
      if (returnFocus) trigger.focus();
    };
    const openDropdown = (focusActive) => {
      dropdown.style.display = "block";
      trigger.setAttribute("aria-expanded", "true");
      if (focusActive) {
        const opts = getOptions();
        const sel = opts.findIndex((o) => o.classList.contains("active"));
        focusOption(sel >= 0 ? sel : 0);
      }
    };

    // Toggle dropdown on trigger click (Enter/Space reach here via the button).
    trigger.addEventListener("click", () => {
      if (isOpen()) closeDropdown();
      else openDropdown(false);
    });
    trigger.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        openDropdown(true);
      } else if (e.key === "Escape" && isOpen()) {
        e.preventDefault();
        closeDropdown();
      }
    });

    // Arrow / Home / End / Enter / Space / Escape / Tab within the listbox.
    dropdown.addEventListener("keydown", (e) => {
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
          if (current >= 0) {
            selectType(opts[current]);
            closeDropdown(true);
          }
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

    // Close dropdown when clicking outside. Keep a reference so it can be
    // removed on destroy() (otherwise it leaks across SPA unmounts).
    this._boundOutsideClick = (e) => {
      if (!chartSwitchWrapper.contains(e.target)) {
        closeDropdown();
      }
    };
    document.addEventListener("click", this._boundOutsideClick);

    // Find the toolbar or parent element to insert the chart type dropdown
    // Look for the export button to position this next to it
    const toolbarEl = this.ctx.primaryToolbarLeft;
    if (toolbarEl) {
      toolbarEl.insertBefore(chartSwitchWrapper, toolbarEl.firstChild);
    }
  }

  updateTheme(theme) {
    if (this.renkoSettingsControl) {
      this.renkoSettingsControl.updateTheme(theme);
    }
  }

  /**
   * Change the chart type. Marks the type selected in the menu, so a switch
   * made from code (or by `setState`) shows there too.
   *
   * The chart is redrawn asynchronously, and the window on screen before the
   * switch is put back once it is, unless a newer window was asked for in the
   * meantime (`setState` applying its zoom, `setVisibleRange`): then that one
   * is put back, and while a range animation runs, nothing is.
   * A switch to another type fires `chartTypeChange` with `source: "api"`.
   * @param {string} type - One of {@link ChartSwitch.TYPES}, in any case. An
   *   unknown type warns and leaves the chart as it is.
   * @returns {Promise<void>|undefined} Settles once the switch is drawn and
   *   its window restored; undefined when nothing was switched.
   */
  changeChartType(type) {
    return this._change(type, "api");
  }

  /**
   * Draw the type on screen again (a new Renko brick size, a redraw after
   * `update()`), or `type` in its place, without reporting a change: the
   * caller reports one when there is one ({@link _emitChange}).
   * @param {import("../types.js").ChartType} type
   * @returns {Promise<void>|undefined}
   * @private
   */
  _redraw(type) {
    this.currentType = null;
    return this._change(type, null);
  }

  /**
   * Fire `chartTypeChange` for a switch from `from` to `type`, unless the
   * type is the same.
   * @param {*} from - The type before the switch.
   * @param {import("../types.js").ChartType} type
   * @param {"menu"|"api"|"state"} source
   * @private
   */
  _emitChange(from, type, source) {
    if (from === type) return;
    const emitter = this.ctx && this.ctx._emitter;
    if (emitter) emitter.emit("chartTypeChange", { type, source });
  }

  /**
   * {@link changeChartType}, reporting the switch as from `source`, or not at
   * all when `source` is null (a redraw).
   * @param {string} type
   * @param {"menu"|"api"|"state"|null} source
   * @returns {Promise<void>|undefined}
   * @private
   */
  _change(type, source) {
    // Case does not matter, as for the `chartType` option and update(): a
    // state saved as "Line" restores the same type before and after render.
    if (typeof type === "string") type = type.toLowerCase();
    if (type === this.currentType) return undefined;
    if (!ChartSwitch.TYPES.includes(type)) {
      Utils.warn(
        `Unknown chart type "${type}". Use one of: ${ChartSwitch.TYPES.join(", ")}.`
      );
      return undefined;
    }
    this.originalSeries = [...this.ctx.series];

    // Save current zoom state before changing chart type
    const zoomState = this.ctx.getCurrentZoomState();
    const request = this.ctx._zoomRequest;
    const seq = request ? request.seq : 0;

    // Collapse comparison to a single axis before the series-replacing update;
    // rebuilt in the .then() below (its lines are carried over meanwhile).
    const cmpActive = this.ctx.comparison && this.ctx.comparison.isActive();
    if (cmpActive) this.ctx.comparison.suspend();

    const from = this.currentType;
    this.currentType = type;
    this._syncSelection();

    if (type === "renko") {
      this.initializeRenkoSettings();
      this.renkoSettingsControl.show();
    } else if (this.renkoSettingsControl) {
      this.renkoSettingsControl.hide();
    }

    // Keep any overlay indicators (SMA, EMA, Bollinger, ...) that share the
    // main pane. The price series is always at index 0 and overlays are
    // appended after it (see IndicatorHandlers), so everything from index 1 on
    // is an indicator to carry over. Identifying the price series by position
    // rather than by name is what prevents a user-named series (e.g. a ticker)
    // from being mistaken for an indicator and duplicated on every switch.
    const indicators = this.chart.w.config.series.slice(1);

    const chartOptions = ChartSwitch.buildOptions(this.ctx, type, {
      series: this.originalSeries,
      name: this.priceSeriesName,
      indicators,
      renkoBrickSize: this.renkoBrickSize,
    });

    // Update the chart with new series type
    const pending = this.chart.updateOptions(chartOptions, true, false, false);
    // Reported once the type is on the chart (`currentType`, the menu and
    // `getState()` all name it), before the redraw settles.
    if (source) this._emitChange(from, type, source);
    return Promise.resolve(pending).then(() => {
      // Rebuild comparison (secondary axis) before restoring zoom, then
      // re-apply the annotation-based overlays so they survive the switch.
      if (cmpActive && this.ctx.comparison) this.ctx.comparison.reapply();
      const ctx = this.ctx;
      const latest = ctx._zoomRequest;
      const animating = !!(ctx._rangeAnimator && ctx._rangeAnimator.active);
      // The window put back was reported already (the one before the switch,
      // or one asked for since, which reported itself), so putting it back
      // does not fire `rangeChange` again.
      const restore = (w) =>
        typeof ctx._restoreWindow === "function"
          ? ctx._restoreWindow(w)
          : ctx.applyZoomToAllCharts(w);
      if (latest && latest.seq !== seq) {
        // A window asked for during the switch wins over the one before it.
        if (!animating) restore(latest);
      } else if (!animating) {
        restore(zoomState);
      }
      if (ctx.tradingOverlays) ctx.tradingOverlays.reapply();
      if (ctx.annotations) ctx.annotations.reapply();
    });
  }

  /**
   * Write the type on screen, and the data on screen, into an options payload
   * that redraws the main chart from its candlestick base (a theme change), so
   * the chart keeps both. The base holds the construction data, so on
   * candlestick only the price's data is replaced with the current bars (what
   * `update({ series })` and `appendData()` left); every other type is drawn
   * from the current bars as a switch draws it. Overlays are not carried: the
   * caller rebuilds them.
   * @param {object} options - The payload, mutated in place.
   * @returns {object} the same object.
   * @private
   */
  applyCurrentType(options) {
    const type = this.currentType;
    if (!options || !type) return options;
    if (type === "candlestick") {
      if (Array.isArray(options.series) && options.series.length) {
        options.series = options.series.map((s, i) =>
          i === 0 ? { ...s, data: this.ctx.series } : s
        );
      }
      return options;
    }
    const own = ChartSwitch.buildOptions(this.ctx, type, {
      series: this.ctx.series,
      name: this.priceSeriesName,
      renkoBrickSize: this.renkoBrickSize,
    });
    options.series = own.series;
    options.chart = { ...options.chart, ...own.chart };
    options.tooltip = { ...options.tooltip, ...own.tooltip };
    options.plotOptions = {
      ...options.plotOptions,
      candlestick: {
        ...(options.plotOptions && options.plotOptions.candlestick),
        ...own.plotOptions.candlestick,
      },
    };
    options.stroke = { ...options.stroke, ...own.stroke };
    options.fill = { ...options.fill, ...own.fill };
    if ("colors" in own) options.colors = own.colors;
    if ("dataLabels" in own) options.dataLabels = own.dataLabels;
    return options;
  }

  /**
   * Mark the current type selected in the menu (class and `aria-selected`).
   * @private
   */
  _syncSelection() {
    const dropdown = this.dropdownEl;
    if (!dropdown) return;
    dropdown.querySelectorAll(".apexstock-chart-type-option").forEach((el) => {
      const on = el.dataset.type === this.currentType;
      el.classList.toggle("active", on);
      el.setAttribute("aria-selected", on ? "true" : "false");
    });
  }

  destroy() {
    if (this._boundOutsideClick) {
      document.removeEventListener("click", this._boundOutsideClick);
      this._boundOutsideClick = null;
    }
    if (this.renkoSettingsControl) {
      this.renkoSettingsControl.destroy();
      this.renkoSettingsControl = null;
    }
  }
}
