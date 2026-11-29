import Utils from "../utils/Utils";
import Drawdown from "./Drawdown";
import Align from "./Align";

/**
 * Statistics: window statistics over an OHLC(V) series.
 *
 * This is the engine behind every number ApexStock's analysis surfaces show.
 * It is pure (no DOM, no chart) and memoized on series identity exactly like
 * {@link ../indicators/Indicators.js Indicators}, so it can be used headlessly:
 * `ApexStock.stats.rangeStats(series, from, to)` works in Node with no chart at
 * all, which is how a server-rendered report or a test would use it.
 *
 * ## Two contracts worth reading before using the output
 *
 * **1. Values are unrounded.** Statistics are returned as plain numbers with no
 * formatting and no rounding, so they stay faithful; the presentation layer
 * formats. (Same contract as {@link ../core/DataReadout.js DataReadout}, and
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
 *
 * @typedef {Object} RangeAnchor
 * @property {number} index - Bar index.
 * @property {number|string|Date} x - The bar's x value.
 * @property {number} value - The price at the anchor (per `basis.source`).
 *
 * @typedef {Object} Extreme
 * @property {number} value
 * @property {number} index
 * @property {number|string|Date} x
 *
 * @typedef {Object} VolatilityResult
 * @property {number} stdev - Sample standard deviation of per-bar log returns,
 *   in percent.
 * @property {number|null} annualized - `stdev * sqrt(periodsPerYear)`, or null
 *   when no periods-per-year convention is available.
 * @property {number|null} periodsPerYear
 * @property {boolean} inferred - True when `periodsPerYear` was inferred from
 *   the bar spacing rather than supplied.
 *
 * @typedef {Object} RangeDrawdown
 * @property {number|null} max - Deepest drawdown in the range, in percent (<= 0).
 *   Below -100 when a close in the range is below zero; 0 when it never fell.
 * @property {RangeAnchor|null} peak - Null when the range never fell.
 * @property {RangeAnchor|null} trough - Null when the range never fell.
 * @property {RangeAnchor|null} recovery - Null while still underwater.
 * @property {number|null} barsToTrough - Peak to trough (the decline).
 * @property {number|null} barsToRecovery - Trough back to the old peak.
 * @property {number|null} barsUnderwater - Peak to recovery (whole episode).
 * @property {boolean} recovered
 *
 * @typedef {Object} RangeStats
 * @property {RangeAnchor} from - The first bar of the range: the bar the
 *   requested start lands on, else the first bar on or after it.
 * @property {RangeAnchor} to - The last bar of the range: the bar the
 *   requested end lands on, else the last bar on or before it.
 * @property {{absolute:number, percent:number|null}} change - `percent` is null
 *   when the range starts at or below zero.
 * @property {number} bars - Inclusive bar count. Bars, not trading sessions.
 * @property {number} upBars - Bars that closed above the previous bar.
 * @property {number} downBars
 * @property {number} flatBars
 * @property {number|null} spanMs - `to.x - from.x` when x is numeric.
 * @property {number|null} calendarDays - `spanMs` in days.
 * @property {{return:number, basis:"calendar"}|null} annualized
 * @property {Extreme|null} high - True high over the range (from `y[1]`).
 * @property {Extreme|null} low - True low over the range (from `y[2]`).
 * @property {{close:number|null, volume:number|null}} average
 * @property {{volume:number|null}} total
 * @property {VolatilityResult|null} volatility
 * @property {RangeDrawdown} drawdown
 * @property {{source:string, drawdown:string}} basis
 * @property {string[]} warnings
 */

/** Per-series memo, keyed on series identity then a method+params string. */
const CACHE = new WeakMap();

const FIELD_INDEX = { open: 0, high: 1, low: 2, close: 3 };

