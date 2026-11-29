// @vitest-environment jsdom
//
// Animated visible-range changes: setVisibleRange(min, max, { animate }) and
// setState(state, { animate }). The window path, the easing and duration
// options, reduced motion, cancellation (a newer call, a user gesture,
// destroy), the events a frame raises, and the promise the caller awaits.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import ApexStock from "../src/ApexStock.js";
import RangeAnimator, {
  interpolateWindow,
  resolveEasing,
  resolveDuration,
  DEFAULT_DURATION,
} from "../src/core/RangeAnimator.js";

const DAY = 86400000;
const T0 = Date.UTC(2020, 0, 1);

function ohlcData(n = 400) {
  return Array.from({ length: n }, (_, i) => ({
    x: T0 + i * DAY,
    y: [10 + i, 12 + i, 9 + i, 11 + i],
    v: 1000 + i,
  }));
}

const FULL = { minX: T0, maxX: T0 + 399 * DAY };

/**
 * An ApexCharts stand-in whose zoomX does what the real one does as far as
 * ApexStock can see: it moves `w.globals.minX/maxX` and then calls the
 * chart's own `zoomed` callback.
 */
function installApexChartsMock() {
  global.ApexCharts = vi.fn(function (el, opts) {
    const inst = {
      el,
      options: opts,
      w: {
        globals: {
          chartID: "chart",
          dataPoints: 400,
          minX: FULL.minX,
          maxX: FULL.maxX,
        },
        config: {
          chart: { type: "candlestick" },
          series: (opts && opts.series) || [],
          yaxis: [{}],
          annotations: {},
        },
      },
      render: vi.fn(),
      destroy: vi.fn(),
      addEventListener: vi.fn(),
      updateSeries: vi.fn(function (s) {
        inst.w.config.series = s;
      }),
      updateOptions: vi.fn(() => Promise.resolve()),
      removeAnnotation: vi.fn(),
      addYaxisAnnotation: vi.fn(),
      addXaxisAnnotation: vi.fn(),
      addPointAnnotation: vi.fn(),
      zoomX: vi.fn(function (min, max) {
        inst.w.globals.minX = min;
        inst.w.globals.maxX = max;
        const zoomed =
          opts && opts.chart && opts.chart.events && opts.chart.events.zoomed;
        if (zoomed) zoomed(inst, { xaxis: { min, max } });
      }),
    };
    return inst;
  });
}

function makeInstance() {
  const parent = document.createElement("div");
  const container = document.createElement("div");
  parent.appendChild(container);
  document.body.appendChild(parent);
  const inst = new ApexStock(container, {
    chart: { height: 500 },
    theme: { mode: "light" },
    series: [{ name: "Price", data: ohlcData() }],
  });
  inst.render();
  return inst;
}

/** The windows the main chart was zoomed to, in order. */
const mainZooms = (inst) =>
  inst.chart.zoomX.mock.calls.map(([minX, maxX]) => ({ minX, maxX }));

/** Let the fake clock run `ms`, firing every animation frame on the way. */
const run = (ms) => vi.advanceTimersByTime(ms);

function useClock() {
  vi.useFakeTimers({
    toFake: [
      "requestAnimationFrame",
      "cancelAnimationFrame",
      "performance",
      "setTimeout",
      "clearTimeout",
      "Date",
    ],
  });
}

function stubReducedMotion(reduce) {
  window.matchMedia = vi.fn((q) => ({
    matches: reduce && q.includes("prefers-reduced-motion: reduce"),
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }));
}

