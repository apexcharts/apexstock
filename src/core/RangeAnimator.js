/**
 * RangeAnimator moves the visible x-window from where it is to a target over a
 * few hundred milliseconds, one chart update per animation frame. It backs
 * `setVisibleRange(min, max, { animate: true })` and the animated zoom of
 * `setState(state, { animate: true })`.
 *
 * The frames are timed, not counted: each one places the window where it
 * should be at that moment, so a chart that takes longer than a frame to draw
 * shows fewer steps rather than a slower zoom. It ends once the last frame is
 * drawn, which on a chart whose frames are slow to draw can be a slow frame or
 * two after the duration.
 *
 * The span changes geometrically about the point that has the same relative
 * position in both windows, so a zoom runs at a steady perceived rate: a
 * 40-year zoom-out does not spend its first frames racing through the first
 * few months. Each edge moves only from its start value to its end value, so
 * the window never shows anything outside the two windows it travels between.
 * Two windows of the same span give a plain pan.
 *
 * One animation runs at a time. It is cancelled by a newer one, by anything
 * else that moves the window (a zoom, pan, or reset by the user, or another
 * update), and by the chart's destroy(); its promise then resolves with
 * `completed: false` and the reason. It never rejects. When the reader has
 * asked for reduced motion (`prefers-reduced-motion: reduce`), the window is
 * set at once.
 *
 * The host supplies two functions: `read()` returns the window on screen
 * (`{minX, maxX}`, or null before render) and `apply(window)` sets one. Every
 * window is in the x-axis's own value space, the one `zoomX` takes.
 */
import Utils from "../utils/Utils.js";

/** Default animation length, in milliseconds. */
export const DEFAULT_DURATION = 600;

/** Default easing name. */
export const DEFAULT_EASING = "easeInOut";

/**
 * The named easings, keyed by their lowercased name (`"easeInOut"` and
 * ApexCharts' `"easeinout"` both resolve). Cubic, like the CSS defaults.
 * @type {Object.<string, (t: number) => number>}
 */
const EASINGS = {
  linear: (t) => t,
  easein: (t) => t * t * t,
  easeout: (t) => 1 - (1 - t) ** 3,
  easeinout: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
};

/**
 * Resolve an easing option to a function of progress (0..1).
 * @param {string|((t: number) => number)} [easing]
 * @returns {(t: number) => number}
 */
export function resolveEasing(easing) {
  if (typeof easing === "function") return easing;
  if (easing == null) return EASINGS[DEFAULT_EASING.toLowerCase()];
  const fn = EASINGS[String(easing).toLowerCase()];
  if (fn) return fn;
  Utils.warn(
    `Unknown easing "${easing}"; using "${DEFAULT_EASING}". Use one of linear, easeIn, easeOut, easeInOut, or a function.`
  );
  return EASINGS[DEFAULT_EASING.toLowerCase()];
}

/**
 * Resolve a duration option: a finite number of milliseconds, 0 or more.
 * @param {*} duration
 * @returns {number}
 */
export function resolveDuration(duration) {
  if (duration == null) return DEFAULT_DURATION;
  const d = Number(duration);
  if (Number.isFinite(d) && d >= 0) return d;
  Utils.warn(
    `Invalid animation duration "${duration}"; using ${DEFAULT_DURATION}ms.`
  );
  return DEFAULT_DURATION;
}

/**
 * Whether the reader has asked the system for reduced motion.
 * @returns {boolean}
 */
