/**
 * StateSerializer — reads and writes a portable, schema-versioned snapshot of an
 * ApexStock chart's configurable state. This is the single serialization
 * backbone: `ApexStock#getState` / `setState` delegate here, and future
 * additions (drawings, trading overlays, event markers, panes) extend the
 * schema and the `migrate` step below rather than adding parallel save paths.
 *
 * v1 captured theme mode, active chart type, active indicators + their params,
 * and the visible x-range. v2 adds, all round-tripping as plain JSON:
 * `drawings` (the full data-space drawing set: trend/ray/level lines, zones, and
 * any mouse-drawn shapes), `eventMarkers` (time-anchored earnings/dividend/split/
 * news/custom flags), `annotations` (data-space y/x lines, bands, points, text),
 * `priceLines` (trading order/stop/take-profit/alert lines), and `priceScale`
 * (the primary-axis mode: linear/logarithmic/percent/indexed, or null for the
 * default linear scale), and `comparison` (multi-instrument comparison: mode,
 * benchmark, alignment policy, and instrument identity). The result is plain
 * JSON (no functions), safe to `JSON.stringify` and persist per user/workspace.
 *
 * Two things are captured by *reference* rather than by value, because the
 * consumer owns them:
 *
 * - Price lines carry non-serializable interactive callbacks (`onCross`/
 *   `onMove`/`onRemove`); only their declarative config is captured, so a
 *   consumer that relies on those callbacks re-binds them after `setState`
 *   (e.g. via `updatePriceLine(id, { onCross })`).
 * - Comparison instruments carry their price *data*, which the consumer fetches
 *   and which would bloat state unboundedly (and go stale immediately). State
 *   holds each instrument's name and color; `setState` restores the mode,
 *   benchmark, and policy, keeps any instrument whose data is still loaded, and
 *   emits `comparisonRestoreNeeded` with the names whose data must be supplied
 *   again (via `addComparison`).
 *
 * Measurements need no key of their own: a measurement *is* a `measure`
 * drawing, so it round-trips inside `drawings`.
 *
 * `panes` captures only the pane height ratios a consumer actually set (the
 * layout, not the pane list: which panes exist is derived from `indicators`).
 *
 * A "timeframe"/interval is not captured because ApexStock does not own one:
 * interval aggregation is consumer-driven via `ApexStock.aggregateOHLC`.
 *
 * Adding a key does not bump the schema version. `comparison`, like
 * `eventMarkers`, `annotations`, `priceLines`, and `priceScale` before it, is
 * additive and defaulted by {@link migrate}, so an older state restores cleanly
 * and an older reader ignores what it does not know. The version is for changes
 * that need a real transformation.
 */

const VERSION = 2;

/**
 * Whether two plain-JSON values are equal: same primitives, same arrays in the
 * same order, same object keys and values in any key order. Used to decide
 * whether an indicator's params changed.
 * @param {*} a
 * @param {*} b
 * @returns {boolean}
 */
function sameValue(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    return a.length === b.length && a.every((v, i) => sameValue(v, b[i]));
  }
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  return (
    ka.length === kb.length &&
    ka.every(
      (k) => Object.prototype.hasOwnProperty.call(b, k) && sameValue(a[k], b[k])
    )
  );
}

export default class StateSerializer {
  /** Current schema version. */
  static VERSION = VERSION;