describe("interpolateWindow", () => {
  const covid = { minX: 2020.1, maxX: 2020.5 };
  const forty = { minX: 1986, maxX: 2026 };

  it("starts and ends exactly on the two windows", () => {
    expect(interpolateWindow(covid, forty, 0)).toEqual(covid);
    expect(interpolateWindow(covid, forty, 1)).toEqual(forty);
  });

  it("pans linearly when the span does not change", () => {
    const a = { minX: 0, maxX: 10 };
    const b = { minX: 100, maxX: 110 };
    expect(interpolateWindow(a, b, 0.25)).toEqual({ minX: 25, maxX: 35 });
  });

  it("changes the span geometrically, so the zoom rate is steady", () => {
    const k = (forty.maxX - forty.minX) / (covid.maxX - covid.minX); // 100x
    [0.1, 0.25, 0.5, 0.9].forEach((t) => {
      const w = interpolateWindow(covid, forty, t);
      expect(w.maxX - w.minX).toBeCloseTo(0.4 * k ** t, 9);
    });
  });

  it("moves each edge one way only, inside the two windows", () => {
    let prev = covid;
    for (let i = 1; i <= 50; i++) {
      const w = interpolateWindow(covid, forty, i / 50);
      expect(w.minX).toBeLessThanOrEqual(prev.minX + 1e-9);
      expect(w.maxX).toBeGreaterThanOrEqual(prev.maxX - 1e-9);
      expect(w.minX).toBeGreaterThanOrEqual(forty.minX - 1e-9);
      expect(w.maxX).toBeLessThanOrEqual(forty.maxX + 1e-9);
      prev = w;
    }
    // Zooming in runs the same path backwards.
    const mid = interpolateWindow(forty, covid, 0.5);
    expect(mid.minX).toBeGreaterThan(forty.minX);
    expect(mid.maxX).toBeLessThan(forty.maxX);
  });

  it("holds still the point that has the same place in both windows", () => {
    // [0,10] -> [4,6]: x=5 is the middle of both, so it stays the middle.
    const w = interpolateWindow(
      { minX: 0, maxX: 10 },
      { minX: 4, maxX: 6 },
      0.37
    );
    expect((w.minX + w.maxX) / 2).toBeCloseTo(5, 12);
  });
});

describe("easing and duration options", () => {
  it("resolves names case-insensitively, and functions as given", () => {
    expect(resolveEasing("easeInOut")(0.5)).toBeCloseTo(0.5, 12);
    expect(resolveEasing("easeinout")).toBe(resolveEasing("EASEINOUT"));
    expect(resolveEasing("linear")(0.3)).toBe(0.3);
    expect(resolveEasing("easeIn")(0.5)).toBeLessThan(0.5);
    expect(resolveEasing("easeOut")(0.5)).toBeGreaterThan(0.5);
    const fn = (t) => t;
    expect(resolveEasing(fn)).toBe(fn);
  });

  it("falls back to the default, with a warning, on a bad value", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(resolveEasing("bounce")).toBe(resolveEasing("easeInOut"));
    expect(resolveDuration(-5)).toBe(DEFAULT_DURATION);
    expect(resolveDuration("soon")).toBe(DEFAULT_DURATION);
    expect(warn).toHaveBeenCalledTimes(3);
    warn.mockRestore();
    expect(resolveDuration()).toBe(600);
    expect(resolveDuration(0)).toBe(0);
  });
});

