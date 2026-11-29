/**
 * Resolve an easing option to a function of progress (0..1).
 * @param {string|((t: number) => number)} [easing]
 * @returns {(t: number) => number}
 */
export function resolveEasing(easing?: string | ((t: number) => number)): (t: number) => number;
/**
 * Resolve a duration option: a finite number of milliseconds, 0 or more.
 * @param {*} duration
 * @returns {number}
 */
export function resolveDuration(duration: any): number;
/**
 * Whether the reader has asked the system for reduced motion.
 * @returns {boolean}
 */
export function prefersReducedMotion(): boolean;
/**
 * The window at progress `t` (0..1, already eased) between two windows. See
 * the file header for the path it takes.
 * @param {{minX: number, maxX: number}} from
 * @param {{minX: number, maxX: number}} to
 * @param {number} t
 * @returns {{minX: number, maxX: number}}
 */
export function interpolateWindow(from: {
    minX: number;
    maxX: number;
}, to: {
    minX: number;
    maxX: number;
}, t: number): {
    minX: number;
    maxX: number;
};
/** Default animation length, in milliseconds. */
export const DEFAULT_DURATION: 600;
/** Default easing name. */
export const DEFAULT_EASING: "easeInOut";
export default class RangeAnimator {
    /**
     * @param {Object} host
     * @param {() => ({minX: number, maxX: number}|null)} host.read - The window on screen.
     * @param {(w: {minX: number, maxX: number}) => void} host.apply - Set the window.
     * @param {() => void} [host.onComplete] - Called once the last frame is drawn.
     */
    constructor(host: {
        read: () => ({
            minX: number;
            maxX: number;
        } | null);
        apply: (w: {
            minX: number;
            maxX: number;
        }) => void;
        onComplete?: () => void;
    });
    host: {
        read: () => ({
            minX: number;
            maxX: number;
        } | null);
        apply: (w: {
            minX: number;
            maxX: number;
        }) => void;
        onComplete?: () => void;
    };
    /** The running animation, or null. @private */
    private _run;
    /** @returns {boolean} whether an animation is running. */
    get active(): boolean;
    /**
     * @returns {boolean} whether a frame is being applied right now, so the
     *   chart events it raises are the animation's own.
     */
    get applying(): boolean;
    /**
     * Animate to `to`. Replaces a running animation. Sets the window at once,
     * and resolves at once, when there is nothing to animate from (before
     * render), when the window is already there, when the duration is 0, or
     * when reduced motion is asked for.
     * @param {{minX: number, maxX: number}} to
     * @param {import("../types.js").RangeAnimationOptions} [opts]
     * @returns {Promise<import("../types.js").RangeAnimationResult>}
     */
    start(to: {
        minX: number;
        maxX: number;
    }, opts?: import("../types.js").RangeAnimationOptions): Promise<import("../types.js").RangeAnimationResult>;
    /**
     * Stop the running animation where it is.
     * @param {"replaced"|"interaction"|"destroyed"} reason
     * @returns {boolean} whether one was running.
     */
    cancel(reason: "replaced" | "interaction" | "destroyed"): boolean;
    /**
     * Cancel the running animation if something other than it has moved the
     * window. Called from the chart's zoom, scroll, and update events; a no-op
     * while one of the animation's own frames is being applied.
     * @returns {void}
     */
    check(): void;
    /** @private */
    private _movedElsewhere;
    /** @private */
    private _step;
}