  /**
   * Capture the current chart state as a plain, JSON-serializable object.
   * @param {import("../ApexStock.js").default} ctx - The ApexStock instance.
   * @returns {import("../types.js").ApexStockState}
   */
  static capture(ctx) {
    const map = ctx.indicatorChartMap || {};
    const indicators = Object.keys(map)
      .filter((key) => !!map[key])
      .map((key) => ({
        key,
        params:
          ctx.oscillatorSettings &&
          typeof ctx.oscillatorSettings.getIndicatorParams === "function"
            ? { ...ctx.oscillatorSettings.getIndicatorParams(key) }
            : {},
      }));

    const zoom =
      typeof ctx.getCurrentZoomState === "function"
        ? ctx.getCurrentZoomState()
        : null;

    const drawings =
      ctx.drawings && typeof ctx.drawings._serialize === "function"
        ? ctx.drawings._serialize()
        : [];

    const eventMarkers =
      ctx.eventMarkers && typeof ctx.eventMarkers._serialize === "function"
        ? ctx.eventMarkers._serialize()
        : [];

    const annotations =
      ctx.annotations && typeof ctx.annotations._serialize === "function"
        ? ctx.annotations._serialize()
        : [];

    const priceLines =
      ctx.tradingOverlays && typeof ctx.tradingOverlays._serialize === "function"
        ? ctx.tradingOverlays._serialize()
        : [];

    const priceScale =
      ctx.priceScale && typeof ctx.priceScale._serialize === "function"
        ? ctx.priceScale._serialize()
        : null;

    const comparison =
      ctx.comparison && typeof ctx.comparison._serialize === "function"
        ? ctx.comparison._serialize()
        : null;

    const paneRatios =
      typeof ctx.getPaneHeightRatios === "function"
        ? ctx.getPaneHeightRatios()
        : {};
    const panes = Object.keys(paneRatios).length ? paneRatios : null;

    return {
      version: VERSION,
      theme: {
        mode: typeof ctx.getTheme === "function" ? ctx.getTheme() : "light",
        preset:
          typeof ctx.getThemePreset === "function"
            ? ctx.getThemePreset()
            : null,
      },
      // The live type, else (before render() builds the switch) the type the
      // chart will draw first.
      chartType:
        (ctx.chartSwitch && ctx.chartSwitch.currentType) ||
        ctx._firstChartType ||
        ctx.initialChartType ||
        "candlestick",
      indicators,
      drawings,
      eventMarkers,
      annotations,
      priceLines,
      priceScale,
      comparison,
      panes,
      zoom:
        zoom && Number.isFinite(zoom.minX) && Number.isFinite(zoom.maxX)
          ? { minX: zoom.minX, maxX: zoom.maxX }
          : null,
    };
  }