describe("setVisibleRange with animate", () => {
  let inst;
  const target = { minX: T0 + 100 * DAY, maxX: T0 + 130 * DAY };

  beforeEach(() => {
    useClock();
    stubReducedMotion(false);
    installApexChartsMock();
    inst = makeInstance();
  });
  afterEach(() => {
    inst.destroy();
    vi.useRealTimers();
    document.body.innerHTML = "";
    delete global.ApexCharts;
    delete window.matchMedia;
  });

  it("without options it is instant and returns the chart, as before", () => {
    const ret = inst.setVisibleRange(target.minX, target.maxX);
    expect(ret).toBe(inst);
    expect(mainZooms(inst)).toEqual([target]);
    run(1000);
    expect(mainZooms(inst)).toEqual([target]);
  });

  it("returns a promise, draws the frames in between, and lands exactly", async () => {
    const p = inst.setVisibleRange(target.minX, target.maxX, { animate: true });
    expect(p).toBeInstanceOf(Promise);
    expect(mainZooms(inst)).toEqual([]); // nothing drawn synchronously

    run(DEFAULT_DURATION + 50);
    const result = await p;
    expect(result).toEqual({ completed: true, cancelledBy: null });

    const frames = mainZooms(inst);
    // About one frame per 16ms over 600ms.
    expect(frames.length).toBeGreaterThan(25);
    expect(frames.length).toBeLessThan(45);
    expect(frames[frames.length - 1]).toEqual(target);
    // Every frame sits between the start and the target, edges moving one way.
    for (let i = 1; i < frames.length; i++) {
      expect(frames[i].minX).toBeGreaterThanOrEqual(frames[i - 1].minX);
      expect(frames[i].maxX).toBeLessThanOrEqual(frames[i - 1].maxX);
    }
    expect(frames[0].minX).toBeGreaterThan(FULL.minX);
    expect(frames[0].minX).toBeLessThan(target.minX);
    expect(inst.getVisibleRange()).toEqual({
      min: target.minX,
      max: target.maxX,
    });
  });

  it("honors duration and easing", async () => {
    const p = inst.setVisibleRange(target.minX, target.maxX, {
      animate: true,
      duration: 160,
      easing: "linear",
    });
    run(200);
    await p;
    expect(mainZooms(inst).length).toBeLessThanOrEqual(12);

    const easing = vi.fn((t) => t * t);
    const q = inst.setVisibleRange(FULL.minX, FULL.maxX, {
      animate: true,
      duration: 100,
      easing,
    });
    run(150);
    await q;
    expect(easing).toHaveBeenCalled();
    expect(easing.mock.calls.every(([t]) => t >= 0 && t <= 1)).toBe(true);
  });

  it("fires rangeChanging on every frame and rangeChange once, at the end", async () => {
    const changing = [];
    const changed = [];
    inst.on("rangeChanging", (e) => changing.push(e));
    inst.on("rangeChange", (e) => changed.push(e));

    const p = inst.setVisibleRange(target.minX, target.maxX, { animate: true });
    run(300);
    expect(changing.length).toBeGreaterThan(10);
    expect(changing.every((e) => e.source === "live")).toBe(true);
    expect(changed).toEqual([]);

    run(400);
    await p;
    expect(changed).toEqual([
      { min: target.minX, max: target.maxX, source: "zoom" },
    ]);
  });

  it("is instant when the reader asks for reduced motion", async () => {
    stubReducedMotion(true);
    const changed = [];
    inst.on("rangeChange", (e) => changed.push(e));
    const p = inst.setVisibleRange(target.minX, target.maxX, { animate: true });
    // Set synchronously, exactly as without the option.
    expect(mainZooms(inst)).toEqual([target]);
    expect(changed.length).toBeGreaterThan(0);
    expect(await p).toEqual({ completed: true, cancelledBy: null });
    run(1000);
    expect(mainZooms(inst)).toEqual([target]);
  });

  it("fires rangeChange once with panes, instant or under reduced motion", async () => {
    // Each pane's zoom event used to report the window again.
    inst.updateIndicator("rsi");
    inst.updateIndicator("macd");
    const changed = [];
    inst.on("rangeChange", (e) => changed.push(e.source));

    inst.setVisibleRange(target.minX, target.maxX);
    expect(changed).toEqual(["zoom"]);
    expect(inst.indicatorChartMap.rsi.zoomX).toHaveBeenLastCalledWith(
      target.minX,
      target.maxX
    );

    stubReducedMotion(true);
    changed.length = 0;
    await inst.setVisibleRange(FULL.minX, FULL.maxX, { animate: true });
    expect(changed).toEqual(["zoom"]);

    // And an animation fires one rangeChanging a frame, one rangeChange.
    stubReducedMotion(false);
    changed.length = 0;
    let changing = 0;
    inst.on("rangeChanging", () => changing++);
    const zoomsBefore = mainZooms(inst).length;
    const p = inst.setVisibleRange(target.minX, target.maxX, { animate: true });
    run(DEFAULT_DURATION + 50);
    await p;
    const frames = mainZooms(inst).length - zoomsBefore;
    expect(changed).toEqual(["zoom"]);
    // At most one per frame (the panes' zoom events add none).
    expect(changing).toBeGreaterThan(10);
    expect(changing).toBeLessThanOrEqual(frames);
  });

  it("is instant with duration 0, and when the window is already there", async () => {
    await inst.setVisibleRange(target.minX, target.maxX, {
      animate: true,
      duration: 0,
    });
    expect(mainZooms(inst)).toEqual([target]);
    await inst.setVisibleRange(target.minX, target.maxX, { animate: true });
    expect(mainZooms(inst)).toEqual([target, target]);
  });

  it("a newer call cancels it, and the window stays where it was left", async () => {
    const p = inst.setVisibleRange(target.minX, target.maxX, { animate: true });
    run(200);
    const reached = mainZooms(inst).length;
    expect(reached).toBeGreaterThan(3);

    const other = { minX: T0 + 10 * DAY, maxX: T0 + 50 * DAY };
    expect(inst.setVisibleRange(other.minX, other.maxX)).toBe(inst);
    expect(await p).toEqual({ completed: false, cancelledBy: "replaced" });

    run(1000);
    // Only the replacing call drew after the cancel.
    expect(mainZooms(inst).length).toBe(reached + 1);
    expect(mainZooms(inst).pop()).toEqual(other);
  });

  it("a newer animated call starts from wherever the first one got to", async () => {
    const p = inst.setVisibleRange(target.minX, target.maxX, { animate: true });
    run(200);
    const left = mainZooms(inst).pop();
    const q = inst.setVisibleRange(FULL.minX, FULL.maxX, { animate: true });
    expect(await p).toEqual({ completed: false, cancelledBy: "replaced" });
    run(20);
    const next = mainZooms(inst).pop();
    // The first frame of the new animation is a small step from `left`.
    expect(next.minX).toBeLessThanOrEqual(left.minX);
    expect(left.minX - next.minX).toBeLessThan((left.minX - FULL.minX) / 4);
    run(1000);
    expect(await q).toEqual({ completed: true, cancelledBy: null });
  });

  it.each([
    [
      "a zoom",
      (c, w) => c.handleZoom(c.chart, { xaxis: { min: w.minX, max: w.maxX } }),
    ],
    [
      "a pan",
      (c, w) =>
        c.handleScroll(c.chart, { xaxis: { min: w.minX, max: w.maxX } }),
    ],
    ["a wheel frame", (c) => c._trackLiveRange()],
    ["nothing at all, before the next frame", () => {}],
  ])("%s by the user cancels it", async (_label, notify) => {
    const p = inst.setVisibleRange(target.minX, target.maxX, { animate: true });
    run(200);
    const drawn = mainZooms(inst).length;

    // The user moves the window, as ApexCharts would, then the chart reports.
    const user = { minX: T0 + 300 * DAY, maxX: T0 + 350 * DAY };
    inst.chart.w.globals.minX = user.minX;
    inst.chart.w.globals.maxX = user.maxX;
    notify(inst, user);
    // A route that reports it stops the animation then and there, not at the
    // next frame (which would find the window moved anyway).
    if (_label !== "nothing at all, before the next frame") {
      expect(inst._rangeAnimator.active).toBe(false);
    }
    run(50);

    expect(await p).toEqual({ completed: false, cancelledBy: "interaction" });
    run(1000);
    expect(mainZooms(inst).length).toBe(drawn);
    expect(inst.chart.w.globals.minX).toBe(user.minX);
  });

  it("a chart update raised by its own frame does not cancel it", async () => {
    // ApexCharts can raise `updated` while a frame's zoomX is still running.
    const zoomX = inst.chart.zoomX.getMockImplementation();
    inst.chart.zoomX.mockImplementation(function (min, max) {
      zoomX.call(this, min, max);
      inst._trackLiveRange();
    });
    const p = inst.setVisibleRange(target.minX, target.maxX, { animate: true });
    run(DEFAULT_DURATION + 50);
    expect(await p).toEqual({ completed: true, cancelledBy: null });
  });

  it("treats an easing that returns no number as progress 0, never NaN", async () => {
    const p = inst.setVisibleRange(target.minX, target.maxX, {
      animate: true,
      easing: () => NaN,
    });
    run(DEFAULT_DURATION + 50);
    expect(await p).toEqual({ completed: true, cancelledBy: null });
    const frames = mainZooms(inst);
    expect(
      frames.every((w) => Number.isFinite(w.minX) && Number.isFinite(w.maxX))
    ).toBe(true);
    expect(frames.pop()).toEqual(target);
  });

  it("a zoom reset by the user cancels it", async () => {
    const p = inst.setVisibleRange(target.minX, target.maxX, { animate: true });
    run(100);
    inst.handleBeforeResetZoom(inst.chart, {});
    expect(await p).toEqual({ completed: false, cancelledBy: "interaction" });
  });

  it("destroy() cancels it and nothing is drawn afterwards", async () => {
    const p = inst.setVisibleRange(target.minX, target.maxX, { animate: true });
    run(100);
    const chart = inst.chart; // destroy() drops the reference
    const drawn = chart.zoomX.mock.calls.length;
    inst.destroy();
    expect(await p).toEqual({ completed: false, cancelledBy: "destroyed" });
    run(1000);
    expect(chart.zoomX.mock.calls.length).toBe(drawn);
    expect(
      await inst.setVisibleRange(target.minX, target.maxX, { animate: true })
    ).toEqual({ completed: false, cancelledBy: "destroyed" });
  });

  it("a re-render that keeps the window does not cancel it", async () => {
    const p = inst.setVisibleRange(target.minX, target.maxX, { animate: true });
    run(200);
    // Adding a pane re-applies the current window to every chart.
    inst.updateIndicator("rsi");
    run(600);
    expect(await p).toEqual({ completed: true, cancelledBy: null });
    expect(inst.indicatorChartMap.rsi.zoomX).toHaveBeenLastCalledWith(
      target.minX,
      target.maxX
    );
  });

  it("an invalid range resolves at once and leaves a running animation alone", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const p = inst.setVisibleRange(target.minX, target.maxX, { animate: true });
    run(100);
    expect(await inst.setVisibleRange(5, 1, { animate: true })).toEqual({
      completed: false,
      cancelledBy: null,
    });
    expect(inst.setVisibleRange(NaN, 1)).toBe(inst);
    run(600);
    expect(await p).toEqual({ completed: true, cancelledBy: null });
    warn.mockRestore();
  });

  it("a linked chart follows every frame without cancelling the source", async () => {
    const other = makeInstance();
    const link = ApexStock.sync([inst, other]);
    const p = inst.setVisibleRange(target.minX, target.maxX, { animate: true });
    run(700);
    expect(await p).toEqual({ completed: true, cancelledBy: null });
    expect(other.chart.zoomX.mock.calls.length).toBeGreaterThan(20);
    expect(other.chart.zoomX).toHaveBeenLastCalledWith(
      target.minX,
      target.maxX
    );
    link.disconnect();
    other.destroy();
  });
});