const DAY_MS = 86400000;
const DEFAULT_MIN_ANNUALIZE_DAYS = 30;
// The furthest an endpoint matched by instant snaps to a bar: half a day.
// (A date endpoint on a daily or coarser series is matched by calendar day,
// in every time zone; this covers a time of day, which names no day.)
const MAX_SNAP_MS = DAY_MS / 2;
// The same, for bars spaced more than a day apart (weekly, monthly): a little
// over 14 hours, the largest UTC offset there is (UTC+14:00). An endpoint a
// day or more from every bar is read by side.
const MAX_COARSE_SNAP_MS = 15 * 3600000;

/** Trading days, weeks, and months per year: the conventional divisors. */
const DAILY_PERIODS = 252;
const WEEKLY_PERIODS = 52;
const MONTHLY_PERIODS = 12;

/** Finite read of an OHLC field, or NaN. */
function field(bar, name) {
  const y = bar && bar.y;
  if (!Array.isArray(y)) return NaN;
  const v = Number(y[FIELD_INDEX[name] != null ? FIELD_INDEX[name] : 3]);
  return Number.isFinite(v) ? v : NaN;
}

/** Numeric x, or null for a category axis. */
function axisX(bar) {
  const x = bar ? bar.x : null;
  if (typeof x === "number") return Number.isFinite(x) ? x : null;
  if (x == null) return null;
  const t = new Date(x).getTime();
  return Number.isNaN(t) ? null : t;
}

/**
 * The first instant of a local calendar day. Through `setFullYear`, so years
 * 0 to 99 are not read as 1900 to 1999; a day whose midnight a clock change
 * skips starts at the first time it has. `d` may run past the month's end.
 * @param {number} y
 * @param {number} m - Month, 0 to 11.
 * @param {number} d
 * @returns {number}
 */
function localMidnight(y, m, d) {
  const t = new Date(0);
  t.setFullYear(y, m, d);
  t.setHours(0, 0, 0, 0);
  return t.getTime();
}

/**
 * The first instant of a UTC calendar day, years 0 to 99 included (which
 * `Date.UTC` reads as 1900 to 1999). `d` may run past the month's end.
 * @param {number} y
 * @param {number} m - Month, 0 to 11.
 * @param {number} d
 * @returns {number}
 */
function utcMidnight(y, m, d) {
  const t = new Date(0);
  t.setUTCFullYear(y, m, d);
  return t.getTime();
}

/**
 * The calendar day a range endpoint names, or null when it names an instant.
 * An endpoint at UTC midnight (an ISO date with no time, `Date.UTC`) names
 * that UTC day; one at local midnight (`new Date(y, m, d)`) names that local
 * day: the reading `Utils.axisDay` gives a bar. Anything with another time
 * of day names no day.
 * @param {number} t - Epoch ms.
 * @returns {{y: number, m: number, d: number}|null}
 */
function dayOf(t) {
  if (typeof t !== "number" || !Number.isFinite(t)) return null;
  const date = new Date(t);
  if (Number.isNaN(date.getTime())) return null;
  if (t % DAY_MS === 0) {
    return {
      y: date.getUTCFullYear(),
      m: date.getUTCMonth(),
      d: date.getUTCDate(),
    };
  }
  const y = date.getFullYear();
  const m = date.getMonth();
  const d = date.getDate();
  return localMidnight(y, m, d) === t ? { y, m, d } : null;
}

/**
 * Whether a date string writes a time of day other than midnight
 * (`"2024-01-03T12:00:00Z"`, `"2024-01-03 09:30"`). A date with no time, or
 * one written at `00:00`, `00:00:00` or `00:00:00.000`, does not.
 * @param {string} str
 * @returns {boolean}
 */
function writesTimeOfDay(str) {
  const m = /(?:T|\s)(\d{1,2}):(\d{2})(?::(\d{2})(?:[.,](\d+))?)?/.exec(str);
  if (!m) return false;
  return [m[1], m[2], m[3], m[4]].some((part) => part != null && Number(part));
}

