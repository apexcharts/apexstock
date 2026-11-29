export default class EventMarkers {
    /**
     * Normalize the `eventMarkers` option.
     * @param {EventMarkerOptions} cfg
     * @returns {{cluster: {distance?: number, color?: string}|null, dateFormatter: Function|null}}
     * @private
     */
    private static _readOptions;
    /**
     * What a cluster of `n` markers shows on its badge.
     * @param {number} n
     * @returns {string}
     * @private
     */
    private static _countGlyph;
    /** @param {import("../ApexStock.js").default} ctx */
    constructor(ctx: import("../ApexStock.js").default);
    ctx: import("../ApexStock.js").default;
    /** @type {Object.<string, object>} id -> normalized marker */
    items: {
        [x: string]: any;
    };
    /** @private */
    private _counter;
    /** @private */
    private _layerEl;
    /** @private */
    private _card;
    /** @private */
    private _cardTitle;
    /** @private */
    private _cardDate;
    /** @private */
    private _cardDesc;
    /** @private */
    private _cardList;
    /** @private */
    private _cardStop;
    /**
     * @type {Map<string, HTMLElement>} id -> badge element
     * @private
     */
    private _els;
    /**
     * @type {Map<string, HTMLElement>} member-ids key -> cluster element
     * @private
     */
    private _clusterEls;
    /** @private */
    private _stops;
    /** @private */
    private _stopOf;
    /** @private */
    private _activeId;
    /** @private */
    private _quietFocus;
    /** @private */
    private _focusVisible;
    /** @private */
    private _pointerFocus;
    /** @private */
    private _dismissedId;
    /** @private */
    private _tabStopEl;
    /** @private */
    private _hoverEl;
    /** @private */
    private _layoutKey;
    /** @private */
    private _placed;
    /**
     * The `eventMarkers` options as given (merged by setOptions).
     * @private
     */
    private _raw;
    /** @private */
    private _opts;
    /** @private */
    private _active;
    /** @private */
    private _unsubRange;
    /** @private */
    private _unsubRanging;
    /** @private */
    private _boundPosition;
    /**
     * Merge new `eventMarkers` options over the current ones (a key you pass
     * replaces that key). The caller re-renders ({@link reapply}).
     * @param {EventMarkerOptions} patch
     * @private
     */
    private setOptions;
    /**
     * Coerce an x value to axis space (epoch ms for date-like input).
     * @private
     */
    private _coerceX;
    /**
     * Validate + normalize a user config into a stored item, or null if invalid.
     * @private
     */
    private _normalize;
    /**
     * Public-facing copy of a marker.
     * @returns {EventMarker|null}
     * @private
     */
    private _public;
    /** @private */
    private _emit;
    /**
     * The card title: the label, else the capitalized type.
     * @private
     */
    private _title;
    /**
     * Format an x value for the hover card: for epoch ms, the day the x-axis
     * prints for it as `YYYY-MM-DD` (the UTC day of a date at UTC midnight on a
     * daily series, else the local day; see `Utils.axisDay`), so the card, the
     * tooltip and the axis agree; else the raw value.
     * @private
     */
    private _formatX;
    /**
     * A marker's date as the card and its accessible name show it: the marker's
     * `dateFormatter`, else the chart's, else {@link _formatX}. A formatter that
     * throws or returns nothing falls back to the default.
     * @returns {string}
     * @private
     */
    private _formatDate;
    /**
     * "<label>, <date>[, <description>]" for one marker.
     * @private
     */
    private _markerName;
    /**
     * "<first date>" or "<first date> to <last date>" for a cluster.
     * @private
     */
    private _rangeText;
    /**
     * "N events, <range>: <title>, <title>[, and N more]" for a cluster.
     * @private
     */
    private _clusterName;
    /**
     * Begin listening for zoom/pan/resize so markers track the axis.
     * @private
     */
    private _activate;
    /**
     * Stop listening (called when the last marker is removed).
     * @private
     */
    private _deactivate;
    /**
     * The overlay layer, created lazily over the chart element.
     * @private
     */
    private _ensureLayer;
    /**
     * The shared hover/focus card, created lazily. It repeats what the focused
     * badge's accessible name already says, so it is hidden from assistive
     * technology rather than read twice.
     * @private
     */
    private _ensureCard;
    /**
     * Chart axis globals for positioning, or null if not yet rendered.
     * @private
     */
    private _globals;
    /**
     * A focusable badge element (one marker, or a cluster): role=button, out of
     * the tab order until the layout makes it the tab stop.
     * @private
     */
    private _stopEl;
    /**
     * Create (or replace) the badge element for one marker, then lay out (unless
     * the caller lays out once for a batch).
     * @private
     */
    private _renderOne;
    /**
     * The axis window a layout places badges for, as a comparable key.
     * @private
     */
    private _windowKey;
    /**
     * Whether the last layout can take a change to one marker without laying
     * every badge out again: no clustering (a badge can merge with its
     * neighbors) and the axis window the last layout used.
     * @returns {object|null} The axis globals when it can, else null.
     * @private
     */
    private _incremental;
    /**
     * Take one element's stop out of the last layout (a marker removed, or
     * replaced by update()).
     * @private
     */
    private _unstop;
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
    private _placeOne;
    /**
     * The element for a cluster with these members, reused while they hold.
     * @private
     */
    private _clusterEl;
    /**
     * Badge width used to decide overlap, from the glyph (a 16px minimum, then
     * about 7px a character plus padding). An estimate rather than a measurement
     * so the layout needs no forced reflow per frame of a zoom.
     * @private
     */
    private _badgeWidth;
    /**
     * Centers closer than this merge (clustering only): the `distance` option,
     * else the distance at which the two badges would touch.
     * @param {string} a - One badge's glyph.
     * @param {string} b - The other's.
     * @returns {number}
     * @private
     */
    private _mergeDistance;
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
    private _cluster;
    /**
     * Pixel x of a marker on the grid, or null when it is off the grid.
     * @private
     */
    private _px;
    /**
     * Place a badge element on its edge at pixel x.
     * @private
     */
    private _place;
    /**
     * Hide a badge element, writing only when it is shown.
     * @private
     */
    private _hide;
    /**
     * Position every badge from the current axis globals, cluster the ones that
     * would overlap (when clustering is on), and rebuild the keyboard stops.
     * Runs on add/update/remove and on every zoom, pan and resize.
     * @param {Element|null} [prevFocus] - The marker element that had focus
     *   before the caller changed the DOM; focus follows its marker.
     * @private
     */
    private _layout;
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
    private _orderDom;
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
    private _clearZoomControls;
    /**
     * The stop showing the marker with this id, or null.
     * @private
     */
    private _stopWith;
    /**
     * The stop holding the tab stop: the last focused marker's, else the first.
     * @private
     */
    private _activeStop;
    /**
     * Exactly one visible stop is in the tab order (roving tabindex). Every
     * badge and cluster element is created out of it, so only the old and the
     * new tab stop are written.
     * @private
     */
    private _applyRoving;
    /**
     * Move focus to the stop showing the last focused marker, without
     * announcing it as user movement and without scrolling the page to it (a
     * rebuild after `update()` or a theme change must not pull the reader back
     * to the chart). Nothing happens when that marker is not shown.
     * @private
     */
    private _focusActive;
    /**
     * The marker or cluster element that has focus, or null.
     * @private
     */
    private _focused;
    /** @private */
    private _onEnter;
    /**
     * A press on a badge: the focus it gives the badge reads as a click, and a
     * press on the badge that already has focus makes it read that way too.
     * @private
     */
    private _onPress;
    /** @private */
    private _onFocus;
    /** @private */
    private _onBlur;
    /**
     * Whether Escape dismissed the card of the marker(s) this stop shows.
     * @private
     */
    private _isDismissed;
    /**
     * Click, Enter or Space: a marker emits `eventMarkerClick`, a cluster `eventMarkerClusterClick`.
     * @private
     */
    private _onActivate;
    /**
     * Arrow keys move between the stops in date order (no wrap), Home and End
     * jump to the first and last, Enter and Space activate, Escape hides the
     * card.
     * @private
     */
    private _onKey;
    /**
     * Fill the card for one marker or a cluster (text only, never HTML).
     * @private
     */
    private _fillCard;
    /**
     * Feed a preset's colors to the card's dark tokens. In light mode the card
     * already follows a preset through the `--apx-*` tokens the preset writes on
     * the container; the dark palette deliberately ignores `--apx-*` (a page's
     * light brand must not paint a dark chart), so a dark preset reaches it
     * through these private properties instead.
     * @private
     */
    private _themeCard;
    /** @private */
    private _showCard;
    /** @private */
    private _hideCard;
    /**
     * Show the focused stop's card, else hide it (after a hover or a re-layout).
     * Only for a marker reached from the keyboard whose card Escape has not
     * dismissed: one focused by a click lets its card go with the pointer.
     * @private
     */
    private _restoreCard;
    /**
     * Remove a single badge element by id.
     * @private
     */
    private _removeEl;
    /**
     * Remove the cluster elements that hold this marker (the next layout makes
     * the ones it needs). The others stay for the layout to reuse, so adding
     * one marker to a clustered chart does not rebuild every cluster.
     * @param {string} id
     * @private
     */
    private _dropClustersWith;
    /**
     * Remove every cluster element (the next layout makes the ones it needs).
     * @private
     */
    private _dropClusters;
    /**
     * Remove every badge and cluster element.
     * @private
     */
    private _removeAllEls;
    /**
     * When the marker holding the tab stop goes, hand the tab stop to its
     * neighbor in date order (a fellow cluster member first), so focus does not
     * jump back to the first marker.
     * @private
     */
    private _passTabStop;
    /**
     * Add (or replace, if `id` already exists) an event marker.
     * @param {EventMarkerConfig} config
     * @returns {string|null} the marker id, or null on invalid input.
     */
    add(config: EventMarkerConfig): string | null;
    /**
     * Patch an existing marker (merges into its config).
     * @param {string} id
     * @param {Partial<EventMarkerConfig>} [patch]
     * @returns {boolean} false if no such marker.
     */
    update(id: string, patch?: Partial<EventMarkerConfig>): boolean;
    /**
     * Remove a marker by id.
     * @param {string} id
     * @returns {boolean} false if no such marker.
     */
    remove(id: string): boolean;
    /**
     * Remove every marker.
     * @param {boolean} [emit=true] - false skips `eventMarkersCleared` (internal).
     */
    clear(emit?: boolean): void;
    /**
     * @param {string} id
     * @returns {EventMarker|null} a copy of the marker config, or null.
     */
    get(id: string): EventMarker | null;
    /** @returns {EventMarker[]} copies of all marker configs. */
    getAll(): EventMarker[];
    /**
     * Rebuild every badge from the stored items and reposition. Called after any
     * chart re-render (update / theme / chart-type switch), after the
     * `eventMarkers` options change, and once from {@link ApexStock#render} to
     * draw markers added before the chart existed. Keyboard focus on a marker
     * survives the rebuild.
     */
    reapply(): void;
    /**
     * Lossless plain-JSON snapshot of every marker, for state serialization.
     * A marker's `dateFormatter` (a function) is not captured.
     * @returns {object[]}
     * @private
     */
    private _serialize;
    /**
     * Replace all markers with a serialized list (from {@link _serialize}). Each
     * marker is added as {@link add} adds it (and announced with
     * `eventMarkerAdded`), with one layout for the whole list.
     * @param {object[]} list
     * @private
     */
    private _restore;
    /** Remove all markers and drop state. */
    destroy(): void;
}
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
 */
