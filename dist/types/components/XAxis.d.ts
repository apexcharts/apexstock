/**
 * Custom X-Axis component for ApexStock
 * Provides a customizable time-based X-axis that adapts to different zoom levels
 */
export default class XAxis {
    /**
     * A comparable key for an x window.
     * @param {{min: number, max: number}|null|undefined} range
     * @returns {string}
     * @private
     */
    private static _windowKey;
    /**
     * Build one axis tick: a mark and its label, positioned at `left`.
     *
     * The colors live in the stylesheet rather than being read from
     * `context.colors` here. Ticks are only rebuilt on a render, so an inline
     * color meant a theme switch left the labels in the old palette until the
     * next zoom or pan: after switching to dark they stayed near-black on the
     * dark strip.
     *
     * @param {string} label - The formatted date.
     * @param {string} left - CSS left offset (a percentage).
     * @returns {HTMLDivElement}
     */
    static buildTick(label: string, left: string): HTMLDivElement;
    /**
     * Whether a chart's series has intraday bars, as its x-axis decides it: the
     * axis's cached answer once the axis is built, else worked out from the
     * series. For the surfaces that print a bar's day off the axis (a marker
     * card, the analysis panel), so they read the same clock it does.
     * @param {object} ctx - The ApexStock instance.
     * @returns {boolean}
     * @private
     */
    private static isIntradayChart;
    /**
     * Whether `date` is a whole UTC day shown at day level: `format` has no
     * time of day and `date` is exactly UTC midnight.
     * @param {Date} date
     * @param {string} format
     * @returns {boolean}
     * @private
     */
    private static isUTCDay;
    /**
     * Whether consecutive bars sit less than a day apart. A gap of 20 hours or
     * more is a day's: two bars at local midnight either side of a spring-forward
     * clock change are 23 hours apart, and are still daily bars (the 20-hour
     * line is the one the range statistics infer a daily series from).
     * @param {Array<{x: *}>} series
     * @returns {boolean}
     */
    static hasIntradayBars(series: Array<{
        x: any;
    }>): boolean;
    /**
     * Creates a new XAxis instance
     * @param {import("../ApexStock.js").default} context - The ApexStock instance
     */
    constructor(context: import("../ApexStock.js").default);
    context: import("../ApexStock.js").default;
    axisElement: HTMLDivElement;
    ticksContainer: HTMLDivElement;
    tooltipElement: HTMLDivElement;
    resizeObserver: ResizeObserver;
    mouseTracker: any;
    isPanning: boolean;
    /**
     * The x window the chip's date was read in (see handleMouseMove).
     * @private
     */
    private _chipWindow;
    /**
     * The series the intraday answer was worked out for, and the answer
     * (see _isIntraday).
     * @private
     */
    private _intradayKey;
    /** @private */
    private _intradayValue;
    /**
     * Set up listeners for window resize and chart container size changes
     */
    setupResizeListener(): void;
    _boundWindowResize: (...args: any[]) => void;
    /**
     * Sets up mouse tracking for the tooltip
     */
    setupMouseTracking(): void;
    /**
     * Handles mouse movement and updates tooltip position and content
     * @param {MouseEvent} e - Mouse event
     */
    handleMouseMove(e: MouseEvent): void;
    handleMouseLeave(): void;
    handleMouseDown(e: any): void;
    handleMouseUp(e: any): void;
    /**
     * Updates event listeners for all charts when indicators change
     * This method should be called whenever indicators are added or removed
     */
    updateEventListeners(): void;
    _listenerTargets: any[];
    /**
     * Removes all event listeners from main chart and indicator charts
     */
    removeAllEventListeners(): void;
    /**
     * Finds the data point index that the user is currently hovering over
     * @param {number} relativePercent - Mouse position as percentage of chart width
     * @returns {number|null} - Data point index or null if not found
     */
    findNearestDataPointIndex(relativePercent: number): number | null;
    /**
     * Gets the timestamp for a data point
     * @param {number} index - Data point index
     * @returns {number} - Timestamp in milliseconds
     */
    getDataPointTimestamp(index: number): number;
    /**
     * Creates the DOM elements for the x-axis
     */
    createAxisElement(): void;
    /**
     * Updates the position and width of the X-axis to align with the chart area
     */
    updatePosition(): void;
    ensureXAxisIsLast(): void;
    /**
     * Determines the appropriate tick interval based on the current range
     * @returns {Object} The tick interval and format information
     */
    getTickInterval(): any;
    /**
     * The crosshair label's date format, chosen from the data's own bar spacing.
     *
     * Deliberately not from the zoom level: minute bars are still minute bars
     * when the view is zoomed out to a year. And a daily series carries one
     * timestamp per day, so printing a time on it is noise at best. With bars
     * stamped at UTC midnight and read in any other zone it is worse than noise:
     * a bar that is simply March 5th was labelled "Mar 05, 2024 05:30".
     *
     * Cached on the series identity, since this runs on every pointer move.
     *
     * @returns {string} A format string for {@link XAxis#formatDate}.
     */
    crosshairFormat(): string;
    /**
     * {@link XAxis.hasIntradayBars} for this chart's series, cached on the
     * series' length and ends, since it runs on every pointer move.
     * @returns {boolean}
     * @private
     */
    private _isIntraday;
    /**
     * Format a date the axis shows: a tick, the crosshair label, a tooltip's
     * bar date. Like {@link XAxis#formatDate}, except that a date shown without
     * a time of day, on a series with no intraday bars, that sits exactly at
     * UTC midnight reads on the UTC clock.
     *
     * A daily bar names a calendar day. Stamped at UTC midnight (`Date.UTC`, an
     * ISO date string, `fromArrays` with ISO dates) it is that UTC day, which
     * the local clock showed as the day before anywhere west of UTC: the
     * 2020-04-20 bar read "Apr 19, 2020" in New York. Stamped at local midnight
     * (`new Date(y, m, d)`) it is not at UTC midnight outside UTC, so it keeps
     * the local clock, which shows its day everywhere. Intraday bars and any
     * format with a time keep the local clock, as before.
     *
     * @param {Date} date
     * @param {string} format - A format string for {@link XAxis#formatDate}.
     * @returns {string}
     * @private
     */
    private formatAxisDate;
    /**
     * Formats a date according to the specified format
     * @param {Date} date - The date to format
     * @param {string} format - The format string
     * @param {boolean} [utc=false] - Read the date on the UTC clock instead of
     *   the local one. {@link XAxis#formatAxisDate} decides it for axis dates.
     * @returns {string} The formatted date string
     */
    formatDate(date: Date, format: string, utc?: boolean): string;
    /**
     * Calculates tick positions and values
     * @returns {Array} Array of tick objects with position and label
     */
    calculateTicks(): any[];
    /**
     * Generates ticks with a specific interval
     * @param {number} min - The minimum timestamp
     * @param {number} max - The maximum timestamp
     * @param {number} interval - The interval between ticks in milliseconds
     * @param {string} format - The date format to use
     * @returns {Array} Array of tick objects
     */
    generateTicksWithInterval(min: number, max: number, interval: number, format: string): any[];
    /**
     * Generates evenly spaced ticks regardless of time intervals
     * @param {number} min - The minimum timestamp
     * @param {number} max - The maximum timestamp
     * @param {number} count - The number of ticks to generate
     * @param {string} format - The date format to use
     * @returns {Array} Array of tick objects
     */
    generateEvenlySpacedTicks(min: number, max: number, count: number, format: string): any[];
    /**
     * Renders the x-axis with tick marks
     */
    render(): void;
    /**
     * Updates the x-axis height and visibility based on chart configuration
     */
    updateHeight(): void;
    /**
     * Clean up resources and event listeners
     */
    destroy(): void;
}
