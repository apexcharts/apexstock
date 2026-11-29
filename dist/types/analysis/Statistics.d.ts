export default class Statistics {
    /**
     * Drop cached statistics for `series`. Required because the `appendData()`
     * path mutates the series array in place, so identity alone would keep
     * serving a stale result. Also clears the drawdown memo for the same series.
     * @param {*} series
     * @returns {void}
     */
    static invalidate(series: any): void;
    /**
     * Resolve a caller's range endpoint to a bar index.
     *
     * A `Date` or a date string is always resolved by x (nearest bar). A **number
     * is a bar index when it is a valid integer index**, and an x value
     * otherwise, which is unambiguous in practice: epoch-ms timestamps are orders
     * of magnitude larger than any bar count. The one genuinely ambiguous case is
     * a small-integer category axis (x values of `1..N`), where the index reading
     * wins and a warning says so. Pass `by: "index"` or `by: "x"` to remove all
     * doubt.
     *
     * This resolves ONE point (a pointer position, a drawing anchor). A range
     * resolves its two ends with {@link Statistics.resolveRange} instead, which
     * never picks a bar outside the requested dates.
     *
     * @param {import("../types.js").Series} series
     * @param {number|string|Date} ref
     * @param {{by?: "auto"|"index"|"x"}} [opts]
     * @param {string[]} [warnings] - Collected ambiguity notes, if provided.
     * @returns {number} A clamped bar index, or -1 when the series is empty or
     *   `ref` is unusable.
     */
    static resolveIndex(series: import("../types.js").Series, ref: number | string | Date, opts?: {
        by?: "auto" | "index" | "x";
    }, warnings?: string[]): number;
    /**
     * Nearest bar to an x value. Nearest, never interpolated: every statistic is
     * anchored to a bar that actually exists.
     * @param {import("../types.js").Series} s
     * @param {number} target
     * @returns {number}
     * @private
     */
    private static _nearestByX;
    /**
     * Resolve a range's two endpoints to an inclusive bar-index range that never
     * reaches outside the requested span.
     *
     * **A date endpoint is matched by calendar day** on a series with no
     * intraday bars (bars at least 20 hours apart: daily, weekly, monthly). An
     * endpoint names a day when it is an ISO date with no time
     * (`"2008-01-02"`, which is that UTC day), or a `Date`, an epoch-ms number
     * or a date string at UTC midnight (that UTC day) or at local midnight
     * (`new Date(2008, 0, 2)`: that local day). A bar's day is the one the
     * x-axis prints for it: the UTC day of a bar at UTC midnight, else its local
     * day (a bar at local midnight, at the open, at the close). The start is the
     * **first bar on or after its day** and the end the **last bar on or before
     * its day**, so a range never takes a bar the x-axis dates on another day,
     * in any time zone (UTC-12 to UTC+14), whichever clock the bars and the
     * dates were made on. `"2008-01-01"` to `"2008-12-31"` covers exactly the
     * bars the axis dates in 2008; a Wednesday on a weekly series starts at the
     * next bar and ends at the one before.
     *
     * Every other endpoint keeps the instant rule: one with a time of day, any
     * endpoint on an intraday series, and a pointer position from the measure
     * ruler. It is the bar it lands on when one lies within half the series'
     * bar spacing of it (12 hours at most for daily or finer bars, 15 hours for
     * weekly and monthly bars), else the first bar on or after it (the start)
     * and the last bar on or before it (the end). An endpoint that is a bar
     * index is that bar exactly. Endpoints may be given in either order; a bare
     * number is read as in {@link Statistics.resolveIndex}.
     *
     * On an intraday series a date with no time is an instant, midnight UTC
     * (the JavaScript `Date` rule), so an end date of `"2024-03-15"` stops
     * before that day's bars: pass the end of the day to include them.
     *
     * @param {import("../types.js").Series} series
     * @param {number|string|Date} from
     * @param {number|string|Date} to
     * @param {{by?: "auto"|"index"|"x"}} [opts]
     * @param {string[]} [warnings] - Receives ambiguity notes, and the reason
     *   when the result is null.
     * @returns {{from: number, to: number}|null} Inclusive indexes, `from <= to`.
     *   Null when the series is empty, an endpoint is unusable, or no bar falls
     *   inside the range (the empty range).
     */
    static resolveRange(series: import("../types.js").Series, from: number | string | Date, to: number | string | Date, opts?: {
        by?: "auto" | "index" | "x";
    }, warnings?: string[]): {
        from: number;
        to: number;
    } | null;
    /**
     * {@link Statistics.resolveRange}, with the calendar-day match for date
     * endpoints on (`days`) or off (a pointer position, which is an instant
     * whatever its time of day).
     * @param {import("../types.js").Series} series
     * @param {*} from
     * @param {*} to
     * @param {{by?: "auto"|"index"|"x"}} opts
     * @param {string[]|undefined} warnings
     * @param {boolean} days
     * @returns {{from: number, to: number}|null}
     * @private
     */
    private static _resolveRange;
    /**
     * The first bar whose day (as the x-axis prints it) is `day` or later: the
     * earliest such x, the lowest index among equal x values. Or -1.
     * @param {import("../types.js").Series} s
     * @param {{y: number, m: number, d: number}} day
     * @returns {number}
     * @private
     */
    private static _firstOnOrAfterDay;
    /**
     * The last bar whose day (as the x-axis prints it) is `day` or earlier: the
     * latest such x, the highest index among equal x values. Or -1.
     * @param {import("../types.js").Series} s
     * @param {{y: number, m: number, d: number}} day
     * @returns {number}
     * @private
     */
    private static _lastOnOrBeforeDay;
    /**
     * One range endpoint, read without resolving it yet: an exact bar
     * (`{index}`) or an axis position to resolve by side (`{x}`), with
     * `instant` set for a string that writes a time of day, which never names
     * a calendar day. Mirrors the reading rules of
     * {@link Statistics.resolveIndex}.
     * @param {import("../types.js").Series} s
     * @param {*} ref
     * @param {"auto"|"index"|"x"} by
     * @param {string[]} [warnings]
     * @returns {{index?: number, x?: number, instant?: boolean}|null}
     * @private
     */
    private static _endpoint;
    /**
     * How far a range endpoint snaps to a bar: half the median bar spacing,
     * capped at {@link MAX_SNAP_MS} for bars a day or less apart and at
     * {@link MAX_COARSE_SNAP_MS} for bars further apart, or 0 when the spacing
     * is unknown. Memoized on the series.
     * @param {import("../types.js").Series} s
     * @returns {number}
     * @private
     */
    private static _snapTolerance;
    /**
     * The first bar whose x is on or after `target`, or less than `snap` before
     * it (the earliest such x; the lowest index among equal x values), or -1.
     * @param {import("../types.js").Series} s
     * @param {number} target
     * @param {number} [snap=0] - A bar this close before `target` counts as on it.
     * @returns {number}
     * @private
     */
    private static _firstOnOrAfter;
    /**
     * The last bar whose x is on or before `target`, or less than `snap` after
     * it (the latest such x; the highest index among equal x values), or -1.
     * @param {import("../types.js").Series} s
     * @param {number} target
     * @param {number} [snap=0] - A bar this close after `target` counts as on it.
     * @returns {number}
     * @private
     */
    private static _lastOnOrBefore;
    /**
     * Per-bar returns, index-aligned to the series (index 0 is always null: a
     * return needs a previous bar).
     *
     * `"log"` (the default) is the right basis for volatility, because log
     * returns are additive over time; `"simple"` is the right basis for anything
     * a human reads as "it went up 5%".
     *
     * A return is null, never `NaN` or `Infinity`, wherever it is undefined: a
     * log return needs both prices above zero (the log of a negative ratio is
     * `NaN`, of zero `-Infinity`), and a simple return needs the previous price
     * above zero (it is the base of the percentage).
     *
     * @param {import("../types.js").Series} series
     * @param {{mode?: "log"|"simple", source?: "close"|"open"|"high"|"low"}} [opts]
     * @returns {{mode:string, source:string, values:Array<number|null>, points:Array<{x:*, y:number|null}>}}
     */
    static returns(series: import("../types.js").Series, opts?: {
        mode?: "log" | "simple";
        source?: "close" | "open" | "high" | "low";
    }): {
        mode: string;
        source: string;
        values: Array<number | null>;
        points: Array<{
            x: any;
            y: number | null;
        }>;
    };
    /**
     * How many bars make up a year, inferred from the median bar spacing.
     *
     * Returns null for intraday spacing on purpose: annualizing an intraday
     * volatility requires knowing the session length (6.5h equity session? 24h
     * crypto?), and guessing would produce a number that looks authoritative and
     * is not. Supply `periodsPerYear` for intraday data.
     *
     * @param {import("../types.js").Series} series
     * @returns {{periodsPerYear:number|null, spacingMs:number|null, label:string}}
     */
    static inferPeriodsPerYear(series: import("../types.js").Series): {
        periodsPerYear: number | null;
        spacingMs: number | null;
        label: string;
    };
    /**
     * Volatility over a closed bar range: the sample standard deviation of the
     * log returns *inside* the range (so a range of N bars uses N-1 returns and
     * never reaches back before `from`).
     *
     * A return that touches a price at or below zero has no log return, so it is
     * left out of the sample (a negative settlement does not turn the whole
     * figure into `NaN`), and `warnings` says how many were left out.
     *
     * @param {import("../types.js").Series} series
     * @param {number} from - Inclusive start index.
     * @param {number} to - Inclusive end index.
     * @param {{periodsPerYear?:number, source?:string}} [opts]
     * @param {string[]} [warnings]
     * @returns {VolatilityResult|null} null when the range holds fewer than two
     *   usable returns.
     */
    static volatility(series: import("../types.js").Series, from: number, to: number, opts?: {
        periodsPerYear?: number;
        source?: string;
    }, warnings?: string[]): VolatilityResult | null;
    /**
     * Annualize a total percent return over a calendar span.
     * @param {number} totalPercent - e.g. 20.4 for +20.4%.
     * @param {number} calendarDays
     * @param {{minAnnualizeDays?:number}} [opts]
     * @param {string[]} [warnings]
     * @returns {{return:number, basis:"calendar"}|null}
     */
    static annualize(totalPercent: number, calendarDays: number, opts?: {
        minAnnualizeDays?: number;
    }, warnings?: string[]): {
        return: number;
        basis: "calendar";
    } | null;
    /**
     * Every statistic for a selected region of the chart, in one object. This is
     * what the measurement readout renders and what `getRangeStats()` returns.
     *
     * `from` and `to` may be given in either order (they are normalized) as a bar
     * index, an epoch-ms x value, a `Date`, or a date string. See
     * {@link Statistics.resolveIndex} for how a bare number is read. On a series
     * with no intraday bars a date endpoint is matched by calendar day: the
     * start is the first bar on or after its day and the end the last bar on or
     * before its day, the day of a bar being the one the x-axis prints, so the
     * range never takes a bar from another day. Any other endpoint resolves by
     * instant ({@link Statistics.resolveRange} has both rules in full).
     *
     * @param {import("../types.js").Series} series
     * @param {number|string|Date} from
     * @param {number|string|Date} to
     * @param {Object} [opts]
     * @param {"close"|"open"|"high"|"low"} [opts.source="close"] - Which field the
     *   anchors, the change, and the averages read.
     * @param {"close"|"intrabar"} [opts.drawdownBasis="close"] - See {@link Drawdown}.
     * @param {number} [opts.periodsPerYear] - Annualization convention for volatility.
     * @param {number} [opts.minAnnualizeDays=30]
     * @param {"auto"|"index"|"x"} [opts.by="auto"] - How to read numeric endpoints.
     * @returns {RangeStats|null} null when the series is empty, the endpoints
     *   cannot be resolved, or no bar falls inside the range (an empty range,
     *   such as a weekend, or dates outside the data).
     */
    static rangeStats(series: import("../types.js").Series, from: number | string | Date, to: number | string | Date, opts?: {
        source?: "close" | "open" | "high" | "low";
        drawdownBasis?: "close" | "intrabar";
        periodsPerYear?: number;
        minAnnualizeDays?: number;
        by?: "auto" | "index" | "x";
    }): RangeStats | null;
    /**
     * {@link Statistics.rangeStats}, with the calendar-day match for date
     * endpoints on (`days`) or off: the measure ruler's pointer positions are
     * instants whatever their time of day.
     * @param {import("../types.js").Series} series
     * @param {*} from
     * @param {*} to
     * @param {object} opts - As for {@link Statistics.rangeStats}.
     * @param {boolean} days
     * @returns {RangeStats|null}
     * @private
     */
    private static _rangeStats;
    /** @see Drawdown.compute */
    static drawdown(series: any, opts: any): import("./Drawdown").DrawdownResult;
    /** @see Align.align */
    static align(instruments: any, opts: any): import("./Align").AlignResult;
    /** @see Align.rebase */
    static rebase(aligned: any, opts: any): {
        mode: string;
        columns: {
            [x: string]: number[];
        };
        baseline: object;
        warnings: string[];
    };
    /** @see Align.relative */
    static relative(aligned: any, name: any, benchmark: any, opts: any): {
        mode: string;
        values: Array<number | null>;
        warnings: string[];
    };
    /** @see Align.baseline */
    static baseline(aligned: any, policy: any, opts: any): {
        policy: string;
        index: number | null;
        perInstrument: {
            [x: string]: number;
        };
        warnings: string[];
    };
    /** @private */
    private static _cacheGet;
    /** @private */
    private static _cacheSet;
}
/**
 * Statistics: window statistics over an OHLC(V) series.
 *
 * This is the engine behind every number ApexStock's analysis surfaces show.
 * It is pure (no DOM, no chart) and memoized on series identity exactly like
 * {@link  ../indicators/Indicators.js Indicators}, so it can be used headlessly:
 * `ApexStock.stats.rangeStats(series, from, to)` works in Node with no chart at
 * all, which is how a server-rendered report or a test would use it.
 *
 * ## Two contracts worth reading before using the output
 *
 * **1. Values are unrounded.** Statistics are returned as plain numbers with no
 * formatting and no rounding, so they stay faithful; the presentation layer
 * formats. (Same contract as {@link  ../core/DataReadout.js DataReadout}, and
 * deliberately unlike the indicator math, which truncates to 2dp for display.)
 *
 * **2. Every percent-like value is in percent units.** `change.percent` of
 * `20.42` means +20.42%, `drawdown.max` of `-27.4` means 27.4% below the peak,
 * and `volatility.stdev` is a percentage too. There are no fractions mixed in
 * with percentages anywhere in this module.
 *
 * ## And one about honesty
 *
 * Anything that cannot be computed from the data given is `null`, never `0` and
 * never `NaN`, and every assumption the engine had to make lands in
 * `warnings`. Non-finite inputs are skipped, never propagated. Three cases
 * matter in practice:
 *
 * - **Annualization** needs a real time span. A 3-day move extrapolated to a
 *   yearly figure is a meaningless (and dangerously plausible) number, so
 *   `annualized` is null below `minAnnualizeDays` (default 30).
 * - **Prices at or below zero** (a futures contract can settle negative, as
 *   WTI crude did on 2020-04-20) have no log return and no percentage base.
 *   Volatility skips every return that touches one, and `change.percent` is
 *   null for a range that starts on one; both say so in `warnings`. A drawdown
 *   to a negative price is still well defined and goes below -100%.
 * - **Trading sessions.** ApexStock counts *bars*, and calls them bars. A true
 *   trading-session count needs a per-exchange holiday calendar, which this
 *   library does not own and will not guess. Anything that needs a
 *   bars-per-year convention takes `periodsPerYear`, inferred from the bar
 *   spacing when it can be (daily/weekly/monthly) and left null with a warning
 *   when it cannot (intraday, where the answer depends on session length).
 */
