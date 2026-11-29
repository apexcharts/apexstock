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
    static TYPES: import("../types.js").ChartType[];
    /**
     * Resolve a `chartType` option to a type the switch offers. Case does not
     * matter. Unset gives `"candlestick"`; an unknown value warns and does too.
     * @param {*} type
     * @returns {import("../types.js").ChartType}
     */
    static resolveType(type: any): import("../types.js").ChartType;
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
    static buildOptions(ctx: object, type: string, src: {
        series: any[];
        name?: string;
        indicators?: any[];
        renkoBrickSize?: number;
    }): object;
    /**
     * The `tooltip.custom` a type draws with: the page's own when it passed one
     * (it always wins), else the OHLC box for the candle types and
     * {@link ChartSwitch.valueTooltip} for line, step line, area and column.
     * @param {object} ctx - The ApexStock instance.
     * @param {string} type
     * @returns {Function|Function[]}
     * @private
     */
    private static tooltipFor;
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
    private static valueTooltip;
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
    private static barX;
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
    private static formatBarDate;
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
    private static valueFormatter;
    /**
     * @param {ApexCharts} chart - The ApexCharts instance
     * @param {HTMLElement} chartEl - The container element
     * @param {Array} series - The data series
     */
    constructor(ctx: any);
    ctx: any;
    chart: any;
    chartEl: any;
    series: any;
    chartTypes: {
        id: string;
        name: string;
        icon: string;
    }[];
    /**
     * The type on screen. It starts as the type the first render drew (the
     * `chartType` option, or a type a `setState()` before `render()` asked
     * for), so the menu shows it selected and a later switch starts from it.
     * @type {import("../types.js").ChartType}
     */
    currentType: import("../types.js").ChartType;
    originalSeries: any[];
    priceSeriesName: any;
    renkoBrickSize: number;
    renkoSettingsControl: SettingsControl;
    /**
     * The chart-type menu's listbox, once init() builds it.
     * @type {HTMLElement|null}
     * @private
     */
    private dropdownEl;
    initializeRenkoSettings(): void;
    /**
     * Convert regular candle data to Heikin-Ashi format
     * @param {Array} series - Array of candlestick data points
     * @returns {Array} - Transformed Heikin-Ashi data
     */
    _convertToHeikinAshi(series: any[]): any[];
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
    _convertToRenko(series: any[], brickSize?: number): any[];
    /**
     * Generate tooltip content for box-style charts (candlestick, Heikin-Ashi, Renko)
     * @param {Object} w - ApexCharts w object
     * @param {number} seriesIndex - Series index
     * @param {number} dataPointIndex - Data point index
     * @param {Array} labels - Array of labels for OHLC values
     * @param {string} chartType - Chart type
     * @returns {string} - HTML content for tooltip
     */
    _getBoxTooltip(w: any, seriesIndex: number, dataPointIndex: number, labels: any[], chartType: string): string;
    /**
     * Initialize the chart type dropdown
     */
    init(): void;
    _boundOutsideClick: (e: any) => void;
    updateTheme(theme: any): void;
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
    changeChartType(type: string): Promise<void> | undefined;
    /**
     * Draw the type on screen again (a new Renko brick size, a redraw after
     * `update()`), or `type` in its place, without reporting a change: the
     * caller reports one when there is one ({@link _emitChange}).
     * @param {import("../types.js").ChartType} type
     * @returns {Promise<void>|undefined}
     * @private
     */
    private _redraw;
    /**
     * Fire `chartTypeChange` for a switch from `from` to `type`, unless the
     * type is the same.
     * @param {*} from - The type before the switch.
     * @param {import("../types.js").ChartType} type
     * @param {"menu"|"api"|"state"} source
     * @private
     */
    private _emitChange;
    /**
     * {@link changeChartType}, reporting the switch as from `source`, or not at
     * all when `source` is null (a redraw).
     * @param {string} type
     * @param {"menu"|"api"|"state"|null} source
     * @returns {Promise<void>|undefined}
     * @private
     */
    private _change;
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
    private applyCurrentType;
    /**
     * Mark the current type selected in the menu (class and `aria-selected`).
     * @private
     */
    private _syncSelection;
    destroy(): void;
}
import SettingsControl from "../components/SettingsControl";