  /**
   * Apply a captured state to a (rendered) ApexStock instance. Idempotent:
   * applying the state a chart is already in changes nothing, and builds
   * nothing again.
   *
   * A key the state omits (or sets to `undefined`) leaves that part of the
   * chart as it is, so a state can carry only what it changes. A key that is
   * present is applied as before: an empty array clears drawings, event
   * markers, annotations, price lines, or indicators, and a null `priceScale`,
   * `comparison`, or `panes` resets that part to its default. A null `zoom`
   * leaves the window where it is. {@link StateSerializer.migrate} fills the
   * indicator list and the v2 keys, so passing a state through it first gives
   * the replace-everything behaviour.
   *
   * Indicators are reconciled, not rebuilt: one the chart already shows with
   * the same params stays standing, one whose params changed is recomputed in
   * place (as `setIndicatorParams` does), and only the ones that are added,
   * dropped or moved are removed and added again. So that the chart ends up
   * in the state's order, the leading run of the state's list that is already
   * live in the same order is kept; everything after it is rebuilt. A pane
   * height ratio is set only when it differs from the one in force.
   *
   * Order matters: theme and chart type first, then the indicators, then the
   * toolbar/`activeOscillator` resync, then the zoom (applied after the
   * indicators so their churn does not clobber it), then the overlays, panes,
   * comparison, and price scale.
   *
   * @param {import("../ApexStock.js").default} ctx - The ApexStock instance.
   * @param {Partial<import("../types.js").ApexStockState>} state - A state (any
   *   supported version), full or partial.
   * @param {import("../types.js").RangeAnimationOptions} [options] - With
   *   `animate: true`, the zoom is reached through the visible-range animation
   *   (see `ApexStock#setVisibleRange`), started once everything else is
   *   applied. Otherwise it is applied at once.
   * @returns {Promise<import("../types.js").RangeAnimationResult>|undefined} The
   *   animation's promise when the zoom is animated, otherwise undefined.
   */
  static apply(ctx, state, options) {
    if (!state || typeof state !== "object") return undefined;
    const s = StateSerializer.migrate(state);
    // Read from the caller's object, before migrate() fills the gaps: a key
    // that is absent leaves its part of the chart alone.
    const given = (key) => state[key] !== undefined;
    const animate = !!(options && options.animate);

    // Theme. A `preset` (named look) takes precedence over the plain `mode`;
    // with no preset we ensure the plain mode (which also clears any live
    // preset). `setThemePreset` / `updateTheme` are no-ops when already there.
    if (s.theme) {
      const wantPreset = s.theme.preset || null;
      const wantMode = s.theme.mode || "light";
      const curPreset =
        typeof ctx.getThemePreset === "function" ? ctx.getThemePreset() : null;
      const curMode =
        typeof ctx.getTheme === "function" ? ctx.getTheme() : "light";
      if (wantPreset && typeof ctx.setThemePreset === "function") {
        if (wantPreset !== curPreset) ctx.setThemePreset(wantPreset);
      } else if (typeof ctx.updateTheme === "function") {
        if (wantMode !== curMode || curPreset) ctx.updateTheme(wantMode);
      }
    }

    // Chart type. The switch redraws asynchronously; an animated zoom waits
    // for it (below), so the animation moves the redrawn chart instead of
    // being cancelled by the redraw.
    let switching = null;
    if (
      s.chartType &&
      ctx.chartSwitch &&
      typeof ctx.chartSwitch._change === "function" &&
      s.chartType !== ctx.chartSwitch.currentType
    ) {
      // Reported as `chartTypeChange` with `source: "state"`.
      switching = ctx.chartSwitch._change(s.chartType, "state") || null;
    } else if (
      s.chartType &&
      !ctx.chartSwitch &&
      typeof ctx._setFirstChartType === "function"
    ) {
      // Before render() there is no switch yet: the type is the one the
      // first render draws, as the zoom below is the window it shows.
      ctx._setFirstChartType(s.chartType);
    }

    if (given("indicators")) {
      StateSerializer._reconcileIndicators(ctx, s.indicators);

      // Reflect the active set onto the toolbar dropdown + activeOscillator.
      if (typeof ctx._syncIndicatorSelectionUI === "function") {
        ctx._syncIndicatorSelectionUI();
      }
    }

    // Zoom (after the indicators, so their add/remove does not clobber the
    // restored range). An animated zoom starts once everything below is in
    // place, so it moves the finished chart rather than racing the restore.
    let zoomTarget = null;
    if (
      s.zoom &&
      Number.isFinite(s.zoom.minX) &&
      Number.isFinite(s.zoom.maxX)
    ) {
      zoomTarget = { minX: s.zoom.minX, maxX: s.zoom.maxX };
      if (!animate || typeof ctx.setVisibleRange !== "function") {
        if (typeof ctx._requestRange === "function") {
          // At once, or as the first render's window before render().
          ctx._requestRange(zoomTarget.minX, zoomTarget.maxX);
        } else if (typeof ctx.applyZoomToAllCharts === "function") {
          ctx.applyZoomToAllCharts(zoomTarget);
        }
        zoomTarget = null;
      }
    }

    // Drawings: replace the current set with the state's (post-render, so the
    // drawing layer exists; buffered otherwise). Guarded for fake ctxs.
    if (
      given("drawings") &&
      ctx.drawings &&
      typeof ctx.drawings._restore === "function"
    ) {
      ctx.drawings._restore(Array.isArray(s.drawings) ? s.drawings : []);
    }

    // Event markers: same replace-the-set semantics as drawings.
    if (
      given("eventMarkers") &&
      ctx.eventMarkers &&
      typeof ctx.eventMarkers._restore === "function"
    ) {
      ctx.eventMarkers._restore(
        Array.isArray(s.eventMarkers) ? s.eventMarkers : []
      );
    }

    // Data-space annotations.
    if (
      given("annotations") &&
      ctx.annotations &&
      typeof ctx.annotations._restore === "function"
    ) {
      ctx.annotations._restore(
        Array.isArray(s.annotations) ? s.annotations : []
      );
    }

    // Trading price lines (declarative config only; callbacks are re-bound by
    // the consumer after restore, see TradingOverlays._serialize).
    if (
      given("priceLines") &&
      ctx.tradingOverlays &&
      typeof ctx.tradingOverlays._restore === "function"
    ) {
      ctx.tradingOverlays._restore(
        Array.isArray(s.priceLines) ? s.priceLines : []
      );
    }

    // Pane layout. After the indicators (which create the panes a ratio applies
    // to) and before the comparison rebuild, so the heights settle once. A null
    // snapshot clears any configured ratio back to the pane's default. Only a
    // ratio that differs from the one in force is set, since every set
    // re-apportions (and so re-renders) every pane.
    if (given("panes") && typeof ctx.setPaneHeightRatio === "function") {
      const wanted = s.panes && typeof s.panes === "object" ? s.panes : {};
      const current =
        typeof ctx.getPaneHeightRatios === "function"
          ? ctx.getPaneHeightRatios()
          : {};
      Object.keys(current).forEach((key) => {
        if (!wanted[key]) ctx.setPaneHeightRatio(key, null);
      });
      Object.keys(wanted).forEach((key) => {
        const r = wanted[key] && wanted[key].heightRatio;
        if (!(Number.isFinite(+r) && +r > 0)) return;
        if (current[key] && current[key].heightRatio === +r) return;
        ctx.setPaneHeightRatio(key, +r);
      });
    }

    // Comparison: mode, benchmark, and alignment policy, plus whichever
    // instruments still have their data (see the note at the top of this file).
    // Before the price scale, because rebuilding the comparison rewrites the
    // y-axes and PriceScale has to patch the primary axis afterwards.
    if (
      given("comparison") &&
      ctx.comparison &&
      typeof ctx.comparison._restore === "function"
    ) {
      ctx.comparison._restore(s.comparison || null);
    }

    // Primary price-axis scale mode. A null snapshot resets to linear. Restored
    // last so the theme/chart-type rebuilds above cannot clobber it.
    if (
      given("priceScale") &&
      ctx.priceScale &&
      typeof ctx.priceScale._restore === "function"
    ) {
      ctx.priceScale._restore(s.priceScale || null);
    }

    if (zoomTarget) {
      const target = zoomTarget;
      const animateTo = () =>
        ctx.setVisibleRange(target.minX, target.maxX, {
          ...options,
          animate: true,
        });
      return switching
        ? switching.then(animateTo, animateTo)
        : animateTo();
    }
    return undefined;
  }

