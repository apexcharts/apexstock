import Utils from "../utils/Utils";
import XAxis from "../components/XAxis";

/**
 * Event markers / timeline: time-anchored flags for earnings, dividends, splits,
 * news, and custom events, floating along the x-axis with a hover card. Distinct
 * from data-space annotations (which mark price/time via native ApexCharts
 * annotations) and from freehand drawings.
 *
 * This is the "approach B" renderer: a lightweight HTML overlay layer appended to
 * the chart element, with one absolutely-positioned badge per marker positioned
 * from the chart's own axis globals (the same reprojection ChartSync uses for its
 * crosshair guide). Markers reproject on zoom/pan (via the `rangeChange` event)
 * and on resize, and are rebuilt on every re-render (update / theme / chart-type
 * switch) so they persist. Because the badge is real DOM, it can carry a rich
 * hover card and fire hover/click events.
 *
 * Every layout pass (add, update, remove, zoom, pan, resize) produces the list
 * of "stops": the visible badges in date order, where a stop is one marker or,
 * with clustering on, a cluster of markers whose badges would overlap. The
 * stops are one keyboard tab stop between them (a roving tabindex), so a chart
 * with fifty markers costs a keyboard user one Tab, not fifty.
 *
 * The card is styled by the stylesheet (ApexStock.css, "Event markers"), from
 * the `--apexstock-light-marker-*` / `--apexstock-dark-marker-*` tokens, so it
 * follows the chart's mode, font and preset and a page can retheme it without
 * touching this file. Only its position is written here.
 *
 * The `rangeChange` subscription and the resize listener are bound lazily (only
 * while at least one marker exists) so a chart that never uses markers keeps the
 * event bus's "no listeners" fast path.
 *
 * @typedef {Object} EventMarkerConfig
 * @property {number|string|Date} x - Anchor time (timestamp/date/category).
 * @property {"earnings"|"dividend"|"split"|"news"|"custom"} [type="custom"] - Marker kind (sets the default glyph + color).
 * @property {string} [id] - Stable id; auto-generated ("evt-N") when omitted.
 * @property {string} [label] - Hover-card title; falls back to the type name.
 * @property {string} [description] - A line of detail shown under the title in
 *   the hover/focus card, and read out at the end of the badge's accessible
 *   name. Set as text, never parsed as HTML. Unset (the default) shows title
 *   and date only, as before.
 * @property {string} [color] - Badge color; defaults from the type.
 * @property {string} [glyph] - Badge text (1 to 3 chars); defaults from the type.
 * @property {"top"|"bottom"} [position="bottom"] - Which edge the badge sits on.
 * @property {EventMarkerDateFormatter} [dateFormatter] - Formats this marker's
 *   date in its card and accessible name, over the chart-level
 *   `eventMarkers.dateFormatter`. A function, so `getState()` does not capture
 *   it; a restored marker uses the chart-level formatter.
 * @property {*} [meta] - Arbitrary consumer payload, returned by get()/getAll().
 */

/**
 * Formats a marker's date for its card and accessible name. Without one the
 * date is the day the x-axis prints for an epoch-ms `x`, as `YYYY-MM-DD` (the
 * UTC day of a date at UTC midnight on a daily series, the local day of any
 * other), or the raw `x`. Returning `null` or `undefined` falls back to that
 * default.
 * @callback EventMarkerDateFormatter
 * @param {number|string} x - The marker's anchor: epoch ms for a date-like `x`,
 *   else the raw category.
 * @param {EventMarker} marker - A copy of the marker.
 * @returns {string|null|undefined}
 */

/**
 * A stored event marker, as `getEventMarker()` / `getEventMarkers()` return it.
 * @typedef {Object} EventMarker
 * @property {string} id
 * @property {"earnings"|"dividend"|"split"|"news"|"custom"} type
 * @property {number|string} x - Epoch ms for a date-like `x`, else the raw value.
 * @property {string} [label]
 * @property {string} [description]
 * @property {string} color
 * @property {string} glyph
 * @property {"top"|"bottom"} position
 * @property {EventMarkerDateFormatter} [dateFormatter] - Present only when set.
 * @property {*} [meta]
 */

/**
 * Clustering, the `eventMarkers.cluster` chart option. Markers on the same edge
 * whose badges would overlap at the current zoom merge into one badge that
 * shows how many there are; it re-clusters on every zoom, pan and resize. A
 * badge joins a cluster when it would overlap the cluster's own badge (in the
 * middle of its members), so evenly spaced markers make a row of clusters,
 * never one for all of them. Members that share an `x` sit on the same pixel
 * at any zoom, so they stay one cluster however far the chart is zoomed in:
 * handle them from the `eventMarkerClusterClick` event's `markers`.
 * @typedef {Object} EventMarkerClusterOptions
 * @property {boolean} [enabled=true] - `false` turns clustering off.
 * @property {number} [distance] - A badge joins the cluster before it when its
 *   center is closer than this many pixels to the cluster badge's center.
 *   Default: when the two would touch, from their widths (about 18px for two
 *   one-letter badges).
 * @property {string} [color] - The cluster badge's color. Default: the members'
 *   color when they all share one, else `"#64748b"`.
 */

/**
 * The `eventMarkers` chart option (construction, `update()`, or
 * `setEventMarkerOptions()`).
 * @typedef {Object} EventMarkerOptions
 * @property {boolean|EventMarkerClusterOptions} [cluster=false] - Merge
 *   overlapping badges into counted clusters. Off by default.
 * @property {EventMarkerDateFormatter} [dateFormatter] - Formats every marker's
 *   date in its card and accessible name. A marker's own `dateFormatter` wins.
 */

/**
 * Payload of the `eventMarkerClusterClick` event, fired when a cluster badge is
 * clicked or activated from the keyboard (Enter or Space). Zooming in on the
 * members is one call: `chart.setVisibleRange(min, max)` (pad it to taste).
 * @typedef {Object} EventMarkerClusterEvent
 * @property {string[]} ids - Member ids, in date order.
 * @property {EventMarker[]} markers - Copies of the members, in date order.
 * @property {number} min - The earliest member's `x`, in epoch ms (only
 *   markers on the date axis are drawn, so only they can cluster).
 * @property {number} max - The latest member's `x`, in epoch ms.
 * @property {Event} nativeEvent
 */

/**
 * Per-type defaults: badge glyph + color. Each color reads at least 4.5:1
 * with the badge text `Utils.textOn` gives it (black on amber and green,
 * white on the rest), in either mode: the badge carries its own background.
 * Split and news are the 600 step of their blue and violet (the 500 step
 * read 3.68:1 and 4.23:1 under white text).
 */