export type RangeAnchor = {
    /**
     * - Bar index.
     */
    index: number;
    /**
     * - The bar's x value.
     */
    x: number | string | Date;
    /**
     * - The price at the anchor (per `basis.source`).
     */
    value: number;
};
/**
 * Statistics: window statistics over an OHLC(V) series.
 *
 * This is the engine behind every number ApexStock's analysis surfaces show.
 * It is pure (no DOM, no chart) and memoized on series identity exactly like
 * {@link  ../indicators/Indicators.js Indicators}, so it can be used headlessly:
 * `ApexStock.stats.rangeStats(series, from, to)` works in Node with no chart at
 * all, which is how a server-rendered report or a test would use it.
 *
 * ## Two contracts worth reading before using the output
 *
 * **1. Values are unrounded.** Statistics are returned as plain numbers with no
 * formatting and no rounding, so they stay faithful; the presentation layer
 * formats. (Same contract as {@link  ../core/DataReadout.js DataReadout}, and
 * deliberately unlike the indicator math, which truncates to 2dp for display.)
 *
 * **2. Every percent-like value is in percent units.** `change.percent` of
 * `20.42` means +20.42%, `drawdown.max` of `-27.4` means 27.4% below the peak,
 * and `volatility.stdev` is a percentage too. There are no fractions mixed in
 * with percentages anywhere in this module.
 *
 * ## And one about honesty
 *
 * Anything that cannot be computed from the data given is `null`, never `0` and
 * never `NaN`, and every assumption the engine had to make lands in
 * `warnings`. Non-finite inputs are skipped, never propagated. Three cases
 * matter in practice:
 *
 * - **Annualization** needs a real time span. A 3-day move extrapolated to a
 *   yearly figure is a meaningless (and dangerously plausible) number, so
 *   `annualized` is null below `minAnnualizeDays` (default 30).
 * - **Prices at or below zero** (a futures contract can settle negative, as
 *   WTI crude did on 2020-04-20) have no log return and no percentage base.
 *   Volatility skips every return that touches one, and `change.percent` is
 *   null for a range that starts on one; both say so in `warnings`. A drawdown
 *   to a negative price is still well defined and goes below -100%.
 * - **Trading sessions.** ApexStock counts *bars*, and calls them bars. A true
 *   trading-session count needs a per-exchange holiday calendar, which this
 *   library does not own and will not guess. Anything that needs a
 *   bars-per-year convention takes `periodsPerYear`, inferred from the bar
 *   spacing when it can be (daily/weekly/monthly) and left null with a warning
 *   when it cannot (intraday, where the answer depends on session length).
 */