describe("an animated range change and the drawdown pane's max label", () => {
  // Closes climb to a peak at bar 100, fall 50% to bar 150, recover by bar
  // 200 and climb on, with a 10% dip at bar 300. The whole series' deepest
  // point is -50%; the window from bar 250 holds only the -10% dip.
  const closeAt = (i) => {
    if (i <= 100) return 100 + i;
    if (i <= 150) return 200 - 2 * (i - 100);
    if (i <= 200) return 100 + 2 * (i - 150);
    if (i <= 300) return 200 + (i - 200) * 0.2 - (i === 300 ? 22 : 0);
    return 220 + (i - 300) * 0.1;
  };
  const data = Array.from({ length: 400 }, (_, i) => {
    const c = closeAt(i);
    return { x: T0 + i * DAY, y: [c, c, c, c] };
  });
  const lastLabel = (inst) =>
    inst.indicatorChartMap.drawdown.addYaxisAnnotation.mock.calls.at(-1)[0];

  let inst;
  beforeEach(() => {
    useClock();
    stubReducedMotion(false);
    installApexChartsMock();
    const parent = document.createElement("div");
    const container = document.createElement("div");
    parent.appendChild(container);
    document.body.appendChild(parent);
    inst = new ApexStock(container, {
      chart: { height: 500 },
      chartType: "line",
      theme: { mode: "light" },
      series: [{ name: "WTI", data }],
    });
    inst.render();
    inst.updateIndicator("drawdown");
  });
  afterEach(() => {
    inst.destroy();
    vi.useRealTimers();
    document.body.innerHTML = "";
    delete global.ApexCharts;
    delete window.matchMedia;
  });

  it("moves with the frames and lands on the window's deepest point", async () => {
    expect(lastLabel(inst).y).toBe(-50);
    const pane = inst.indicatorChartMap.drawdown;
    const before = pane.addYaxisAnnotation.mock.calls.length;

    const p = inst.setVisibleRange(T0 + 250 * DAY, FULL.maxX, {
      animate: true,
    });
    run(700);
    expect(await p).toEqual({ completed: true, cancelledBy: null });
    // Redrawn by the frames themselves: no other zoom ran.
    expect(pane.addYaxisAnnotation.mock.calls.length).toBeGreaterThan(before);
    // 198 against the 219.8 peak of bar 299.
    expect(lastLabel(inst).y).toBeCloseTo(-9.92, 1);
    expect(lastLabel(inst).label.text).toMatch(/^max -9\.9\d%$/);
  });
});