export function prefersReducedMotion() {
  try {
    return (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      !!window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  } catch {
    return false;
  }
}

/**
 * The window at progress `t` (0..1, already eased) between two windows. See
 * the file header for the path it takes.
 * @param {{minX: number, maxX: number}} from
 * @param {{minX: number, maxX: number}} to
 * @param {number} t
 * @returns {{minX: number, maxX: number}}
 */
export function interpolateWindow(from, to, t) {
  if (t <= 0) return { minX: from.minX, maxX: from.maxX };
  if (t >= 1) return { minX: to.minX, maxX: to.maxX };
  const s0 = from.maxX - from.minX;
  const s1 = to.maxX - to.minX;
  const k = s1 / s0;
  // (Nearly) the same span: a pan, where the fixed point below runs off to
  // infinity. Linear is exact there.
  if (!(s0 > 0) || !(s1 > 0) || Math.abs(Math.log(k)) < 1e-3) {
    return {
      minX: from.minX + (to.minX - from.minX) * t,
      maxX: from.maxX + (to.maxX - from.maxX) * t,
    };
  }
  // The x that sits at the same relative position in both windows: the span
  // scales about it by k^t, so it stays put on screen.
  const p = (to.minX - k * from.minX) / (1 - k);
  const r = k ** t;
  return { minX: p + (from.minX - p) * r, maxX: p + (from.maxX - p) * r };
}

/** @returns {number} a monotonic clock in milliseconds. */
function now() {
  return typeof performance !== "undefined" &&
    typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

/**
 * Schedule `fn` for the next animation frame (a 16ms timer where there is no
 * requestAnimationFrame), returning a function that cancels it.
 * @param {() => void} fn
 * @returns {() => void}
 */
function nextFrame(fn) {
  if (typeof requestAnimationFrame === "function") {
    const id = requestAnimationFrame(fn);
    return () => cancelAnimationFrame(id);
  }
  const id = setTimeout(fn, 16);
  return () => clearTimeout(id);
}

/** Whether two windows are the same, to a part in a billion of the span. */
function sameWindow(a, b) {
  const eps = Math.max(Math.abs(b.maxX - b.minX) * 1e-9, 1e-9);
  return Math.abs(a.minX - b.minX) <= eps && Math.abs(a.maxX - b.maxX) <= eps;
}

export default class RangeAnimator {
  /**
   * @param {Object} host
   * @param {() => ({minX: number, maxX: number}|null)} host.read - The window on screen.
   * @param {(w: {minX: number, maxX: number}) => void} host.apply - Set the window.
   * @param {() => void} [host.onComplete] - Called once the last frame is drawn.
   */
  constructor(host) {
    this.host = host;
    /** The running animation, or null. @private */
    this._run = null;
  }

  /** @returns {boolean} whether an animation is running. */
  get active() {
    return !!this._run;
  }

  /**
   * @returns {boolean} whether a frame is being applied right now, so the
   *   chart events it raises are the animation's own.
   */
  get applying() {
    return !!(this._run && this._run.applying);
  }

  /**
   * Animate to `to`. Replaces a running animation. Sets the window at once,
   * and resolves at once, when there is nothing to animate from (before
   * render), when the window is already there, when the duration is 0, or
   * when reduced motion is asked for.
   * @param {{minX: number, maxX: number}} to
   * @param {import("../types.js").RangeAnimationOptions} [opts]
   * @returns {Promise<import("../types.js").RangeAnimationResult>}
   */
  start(to, opts) {
    this.cancel("replaced");
    const o = opts || {};
    const duration = resolveDuration(o.duration);
    const ease = resolveEasing(o.easing);
    const from = this.host.read();

    if (
      !from ||
      sameWindow(from, to) ||
      duration === 0 ||
      prefersReducedMotion()
    ) {
      this.host.apply({ minX: to.minX, maxX: to.maxX });
      return Promise.resolve({ completed: true, cancelledBy: null });
    }

    return new Promise((resolve) => {
      const run = {
        from,
        to: { minX: to.minX, maxX: to.maxX },
        duration,
        ease,
        startedAt: now(),
        applying: false,
        // What the window should read when nobody else has touched it.
        expected: from,
        cancelFrame: null,
        resolve,
      };
      this._run = run;
      run.cancelFrame = nextFrame(() => this._step(run));
    });
  }

  /**
   * Stop the running animation where it is.
   * @param {"replaced"|"interaction"|"destroyed"} reason
   * @returns {boolean} whether one was running.
   */
  cancel(reason) {
    const run = this._run;
    if (!run) return false;
    this._run = null;
    if (run.cancelFrame) run.cancelFrame();
    run.resolve({ completed: false, cancelledBy: reason });
    return true;
  }

  /**
   * Cancel the running animation if something other than it has moved the
   * window. Called from the chart's zoom, scroll, and update events; a no-op
   * while one of the animation's own frames is being applied.
   * @returns {void}
   */
  check() {
    const run = this._run;
    if (!run || run.applying) return;
    if (this._movedElsewhere(run)) this.cancel("interaction");
  }

  /** @private */
  _movedElsewhere(run) {
    const cur = this.host.read();
    return !!(cur && run.expected && !sameWindow(cur, run.expected));
  }

  /** @private */
  _step(run) {
    if (this._run !== run) return;
    run.cancelFrame = null;
    // A gesture that landed between frames, before any event reported it.
    if (this._movedElsewhere(run)) {
      this.cancel("interaction");
      return;
    }

    const p = Math.min(1, (now() - run.startedAt) / run.duration);
    const done = p >= 1;
    const eased = Math.min(1, Math.max(0, Number(run.ease(p)) || 0));
    const w = done ? run.to : interpolateWindow(run.from, run.to, eased);

    run.applying = true;
    try {
      this.host.apply(w);
    } catch (err) {
      run.applying = false;
      if (this._run === run) this._run = null;
      Utils.error("Range animation stopped: a frame failed to draw.", err);
      run.resolve({ completed: false, cancelledBy: null });
      return;
    }
    run.applying = false;
    // A listener on the frame's events may have started something newer.
    if (this._run !== run) return;
    run.expected = this.host.read() || w;

    if (done) {
      this._run = null;
      if (this.host.onComplete) this.host.onComplete();
      run.resolve({ completed: true, cancelledBy: null });
      return;
    }
    run.cancelFrame = nextFrame(() => this._step(run));
  }
}