export type EventMarkerConfig = {
    /**
     * - Anchor time (timestamp/date/category).
     */
    x: number | string | Date;
    /**
     * - Marker kind (sets the default glyph + color).
     */
    type?: "earnings" | "dividend" | "split" | "news" | "custom";
    /**
     * - Stable id; auto-generated ("evt-N") when omitted.
     */
    id?: string;
    /**
     * - Hover-card title; falls back to the type name.
     */
    label?: string;
    /**
     * - A line of detail shown under the title in
     * the hover/focus card, and read out at the end of the badge's accessible
     * name. Set as text, never parsed as HTML. Unset (the default) shows title
     * and date only, as before.
     */
    description?: string;
    /**
     * - Badge color; defaults from the type.
     */
    color?: string;
    /**
     * - Badge text (1 to 3 chars); defaults from the type.
     */
    glyph?: string;
    /**
     * - Which edge the badge sits on.
     */
    position?: "top" | "bottom";
    /**
     * - Formats this marker's
     * date in its card and accessible name, over the chart-level
     * `eventMarkers.dateFormatter`. A function, so `getState()` does not capture
     * it; a restored marker uses the chart-level formatter.
     */
    dateFormatter?: EventMarkerDateFormatter;
    /**
     * - Arbitrary consumer payload, returned by get()/getAll().
     */
    meta?: any;
};
/**
 * Formats a marker's date for its card and accessible name. Without one the
 * date is the day the x-axis prints for an epoch-ms `x`, as `YYYY-MM-DD` (the
 * UTC day of a date at UTC midnight on a daily series, the local day of any
 * other), or the raw `x`. Returning `null` or `undefined` falls back to that
 * default.
 */