const MARKER_TYPES = {
  earnings: { glyph: "E", color: "#f59e0b" },
  dividend: { glyph: "D", color: "#10b981" },
  split: { glyph: "S", color: "#2563eb" },
  news: { glyph: "N", color: "#7c3aed" },
  custom: { glyph: "•", color: "#64748b" },
};

/** A cluster badge's color when its members do not share one. */
const CLUSTER_MIXED_COLOR = "#64748b";

/** Members a cluster's card (and accessible name) lists before "N more". */
const CLUSTER_LIST_MAX = 10;

/** Clear space two badges keep before they count as overlapping, in px. */
const BADGE_GAP = 2;

/** A badge's height, in px (BADGE_CSS). */
const BADGE_HEIGHT = 16;

/**
 * Badge inline style. The per-marker color and the text color read on it
 * (`Utils.textOn`) are the only variable parts.
 */
const BADGE_CSS =
  "display:inline-flex;align-items:center;justify-content:center;" +
  "min-width:16px;height:16px;padding:0 3px;box-sizing:border-box;" +
  "font:600 10px/1 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;" +
  "cursor:pointer;box-shadow:0 1px 2px rgba(0,0,0,0.25);";

export default class EventMarkers {
  /** @param {import("../ApexStock.js").default} ctx */
  constructor(ctx) {
    this.ctx = ctx;
    /** @type {Object.<string, object>} id -> normalized marker */
    this.items = {};
    /** @private */
    this._counter = 0;

    // DOM: the overlay layer, one badge element per marker, one shared card.
    /** @private */
    this._layerEl = null;
    /** @private */
    this._card = null;
    // The card's parts, and the stop it shows (set by _ensureCard, _showCard).
    /** @private */
    this._cardTitle = null;
    /** @private */
    this._cardDate = null;
    /** @private */
    this._cardDesc = null;
    /** @private */
    this._cardList = null;
    /** @private */
    this._cardStop = null;
    /**
     * @type {Map<string, HTMLElement>} id -> badge element
     * @private
     */
    this._els = new Map();
    /**
     * @type {Map<string, HTMLElement>} member-ids key -> cluster element
     * @private
     */
    this._clusterEls = new Map();

    // The last layout: visible stops in date order, and element -> stop.
    /** @private */
    this._stops = [];
    /** @private */
    this._stopOf = new Map();
    // The marker whose stop holds the tab stop (the last one focused).
    /** @private */
    this._activeId = null;
    // Set while focus is moved by the layout itself, so a refocus after a
    // rebuild does not read as the user moving to a marker.
    /** @private */
    this._quietFocus = false;
    // Whether the focused marker was reached from the keyboard. Only then does
    // focus show its card: a click focuses the badge too, and its card then
    // goes with the pointer, as a hover card does.
    /** @private */
    this._focusVisible = false;
    // Set by a press on a badge, so the focus it causes reads as a click.
    /** @private */
    this._pointerFocus = false;
    // The marker whose card Escape dismissed; it stays hidden through
    // re-layouts until focus moves.
    /** @private */
    this._dismissedId = null;
    // The element holding tabindex 0, so a layout rewrites only what moved.
    /** @private */
    this._tabStopEl = null;
    // The badge the pointer is over, whose card a re-layout keeps.
    /** @private */
    this._hoverEl = null;
    // The axis window the last full layout placed the badges for.
    /** @private */
    this._layoutKey = null;
    // The position each badge was last placed at, so a layout skips the style
    // writes for the ones that did not move.
    /** @private */
    this._placed = new WeakMap();

    /**
     * The `eventMarkers` options as given (merged by setOptions).
     * @private
     */
    this._raw = {
      ...((ctx && ctx.chartOptions && ctx.chartOptions.eventMarkers) || {}),
    };
    /** @private */
    this._opts = EventMarkers._readOptions(this._raw);

    // Lazy reprojection wiring (bound only while markers exist).
    /** @private */
    this._active = false;
    /** @private */
    this._unsubRange = null;
    /** @private */
    this._unsubRanging = null;
    /** @private */
    this._boundPosition = () => this._layout();
  }

  /* ------------------------------------------------------------------ *
   * Options
   * ------------------------------------------------------------------ */

  /**
   * Normalize the `eventMarkers` option.
   * @param {EventMarkerOptions} cfg
   * @returns {{cluster: {distance?: number, color?: string}|null, dateFormatter: Function|null}}
   * @private
   */
  static _readOptions(cfg) {
    const o = cfg && typeof cfg === "object" ? cfg : {};
    let cluster = null;
    const c = o.cluster;
    if (c === true) cluster = {};
    else if (c && typeof c === "object" && c.enabled !== false) {
      cluster = {};
      if (Number.isFinite(c.distance) && c.distance >= 0) {
        cluster.distance = c.distance;
      }
      if (typeof c.color === "string" && c.color) cluster.color = c.color;
    }
    return {
      cluster,
      dateFormatter:
        typeof o.dateFormatter === "function" ? o.dateFormatter : null,
    };
  }

  /**
   * Merge new `eventMarkers` options over the current ones (a key you pass
   * replaces that key). The caller re-renders ({@link reapply}).
   * @param {EventMarkerOptions} patch
   * @private
   */
  setOptions(patch) {
    if (!patch || typeof patch !== "object") return;
    this._raw = { ...this._raw, ...patch };
    this._opts = EventMarkers._readOptions(this._raw);
  }

  /* ------------------------------------------------------------------ *
   * Normalization
   * ------------------------------------------------------------------ */

  /**
   * Coerce an x value to axis space (epoch ms for date-like input).
   * @private
   */
  _coerceX(x) {
    if (x == null) return null;
    if (typeof x === "number") return Number.isFinite(x) ? x : null;
    const t = new Date(x).getTime();
    return Number.isNaN(t) ? x : t; // pass through non-dates (category axes)
  }

  /**
   * Validate + normalize a user config into a stored item, or null if invalid.
   * @private
   */
  _normalize(config) {
    if (!config || typeof config !== "object") {
      Utils.warn("addEventMarker: a config object with an `x` is required.");
      return null;
    }
    const x = this._coerceX(config.x);
    if (x == null) {
      Utils.warn("addEventMarker: a valid `x` (time) is required.");
      return null;
    }
    const type = MARKER_TYPES[config.type] ? config.type : "custom";
    const defaults = MARKER_TYPES[type];
    const id = config.id != null ? String(config.id) : `evt-${++this._counter}`;
    return {
      id,
      type,
      x,
      label: config.label != null ? String(config.label) : undefined,
      description:
        config.description != null && config.description !== ""
          ? String(config.description)
          : undefined,
      color: config.color || defaults.color,
      glyph:
        config.glyph != null
          ? String(config.glyph).slice(0, 3)
          : defaults.glyph,
      position: config.position === "top" ? "top" : "bottom",
      dateFormatter:
        typeof config.dateFormatter === "function"
          ? config.dateFormatter
          : undefined,
      meta: config.meta,
    };
  }