export type Extreme = {
    value: number;
    index: number;
    x: number | string | Date;
};
/**
 * Statistics: window statistics over an OHLC(V) series.
 *
 * This is the engine behind every number ApexStock's analysis surfaces show.
 * It is pure (no DOM, no chart) and memoized on series identity exactly like
 * {@link  ../indicators/Indicators.js Indicators}, so it can be used headlessly:
 * `ApexStock.stats.rangeStats(series, from, to)` works in Node with no chart at
 * all, which is how a server-rendered report or a test would use it.
 *
 * ## Two contracts worth reading before using the output
 *
 * **1. Values are unrounded.** Statistics are returned as plain numbers with no
 * formatting and no rounding, so they stay faithful; the presentation layer
 * formats. (Same contract as {@link  ../core/DataReadout.js DataReadout}, and
 * deliberately unlike the indicator math, which truncates to 2dp for display.)
 *
 * **2. Every percent-like value is in percent units.** `change.percent` of
 * `20.42` means +20.42%, `drawdown.max` of `-27.4` means 27.4% below the peak,
 * and `volatility.stdev` is a percentage too. There are no fractions mixed in
 * with percentages anywhere in this module.
 *
 * ## And one about honesty
 *
 * Anything that cannot be computed from the data given is `null`, never `0` and
 * never `NaN`, and every assumption the engine had to make lands in
 * `warnings`. Non-finite inputs are skipped, never propagated. Three cases
 * matter in practice:
 *
 * - **Annualization** needs a real time span. A 3-day move extrapolated to a
 *   yearly figure is a meaningless (and dangerously plausible) number, so
 *   `annualized` is null below `minAnnualizeDays` (default 30).
 * - **Prices at or below zero** (a futures contract can settle negative, as
 *   WTI crude did on 2020-04-20) have no log return and no percentage base.
 *   Volatility skips every return that touches one, and `change.percent` is
 *   null for a range that starts on one; both say so in `warnings`. A drawdown
 *   to a negative price is still well defined and goes below -100%.
 * - **Trading sessions.** ApexStock counts *bars*, and calls them bars. A true
 *   trading-session count needs a per-exchange holiday calendar, which this
 *   library does not own and will not guess. Anything that needs a
 *   bars-per-year convention takes `periodsPerYear`, inferred from the bar
 *   spacing when it can be (daily/weekly/monthly) and left null with a warning
 *   when it cannot (intraday, where the answer depends on session length).
 */