describe("setState with animate", () => {
  let inst;
  const zoom = { minX: T0 + 100 * DAY, maxX: T0 + 130 * DAY };

  beforeEach(() => {
    useClock();
    stubReducedMotion(false);
    installApexChartsMock();
    inst = makeInstance();
  });
  afterEach(() => {
    inst.destroy();
    vi.useRealTimers();
    document.body.innerHTML = "";
    delete global.ApexCharts;
    delete window.matchMedia;
  });

  it("applies the zoom at once by default, as before", () => {
    expect(inst.setState({ zoom })).toBe(inst);
    expect(mainZooms(inst)).toEqual([zoom]);
  });

  it("animates to the zoom after applying the rest of the state", async () => {
    const p = inst.setState(
      {
        zoom,
        annotations: [{ type: "yLine", y: 50, label: "line" }],
      },
      { animate: true, duration: 300 }
    );
    expect(p).toBeInstanceOf(Promise);
    // Everything but the zoom is already in place.
    expect(inst.getAnnotations()).toHaveLength(1);
    expect(mainZooms(inst)).toEqual([]);
    run(400);
    expect(await p).toEqual({ completed: true, cancelledBy: null });
    expect(mainZooms(inst).length).toBeGreaterThan(10);
    expect(mainZooms(inst).pop()).toEqual(zoom);
    expect(inst.getState().zoom).toEqual(zoom);
  });

  it("resolves at once when the state has no zoom", async () => {
    const p = inst.setState({ drawings: [] }, { animate: true });
    expect(await p).toEqual({ completed: true, cancelledBy: null });
    expect(mainZooms(inst)).toEqual([]);
  });

  it("an instant setState zoom replaces a running animation", async () => {
    const p = inst.setVisibleRange(zoom.minX, zoom.maxX, { animate: true });
    run(100);
    inst.setState({ zoom: FULL });
    expect(await p).toEqual({ completed: false, cancelledBy: "replaced" });
    expect(mainZooms(inst).pop()).toEqual(FULL);
  });

  it("a setState without a zoom lets a running animation finish", async () => {
    const p = inst.setVisibleRange(zoom.minX, zoom.maxX, { animate: true });
    run(100);
    inst.setState({ indicators: [{ key: "rsi" }] });
    run(700);
    expect(await p).toEqual({ completed: true, cancelledBy: null });
  });
});