/** The median of a numeric array (does not mutate the input). */
function median(values) {
  if (!values.length) return NaN;
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export default class Statistics {
  /**
   * Drop cached statistics for `series`. Required because the `appendData()`
   * path mutates the series array in place, so identity alone would keep
   * serving a stale result. Also clears the drawdown memo for the same series.
   * @param {*} series
   * @returns {void}
   */
  static invalidate(series) {
    if (series && typeof series === "object") CACHE.delete(series);
    Drawdown.invalidate(series);
  }

  /* ------------------------------------------------------------------ *
   * Index resolution
   * ------------------------------------------------------------------ */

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
  static resolveIndex(series, ref, opts = {}, warnings) {
    const s = Array.isArray(series) ? series : [];
    if (!s.length) return -1;
    const by = opts.by || "auto";
    const clamp = (i) => Math.max(0, Math.min(s.length - 1, i));

    if (typeof ref === "number" && Number.isFinite(ref)) {
      const isIndex = Number.isInteger(ref) && ref >= 0 && ref < s.length;
      if (by === "index") return clamp(Math.round(ref));
      if (by === "auto" && isIndex) {
        if (warnings && s.some((bar) => axisX(bar) === ref)) {
          warnings.push(
            `resolveIndex: ${ref} is both a valid bar index and an x value; read as an index. Pass { by: "x" } to resolve it as an x value.`
          );
        }
        return ref;
      }
      return Statistics._nearestByX(s, ref);
    }

    if (by === "index") {
      const n = Number(ref);
      return Number.isFinite(n) ? clamp(Math.round(n)) : -1;
    }

    const t = ref instanceof Date ? ref.getTime() : new Date(ref).getTime();
    if (Number.isNaN(t)) return -1;
    return Statistics._nearestByX(s, t);
  }

  /**
   * Nearest bar to an x value. Nearest, never interpolated: every statistic is
   * anchored to a bar that actually exists.
   * @param {import("../types.js").Series} s
   * @param {number} target
   * @returns {number}
   * @private
   */
  static _nearestByX(s, target) {
    let best = -1;
    let bestDist = Infinity;
    for (let i = 0; i < s.length; i++) {
      const x = axisX(s[i]);
      if (x === null) continue;
      const d = Math.abs(x - target);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  }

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
  static resolveRange(series, from, to, opts = {}, warnings) {
    return Statistics._resolveRange(series, from, to, opts, warnings, true);
  }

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
  static _resolveRange(series, from, to, opts, warnings, days) {
    const s = Array.isArray(series) ? series : [];
    if (!s.length) {
      if (warnings) warnings.push("resolveRange: the series is empty.");
      return null;
    }
    const by = (opts && opts.by) || "auto";
    const a = Statistics._endpoint(s, from, by, warnings);
    const b = Statistics._endpoint(s, to, by, warnings);
    if (!a || !b) {
      if (warnings) {
        warnings.push(
          "resolveRange: could not resolve the range endpoints to bars in this series."
        );
      }
      return null;
    }

    // Order the two ends on the axis. An index end sits where its bar sits.
    const pos = (e) =>
      e.index != null ? axisX(s[e.index]) : /** @type {number} */ (e.x);
    let start = a;
    let end = b;
    if (a.index != null && b.index != null) {
      if (a.index > b.index) [start, end] = [b, a];
    } else {
      const pa = pos(a);
      const pb = pos(b);
      if (pa !== null && pb !== null && pa > pb) [start, end] = [b, a];
    }

    // The calendar-day match, for date endpoints on a series of whole days.
    const byDay =
      days &&
      (start.index == null || end.index == null) &&
      !Utils.hasIntradayBars(s);
    const startDay =
      byDay && start.index == null && !start.instant ? dayOf(start.x) : null;
    const endDay =
      byDay && end.index == null && !end.instant ? dayOf(end.x) : null;

    const snap =
      start.index != null && end.index != null
        ? 0
        : Statistics._snapTolerance(s);
    const i0 =
      start.index != null
        ? start.index
        : startDay
          ? Statistics._firstOnOrAfterDay(s, startDay)
          : Statistics._firstOnOrAfter(
              s,
              /** @type {number} */ (start.x),
              snap
            );
    const i1 =
      end.index != null
        ? end.index
        : endDay
          ? Statistics._lastOnOrBeforeDay(s, endDay)
          : Statistics._lastOnOrBefore(s, /** @type {number} */ (end.x), snap);
    if (i0 === -1 || i1 === -1 || i0 > i1) {
      if (warnings) {
        warnings.push(
          "resolveRange: no bar falls inside the requested range, so it is empty."
        );
      }
      return null;
    }
    return { from: i0, to: i1 };
  }

  /**
   * The first bar whose day (as the x-axis prints it) is `day` or later: the
   * earliest such x, the lowest index among equal x values. Or -1.
   * @param {import("../types.js").Series} s
   * @param {{y: number, m: number, d: number}} day
   * @returns {number}
   * @private
   */
  static _firstOnOrAfterDay(s, day) {
    // A bar at UTC midnight is dated on the UTC clock, any other bar on the
    // local one, so each clock has its own first instant of the day.
    const utc = utcMidnight(day.y, day.m, day.d);
    const local = localMidnight(day.y, day.m, day.d);
    let best = -1;
    let bestX = Infinity;
    for (let i = 0; i < s.length; i++) {
      const x = axisX(s[i]);
      if (x === null || x < (x % DAY_MS === 0 ? utc : local)) continue;
      if (x < bestX) {
        bestX = x;
        best = i;
      }
    }
    return best;
  }

  /**
   * The last bar whose day (as the x-axis prints it) is `day` or earlier: the
   * latest such x, the highest index among equal x values. Or -1.
   * @param {import("../types.js").Series} s
   * @param {{y: number, m: number, d: number}} day
   * @returns {number}
   * @private
   */
  static _lastOnOrBeforeDay(s, day) {
    // Before the first instant of the next day, on each clock.
    const utc = utcMidnight(day.y, day.m, day.d + 1);
    const local = localMidnight(day.y, day.m, day.d + 1);
    let best = -1;
    let bestX = -Infinity;
    for (let i = 0; i < s.length; i++) {
      const x = axisX(s[i]);
      if (x === null || x >= (x % DAY_MS === 0 ? utc : local)) continue;
      if (x >= bestX) {
        bestX = x;
        best = i;
      }
    }
    return best;
  }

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
  static _endpoint(s, ref, by, warnings) {
    const clamp = (i) => Math.max(0, Math.min(s.length - 1, i));
    if (typeof ref === "number" && Number.isFinite(ref)) {
      if (by === "index") return { index: clamp(Math.round(ref)) };
      const isIndex = Number.isInteger(ref) && ref >= 0 && ref < s.length;
      if (by === "auto" && isIndex) {
        if (warnings && s.some((bar) => axisX(bar) === ref)) {
          warnings.push(
            `resolveRange: ${ref} is both a valid bar index and an x value; read as an index. Pass { by: "x" } to resolve it as an x value.`
          );
        }
        return { index: ref };
      }
      return { x: ref };
    }
    if (by === "index") {
      const n = Number(ref);
      return Number.isFinite(n) ? { index: clamp(Math.round(n)) } : null;
    }
    if (ref == null) return null;
    const t = ref instanceof Date ? ref.getTime() : new Date(ref).getTime();
    if (Number.isNaN(t)) return null;
    // A string that writes a time of day other than midnight names an
    // instant, even where that instant falls on a midnight: noon UTC is
    // midnight in UTC+12 and UTC-12.
    return typeof ref === "string" && writesTimeOfDay(ref)
      ? { x: t, instant: true }
      : { x: t };
  }

  /**
   * How far a range endpoint snaps to a bar: half the median bar spacing,
   * capped at {@link MAX_SNAP_MS} for bars a day or less apart and at
   * {@link MAX_COARSE_SNAP_MS} for bars further apart, or 0 when the spacing
   * is unknown. Memoized on the series.
   * @param {import("../types.js").Series} s
   * @returns {number}
   * @private
   */
  static _snapTolerance(s) {
    const cached = Statistics._cacheGet(s, "snapTolerance");
    if (cached !== undefined) return cached;
    const { spacingMs } = Statistics.inferPeriodsPerYear(s);
    const cap = spacingMs > DAY_MS ? MAX_COARSE_SNAP_MS : MAX_SNAP_MS;
    const tol = spacingMs ? Math.min(cap, spacingMs / 2) : 0;
    return Statistics._cacheSet(s, "snapTolerance", tol);
  }

  /**
   * The first bar whose x is on or after `target`, or less than `snap` before
   * it (the earliest such x; the lowest index among equal x values), or -1.
   * @param {import("../types.js").Series} s
   * @param {number} target
   * @param {number} [snap=0] - A bar this close before `target` counts as on it.
   * @returns {number}
   * @private
   */
  static _firstOnOrAfter(s, target, snap = 0) {
    let best = -1;
    let bestX = Infinity;
    for (let i = 0; i < s.length; i++) {
      const x = axisX(s[i]);
      if (x === null || (x < target && target - x >= snap)) continue;
      if (x < bestX) {
        bestX = x;
        best = i;
      }
    }
    return best;
  }

  /**
   * The last bar whose x is on or before `target`, or less than `snap` after
   * it (the latest such x; the highest index among equal x values), or -1.
   * @param {import("../types.js").Series} s
   * @param {number} target
   * @param {number} [snap=0] - A bar this close after `target` counts as on it.
   * @returns {number}
   * @private
   */
  static _lastOnOrBefore(s, target, snap = 0) {
    let best = -1;
    let bestX = -Infinity;
    for (let i = 0; i < s.length; i++) {
      const x = axisX(s[i]);
      if (x === null || (x > target && x - target >= snap)) continue;
      if (x >= bestX) {
        bestX = x;
        best = i;
      }
    }
    return best;
  }

  /* ------------------------------------------------------------------ *
   * Returns, volatility, annualization
   * ------------------------------------------------------------------ */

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
  static returns(series, opts = {}) {
    const mode = opts.mode === "simple" ? "simple" : "log";
    const source = FIELD_INDEX[opts.source] != null ? opts.source : "close";
    const key = `returns:${mode}:${source}`;
    const cached = Statistics._cacheGet(series, key);
    if (cached !== undefined) return cached;

    const s = Array.isArray(series) ? series : [];
    const values = new Array(s.length).fill(null);
    const points = [];
    for (let i = 0; i < s.length; i++) {
      const cur = field(s[i], source);
      const prev = i > 0 ? field(s[i - 1], source) : NaN;
      let r = null;
      const usable =
        i > 0 &&
        Number.isFinite(cur) &&
        Number.isFinite(prev) &&
        prev > 0 &&
        (mode === "simple" || cur > 0);
      if (usable) {
        r =
          mode === "log" ? Math.log(cur / prev) * 100 : (cur / prev - 1) * 100;
        if (!Number.isFinite(r)) r = null;
      }
      values[i] = r;
      points.push({ x: s[i] ? s[i].x : undefined, y: r });
    }
    return Statistics._cacheSet(series, key, { mode, source, values, points });
  }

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
  static inferPeriodsPerYear(series) {
    const s = Array.isArray(series) ? series : [];
    const gaps = [];
    for (let i = 1; i < s.length; i++) {
      const a = axisX(s[i - 1]);
      const b = axisX(s[i]);
      if (a === null || b === null) continue;
      const d = b - a;
      if (d > 0) gaps.push(d);
    }
    if (!gaps.length) {
      return { periodsPerYear: null, spacingMs: null, label: "unknown" };
    }
    const spacingMs = median(gaps);
    if (spacingMs >= 25 * DAY_MS) {
      return { periodsPerYear: MONTHLY_PERIODS, spacingMs, label: "monthly" };
    }
    if (spacingMs >= 6 * DAY_MS) {
      return { periodsPerYear: WEEKLY_PERIODS, spacingMs, label: "weekly" };
    }
    // A daily series steps 1 day midweek and 3 over a weekend, so the median
    // lands on 1 day; anything from ~20h up is treated as daily.
    if (spacingMs >= 20 * 3600000) {
      return { periodsPerYear: DAILY_PERIODS, spacingMs, label: "daily" };
    }
    return { periodsPerYear: null, spacingMs, label: "intraday" };
  }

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
  static volatility(series, from, to, opts = {}, warnings) {
    const s = Array.isArray(series) ? series : [];
    const lo = Math.max(0, Math.min(from, to));
    const hi = Math.min(s.length - 1, Math.max(from, to));
    const source = FIELD_INDEX[opts.source] != null ? opts.source : "close";
    const { values } = Statistics.returns(series, { mode: "log", source });

    const sample = [];
    let skipped = 0;
    for (let i = lo + 1; i <= hi; i++) {
      const r = values[i];
      if (Number.isFinite(r)) {
        sample.push(r);
      } else if (
        Number.isFinite(field(s[i], source)) &&
        Number.isFinite(field(s[i - 1], source))
      ) {
        // Both prices exist, so the return is missing because one of them is
        // at or below zero.
        skipped++;
      }
    }
    if (skipped && warnings) {
      warnings.push(
        `volatility: ${skipped} return(s) left out because a price at or below zero has no log return.`
      );
    }
    if (sample.length < 2) {
      if (warnings) {
        warnings.push(
          "volatility: needs at least two returns inside the range; not computed."
        );
      }
      return null;
    }

    const mean = sample.reduce((a, b) => a + b, 0) / sample.length;
    const variance =
      sample.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) /
      (sample.length - 1);
    const stdev = Math.sqrt(variance);
    if (!Number.isFinite(stdev)) {
      // Only reachable with returns so extreme their squares overflow.
      if (warnings) {
        warnings.push("volatility: the returns overflow, so it is omitted.");
      }
      return null;
    }

    let periodsPerYear;
    let inferred = false;
    if (Number.isFinite(+opts.periodsPerYear) && +opts.periodsPerYear > 0) {
      periodsPerYear = +opts.periodsPerYear;
    } else {
      const guess = Statistics.inferPeriodsPerYear(series);
      periodsPerYear = guess.periodsPerYear;
      inferred = periodsPerYear !== null;
      if (warnings) {
        if (inferred) {
          warnings.push(
            `volatility: periodsPerYear inferred as ${periodsPerYear} from ${guess.label} bar spacing. Pass \`periodsPerYear\` to set the convention explicitly.`
          );
        } else {
          warnings.push(
            `volatility: cannot infer a periods-per-year convention for ${guess.label} bar spacing, so the annualized figure is omitted. Pass \`periodsPerYear\`.`
          );
        }
      }
    }

    return {
      stdev,
      annualized:
        periodsPerYear === null ? null : stdev * Math.sqrt(periodsPerYear),
      periodsPerYear,
      inferred,
    };
  }

  /**
   * Annualize a total percent return over a calendar span.
   * @param {number} totalPercent - e.g. 20.4 for +20.4%.
   * @param {number} calendarDays
   * @param {{minAnnualizeDays?:number}} [opts]
   * @param {string[]} [warnings]
   * @returns {{return:number, basis:"calendar"}|null}
   */
  static annualize(totalPercent, calendarDays, opts = {}, warnings) {
    const min = Number.isFinite(+opts.minAnnualizeDays)
      ? +opts.minAnnualizeDays
      : DEFAULT_MIN_ANNUALIZE_DAYS;
    if (!Number.isFinite(calendarDays) || calendarDays <= 0) {
      if (warnings) {
        warnings.push(
          "annualized: the range has no measurable time span (a category x axis, or a zero-length range), so it is omitted."
        );
      }
      return null;
    }
    if (calendarDays < min) {
      if (warnings) {
        warnings.push(
          `annualized: the range spans ${
            Math.round(calendarDays * 10) / 10
          } days, under the ${min}-day minimum; extrapolating it to a yearly figure would be misleading, so it is omitted.`
        );
      }
      return null;
    }
    const growth = 1 + totalPercent / 100;
    if (growth <= 0) {
      if (warnings) {
        warnings.push(
          "annualized: the range ends at or below zero, which cannot be compounded, so it is omitted."
        );
      }
      return null;
    }
    const ret = (Math.pow(growth, 365 / calendarDays) - 1) * 100;
    if (!Number.isFinite(ret)) {
      if (warnings) {
        warnings.push(
          "annualized: compounding this return to a year overflows, so it is omitted."
        );
      }
      return null;
    }
    return { return: ret, basis: "calendar" };
  }

  /* ------------------------------------------------------------------ *
   * The range readout
   * ------------------------------------------------------------------ */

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
  static rangeStats(series, from, to, opts = {}) {
    return Statistics._rangeStats(series, from, to, opts, true);
  }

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
  static _rangeStats(series, from, to, opts, days) {
    opts = opts || {};
    const s = Array.isArray(series) ? series : [];
    if (!s.length) return null;

    const warnings = [];
    const source = FIELD_INDEX[opts.source] != null ? opts.source : "close";
    const drawdownBasis =
      opts.drawdownBasis === "intrabar" ? "intrabar" : "close";
    const by = opts.by || "auto";

    const notes = [];
    const range = Statistics._resolveRange(
      series,
      from,
      to,
      { by },
      notes,
      days
    );
    if (!range) {
      Utils.warn(
        `rangeStats: ${String(notes[notes.length - 1] || "").replace(
          /^resolveRange: /,
          ""
        )}`
      );
      return null;
    }
    // Ambiguity notes from a successful resolution belong in the result.
    warnings.push(...notes);
    const i0 = range.from;
    const i1 = range.to;

    const fromBar = s[i0];
    const toBar = s[i1];
    const fromValue = field(fromBar, source);
    const toValue = field(toBar, source);
    if (!Number.isFinite(fromValue) || !Number.isFinite(toValue)) {
      Utils.warn(
        `rangeStats: the range endpoints have no usable "${source}" value.`
      );
      return null;
    }

    const absolute = toValue - fromValue;
    // A percentage needs a positive base: from zero it is undefined, and from
    // a negative price its sign is backwards (a rise from -36.98 to 8.91 would
    // read -124%).
    const percent = fromValue > 0 ? (absolute / fromValue) * 100 : null;
    if (fromValue === 0) {
      warnings.push(
        "change.percent: the range starts at zero, so a percentage change is undefined."
      );
    } else if (fromValue < 0) {
      warnings.push(
        "change.percent: the range starts below zero, so a percentage change has no meaningful base and is omitted."
      );
    }

    // ---- Duration ----
    const bars = i1 - i0 + 1;
    const fromX = axisX(fromBar);
    const toX = axisX(toBar);
    const spanMs = fromX !== null && toX !== null ? toX - fromX : null;
    const calendarDays = spanMs !== null ? spanMs / DAY_MS : null;

    // ---- Extremes, averages, direction ----
    let high = null;
    let low = null;
    let closeSum = 0;
    let closeCount = 0;
    let volumeSum = 0;
    let volumeCount = 0;
    let upBars = 0;
    let downBars = 0;
    let flatBars = 0;

    for (let i = i0; i <= i1; i++) {
      const bar = s[i];
      const h = field(bar, "high");
      const l = field(bar, "low");
      if (Number.isFinite(h) && (high === null || h > high.value)) {
        high = { value: h, index: i, x: bar.x };
      }
      if (Number.isFinite(l) && (low === null || l < low.value)) {
        low = { value: l, index: i, x: bar.x };
      }
      const v = field(bar, source);
      if (Number.isFinite(v)) {
        closeSum += v;
        closeCount++;
      }
      const vol = bar && bar.v != null ? Number(bar.v) : NaN;
      if (Number.isFinite(vol)) {
        volumeSum += vol;
        volumeCount++;
      }
      if (i > i0) {
        const prev = field(s[i - 1], source);
        if (Number.isFinite(v) && Number.isFinite(prev)) {
          if (v > prev) upBars++;
          else if (v < prev) downBars++;
          else flatBars++;
        }
      }
    }

    if (!volumeCount) {
      warnings.push(
        "volume: no bar in the range carries a `v`, so the volume figures are omitted."
      );
    }

    // ---- Annualized return ----
    const annualized =
      percent === null
        ? null
        : Statistics.annualize(percent, calendarDays, opts, warnings);

    // ---- Volatility ----
    const volatility = Statistics.volatility(
      series,
      i0,
      i1,
      { periodsPerYear: opts.periodsPerYear, source },
      warnings
    );

    // ---- Drawdown, with the peak reset at the start of the range ----
    const dd = Drawdown.range(series, i0, i1, { basis: drawdownBasis });
    const worst =
      dd.maxEpisodeIndex === -1 ? null : dd.episodes[dd.maxEpisodeIndex];
    const drawdown = worst
      ? {
          max: dd.max,
          peak: worst.peak,
          trough: worst.trough,
          recovery: worst.recovery,
          barsToTrough: worst.barsToTrough,
          barsToRecovery: worst.barsToRecovery,
          barsUnderwater: worst.barsUnderwater,
          recovered: !worst.ongoing,
        }
      : {
          max: 0,
          peak: null,
          trough: null,
          recovery: null,
          barsToTrough: null,
          barsToRecovery: null,
          barsUnderwater: null,
          recovered: true,
        };

    return {
      from: { index: i0, x: fromBar.x, value: fromValue },
      to: { index: i1, x: toBar.x, value: toValue },
      change: { absolute, percent },
      bars,
      upBars,
      downBars,
      flatBars,
      spanMs,
      calendarDays,
      annualized,
      high,
      low,
      average: {
        close: closeCount ? closeSum / closeCount : null,
        volume: volumeCount ? volumeSum / volumeCount : null,
      },
      total: { volume: volumeCount ? volumeSum : null },
      volatility,
      drawdown,
      basis: { source, drawdown: drawdownBasis },
      warnings,
    };
  }

  /* ------------------------------------------------------------------ *
   * Re-exports, so consumers reach one namespace
   * ------------------------------------------------------------------ */

  /** @see Drawdown.compute */
  static drawdown(series, opts) {
    return Drawdown.compute(series, opts);
  }

  /** @see Align.align */
  static align(instruments, opts) {
    return Align.align(instruments, opts);
  }

  /** @see Align.rebase */
  static rebase(aligned, opts) {
    return Align.rebase(aligned, opts);
  }

  /** @see Align.relative */
  static relative(aligned, name, benchmark, opts) {
    return Align.relative(aligned, name, benchmark, opts);
  }

  /** @see Align.baseline */
  static baseline(aligned, policy, opts) {
    return Align.baseline(aligned, policy, opts);
  }

  /** @private */
  static _cacheGet(series, key) {
    if (!series || typeof series !== "object") return undefined;
    const per = CACHE.get(series);
    return per ? per.get(key) : undefined;
  }

  /** @private */
  static _cacheSet(series, key, value) {
    if (series && typeof series === "object") {
      let per = CACHE.get(series);
      if (!per) {
        per = new Map();
        CACHE.set(series, per);
      }
      per.set(key, value);
    }
    return value;
  }
}