export type VolatilityResult = {
    /**
     * - Sample standard deviation of per-bar log returns,
     * in percent.
     */
    stdev: number;
    /**
     * - `stdev * sqrt(periodsPerYear)`, or null
     * when no periods-per-year convention is available.
     */
    annualized: number | null;
    periodsPerYear: number | null;
    /**
     * - True when `periodsPerYear` was inferred from
     * the bar spacing rather than supplied.
     */
    inferred: boolean;
};
/**
 * Statistics: window statistics over an OHLC(V) series.
 *
 * This is the engine behind every number ApexStock's analysis surfaces show.
 * It is pure (no DOM, no chart) and memoized on series identity exactly like
 * {@link  ../indicators/Indicators.js Indicators}, so it can be used headlessly:
 * `ApexStock.stats.rangeStats(series, from, to)` works in Node with no chart at
 * all, which is how a server-rendered report or a test would use it.
 *
 * ## Two contracts worth reading before using the output
 *
 * **1. Values are unrounded.** Statistics are returned as plain numbers with no
 * formatting and no rounding, so they stay faithful; the presentation layer
 * formats. (Same contract as {@link  ../core/DataReadout.js DataReadout}, and
 * deliberately unlike the indicator math, which truncates to 2dp for display.)
 *
 * **2. Every percent-like value is in percent units.** `change.percent` of
 * `20.42` means +20.42%, `drawdown.max` of `-27.4` means 27.4% below the peak,
 * and `volatility.stdev` is a percentage too. There are no fractions mixed in
 * with percentages anywhere in this module.
 *
 * ## And one about honesty
 *
 * Anything that cannot be computed from the data given is `null`, never `0` and
 * never `NaN`, and every assumption the engine had to make lands in
 * `warnings`. Non-finite inputs are skipped, never propagated. Three cases
 * matter in practice:
 *
 * - **Annualization** needs a real time span. A 3-day move extrapolated to a
 *   yearly figure is a meaningless (and dangerously plausible) number, so
 *   `annualized` is null below `minAnnualizeDays` (default 30).
 * - **Prices at or below zero** (a futures contract can settle negative, as
 *   WTI crude did on 2020-04-20) have no log return and no percentage base.
 *   Volatility skips every return that touches one, and `change.percent` is
 *   null for a range that starts on one; both say so in `warnings`. A drawdown
 *   to a negative price is still well defined and goes below -100%.
 * - **Trading sessions.** ApexStock counts *bars*, and calls them bars. A true
 *   trading-session count needs a per-exchange holiday calendar, which this
 *   library does not own and will not guess. Anything that needs a
 *   bars-per-year convention takes `periodsPerYear`, inferred from the bar
 *   spacing when it can be (daily/weekly/monthly) and left null with a warning
 *   when it cannot (intraday, where the answer depends on session length).
 */