  /**
   * Public-facing copy of a marker.
   * @returns {EventMarker|null}
   * @private
   */
  _public(item) {
    if (!item) return null;
    /** @type {EventMarker} */
    const out = {
      id: item.id,
      type: item.type,
      x: item.x,
      label: item.label,
      description: item.description,
      color: item.color,
      glyph: item.glyph,
      position: item.position,
      meta: item.meta,
    };
    if (item.dateFormatter) out.dateFormatter = item.dateFormatter;
    return out;
  }

  /** @private */
  _emit(name, payload) {
    if (this.ctx._emitter && typeof this.ctx._emitter.emit === "function") {
      this.ctx._emitter.emit(name, payload);
    }
  }

  /* ------------------------------------------------------------------ *
   * Text: title, date, accessible names
   * ------------------------------------------------------------------ */

  /**
   * The card title: the label, else the capitalized type.
   * @private
   */
  _title(item) {
    return item.label != null
      ? item.label
      : item.type.charAt(0).toUpperCase() + item.type.slice(1);
  }

  /**
   * Format an x value for the hover card: for epoch ms, the day the x-axis
   * prints for it as `YYYY-MM-DD` (the UTC day of a date at UTC midnight on a
   * daily series, else the local day; see `Utils.axisDay`), so the card, the
   * tooltip and the axis agree; else the raw value.
   * @private
   */
  _formatX(x) {
    return Utils.axisDay(x, XAxis.isIntradayChart(this.ctx));
  }

  /**
   * A marker's date as the card and its accessible name show it: the marker's
   * `dateFormatter`, else the chart's, else {@link _formatX}. A formatter that
   * throws or returns nothing falls back to the default.
   * @returns {string}
   * @private
   */
  _formatDate(item) {
    const fn = item.dateFormatter || this._opts.dateFormatter;
    if (fn) {
      try {
        const out = fn(item.x, this._public(item));
        if (out != null) return String(out);
      } catch (err) {
        Utils.warn("eventMarkers: dateFormatter threw;", err);
      }
    }
    return this._formatX(item.x);
  }

  /**
   * "<label>, <date>[, <description>]" for one marker.
   * @private
   */
  _markerName(item) {
    const parts = [this._title(item), this._formatDate(item)];
    if (item.description) parts.push(item.description);
    return parts.join(", ");
  }

  /**
   * "<first date>" or "<first date> to <last date>" for a cluster.
   * @private
   */
  _rangeText(items) {
    const a = this._formatDate(items[0]);
    const b = this._formatDate(items[items.length - 1]);
    return a === b ? a : `${a} to ${b}`;
  }

  /**
   * "N events, <range>: <title>, <title>[, and N more]" for a cluster.
   * @private
   */
  _clusterName(items) {
    const shown = items.slice(0, CLUSTER_LIST_MAX).map((i) => this._title(i));
    const rest = items.length - shown.length;
    if (rest > 0) shown.push(`and ${rest} more`);
    return `${items.length} events, ${this._rangeText(items)}: ${shown.join(", ")}`;
  }

  /* ------------------------------------------------------------------ *
   * Reprojection wiring (lazy)
   * ------------------------------------------------------------------ */

  /**
   * Begin listening for zoom/pan/resize so markers track the axis.
   * @private
   */
  _activate() {
    if (this._active) return;
    this._active = true;
    if (typeof this.ctx.on === "function") {
      // Both signals: `rangeChanging` tracks a wheel/pinch gesture frame by
      // frame, `rangeChange` catches the settled window (and the gestures that
      // emit no live frames, e.g. a programmatic setVisibleRange).
      this._unsubRange = this.ctx.on("rangeChange", this._boundPosition);
      this._unsubRanging = this.ctx.on("rangeChanging", this._boundPosition);
    }
    if (typeof window !== "undefined" && window.addEventListener) {
      window.addEventListener("resize", this._boundPosition);
    }
  }

  /**
   * Stop listening (called when the last marker is removed).
   * @private
   */
  _deactivate() {
    if (!this._active) return;
    this._active = false;
    ["_unsubRange", "_unsubRanging"].forEach((k) => {
      if (!this[k]) return;
      try {
        this[k]();
      } catch {
        /* already gone */
      }
      this[k] = null;
    });
    if (typeof window !== "undefined" && window.removeEventListener) {
      window.removeEventListener("resize", this._boundPosition);
    }
  }

  /* ------------------------------------------------------------------ *
   * DOM
   * ------------------------------------------------------------------ */

  /**
   * The overlay layer, created lazily over the chart element.
   * @private
   */
  _ensureLayer() {
    if (this._layerEl) return this._layerEl;
    const host = this.ctx.chartEl;
    if (!host || typeof document === "undefined") return null;
    if (
      typeof getComputedStyle === "function" &&
      getComputedStyle(host).position === "static"
    ) {
      host.style.position = "relative";
    }
    const layer = document.createElement("div");
    layer.className = "apexstock-event-markers";
    // Names the set for a screen reader ("Event markers, group"), which is
    // where the one tab stop lands.
    layer.setAttribute("role", "group");
    layer.setAttribute("aria-label", "Event markers");
    layer.style.cssText =
      "position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:6;";
    host.appendChild(layer);
    this._layerEl = layer;
    return layer;
  }

  /**
   * The shared hover/focus card, created lazily. It repeats what the focused
   * badge's accessible name already says, so it is hidden from assistive
   * technology rather than read twice.
   * @private
   */
  _ensureCard() {
    if (this._card) return this._card;
    const host = this.ctx.chartEl;
    if (!host || typeof document === "undefined") return null;
    const card = document.createElement("div");
    card.className = "apexstock-event-marker-card";
    card.setAttribute("aria-hidden", "true");
    card.style.cssText =
      "position:absolute;z-index:7;pointer-events:none;display:none;" +
      "transform:translate(-50%,-100%);";
    const part = (tag, cls) => {
      const el = document.createElement(tag);
      el.className = "apexstock-event-marker-card-" + cls;
      card.appendChild(el);
      return el;
    };
    this._cardTitle = part("div", "title");
    this._cardDate = part("div", "date");
    this._cardDesc = part("div", "desc");
    this._cardList = part("ul", "list");
    host.appendChild(card);
    this._card = card;
    return card;
  }

