/**
 * ZoomControls component for ApexStock
 * Adds zoom in and zoom out buttons to the chart
 */
export default class ZoomControls {
    /** Fraction of the visible range each zoom-in/out click adds or removes. */
    static ZOOM_FACTOR: number;
    /**
     * The control's distance from the chart's bottom edge, in px, as the
     * stylesheet sets it (`.apexstock-zoom-controls { bottom }`).
     * @private
     */
    private static BOTTOM;
    /** Space kept between the control and a band it clears, in px. @private */
    private static GAP;
    /**
     * Creates zoom control buttons
     * @param {import("../ApexStock.js").default} context - The ApexStock instance
     */
    constructor(context: import("../ApexStock.js").default);
    context: import("../ApexStock.js").default;
    chartEl: HTMLElement;
    chart: any;
    controlsContainer: HTMLDivElement;
    zoomInButton: HTMLButtonElement;
    zoomOutButton: HTMLButtonElement;
    /** The control's height in px, read once (see clearBand). @private */
    private _height;
    /**
     * Initialize zoom controls
     */
    init(): void;
    /**
     * Create the container for zoom controls
     */
    createContainer(): void;
    /**
     * Create zoom in and zoom out buttons
     */
    createButtons(): void;
    /**
     * Add event listeners to the zoom buttons
     */
    addEventListeners(): void;
    /**
     * Apply a new visible range to the main chart and all indicator panes.
     * `minX`/`maxX` are in the axis's own value space (timestamps for a
     * numeric/datetime axis, data indices for a category axis) — the same space
     * `getCurrentZoomState()` reports and `zoomX()` expects.
     * @param {number} minX
     * @param {number} maxX
     */
    applyRange(minX: number, maxX: number): void;
    /**
     * Zoom in on the chart (shrink the visible range around its center).
     */
    zoomIn(): void;
    /**
     * Zoom out on the chart (grow the visible range, bounded by the full data).
     */
    zoomOut(): void;
    /**
     * Keep the control clear of a band of the chart, in px from the chart
     * element's top: the bottom-edge event marker badges (see EventMarkers).
     * When the control, where the stylesheet puts it, overlaps the band, it
     * moves up to sit just above it; `null`, or a band it does not overlap,
     * puts it back. Writes only when the position changes.
     * @param {{top: number, bottom: number}|null} band
     * @returns {void}
     * @private
     */
    private clearBand;
    /**
     * Clean up resources
     */
    destroy(): void;
}