  /**
   * Bring the active indicators to exactly the state's list, in its order,
   * without rebuilding the ones that are already right.
   *
   * The chart's indicator order is the order they were added in, and an
   * indicator can only be appended. So the indicators kept are the longest
   * leading run of the state's list that is already live and stands in the
   * same relative order; one of them whose params changed is recomputed in
   * place, keeping its slot (if it cannot be, the run ends there). Every other
   * live indicator is removed, and the rest of the list is added after the
   * kept run. That leaves the chart in the state's order, as removing and
   * re-adding everything did, and re-applying the state a chart is in builds
   * nothing.
   *
   * @param {import("../ApexStock.js").default} ctx
   * @param {*} list - The state's `indicators` (anything else counts as empty).
   * @returns {void}
   * @private
   */
  static _reconcileIndicators(ctx, list) {
    const map = ctx.indicatorChartMap || {};
    const settings = ctx.oscillatorSettings;

    // One entry per key, the first one winning, keys lowercased.
    const desired = [];
    const byKey = {};
    (Array.isArray(list) ? list : []).forEach((entry) => {
      const key = (entry && entry.key ? String(entry.key) : "").toLowerCase();
      if (!key || byKey[key]) return;
      byKey[key] = { key, params: entry.params };
      desired.push(byKey[key]);
    });

    const liveParams = (key) => {
      if (!settings) return {};
      if (typeof settings.getIndicatorParams === "function") {
        return settings.getIndicatorParams(key);
      }
      return (settings.indicatorParams && settings.indicatorParams[key]) || {};
    };
    // An entry with no params asks for the indicator as it is.
    const unchanged = (entry) =>
      !entry.params || sameValue(entry.params, liveParams(entry.key));

    // The leading run of the state's list that is live in the same order is
    // kept in its slots, whatever its params.
    const active = Object.keys(map).filter((k) => !!map[k]);
    const candidates = active.filter((k) => byKey[k]);
    let keep = 0;
    while (
      keep < desired.length &&
      keep < candidates.length &&
      desired[keep].key === candidates[keep]
    ) {
      keep++;
    }

    // A kept indicator whose params changed is recomputed in place, as
    // setIndicatorParams() does, so the unchanged ones after it stay standing.
    // One that cannot be updated in place ends the run: it and everything
    // after it are rebuilt, to keep the state's order.
    const inPlace =
      typeof ctx._updateIndicatorInPlace === "function" && settings;
    for (let i = 0; i < keep; i++) {
      const entry = desired[i];
      if (unchanged(entry)) continue;
      if (!inPlace) {
        keep = i;
        break;
      }
      settings.indicatorParams[entry.key] = { ...entry.params };
      if (!ctx._updateIndicatorInPlace(entry.key)) {
        keep = i;
        break;
      }
    }
    const kept = {};
    desired.slice(0, keep).forEach((entry) => (kept[entry.key] = true));

    active.filter((k) => !kept[k]).forEach((k) => ctx.removeIndicator(k));

    desired.forEach((entry) => {
      // Written for a kept indicator too: the values are the same, and the
      // stored copy then has the state's key order, as it did when every
      // indicator was rebuilt.
      if (entry.params && settings) {
        settings.indicatorParams[entry.key] = { ...entry.params };
      }
      if (!kept[entry.key] && !ctx.indicatorChartMap[entry.key]) {
        ctx.updateIndicator(entry.key);
      }
    });
  }