describe("setState that switches the chart type and zooms", () => {
  // ApexCharts redraws a type switch asynchronously and, with the series
  // replaced, shows the whole range again; ApexStock then puts a window back.
  // That put back the window from before the switch, after setState had set
  // the state's: the state's zoom was lost, and an animation to it was
  // cancelled as "interaction" with no input at all.
  let inst;
  const before = { minX: T0 + 30 * DAY, maxX: T0 + 60 * DAY };
  const zoom = { minX: T0 + 200 * DAY, maxX: T0 + 300 * DAY };

  beforeEach(() => {
    useClock();
    stubReducedMotion(false);
    installApexChartsMock();
    inst = makeInstance();
    const chart = inst.chart;
    chart.updateOptions = vi.fn(
      (o) =>
        new Promise((resolve) =>
          setTimeout(() => {
            if (o && o.series) {
              chart.w.globals.minX = FULL.minX;
              chart.w.globals.maxX = FULL.maxX;
            }
            resolve();
          }, 30)
        )
    );
    inst.setVisibleRange(before.minX, before.maxX);
  });
  afterEach(() => {
    inst.destroy();
    vi.useRealTimers();
    document.body.innerHTML = "";
    delete global.ApexCharts;
    delete window.matchMedia;
  });

  it("lands on the state's zoom, not the window before the switch", async () => {
    inst.setState({ chartType: "line", zoom });
    run(100);
    await Promise.resolve();
    expect(inst.chartSwitch.currentType).toBe("line");
    expect(mainZooms(inst).pop()).toEqual(zoom);
    expect(inst.getState().zoom).toEqual(zoom);
  });

  it("animates to it once the switch is drawn, uncancelled", async () => {
    const p = inst.setState(
      { chartType: "line", zoom },
      { animate: true, duration: 300 }
    );
    for (let t = 0; t < 1000; t += 50) {
      run(50);
      await Promise.resolve();
    }
    expect(await p).toEqual({ completed: true, cancelledBy: null });
    expect(mainZooms(inst).pop()).toEqual(zoom);
    expect(inst.getState().zoom).toEqual(zoom);
  });

  it("still puts the window back after a plain switch", async () => {
    inst.chartSwitch.changeChartType("area");
    run(100);
    await Promise.resolve();
    expect(mainZooms(inst).pop()).toEqual(before);
  });

  // Putting a window back after the switch redrew the chart fired
  // `rangeChange` again: a second time for the state's zoom, or, ahead of an
  // animation to it, once for the window the state was leaving.
  const reported = () => {
    const seen = [];
    inst.on("rangeChange", (r) => seen.push({ minX: r.min, maxX: r.max }));
    return seen;
  };

  it("fires one rangeChange, for the state's zoom", async () => {
    const seen = reported();
    inst.setState({ chartType: "line", zoom });
    run(100);
    await Promise.resolve();
    expect(seen).toEqual([zoom]);
  });

  it("fires none for the window it leaves before animating to the zoom", async () => {
    const seen = reported();
    const p = inst.setState(
      { chartType: "line", zoom },
      { animate: true, duration: 300 }
    );
    for (let t = 0; t < 1000; t += 50) {
      run(50);
      await Promise.resolve();
    }
    expect(await p).toEqual({ completed: true, cancelledBy: null });
    expect(seen).toEqual([zoom]);
  });

  it("fires none for a plain switch, which leaves the window where it was", async () => {
    const seen = reported();
    inst.chartSwitch.changeChartType("area");
    run(100);
    await Promise.resolve();
    expect(mainZooms(inst).pop()).toEqual(before);
    expect(seen).toEqual([]);
  });
});