  /**
   * Chart axis globals for positioning, or null if not yet rendered.
   * @private
   */
  _globals() {
    const g = this.ctx.chart && this.ctx.chart.w && this.ctx.chart.w.globals;
    if (!g) return null;
    const minX = g.minX;
    const maxX = g.maxX;
    if (!(maxX > minX) || !g.gridWidth) return null;
    return {
      minX,
      maxX,
      left: g.translateX || 0,
      top: g.translateY || 0,
      w: g.gridWidth,
      h: g.gridHeight,
    };
  }

  /**
   * A focusable badge element (one marker, or a cluster): role=button, out of
   * the tab order until the layout makes it the tab stop.
   * @private
   */
  _stopEl(className, glyph, color, pill) {
    const el = document.createElement("div");
    el.className = className;
    el.setAttribute("role", "button");
    el.setAttribute("tabindex", "-1");
    el.style.cssText = "position:absolute;pointer-events:auto;display:none;";

    const badge = document.createElement("span");
    badge.className = "apexstock-event-marker-badge";
    badge.setAttribute("aria-hidden", "true");
    badge.style.cssText =
      BADGE_CSS +
      "border-radius:" +
      (pill ? "8px" : "3px") +
      ";background:" +
      color +
      ";color:" +
      // Read where the badge is painted, so a var() scoped to the chart
      // resolves (the layer exists before any badge is made).
      Utils.textOn(color, this._layerEl || this.ctx.chartEl) +
      ";";
    badge.textContent = glyph;
    el.appendChild(badge);

    el.addEventListener("mouseenter", (e) => this._onEnter(el, e));
    el.addEventListener("mouseleave", () => {
      if (this._hoverEl === el) this._hoverEl = null;
      this._restoreCard();
    });
    el.addEventListener("mousedown", () => this._onPress(el));
    el.addEventListener("click", (e) => this._onActivate(el, e));
    el.addEventListener("focus", (e) => this._onFocus(el, e));
    el.addEventListener("blur", () => this._onBlur(el));
    el.addEventListener("keydown", (e) => this._onKey(el, e));
    return el;
  }

  /**
   * Create (or replace) the badge element for one marker, then lay out (unless
   * the caller lays out once for a batch).
   * @private
   */
  _renderOne(item, layout = true) {
    const layer = this._ensureLayer();
    if (!layer) return;
    const prevFocus = this._focused();
    const old = this._els.get(item.id) || null;
    this._removeEl(item.id);
    // A cluster's badge, name and card are built from its members, so a
    // cluster holding this marker is stale; the layout makes it again. Every
    // other cluster element stays, for the layout to reuse.
    this._dropClustersWith(item.id);

    const el = this._stopEl(
      "apexstock-event-marker",
      item.glyph,
      item.color,
      false
    );
    el.setAttribute("data-marker-id", item.id);
    el.setAttribute("aria-label", this._markerName(item));

    layer.appendChild(el);
    this._els.set(item.id, el);
    if (!layout) return;
    if (this._placeOne(item, el, old)) {
      // Focus follows its marker onto the new element, as a layout does.
      if (prevFocus && !this._stopOf.has(prevFocus)) this._focusActive();
      if (old) this._restoreCard();
      return;
    }
    this._layout(prevFocus);
  }

  /**
   * The axis window a layout places badges for, as a comparable key.
   * @private
   */
  _windowKey(g) {
    return g ? [g.minX, g.maxX, g.left, g.top, g.w, g.h].join("|") : null;
  }

  /**
   * Whether the last layout can take a change to one marker without laying
   * every badge out again: no clustering (a badge can merge with its
   * neighbors) and the axis window the last layout used.
   * @returns {object|null} The axis globals when it can, else null.
   * @private
   */
  _incremental() {
    if (this._opts.cluster) return null;
    const g = this._globals();
    return g && this._windowKey(g) === this._layoutKey ? g : null;
  }

  /**
   * Take one element's stop out of the last layout (a marker removed, or
   * replaced by update()).
   * @private
   */
  _unstop(el) {
    const stop = el && this._stopOf.get(el);
    if (!stop) return;
    const i = this._stops.indexOf(stop);
    if (i >= 0) this._stops.splice(i, 1);
    this._stopOf.delete(el);
    if (this._tabStopEl === el) this._tabStopEl = null;
  }