export type RangeDrawdown = {
    /**
     * - Deepest drawdown in the range, in percent (<= 0).
     * Below -100 when a close in the range is below zero; 0 when it never fell.
     */
    max: number | null;
    /**
     * - Null when the range never fell.
     */
    peak: RangeAnchor | null;
    /**
     * - Null when the range never fell.
     */
    trough: RangeAnchor | null;
    /**
     * - Null while still underwater.
     */
    recovery: RangeAnchor | null;
    /**
     * - Peak to trough (the decline).
     */
    barsToTrough: number | null;
    /**
     * - Trough back to the old peak.
     */
    barsToRecovery: number | null;
    /**
     * - Peak to recovery (whole episode).
     */
    barsUnderwater: number | null;
    recovered: boolean;
};
/**
 * Statistics: window statistics over an OHLC(V) series.
 *
 * This is the engine behind every number ApexStock's analysis surfaces show.
 * It is pure (no DOM, no chart) and memoized on series identity exactly like
 * {@link  ../indicators/Indicators.js Indicators}, so it can be used headlessly:
 * `ApexStock.stats.rangeStats(series, from, to)` works in Node with no chart at
 * all, which is how a server-rendered report or a test would use it.
 *
 * ## Two contracts worth reading before using the output
 *
 * **1. Values are unrounded.** Statistics are returned as plain numbers with no
 * formatting and no rounding, so they stay faithful; the presentation layer
 * formats. (Same contract as {@link  ../core/DataReadout.js DataReadout}, and
 * deliberately unlike the indicator math, which truncates to 2dp for display.)
 *
 * **2. Every percent-like value is in percent units.** `change.percent` of
 * `20.42` means +20.42%, `drawdown.max` of `-27.4` means 27.4% below the peak,
 * and `volatility.stdev` is a percentage too. There are no fractions mixed in
 * with percentages anywhere in this module.
 *
 * ## And one about honesty
 *
 * Anything that cannot be computed from the data given is `null`, never `0` and
 * never `NaN`, and every assumption the engine had to make lands in
 * `warnings`. Non-finite inputs are skipped, never propagated. Three cases
 * matter in practice:
 *
 * - **Annualization** needs a real time span. A 3-day move extrapolated to a
 *   yearly figure is a meaningless (and dangerously plausible) number, so
 *   `annualized` is null below `minAnnualizeDays` (default 30).
 * - **Prices at or below zero** (a futures contract can settle negative, as
 *   WTI crude did on 2020-04-20) have no log return and no percentage base.
 *   Volatility skips every return that touches one, and `change.percent` is
 *   null for a range that starts on one; both say so in `warnings`. A drawdown
 *   to a negative price is still well defined and goes below -100%.
 * - **Trading sessions.** ApexStock counts *bars*, and calls them bars. A true
 *   trading-session count needs a per-exchange holiday calendar, which this
 *   library does not own and will not guess. Anything that needs a
 *   bars-per-year convention takes `periodsPerYear`, inferred from the bar
 *   spacing when it can be (daily/weekly/monthly) and left null with a warning
 *   when it cannot (intraday, where the answer depends on session length).
 */
