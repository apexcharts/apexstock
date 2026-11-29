export default class StateSerializer {
    /** Current schema version. */
    static VERSION: number;
    /**
     * Capture the current chart state as a plain, JSON-serializable object.
     * @param {import("../ApexStock.js").default} ctx - The ApexStock instance.
     * @returns {import("../types.js").ApexStockState}
     */
    static capture(ctx: import("../ApexStock.js").default): import("../types.js").ApexStockState;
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
    static apply(ctx: import("../ApexStock.js").default, state: Partial<import("../types.js").ApexStockState>, options?: import("../types.js").RangeAnimationOptions): Promise<import("../types.js").RangeAnimationResult> | undefined;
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
    private static _reconcileIndicators;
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
    static migrate(state: any): import("../types.js").ApexStockState;
}