  /**
   * Place one added or updated badge in the last layout without laying every
   * badge out again: take out the stop of the element it replaces, place it,
   * and insert its stop in date order (in the DOM too, so a screen reader
   * meets the markers in date order). Only when {@link _incremental} allows;
   * otherwise returns false and the caller lays everything out. Adding or
   * updating markers one by one thus costs a binary search each, not a
   * layout of all of them.
   * @param {object} item
   * @param {HTMLElement} el - Its new element.
   * @param {HTMLElement|null} old - The element it replaces, if any.
   * @returns {boolean} whether the badge was placed.
   * @private
   */
  _placeOne(item, el, old) {
    const g = this._incremental();
    if (!g) return false;
    this._unstop(old);
    const px = this._px(item, g);
    if (px != null) {
      const edge = item.position === "top" ? "top" : "bottom";
      this._place(el, px, edge, g);
      const stop = { el, items: [item], px, edge };
      // After every stop at the same x, as the layout's stable sort leaves it.
      const stops = this._stops;
      let lo = 0;
      let hi = stops.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (stops[mid].px <= px) lo = mid + 1;
        else hi = mid;
      }
      stops.splice(lo, 0, stop);
      this._stopOf.set(el, stop);
      const next = stops[lo + 1];
      if (next && el.parentNode === next.el.parentNode) {
        el.parentNode.insertBefore(el, next.el);
      }
    }
    // Created hidden when it is off the window: no stop to add.
    this._applyRoving();
    this._clearZoomControls(g);
    return true;
  }

  /**
   * The element for a cluster with these members, reused while they hold.
   * @private
   */
  _clusterEl(members) {
    const key = JSON.stringify(members.map((m) => m.id));
    let el = this._clusterEls.get(key);
    if (el) return el;

    const colors = new Set(members.map((m) => m.color));
    const color =
      (this._opts.cluster && this._opts.cluster.color) ||
      (colors.size === 1 ? members[0].color : CLUSTER_MIXED_COLOR);
    const n = members.length;
    el = this._stopEl(
      "apexstock-event-marker apexstock-event-marker-cluster",
      EventMarkers._countGlyph(n),
      color,
      true
    );
    el.setAttribute("data-cluster-size", String(n));
    el.setAttribute("aria-label", this._clusterName(members));
    this._layerEl.appendChild(el);
    this._clusterEls.set(key, el);
    return el;
  }

  /**
   * Badge width used to decide overlap, from the glyph (a 16px minimum, then
   * about 7px a character plus padding). An estimate rather than a measurement
   * so the layout needs no forced reflow per frame of a zoom.
   * @private
   */
  _badgeWidth(glyph) {
    return Math.max(16, 6 + 7 * String(glyph).length);
  }

  /**
   * What a cluster of `n` markers shows on its badge.
   * @param {number} n
   * @returns {string}
   * @private
   */
  static _countGlyph(n) {
    return n > 99 ? "99+" : String(n);
  }

  /**
   * Centers closer than this merge (clustering only): the `distance` option,
   * else the distance at which the two badges would touch.
   * @param {string} a - One badge's glyph.
   * @param {string} b - The other's.
   * @returns {number}
   * @private
   */
  _mergeDistance(a, b) {
    const d = this._opts.cluster && this._opts.cluster.distance;
    if (d != null) return d;
    return (this._badgeWidth(a) + this._badgeWidth(b)) / 2 + BADGE_GAP;
  }

  /**
   * Group visible badges into clusters, per edge. A badge joins the cluster
   * before it when it would overlap that cluster's own badge, which sits in
   * the middle of its members; otherwise it starts the next one. Comparing
   * with the cluster rather than with its last member keeps a cluster to the
   * badges that would cover it: a chain of evenly spaced markers, each close
   * to the next, used to merge end to end into one badge however far it ran
   * (164 quarterly markers over 40 years became one badge mid-axis).
   * @param {Array<{item: object, px: number, edge: string}>} visible
   * @returns {Array<Array<{item: object, px: number, edge: string}>>}
   * @private
   */
  _cluster(visible) {
    const runs = [];
    ["bottom", "top"].forEach((edge) => {
      let run = [];
      visible
        .filter((v) => v.edge === edge)
        .sort((a, b) => a.px - b.px)
        .forEach((v) => {
          if (run.length) {
            const center = (run[0].px + run[run.length - 1].px) / 2;
            const glyph =
              run.length > 1
                ? EventMarkers._countGlyph(run.length)
                : run[0].item.glyph;
            if (v.px - center < this._mergeDistance(glyph, v.item.glyph)) {
              run.push(v);
              return;
            }
            runs.push(run);
          }
          run = [v];
        });
      if (run.length) runs.push(run);
    });
    return runs;
  }

  /**
   * Pixel x of a marker on the grid, or null when it is off the grid.
   * @private
   */
  _px(item, g) {
    const px = g.left + ((item.x - g.minX) / (g.maxX - g.minX)) * g.w;
    if (!Number.isFinite(px)) return null;
    if (px < g.left - 0.5 || px > g.left + g.w + 0.5) return null;
    return px;
  }

  /**
   * Place a badge element on its edge at pixel x.
   * @private
   */
  _place(el, px, edge, g) {
    const bottom = edge !== "top";
    const top = bottom ? g.top + g.h : g.top;
    const key = px + "|" + top + "|" + edge;
    // Unchanged since the last layout: no style writes (a layout runs for
    // every marker added, and on every frame of a zoom).
    if (this._placed.get(el) === key && el.style.display === "block") return;
    this._placed.set(el, key);
    el.style.left = px + "px";
    el.style.top = top + "px";
    // Sit just off the axis line: badge above it at the bottom, below it at the top.
    el.style.transform = bottom
      ? "translate(-50%,calc(-100% - 4px))"
      : "translate(-50%,4px)";
    el.style.display = "block";
  }

  /**
   * Hide a badge element, writing only when it is shown.
   * @private
   */
  _hide(el) {
    if (el.style.display !== "none") el.style.display = "none";
  }

  /**
   * Position every badge from the current axis globals, cluster the ones that
   * would overlap (when clustering is on), and rebuild the keyboard stops.
   * Runs on add/update/remove and on every zoom, pan and resize.
   * @param {Element|null} [prevFocus] - The marker element that had focus
   *   before the caller changed the DOM; focus follows its marker.
   * @private
   */
  _layout(prevFocus = this._focused()) {
    const g = this._globals();
    const visible = [];
    this._els.forEach((el, id) => {
      const item = this.items[id];
      const px = item && g ? this._px(item, g) : null;
      if (px == null) {
        this._hide(el);
        return;
      }
      const edge = item.position === "top" ? "top" : "bottom";
      visible.push({ item, el, px, edge });
    });

    const runs = this._opts.cluster
      ? this._cluster(visible)
      : visible.map((v) => [v]);

    const stops = [];
    const keep = new Set();
    runs.forEach((run) => {
      if (run.length === 1) {
        const v = run[0];
        this._place(v.el, v.px, v.edge, g);
        stops.push({ el: v.el, items: [v.item], px: v.px, edge: v.edge });
        return;
      }
      run.forEach((v) => this._hide(v.el));
      const items = run.map((v) => v.item);
      const el = this._clusterEl(items);
      keep.add(el);
      const px = (run[0].px + run[run.length - 1].px) / 2;
      this._place(el, px, run[0].edge, g);
      stops.push({ el, items, px, edge: run[0].edge, cluster: true });
    });
    this._clusterEls.forEach((el, key) => {
      if (keep.has(el)) return;
      if (el.parentNode) el.parentNode.removeChild(el);
      this._clusterEls.delete(key);
    });

    // Date order. A bottom and a top badge at the same x keep insertion order.
    stops.sort((a, b) => a.px - b.px);
    this._stops = stops;
    this._layoutKey = this._windowKey(g);
    this._stopOf = new Map(stops.map((s) => [s.el, s]));
    this._orderDom(stops);
    this._applyRoving();
    this._clearZoomControls(g);

    // Focus follows its marker when its element was replaced or merged into
    // (or split out of) a cluster. A marker scrolled off the range lets focus
    // go rather than pulling it onto another marker.
    if (prevFocus && !this._stopOf.has(prevFocus)) this._focusActive();
    this._restoreCard();
  }

  /**
   * Put the shown badges in date order in the DOM, which is the order a
   * screen reader's browse mode reads them in (the arrow keys already follow
   * the stops). Markers are created in the order they were added and
   * clusters after them, so without this the 2008 cluster read after 2022,
   * and a marker added last read last whatever its date. Moves only the
   * elements out of order, never the focused one (moving it would drop
   * focus); hidden ones are passed over, as a reader passes over them.
   * @param {Array<{el: HTMLElement}>} stops - In date order.
   * @private
   */
  _orderDom(stops) {
    const layer = this._layerEl;
    if (!layer || !stops.length) return;
    const focused = this._focused();
    const shown = this._stopOf;
    let cursor = layer.firstChild;
    const pass = () => {
      while (cursor && !shown.has(cursor)) cursor = cursor.nextSibling;
    };
    pass();
    for (const { el } of stops) {
      if (el.parentNode !== layer) continue;
      if (el === cursor || el === focused) {
        // In place, or focused and left where it is: the stops passed over
        // to reach it come later in date order and move up on their turn.
        cursor = el.nextSibling;
        pass();
        continue;
      }
      layer.insertBefore(el, cursor);
    }
  }

  /**
   * Keep the zoom +/- control clear of the bottom-edge badges. It sits
   * centred near the bottom of the chart, over the main chart's badge row
   * when there are no indicator panes, so the markers under it could be
   * neither hovered nor clicked (a click zoomed the chart out instead). With
   * a bottom badge shown and the two overlapping, the control moves up just
   * above the badge row; otherwise it stays where the stylesheet puts it.
   * @param {object|null} g - The axis globals of this layout.
   * @private
   */
  _clearZoomControls(g) {
    const zc = this.ctx && this.ctx.zoomControls;
    if (!zc || typeof zc.clearBand !== "function") return;
    const bottomRow = g && this._stops.some((s) => s.edge !== "top");
    if (!bottomRow) {
      zc.clearBand(null);
      return;
    }
    // The bottom badges sit 4px above the plot's bottom edge, 16px tall.
    const lineY = g.top + g.h;
    zc.clearBand({ top: lineY - 4 - BADGE_HEIGHT, bottom: lineY - 4 });
  }

  /**
   * The stop showing the marker with this id, or null.
   * @private
   */
  _stopWith(id) {
    if (id == null) return null;
    return this._stops.find((s) => s.items.some((i) => i.id === id)) || null;
  }

  /**
   * The stop holding the tab stop: the last focused marker's, else the first.
   * @private
   */
  _activeStop() {
    return this._stopWith(this._activeId) || this._stops[0] || null;
  }

  /**
   * Exactly one visible stop is in the tab order (roving tabindex). Every
   * badge and cluster element is created out of it, so only the old and the
   * new tab stop are written.
   * @private
   */
  _applyRoving() {
    const active = this._activeStop();
    const el = active ? active.el : null;
    const prev = this._tabStopEl;
    if (prev && prev !== el) prev.setAttribute("tabindex", "-1");
    if (el && el.getAttribute("tabindex") !== "0") {
      el.setAttribute("tabindex", "0");
    }
    this._tabStopEl = el;
  }

  /**
   * Move focus to the stop showing the last focused marker, without
   * announcing it as user movement and without scrolling the page to it (a
   * rebuild after `update()` or a theme change must not pull the reader back
   * to the chart). Nothing happens when that marker is not shown.
   * @private
   */
  _focusActive() {
    const stop = this._stopWith(this._activeId);
    if (!stop || typeof stop.el.focus !== "function") return;
    this._quietFocus = true;
    try {
      stop.el.focus({ preventScroll: true });
    } finally {
      this._quietFocus = false;
    }
  }

  /**
   * The marker or cluster element that has focus, or null.
   * @private
   */
  _focused() {
    const layer = this._layerEl;
    if (!layer) return null;
    const root =
      typeof layer.getRootNode === "function" ? layer.getRootNode() : null;
    const active =
      (root && root.activeElement) ||
      (typeof document !== "undefined" ? document.activeElement : null);
    return active && active !== layer && layer.contains(active) ? active : null;
  }

  /* ------------------------------------------------------------------ *
   * Interaction
   * ------------------------------------------------------------------ */

  /** @private */
  _onEnter(el, e) {
    this._hoverEl = el;
    const stop = this._stopOf.get(el);
    if (!stop) return;
    this._showCard(stop);
    if (!stop.cluster) {
      const item = stop.items[0];
      this._emit("eventMarkerHover", {
        id: item.id,
        marker: this._public(item),
        nativeEvent: e,
      });
    }
  }

  /**
   * A press on a badge: the focus it gives the badge reads as a click, and a
   * press on the badge that already has focus makes it read that way too.
   * @private
   */
  _onPress(el) {
    if (this._focused() === el) this._focusVisible = false;
    else this._pointerFocus = true;
  }

  /** @private */
  _onFocus(el, e) {
    const byPointer = this._pointerFocus;
    this._pointerFocus = false;
    const stop = this._stopOf.get(el);
    if (!stop) return;
    // A refocus by the layout keeps how the marker was reached and whether
    // its card was dismissed; focus the reader moves resets both.
    if (!this._quietFocus) {
      this._focusVisible = !byPointer;
      this._dismissedId = null;
    }
    // A cluster keeps the member that was focused, so focus returns to it
    // when a zoom splits the cluster again.
    if (!stop.items.some((i) => i.id === this._activeId)) {
      this._activeId = stop.items[0].id;
    }
    this._applyRoving();
    // A click focuses the badge the pointer is already over: that hover was
    // announced on mouseenter, so it is not announced twice.
    const hovered = !!this._cardStop && this._cardStop.el === el;
    if (this._focusVisible && !this._isDismissed(stop)) this._showCard(stop);
    if (this._quietFocus || stop.cluster || hovered) return;
    const item = stop.items[0];
    this._emit("eventMarkerHover", {
      id: item.id,
      marker: this._public(item),
      nativeEvent: e,
    });
  }

  /** @private */
  _onBlur(el) {
    if (this._cardStop && this._cardStop.el === el) this._hideCard();
  }

  /**
   * Whether Escape dismissed the card of the marker(s) this stop shows.
   * @private
   */
  _isDismissed(stop) {
    const id = this._dismissedId;
    return id != null && stop.items.some((i) => i.id === id);
  }

  /**
   * Click, Enter or Space: a marker emits `eventMarkerClick`, a cluster `eventMarkerClusterClick`.
   * @private
   */
  _onActivate(el, e) {
    const stop = this._stopOf.get(el);
    if (!stop) return;
    if (!stop.cluster) {
      const item = stop.items[0];
      this._emit("eventMarkerClick", {
        id: item.id,
        marker: this._public(item),
        nativeEvent: e,
      });
      return;
    }
    const items = stop.items
      .slice()
      .sort((a, b) => (a.x < b.x ? -1 : a.x > b.x ? 1 : 0));
    this._emit("eventMarkerClusterClick", {
      ids: items.map((i) => i.id),
      markers: items.map((i) => this._public(i)),
      min: items[0].x,
      max: items[items.length - 1].x,
      nativeEvent: e,
    });
  }

  /**
   * Arrow keys move between the stops in date order (no wrap), Home and End
   * jump to the first and last, Enter and Space activate, Escape hides the
   * card.
   * @private
   */
  _onKey(el, e) {
    // The keyboard is in use: a focus it moves is not a click's.
    this._pointerFocus = false;
    const stop = this._stopOf.get(el);
    if (!stop) return;
    const stops = this._stops;
    const i = stops.indexOf(stop);
    const last = stops.length - 1;
    const target = {
      ArrowRight: i + 1,
      ArrowDown: i + 1,
      ArrowLeft: i - 1,
      ArrowUp: i - 1,
      Home: 0,
      End: last,
    }[e.key];
    if (typeof target === "number") {
      e.preventDefault();
      // A key that moves between the markers is keyboard use: from here the
      // focused marker shows its card, as one reached with Tab does.
      this._focusVisible = true;
      const next = stops[Math.max(0, Math.min(target, last))];
      if (next && next !== stop) next.el.focus();
      else if (!this._isDismissed(stop)) this._showCard(stop);
      return;
    }
    if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") {
      e.preventDefault();
      this._focusVisible = true;
      this._onActivate(el, e);
      return;
    }
    if (e.key === "Escape") {
      // Dismissed until focus moves, whether or not the card shows now: a
      // re-layout (a zoom, a streamed bar) must not bring it up. Any other
      // key (a modifier, a letter) changes nothing, so the card of a marker
      // focused by a click does not come back with the next re-layout.
      const shown = !!(this._card && this._card.style.display !== "none");
      this._hideCard();
      this._dismissedId = stop.items.some((it) => it.id === this._activeId)
        ? this._activeId
        : stop.items[0].id;
      // Only a card that was up is Escape's business; otherwise the page's
      // own Escape handling (closing its panel) gets the key.
      if (shown) e.stopPropagation();
    }
  }

  /* ------------------------------------------------------------------ *
   * Card
   * ------------------------------------------------------------------ */

  /**
   * Fill the card for one marker or a cluster (text only, never HTML).
   * @private
   */
  _fillCard(stop) {
    const list = this._cardList;
    list.textContent = "";
    if (!stop.cluster) {
      const item = stop.items[0];
      this._card.classList.remove("apexstock-event-marker-card-cluster");
      this._cardTitle.textContent = this._title(item);
      this._cardDate.textContent = this._formatDate(item);
      this._cardDesc.textContent = item.description || "";
      this._cardDesc.style.display = item.description ? "" : "none";
      list.style.display = "none";
      return;
    }
    const items = stop.items;
    this._card.classList.add("apexstock-event-marker-card-cluster");
    this._cardTitle.textContent = `${items.length} events`;
    this._cardDate.textContent = this._rangeText(items);
    this._cardDesc.textContent = "";
    this._cardDesc.style.display = "none";
    items.slice(0, CLUSTER_LIST_MAX).forEach((item) => {
      const li = document.createElement("li");
      const label = document.createElement("span");
      label.className = "apexstock-event-marker-card-item-label";
      label.textContent = this._title(item);
      const date = document.createElement("span");
      date.className = "apexstock-event-marker-card-item-date";
      date.textContent = this._formatDate(item);
      li.appendChild(label);
      li.appendChild(date);
      list.appendChild(li);
    });
    const rest = items.length - CLUSTER_LIST_MAX;
    if (rest > 0) {
      const li = document.createElement("li");
      li.className = "apexstock-event-marker-card-more";
      li.textContent = `+${rest} more`;
      list.appendChild(li);
    }
    list.style.display = "";
  }

  /**
   * Feed a preset's colors to the card's dark tokens. In light mode the card
   * already follows a preset through the `--apx-*` tokens the preset writes on
   * the container; the dark palette deliberately ignores `--apx-*` (a page's
   * light brand must not paint a dark chart), so a dark preset reaches it
   * through these private properties instead.
   * @private
   */
  _themeCard(card) {
    const tm = this.ctx.themeManager;
    const p = tm && tm.preset;
    const props = {
      "--_apexstock-marker-preset-bg": p && p.background,
      "--_apexstock-marker-preset-fore": p && p.axis,
      "--_apexstock-marker-preset-grid": p && p.grid,
    };
    Object.keys(props).forEach((k) => {
      if (props[k]) card.style.setProperty(k, props[k]);
      else card.style.removeProperty(k);
    });
  }

  /** @private */
  _showCard(stop) {
    const card = this._ensureCard();
    if (!card) return;
    this._fillCard(stop);
    this._themeCard(card);
    // Anchor the card just off the badge (badge itself is off the axis).
    const left = parseFloat(stop.el.style.left) || 0;
    const top = parseFloat(stop.el.style.top) || 0;
    const above = stop.edge !== "top";
    const ty = above ? "-100%" : "0";
    card.style.left = left + "px";
    card.style.top = (above ? top - 22 : top + 22) + "px";
    card.style.transform = `translate(-50%,${ty})`;
    card.style.display = "block";
    // Keep a card near either end of the plot inside the chart.
    const host = this.ctx.chartEl;
    const w = card.offsetWidth;
    const hostW = host && host.clientWidth;
    if (w > 0 && hostW > 0) {
      const lo = left - w / 2;
      const hi = left + w / 2;
      let shift = 0;
      if (hi > hostW - 4) shift = hostW - 4 - hi;
      if (lo + shift < 4) shift = 4 - lo;
      if (shift) {
        card.style.transform = `translate(calc(-50% + ${shift}px),${ty})`;
      }
    }
    this._cardStop = stop;
  }

  /** @private */
  _hideCard() {
    if (this._card) this._card.style.display = "none";
    this._cardStop = null;
  }

  /**
   * Show the focused stop's card, else hide it (after a hover or a re-layout).
   * Only for a marker reached from the keyboard whose card Escape has not
   * dismissed: one focused by a click lets its card go with the pointer.
   * @private
   */
  _restoreCard() {
    // The pointer is still over a badge: its card stays, as a hover card does.
    const hovered = this._hoverEl && this._stopOf.get(this._hoverEl);
    if (hovered) {
      this._showCard(hovered);
      return;
    }
    const focused = this._focusVisible ? this._focused() : null;
    const stop = focused && this._stopOf.get(focused);
    if (stop && !this._isDismissed(stop)) this._showCard(stop);
    else this._hideCard();
  }

  /**
   * Remove a single badge element by id.
   * @private
   */
  _removeEl(id) {
    const el = this._els.get(id);
    if (el && el.parentNode) el.parentNode.removeChild(el);
    this._els.delete(id);
  }

  /**
   * Remove the cluster elements that hold this marker (the next layout makes
   * the ones it needs). The others stay for the layout to reuse, so adding
   * one marker to a clustered chart does not rebuild every cluster.
   * @param {string} id
   * @private
   */
  _dropClustersWith(id) {
    if (!this._clusterEls.size) return;
    const needle = JSON.stringify(String(id));
    this._clusterEls.forEach((el, key) => {
      // The key is the members' ids as a JSON array, so the quoted id
      // matches exactly one member.
      if (!key.includes(needle)) return;
      if (el.parentNode) el.parentNode.removeChild(el);
      this._clusterEls.delete(key);
    });
  }

  /**
   * Remove every cluster element (the next layout makes the ones it needs).
   * @private
   */
  _dropClusters() {
    this._clusterEls.forEach((el) => {
      if (el.parentNode) el.parentNode.removeChild(el);
    });
    this._clusterEls.clear();
  }

  /**
   * Remove every badge and cluster element.
   * @private
   */
  _removeAllEls() {
    this._els.forEach((el) => {
      if (el.parentNode) el.parentNode.removeChild(el);
    });
    this._els.clear();
    this._dropClusters();
    this._stops = [];
    this._stopOf = new Map();
    this._tabStopEl = null;
    this._hoverEl = null;
    this._layoutKey = null;
  }

  /**
   * When the marker holding the tab stop goes, hand the tab stop to its
   * neighbor in date order (a fellow cluster member first), so focus does not
   * jump back to the first marker.
   * @private
   */
  _passTabStop(id) {
    if (this._activeId !== id) return;
    const stops = this._stops;
    const i = stops.findIndex((s) => s.items.some((it) => it.id === id));
    const pool = i < 0 ? [] : [stops[i], stops[i + 1], stops[i - 1]];
    const next = pool
      .map((s) => s && s.items.find((it) => it.id !== id))
      .find(Boolean);
    this._activeId = next ? next.id : null;
  }

  /* ------------------------------------------------------------------ *
   * Public API (proxied by ApexStock)
   * ------------------------------------------------------------------ */

  /**
   * Add (or replace, if `id` already exists) an event marker.
   * @param {EventMarkerConfig} config
   * @returns {string|null} the marker id, or null on invalid input.
   */
  add(config) {
    const item = this._normalize(config);
    if (!item) return null;
    this.items[item.id] = item;
    this._activate();
    this._renderOne(item);
    this._emit("eventMarkerAdded", { id: item.id, marker: this._public(item) });
    return item.id;
  }

  /**
   * Patch an existing marker (merges into its config).
   * @param {string} id
   * @param {Partial<EventMarkerConfig>} [patch]
   * @returns {boolean} false if no such marker.
   */
  update(id, patch = {}) {
    id = String(id);
    const existing = this.items[id];
    if (!existing) {
      Utils.warn(`updateEventMarker: no marker with id "${id}".`);
      return false;
    }
    const item = this._normalize({ ...this._public(existing), ...patch, id });
    if (!item) return false;
    this.items[id] = item;
    this._renderOne(item);
    this._emit("eventMarkerUpdated", { id, marker: this._public(item) });
    return true;
  }

  /**
   * Remove a marker by id.
   * @param {string} id
   * @returns {boolean} false if no such marker.
   */
  remove(id) {
    id = String(id);
    if (!this.items[id]) return false;
    const prevFocus = this._focused();
    this._passTabStop(id);
    delete this.items[id];
    const old = this._els.get(id) || null;
    this._removeEl(id);
    if (Object.keys(this.items).length === 0) {
      this.clear(false);
    } else {
      this._dropClustersWith(id);
      const g = this._incremental();
      if (g) {
        // Take its stop out of the last layout rather than lay every badge
        // out again, as add() does.
        this._unstop(old);
        this._applyRoving();
        this._clearZoomControls(g);
        if (prevFocus && prevFocus === old) this._focusActive();
        this._restoreCard();
      } else {
        this._layout(prevFocus);
      }
    }
    this._emit("eventMarkerRemoved", { id });
    return true;
  }

  /**
   * Remove every marker.
   * @param {boolean} [emit=true] - false skips `eventMarkersCleared` (internal).
   */
  clear(emit = true) {
    this._removeAllEls();
    this.items = {};
    this._activeId = null;
    this._hideCard();
    this._deactivate();
    if (emit) this._emit("eventMarkersCleared", {});
  }

  /**
   * @param {string} id
   * @returns {EventMarker|null} a copy of the marker config, or null.
   */
  get(id) {
    return this._public(this.items[String(id)]) || null;
  }

  /** @returns {EventMarker[]} copies of all marker configs. */
  getAll() {
    return Object.values(this.items).map((m) => this._public(m));
  }

  /* ------------------------------------------------------------------ *
   * Lifecycle
   * ------------------------------------------------------------------ */

  /**
   * Rebuild every badge from the stored items and reposition. Called after any
   * chart re-render (update / theme / chart-type switch), after the
   * `eventMarkers` options change, and once from {@link ApexStock#render} to
   * draw markers added before the chart existed. Keyboard focus on a marker
   * survives the rebuild.
   */
  reapply() {
    const ids = Object.keys(this.items);
    if (ids.length === 0) return;
    this._activate();
    const hadFocus = !!this._focused();
    // Rebuild all elements (the previous layer may have been discarded).
    this._removeAllEls();
    ids.forEach((id) => this._renderOne(this.items[id], false));
    this._layout(null);
    if (hadFocus) this._focusActive();
  }

  /**
   * Lossless plain-JSON snapshot of every marker, for state serialization.
   * A marker's `dateFormatter` (a function) is not captured.
   * @returns {object[]}
   * @private
   */
  _serialize() {
    return this.getAll()
      .map((m) => {
        try {
          return JSON.parse(JSON.stringify(m));
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  }

  /**
   * Replace all markers with a serialized list (from {@link _serialize}). Each
   * marker is added as {@link add} adds it (and announced with
   * `eventMarkerAdded`), with one layout for the whole list.
   * @param {object[]} list
   * @private
   */
  _restore(list) {
    // Keyboard focus on a marker the new list still has stays on it, as it
    // does through update() and a theme change.
    const hadFocus = !!this._focused();
    const activeId = this._activeId;
    this.clear();
    if (!Array.isArray(list)) return;
    const added = [];
    list.forEach((m) => {
      if (!m || m.x == null) return;
      const item = this._normalize(m);
      if (!item) return;
      this.items[item.id] = item;
      added.push(item);
    });
    if (!added.length) return;
    this._activate();
    if (activeId != null && this.items[activeId]) this._activeId = activeId;
    added.forEach((item) => this._renderOne(item, false));
    this._layout(null);
    if (hadFocus) this._focusActive();
    added.forEach((item) =>
      this._emit("eventMarkerAdded", {
        id: item.id,
        marker: this._public(item),
      })
    );
  }

  /** Remove all markers and drop state. */
  destroy() {
    this.clear();
    if (this._card && this._card.parentNode) {
      this._card.parentNode.removeChild(this._card);
    }
    this._card = null;
    if (this._layerEl && this._layerEl.parentNode) {
      this._layerEl.parentNode.removeChild(this._layerEl);
    }
    this._layerEl = null;
  }
}