export type EventMarkerDateFormatter = (x: number | string, marker: EventMarker) => string | null | undefined;
/**
 * A stored event marker, as `getEventMarker()` / `getEventMarkers()` return it.
 */
export type EventMarker = {
    id: string;
    type: "earnings" | "dividend" | "split" | "news" | "custom";
    /**
     * - Epoch ms for a date-like `x`, else the raw value.
     */
    x: number | string;
    label?: string;
    description?: string;
    color: string;
    glyph: string;
    position: "top" | "bottom";
    /**
     * - Present only when set.
     */
    dateFormatter?: EventMarkerDateFormatter;
    meta?: any;
};
/**
 * Clustering, the `eventMarkers.cluster` chart option. Markers on the same edge
 * whose badges would overlap at the current zoom merge into one badge that
 * shows how many there are; it re-clusters on every zoom, pan and resize. A
 * badge joins a cluster when it would overlap the cluster's own badge (in the
 * middle of its members), so evenly spaced markers make a row of clusters,
 * never one for all of them. Members that share an `x` sit on the same pixel
 * at any zoom, so they stay one cluster however far the chart is zoomed in:
 * handle them from the `eventMarkerClusterClick` event's `markers`.
 */
export type EventMarkerClusterOptions = {
    /**
     * - `false` turns clustering off.
     */
    enabled?: boolean;
    /**
     * - A badge joins the cluster before it when its
     * center is closer than this many pixels to the cluster badge's center.
     * Default: when the two would touch, from their widths (about 18px for two
     * one-letter badges).
     */
    distance?: number;
    /**
     * - The cluster badge's color. Default: the members'
     * color when they all share one, else `"#64748b"`.
     */
    color?: string;
};
/**
 * The `eventMarkers` chart option (construction, `update()`, or
 * `setEventMarkerOptions()`).
 */
export type EventMarkerOptions = {
    /**
     * - Merge
     * overlapping badges into counted clusters. Off by default.
     */
    cluster?: boolean | EventMarkerClusterOptions;
    /**
     * - Formats every marker's
     * date in its card and accessible name. A marker's own `dateFormatter` wins.
     */
    dateFormatter?: EventMarkerDateFormatter;
};
/**
 * Payload of the `eventMarkerClusterClick` event, fired when a cluster badge is
 * clicked or activated from the keyboard (Enter or Space). Zooming in on the
 * members is one call: `chart.setVisibleRange(min, max)` (pad it to taste).
 */
export type EventMarkerClusterEvent = {
    /**
     * - Member ids, in date order.
     */
    ids: string[];
    /**
     * - Copies of the members, in date order.
     */
    markers: EventMarker[];
    /**
     * - The earliest member's `x`, in epoch ms (only
     * markers on the date axis are drawn, so only they can cluster).
     */
    min: number;
    /**
     * - The latest member's `x`, in epoch ms.
     */
    max: number;
    nativeEvent: Event;
};