  /**
   * Normalize a state object to the current schema version, applying any
   * stepwise migrations. A missing/invalid state yields an empty, valid v1
   * state so `setState(anything)` never throws.
   *
   * The indicator list and every list and object key the schema added since
   * v1 are filled with their empty value when absent, so the output, passed to
   * setState, clears whatever the input left out. `theme`, `chartType` and
   * `zoom` are not filled: a state without them leaves them as they are.
   * @param {*} state
   * @returns {import("../types.js").ApexStockState}
   */
  static migrate(state) {
    if (!state || typeof state !== "object") {
      return {
        version: VERSION,
        theme: { mode: "light" },
        chartType: "candlestick",
        indicators: [],
        drawings: [],
        eventMarkers: [],
        annotations: [],
        priceLines: [],
        priceScale: null,
        comparison: null,
        panes: null,
        zoom: null,
      };
    }

    let s = { ...state };
    // Every v1 state has an indicator list; a hand-written one may not. Filled
    // so that the output is a full state: passing it to setState clears what
    // the input left out (see StateSerializer.apply).
    if (!Array.isArray(s.indicators)) s.indicators = [];
    // v1 -> v2: `drawings` did not exist; default it to an empty set.
    if ((s.version || 1) < 2 && !Array.isArray(s.drawings)) {
      s.drawings = [];
    }
    if (!Array.isArray(s.drawings)) s.drawings = [];
    // `eventMarkers`, `annotations`, and `priceLines` also arrived in the v2
    // line; default them when absent so states captured before they existed
    // restore cleanly.
    if (!Array.isArray(s.eventMarkers)) s.eventMarkers = [];
    if (!Array.isArray(s.annotations)) s.annotations = [];
    if (!Array.isArray(s.priceLines)) s.priceLines = [];
    // `comparison` is additive like the keys above: a config object or null (no
    // comparison). Normalize anything non-object to null.
    if (typeof s.comparison !== "object") s.comparison = null;
    if (typeof s.panes !== "object") s.panes = null;
    // `priceScale` arrived in the v2 line too; a scalar object or null (default
    // linear). Normalize anything non-object to null.
    if (typeof s.priceScale !== "object") s.priceScale = null;
    // Newer-than-known versions pass through best-effort.
    s.version = VERSION;
    return s;
  }
}
