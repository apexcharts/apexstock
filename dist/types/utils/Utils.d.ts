export default Utils;
declare class Utils {
    /**
     * When true, suppresses non-error log/warn output. Errors always surface.
     * Consumers can silence library logging via `Utils.silent = true`.
     * @type {boolean}
     */
    static silent: boolean;
    /** @type {string} Prefix prepended to all library log output. */
    static logPrefix: string;
    /**
     * Per-element bounding-rect cache backing {@link cachedRect}. A WeakMap so
     * entries are released when their element is garbage-collected.
     * @type {WeakMap<Element, {rect: DOMRect, time: number}>}
     */
    static _rectCache: WeakMap<Element, {
        rect: DOMRect;
        time: number;
    }>;
    /**
     * Logs an informational message (suppressed when `Utils.silent` is true).
     * @param {...*} args
     */
    static log(...args: any[]): void;
    /**
     * Logs a warning (suppressed when `Utils.silent` is true).
     * @param {...*} args
     */
    static warn(...args: any[]): void;
    /**
     * Logs an error. Always surfaces, even when `Utils.silent` is true.
     * @param {...*} args
     */
    static error(...args: any[]): void;
    /**
     * Compact human format for large counts (volume, market cap): `1.20B`,
     * `3.40M`, `5.60K`. Anything under a thousand is returned as-is.
     * @param {*} val
     * @returns {string} "" when the value is not a finite number.
     */
    static compactNumber(val: any): string;
    static truncateNumber(val: any): any;
    static is(type: any, val: any): boolean;
    static isObject(item: any): boolean;
    static extend(target: any, source: any): any;
    /**
     * Validate and normalize an OHLC series before it enters the chart pipeline.
     * Drops malformed points (a nullish/unparseable `x`, or a `y` that is not an
     * array whose first four entries `[open, high, low, close]` are finite
     * numbers) and guarantees ascending time order (a financial time series is
     * expected sorted; out-of-order input is stably reordered by timestamp).
     *
     * The input array is never mutated. A single, suppressible warning is emitted
     * per problem class (dropped points / reordering) so issues are visible
     * without being fatal — malformed data degrades gracefully instead of
     * throwing deep in an indicator or coordinate calculation.
     *
     * @param {import("../types.js").Series} data - Raw OHLC points.
     * @returns {import("../types.js").Series} A cleaned, time-sorted series (a new
     *   array; the happy path with valid, sorted input returns a shallow copy).
     */
    static normalizeOHLC(data: import("../types.js").Series): import("../types.js").Series;
    /**
     * Coalesces rapid calls into at most one invocation per animation frame,
     * always using the most recent arguments. Useful for high-frequency events
     * (mousemove, scroll) where only the latest state matters.
     *
     * Note: this defers work to a later frame, so it must NOT wrap logic that
     * needs a synchronous `preventDefault()`/`stopPropagation()` — call those
     * before invoking the throttled function.
     *
     * @param {Function} fn - The function to throttle.
     * @returns {Function & { cancel: () => void }} Throttled wrapper exposing
     *   a `cancel()` method that drops any pending frame.
     */
    static rafThrottle(fn: Function): Function & {
        cancel: () => void;
    };
    /**
     * Returns an element's bounding rect, reused within `ttl` ms to avoid forcing
     * a layout reflow on every call (e.g. once per mousemove during a drag). The
     * cache is keyed on the element identity, so a fresh node (an ApexCharts
     * re-render) misses automatically, and it self-corrects after the TTL on
     * scroll / zoom / resize.
     * @param {Element} el
     * @param {number} [ttl=100]
     * @returns {DOMRect}
     */
    static cachedRect(el: Element, ttl?: number): DOMRect;
    /**
     * The root `el` sits in: its shadow root inside one, else the document.
     * Look a chart's own elements up through it: `document` never sees into a
     * shadow root, so a chart mounted in one found none of them.
     * @param {Node|null|undefined} el
     * @returns {Document|ShadowRoot}
     */
    static rootOf(el: Node | null | undefined): Document | ShadowRoot;
    /**
     * The day an epoch-ms x names, as `YYYY-MM-DD`, read on the clock the
     * x-axis reads it on (see `XAxis#formatAxisDate`): the UTC day for a date
     * exactly at UTC midnight on a series without intraday bars (a daily bar
     * from `Date.UTC` or an ISO date string), else the local day (a bar made
     * with `new Date(y, m, d)`, an intraday bar). So a marker card, the analysis
     * panel and the x-axis name the same day in every time zone. Anything that
     * is not a finite number is returned as text.
     * @param {*} x
     * @param {boolean} [intraday=false] - Whether the series has intraday bars.
     * @returns {string}
     * @private
     */
    private static axisDay;
    /**
     * Whether consecutive bars sit less than a day apart. A gap of 20 hours or
     * more is a day's: two bars at local midnight either side of a spring-forward
     * clock change are 23 hours apart, and are still daily bars. The x-axis
     * (`XAxis.hasIntradayBars`) and the range statistics read a series
     * with it, so both name a bar's day the same way ({@link axisDay}).
     * @param {Array<{x: *}>} series
     * @returns {boolean}
     * @private
     */
    private static hasIntradayBars;
    /**
     * The text color for a label drawn on a `background` badge (an event
     * marker, a cluster, the drawdown "max" label): white while it reads at
     * least 4.5:1 there, the WCAG AA level for text this small, else black.
     * Black is the dark text because it is the one that always does better
     * where white falls short: any opaque background reads at least 4.5:1 with
     * one of the two. The color is read inside `el`, where the badge is
     * painted, so a `var()` defined on the chart's container, a wrapper below
     * the body or a shadow root resolves as the badge sees it. A background
     * that cannot be read (a `var()` defined nowhere, a value the browser
     * rejects) keeps white; a translucent one is read as opaque.
     * @param {*} background - A CSS color.
     * @param {Element|null} [el] - Where the badge is painted (default: the
     *   document body).
     * @returns {string} `"#fff"` or `"#000"`.
     * @private
     */
    private static textOn;
    /**
     * Generates a unique ID for an element
     * @param {string} type - Element type
     * @returns {string} - A unique ID
     */
    static generateUniqueId(type: string): string;
}