describe("a theme change keeps the window", () => {
  // ApexCharts draws the whole series again for a theme change, which resets
  // the window; the window was read only after that, so the full extent was
  // put back and the reader's zoom was lost. This mock resets it as the real
  // one does, for any payload that carries the series.
  let inst;
  const zoom = { minX: T0 + 120 * DAY, maxX: T0 + 180 * DAY };

  beforeEach(() => {
    installApexChartsMock();
    inst = makeInstance();
    const chart = inst.chart;
    const plain = chart.updateOptions;
    chart.updateOptions = vi.fn((o, ...rest) => {
      if (o && o.series) {
        chart.w.globals.minX = FULL.minX;
        chart.w.globals.maxX = FULL.maxX;
      }
      return plain(o, ...rest);
    });
    inst.setVisibleRange(zoom.minX, zoom.maxX);
  });
  afterEach(() => {
    inst.destroy();
    document.body.innerHTML = "";
    delete global.ApexCharts;
  });

  const windowOf = (i) => ({
    minX: i.chart.w.globals.minX,
    maxX: i.chart.w.globals.maxX,
  });

  it("through updateTheme, setThemePreset and a setState with only a theme", () => {
    const seen = [];
    inst.on("rangeChange", (r) => seen.push(r));
    inst.updateTheme("dark");
    expect(windowOf(inst)).toEqual(zoom);
    expect(inst.getVisibleRange()).toEqual({ min: zoom.minX, max: zoom.maxX });
    inst.setThemePreset("graphite");
    expect(windowOf(inst)).toEqual(zoom);
    inst.setState({ theme: { mode: "light", preset: null } });
    expect(windowOf(inst)).toEqual(zoom);
    expect(inst.getState().zoom).toEqual(zoom);
    // The window did not change, so nothing reports that it did.
    expect(seen).toEqual([]);
  });

  it("with a pane, whose rebuild takes the kept window and reports nothing", () => {
    // The panes are rebuilt for the new colors, and each rebuild puts back the
    // window it finds: the full extent the redraw had left, reported as a
    // rangeChange, while the chart itself ended on the reader's zoom.
    inst.updateIndicator("rsi");
    inst.setVisibleRange(zoom.minX, zoom.maxX);
    const seen = [];
    inst.on("rangeChange", (r) => seen.push(r));
    inst.updateTheme("dark");
    inst.setThemePreset("graphite");
    expect(windowOf(inst)).toEqual(zoom);
    const pane = inst.indicatorChartMap.rsi;
    expect(pane.zoomX).toHaveBeenLastCalledWith(zoom.minX, zoom.maxX);
    expect(seen).toEqual([]);
  });
});