export type RangeStats = {
    /**
     * - The first bar of the range: the bar the
     * requested start lands on, else the first bar on or after it.
     */
    from: RangeAnchor;
    /**
     * - The last bar of the range: the bar the
     * requested end lands on, else the last bar on or before it.
     */
    to: RangeAnchor;
    /**
     * - `percent` is null
     * when the range starts at or below zero.
     */
    change: {
        absolute: number;
        percent: number | null;
    };
    /**
     * - Inclusive bar count. Bars, not trading sessions.
     */
    bars: number;
    /**
     * - Bars that closed above the previous bar.
     */
    upBars: number;
    downBars: number;
    flatBars: number;
    /**
     * - `to.x - from.x` when x is numeric.
     */
    spanMs: number | null;
    /**
     * - `spanMs` in days.
     */
    calendarDays: number | null;
    annualized: {
        return: number;
        basis: "calendar";
    } | null;
    /**
     * - True high over the range (from `y[1]`).
     */
    high: Extreme | null;
    /**
     * - True low over the range (from `y[2]`).
     */
    low: Extreme | null;
    average: {
        close: number | null;
        volume: number | null;
    };
    total: {
        volume: number | null;
    };
    volatility: VolatilityResult | null;
    drawdown: RangeDrawdown;
    basis: {
        source: string;
        drawdown: string;
    };
    warnings: string[];
};