describe("a range asked for before render()", () => {
  // ApexCharts cannot zoom a chart it has not drawn: zoomX threw an unhandled
  // TypeError, and the animated call still reported `completed: true`. The
  // window is now the one the first render shows.
  beforeEach(() => {
    useClock();
    stubReducedMotion(false);
    installApexChartsMock();
  });
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
    delete global.ApexCharts;
    delete window.matchMedia;
  });

  function unrendered() {
    const parent = document.createElement("div");
    const container = document.createElement("div");
    parent.appendChild(container);
    document.body.appendChild(parent);
    return new ApexStock(container, {
      chart: { height: 500 },
      series: [{ name: "Price", data: ohlcData() }],
    });
  }
  const target = { minX: T0 + 100 * DAY, maxX: T0 + 130 * DAY };

  it.each([
    ["setVisibleRange", (c) => c.setVisibleRange(target.minX, target.maxX)],
    [
      "an animated setVisibleRange",
      (c) => c.setVisibleRange(target.minX, target.maxX, { animate: true }),
    ],
    ["setState", (c) => c.setState({ zoom: target })],
    [
      "an animated setState",
      (c) => c.setState({ zoom: target }, { animate: true }),
    ],
  ])("%s sets the window the first render shows", async (_label, call) => {
    const inst = unrendered();
    const out = call(inst);
    if (out instanceof Promise) {
      expect(await out).toEqual({ completed: true, cancelledBy: null });
    }
    expect(inst.chart.zoomX).not.toHaveBeenCalled();
    inst.render();
    await Promise.resolve();
    await Promise.resolve();
    expect(mainZooms(inst)).toEqual([target]);
    inst.destroy();
  });

  it("gives way to a window asked for after render()", async () => {
    const inst = unrendered();
    inst.setVisibleRange(target.minX, target.maxX);
    inst.render();
    const later = { minX: T0 + 10 * DAY, maxX: T0 + 20 * DAY };
    inst.setVisibleRange(later.minX, later.maxX);
    await Promise.resolve();
    await Promise.resolve();
    expect(mainZooms(inst)).toEqual([later]);
    inst.destroy();
  });
});

describe("a new range asked for from a rangeChanging listener", () => {
  let inst;
  beforeEach(() => {
    useClock();
    stubReducedMotion(false);
    installApexChartsMock();
    inst = makeInstance();
  });
  afterEach(() => {
    inst.destroy();
    vi.useRealTimers();
    document.body.innerHTML = "";
    delete global.ApexCharts;
    delete window.matchMedia;
  });

  it("is where every chart ends up, panes included", async () => {
    inst.updateIndicator("rsi");
    const pane = inst.indicatorChartMap.rsi;
    const target = { minX: T0 + 100 * DAY, maxX: T0 + 130 * DAY };
    const mine = { minX: T0 + 10 * DAY, maxX: T0 + 20 * DAY };
    let once = false;
    inst.on("rangeChanging", () => {
      if (once) return;
      once = true;
      inst.setVisibleRange(mine.minX, mine.maxX);
    });
    const p = inst.setVisibleRange(target.minX, target.maxX, { animate: true });
    run(1000);
    expect(await p).toEqual({ completed: false, cancelledBy: "replaced" });
    expect(mainZooms(inst).pop()).toEqual(mine);
    // The frame that raised the event did not zoom the pane after the
    // listener's window (the chart group then pulled the main chart there).
    expect(pane.zoomX).toHaveBeenLastCalledWith(mine.minX, mine.maxX);
  });
});

describe("RangeAnimator on its own", () => {
  beforeEach(() => {
    useClock();
    stubReducedMotion(false);
  });
  afterEach(() => {
    vi.useRealTimers();
    delete window.matchMedia;
  });

  it("applies at once when there is no window to start from", async () => {
    const apply = vi.fn();
    const a = new RangeAnimator({ read: () => null, apply });
    expect(await a.start({ minX: 1, maxX: 2 })).toEqual({
      completed: true,
      cancelledBy: null,
    });
    expect(apply).toHaveBeenCalledWith({ minX: 1, maxX: 2 });
    expect(a.active).toBe(false);
  });

  it("stops, without throwing, when a frame fails to draw", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    let win = { minX: 0, maxX: 100 };
    const a = new RangeAnimator({
      read: () => win,
      apply: () => {
        throw new Error("boom");
      },
    });
    const p = a.start({ minX: 10, maxX: 20 });
    run(50);
    expect(await p).toEqual({ completed: false, cancelledBy: null });
    expect(a.active).toBe(false);
    expect(err).toHaveBeenCalled();
    err.mockRestore();
    win = null;
  });
});
