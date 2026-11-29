// @vitest-environment jsdom
//
// Event markers / timeline (EventMarkers manager): normalization of the public
// { x, type, ... } config, CRUD + events, HTML-overlay rendering + positioning
// from the chart's axis globals, lazy reproject wiring, hover card, and lossless
// serialization; then the card's description, date formatter and theming
// hooks, clustering, and the keyboard / screen-reader contract. Pixel
// reprojection across a real zoom, and the card's computed colors, are covered
// by the Playwright smoke, not here.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import EventMarkers from "../src/overlays/EventMarkers.js";
import ApexStock from "../src/ApexStock.js";
import ZoomControls from "../src/components/ZoomControls.js";

// Vitest stubs the CSS import, so stylesheet assertions read the source.
const SOURCE_CSS = readFileSync(
  resolve(process.cwd(), "src/ApexStock.css"),
  "utf8"
);

// A fake ApexStock ctx: a real (jsdom) chartEl for the overlay, axis globals for
// positioning, an emit spy, and an `on` that records handlers so we can drive a
// rangeChange and assert (de)activation. `eventMarkers` is the chart option.
function fakeCtx(eventMarkers) {
  const emitted = [];
  const handlers = {};
  const chartEl = document.createElement("div");
  document.body.appendChild(chartEl);
  return {
    chartEl,
    chartOptions: eventMarkers ? { eventMarkers } : {},
    chart: {
      w: {
        globals: {
          minX: 0,
          maxX: 100,
          translateX: 10,
          translateY: 5,
          gridWidth: 200,
          gridHeight: 100,
        },
      },
    },
    _emitter: { emit: (name, payload) => emitted.push({ name, payload }) },
    on(name, handler) {
      (handlers[name] = handlers[name] || []).push(handler);
      return () => {
        handlers[name] = (handlers[name] || []).filter((h) => h !== handler);
      };
    },
    _emitted: emitted,
    _handlers: handlers,
  };
}

const badges = (ctx) => ctx.chartEl.querySelectorAll(".apexstock-event-marker");

// The markers here sit a few milliseconds after the epoch, off UTC midnight,
// so a card dates them by the runner's local day: 1970-01-01 east of UTC,
// 1969-12-31 west of it (`npm run test:tz` runs both).
const EPOCH_DAY = (() => {
  const d = new Date(50);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
})();

describe("EventMarkers (manager unit)", () => {
  let ctx;
  let m;
  beforeEach(() => {
    ctx = fakeCtx();
    m = new EventMarkers(ctx);
  });
  afterEach(() => {
    m.destroy();
    ctx.chartEl.remove();
    vi.restoreAllMocks();
  });

  it("adds a marker: stores it, renders a badge, positions it, and emits", () => {
    const id = m.add({ x: 50, type: "earnings", label: "Q2 earnings" });
    expect(id).toBe("evt-1");
    expect(m.get(id)).toMatchObject({
      id: "evt-1",
      type: "earnings",
      x: 50,
      label: "Q2 earnings",
      glyph: "E", // type default
      color: "#f59e0b", // type default
      position: "bottom",
    });
    const els = badges(ctx);
    expect(els).toHaveLength(1);
    // x=50 -> translateX 10 + (50/100)*200 = 110px; bottom -> top+gridHeight.
    expect(els[0].style.left).toBe("110px");
    expect(els[0].style.top).toBe("105px");
    expect(els[0].style.display).toBe("block");
    expect(
      els[0].querySelector(".apexstock-event-marker-badge").textContent
    ).toBe("E");
    expect(ctx._emitted[0].name).toBe("eventMarkerAdded");
    expect(ctx._emitted[0].payload.id).toBe("evt-1");
  });

  it("uses custom glyph/color/position over the type defaults", () => {
    m.add({
      x: 25,
      type: "news",
      glyph: "!!",
      color: "#abcdef",
      position: "top",
    });
    const el = badges(ctx)[0];
    expect(el.querySelector(".apexstock-event-marker-badge").textContent).toBe(
      "!!"
    );
    expect(
      el.querySelector(".apexstock-event-marker-badge").style.background
    ).toBe("rgb(171, 205, 239)");
    // top -> anchored at translateY.
    expect(el.style.top).toBe("5px");
  });

  it("falls back to the custom type for an unknown type", () => {
    const id = m.add({ x: 10, type: "not-a-type" });
    expect(m.get(id).type).toBe("custom");
    expect(m.get(id).glyph).toBe("•");
  });

  it("coerces a Date x to epoch ms", () => {
    const when = new Date("2020-06-01T00:00:00Z");
    const id = m.add({ x: when, type: "dividend" });
    expect(m.get(id).x).toBe(when.getTime());
  });

  it("rejects a config with no x (warns, returns null, no badge)", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(m.add({ type: "earnings" })).toBeNull();
    expect(m.add(null)).toBeNull();
    expect(badges(ctx)).toHaveLength(0);
    expect(warn).toHaveBeenCalled();
  });

  it("hides a badge whose x is off the visible grid", () => {
    m.add({ x: 250, type: "split" }); // beyond maxX (100)
    expect(badges(ctx)[0].style.display).toBe("none");
  });

  it("subscribes to rangeChange lazily and reprojects on it", () => {
    expect(ctx._handlers.rangeChange || []).toHaveLength(0);
    m.add({ x: 50, type: "earnings" });
    expect(ctx._handlers.rangeChange).toHaveLength(1);

    // Zoom in so x=50 lands further right, then fire the range handler.
    ctx.chart.w.globals.minX = 40;
    ctx.chart.w.globals.maxX = 60;
    ctx._handlers.rangeChange[0]({ min: 40, max: 60, source: "zoom" });
    // x=50 -> 10 + ((50-40)/20)*200 = 110px still centered; move min to check.
    ctx.chart.w.globals.minX = 50;
    ctx.chart.w.globals.maxX = 60;
    ctx._handlers.rangeChange[0]({ min: 50, max: 60, source: "zoom" });
    // x=50 at the left edge -> 10 + 0 = 10px.
    expect(badges(ctx)[0].style.left).toBe("10px");
  });

  it("also tracks the per-frame rangeChanging signal", () => {
    // A wheel zoom re-renders the plot every frame but only reports `zoomed`
    // once it settles, so markers subscribed to `rangeChange` alone hung in
    // their old positions for the whole gesture. `rangeChanging` is the
    // per-frame signal; both are subscribed, since a programmatic
    // setVisibleRange produces only the settled one.
    m.add({ x: 50, type: "earnings" });
    expect(ctx._handlers.rangeChanging).toHaveLength(1);

    ctx.chart.w.globals.minX = 50;
    ctx.chart.w.globals.maxX = 60;
    ctx._handlers.rangeChanging[0]({ min: 50, max: 60, source: "live" });
    expect(badges(ctx)[0].style.left).toBe("10px");
  });

  it("unsubscribes both range signals when the last marker goes", () => {
    const id = m.add({ x: 50, type: "earnings" });
    expect(ctx._handlers.rangeChange).toHaveLength(1);
    expect(ctx._handlers.rangeChanging).toHaveLength(1);
    m.remove(id);
    expect(ctx._handlers.rangeChange).toHaveLength(0);
    expect(ctx._handlers.rangeChanging).toHaveLength(0);
  });

  it("updates a marker in place and emits eventMarkerUpdated", () => {
    const id = m.add({ x: 50, type: "earnings", label: "old" });
    ctx._emitted.length = 0;
    expect(m.update(id, { label: "new", color: "#111111" })).toBe(true);
    expect(m.get(id)).toMatchObject({ label: "new", color: "#111111" });
    expect(ctx._emitted[0].name).toBe("eventMarkerUpdated");
    // Still exactly one badge (replaced, not duplicated).
    expect(badges(ctx)).toHaveLength(1);
  });

  it("update on a missing id warns and returns false", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(m.update("nope", { label: "x" })).toBe(false);
    expect(warn).toHaveBeenCalled();
  });

  it("removes a marker, emits, and deactivates when the last one goes", () => {
    const a = m.add({ x: 20 });
    const b = m.add({ x: 40 });
    expect(ctx._handlers.rangeChange).toHaveLength(1);
    ctx._emitted.length = 0;

    expect(m.remove(a)).toBe(true);
    expect(ctx._emitted[0].name).toBe("eventMarkerRemoved");
    expect(badges(ctx)).toHaveLength(1);
    // Still active while one marker remains.
    expect(ctx._handlers.rangeChange).toHaveLength(1);

    m.remove(b);
    expect(badges(ctx)).toHaveLength(0);
    // Deactivated: the rangeChange handler was unsubscribed.
    expect(ctx._handlers.rangeChange).toHaveLength(0);
  });

  it("remove on a missing id returns false", () => {
    expect(m.remove("nope")).toBe(false);
  });

  it("clears all markers and emits eventMarkersCleared", () => {
    m.add({ x: 20 });
    m.add({ x: 40 });
    ctx._emitted.length = 0;
    m.clear();
    expect(badges(ctx)).toHaveLength(0);
    expect(m.getAll()).toHaveLength(0);
    expect(ctx._emitted.some((e) => e.name === "eventMarkersCleared")).toBe(
      true
    );
    expect(ctx._handlers.rangeChange).toHaveLength(0);
  });

  it("shows a hover card and emits hover/click on the badge", () => {
    const id = m.add({ x: 50, type: "earnings", label: "Q2 earnings" });
    ctx._emitted.length = 0;
    const el = badges(ctx)[0];

    el.dispatchEvent(new window.MouseEvent("mouseenter"));
    const card = ctx.chartEl.querySelector(".apexstock-event-marker-card");
    expect(card).not.toBeNull();
    expect(card.style.display).toBe("block");
    expect(
      card.querySelector(".apexstock-event-marker-card-title").textContent
    ).toBe("Q2 earnings");
    expect(
      ctx._emitted.some(
        (e) => e.name === "eventMarkerHover" && e.payload.id === id
      )
    ).toBe(true);

    el.dispatchEvent(new window.MouseEvent("mouseleave"));
    expect(card.style.display).toBe("none");

    ctx._emitted.length = 0;
    el.dispatchEvent(new window.MouseEvent("click"));
    expect(ctx._emitted[0].name).toBe("eventMarkerClick");
    expect(ctx._emitted[0].payload.marker.label).toBe("Q2 earnings");
  });

  it("hover card title falls back to the capitalized type when unlabeled", () => {
    m.add({ x: 50, type: "dividend" });
    badges(ctx)[0].dispatchEvent(new window.MouseEvent("mouseenter"));
    const title = ctx.chartEl.querySelector(
      ".apexstock-event-marker-card-title"
    );
    expect(title.textContent).toBe("Dividend");
  });

  it("get returns null for a missing id; getAll returns fresh top-level copies", () => {
    m.add({ x: 10, type: "news", label: "orig" });
    expect(m.get("missing")).toBeNull();
    const all = m.getAll();
    expect(all).toHaveLength(1);
    all[0].label = "mutated";
    expect(m.get(all[0].id).label).toBe("orig"); // stored record untouched
  });

  it("_serialize / _restore round-trips losslessly", () => {
    m.add({ x: 10, type: "earnings", label: "A" });
    m.add({ x: 90, type: "news", glyph: "N", position: "top", meta: { k: 1 } });
    const snap = m._serialize();
    expect(snap).toHaveLength(2);

    const ctx2 = fakeCtx();
    const m2 = new EventMarkers(ctx2);
    m2._restore(snap);
    const back = m2.getAll();
    expect(back).toHaveLength(2);
    expect(back.map((x) => x.x).sort((a, b) => a - b)).toEqual([10, 90]);
    expect(back.find((x) => x.type === "news")).toMatchObject({
      glyph: "N",
      position: "top",
      meta: { k: 1 },
    });
    m2.destroy();
    ctx2.chartEl.remove();
  });

  it("destroy removes the layer + card and clears state", () => {
    m.add({ x: 50 });
    badges(ctx)[0].dispatchEvent(new window.MouseEvent("mouseenter"));
    m.destroy();
    expect(ctx.chartEl.querySelector(".apexstock-event-markers")).toBeNull();
    expect(
      ctx.chartEl.querySelector(".apexstock-event-marker-card")
    ).toBeNull();
    expect(m.getAll()).toHaveLength(0);
  });
});

/* -------------------------------------------------------------------- *
 * Card content, theming, clustering, keyboard
 * -------------------------------------------------------------------- */

const DAY0 = Date.UTC(2020, 3, 20); // 2020-04-20, the negative WTI close

const cardEl = (ctx) =>
  ctx.chartEl.querySelector(".apexstock-event-marker-card");
const cardPart = (ctx, part) =>
  ctx.chartEl.querySelector(`.apexstock-event-marker-card-${part}`);
const byId = (ctx, id) => ctx.chartEl.querySelector(`[data-marker-id="${id}"]`);
const clusterEls = (ctx) =>
  ctx.chartEl.querySelectorAll(".apexstock-event-marker-cluster");
const shown = (els) =>
  Array.from(els).filter((el) => el.style.display !== "none");
const tabStops = (ctx) =>
  Array.from(ctx.chartEl.querySelectorAll('[role="button"]')).filter(
    (el) => el.getAttribute("tabindex") === "0"
  );
const press = (el, key) => {
  const e = new window.KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
  });
  el.dispatchEvent(e);
  return e;
};
// Move the fake axis window and fire the settled range signal.
const zoomTo = (ctx, min, max) => {
  ctx.chart.w.globals.minX = min;
  ctx.chart.w.globals.maxX = max;
  ctx._handlers.rangeChange[0]({ min, max, source: "zoom" });
};
// CSS declarations of the first rule whose selector is exactly `selector`.
const ruleBody = (selector) => {
  const at = SOURCE_CSS.indexOf(selector + " {");
  expect(at, selector).toBeGreaterThan(-1);
  return SOURCE_CSS.slice(at, SOURCE_CSS.indexOf("}", at));
};

describe("EventMarkers: description and date", () => {
  let ctx;
  let m;
  const make = (opts) => {
    ctx = fakeCtx(opts);
    m = new EventMarkers(ctx);
  };
  afterEach(() => {
    m.destroy();
    ctx.chartEl.remove();
    vi.restoreAllMocks();
  });

  it("shows the description under the title, as text and never HTML", () => {
    make();
    m.add({
      x: 50,
      label: "Negative close",
      description: "<b>Storage</b> ran out at Cushing",
    });
    badges(ctx)[0].dispatchEvent(new window.MouseEvent("mouseenter"));

    const parts = Array.from(cardEl(ctx).children).map((el) => el.className);
    expect(parts.slice(0, 3)).toEqual([
      "apexstock-event-marker-card-title",
      "apexstock-event-marker-card-date",
      "apexstock-event-marker-card-desc",
    ]);
    const desc = cardPart(ctx, "desc");
    expect(desc.textContent).toBe("<b>Storage</b> ran out at Cushing");
    expect(desc.querySelector("b")).toBeNull();
    expect(desc.style.display).toBe("");
  });

  it("keeps the card to title and date when there is no description", () => {
    make();
    m.add({ x: 50, label: "Q2" });
    badges(ctx)[0].dispatchEvent(new window.MouseEvent("mouseenter"));
    expect(cardPart(ctx, "desc").style.display).toBe("none");
    expect(cardPart(ctx, "desc").textContent).toBe("");
    expect(cardPart(ctx, "list").style.display).toBe("none");
  });

  it("keeps the description through update, get and state, and clears it on null", () => {
    make();
    const id = m.add({ x: 50, label: "A", description: "why" });
    m.update(id, { label: "B" });
    expect(m.get(id)).toMatchObject({ label: "B", description: "why" });
    expect(m._serialize()[0].description).toBe("why");

    m.update(id, { description: null });
    expect(m.get(id).description).toBeUndefined();
  });

  it("prints the ISO day by default", () => {
    make();
    m.add({ x: DAY0 });
    // DAY0 is far outside the fake 0..100 window, so show the card directly.
    m._showCard({
      el: byId(ctx, "evt-1"),
      items: [m.items["evt-1"]],
      edge: "bottom",
    });
    expect(cardPart(ctx, "date").textContent).toBe("2020-04-20");
  });

  it("prints the day the x-axis prints, local-midnight markers included, in any zone", () => {
    // The default read every date on the UTC clock, so a marker made at
    // local midnight (new Date(2020, 3, 20)) east of UTC read 2020-04-19
    // while the axis, the tooltip and the chip read Apr 20.
    const zone = process.env.TZ;
    try {
      for (const tz of [
        "Asia/Kolkata",
        "Pacific/Auckland",
        "America/New_York",
      ]) {
        process.env.TZ = tz;
        make();
        m.add({ x: new Date(2020, 3, 20), label: "Local" });
        m.add({ x: Date.UTC(2020, 3, 20), label: "UTC" });
        expect(m._formatDate(m.items["evt-1"])).toBe("2020-04-20");
        expect(m._formatDate(m.items["evt-2"])).toBe("2020-04-20");
        expect(byId(ctx, "evt-1").getAttribute("aria-label")).toBe(
          "Local, 2020-04-20"
        );
        m.destroy();
        ctx.chartEl.remove();
      }
      // On an intraday chart the axis reads the local clock, so does the card.
      process.env.TZ = "America/New_York";
      make();
      ctx.series = [0, 1, 2].map((h) => ({ x: Date.UTC(2020, 3, 20, h) }));
      m.add({ x: Date.UTC(2020, 3, 20) });
      expect(m._formatDate(m.items["evt-1"])).toBe("2020-04-19");
    } finally {
      if (zone === undefined) delete process.env.TZ;
      else process.env.TZ = zone;
    }
  });

  it("formats the date with the chart-level dateFormatter, card and name alike", () => {
    const fmt = vi.fn((x, marker) => `day ${x} (${marker.label})`);
    make({ dateFormatter: fmt });
    m.add({ x: 50, label: "Spike" });
    expect(fmt).toHaveBeenCalledWith(
      50,
      expect.objectContaining({ id: "evt-1" })
    );
    expect(badges(ctx)[0].getAttribute("aria-label")).toBe(
      "Spike, day 50 (Spike)"
    );
    badges(ctx)[0].dispatchEvent(new window.MouseEvent("mouseenter"));
    expect(cardPart(ctx, "date").textContent).toBe("day 50 (Spike)");
  });

  it("lets a marker's own dateFormatter win over the chart's", () => {
    make({ dateFormatter: () => "chart" });
    m.add({ x: 50, label: "A", dateFormatter: () => "own" });
    m.add({ x: 60, label: "B" });
    expect(byId(ctx, "evt-1").getAttribute("aria-label")).toBe("A, own");
    expect(byId(ctx, "evt-2").getAttribute("aria-label")).toBe("B, chart");
  });

  it("falls back to the default date when a formatter returns nothing or throws", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    make();
    m.add({ x: 50, label: "A", dateFormatter: () => null });
    m.add({
      x: 60,
      label: "B",
      dateFormatter: () => {
        throw new Error("boom");
      },
    });
    expect(byId(ctx, "evt-1").getAttribute("aria-label")).toBe(
      `A, ${EPOCH_DAY}`
    );
    expect(byId(ctx, "evt-2").getAttribute("aria-label")).toBe(
      `B, ${EPOCH_DAY}`
    );
    expect(warn).toHaveBeenCalled();
  });

  it("returns a marker's dateFormatter from get() but leaves it out of the state", () => {
    make();
    const fmt = () => "x";
    const id = m.add({ x: 50, dateFormatter: fmt });
    expect(m.get(id).dateFormatter).toBe(fmt);
    const snap = m._serialize();
    expect("dateFormatter" in snap[0]).toBe(false);
    expect(JSON.parse(JSON.stringify(snap))).toEqual(snap);
    // No formatter: no key at all, so get() matches the pre-formatter shape.
    expect("dateFormatter" in m.get(m.add({ x: 60 }))).toBe(false);
  });
});

describe("EventMarkers: theming", () => {
  let ctx;
  let m;
  beforeEach(() => {
    ctx = fakeCtx();
    m = new EventMarkers(ctx);
  });
  afterEach(() => {
    m.destroy();
    ctx.chartEl.remove();
  });

  it("leaves the card's colors, font and wrapping to the stylesheet", () => {
    m.add({ x: 50, label: "Q2" });
    badges(ctx)[0].dispatchEvent(new window.MouseEvent("mouseenter"));
    const card = cardEl(ctx);
    // Inline values would beat every token a page or preset sets.
    expect(card.style.background).toBe("");
    expect(card.style.color).toBe("");
    expect(card.style.font).toBe("");
    expect(card.style.whiteSpace).toBe("");
    expect(card.style.maxWidth).toBe("");
    // Position stays inline.
    expect(card.style.position).toBe("absolute");
    expect(card.style.display).toBe("block");
  });

  it("hands a preset's colors to the card and clears them without one", () => {
    ctx.themeManager = {
      preset: { background: "#0a0a0a", axis: "#e5e5e5", grid: "#262626" },
    };
    m.add({ x: 50 });
    const el = badges(ctx)[0];
    el.dispatchEvent(new window.MouseEvent("mouseenter"));
    const card = cardEl(ctx);
    expect(card.style.getPropertyValue("--_apexstock-marker-preset-bg")).toBe(
      "#0a0a0a"
    );
    expect(card.style.getPropertyValue("--_apexstock-marker-preset-fore")).toBe(
      "#e5e5e5"
    );
    expect(card.style.getPropertyValue("--_apexstock-marker-preset-grid")).toBe(
      "#262626"
    );

    ctx.themeManager = { preset: null };
    el.dispatchEvent(new window.MouseEvent("mouseenter"));
    expect(card.style.getPropertyValue("--_apexstock-marker-preset-bg")).toBe(
      ""
    );
  });

  it("declares the card tokens: dark slate as the base, a light variant from the light palette", () => {
    // The tokens live with the rest of the palette, where the override recipe
    // in THEMING.md (one notch above `[class^="apexstock-"]`) reaches them.
    const tokens = ruleBody('[class^="apexstock-"]');
    expect(tokens).toMatch(
      /--apexstock-light-marker-bg:\s*var\(--apexstock-light-bg\)/
    );
    expect(tokens).toMatch(
      /--apexstock-light-marker-text:\s*var\(--apexstock-light-text\)/
    );
    expect(tokens).toMatch(
      /--apexstock-dark-marker-bg:[^;]*rgba\(30, 41, 59, 0\.96\)/
    );
    expect(tokens).toMatch(/--apexstock-dark-marker-text:[^;]*#ffffff/);
    expect(tokens).toMatch(
      /--apexstock-dark-marker-shadow:\s*0 2px 8px rgba\(0, 0, 0, 0\.25\)/
    );
    expect(tokens).toMatch(/--apexstock-marker-max-width:\s*220px/);
    expect(tokens).toMatch(/--apexstock-marker-font-size:\s*11px/);

    const dark = ruleBody(".apexstock-event-marker-card");
    expect(dark).toMatch(/background:\s*var\(--apexstock-dark-marker-bg\)/);
    expect(dark).toMatch(/color:\s*var\(--apexstock-dark-marker-text\)/);
    const light = ruleBody(
      ".apexstock-chart.apexstock-theme-light .apexstock-event-marker-card"
    );
    expect(light).toMatch(/background:\s*var\(--apexstock-light-marker-bg\)/);
    expect(light).toMatch(/color:\s*var\(--apexstock-light-marker-text\)/);
  });

  it("wraps long text at the max width instead of overflowing", () => {
    const card = ruleBody(".apexstock-event-marker-card");
    expect(card).toMatch(/max-width:\s*var\(--apexstock-marker-max-width\)/);
    expect(card).toMatch(/white-space:\s*normal/);
    expect(card).toMatch(/overflow-wrap:\s*anywhere/);
    expect(card).toMatch(/width:\s*max-content/);
    expect(card).not.toMatch(/nowrap/);
  });

  it("aligns its text to the start of the line, so a right-to-left page reads right", () => {
    // A left-aligned card wrapped right-to-left text against the wrong edge.
    expect(ruleBody(".apexstock-event-marker-card")).toMatch(
      /text-align:\s*start/
    );
    const dates = SOURCE_CSS.split(
      ".apexstock-event-marker-card-item-date {"
    ).slice(1);
    expect(dates.join("")).not.toMatch(/margin-left/);
    expect(dates.join("")).toMatch(/margin-inline-start:\s*6px/);
  });

  it("is a popup for the design system's overlay surface", () => {
    expect(SOURCE_CSS).toMatch(
      /\[class\^="apexstock-"\]:where\([^)]*\.apexstock-event-marker-card\)/
    );
  });
});

describe("EventMarkers: clustering", () => {
  let ctx;
  let m;
  const make = (opts) => {
    ctx = fakeCtx(opts);
    m = new EventMarkers(ctx);
  };
  afterEach(() => {
    m.destroy();
    ctx.chartEl.remove();
  });

  it("is off by default: overlapping badges stay separate", () => {
    make();
    m.add({ x: 50 });
    m.add({ x: 51 });
    expect(shown(badges(ctx))).toHaveLength(2);
    expect(clusterEls(ctx)).toHaveLength(0);
  });

  it("merges badges that would overlap into one counted badge", () => {
    make({ cluster: true });
    m.add({ x: 50, label: "A" }); // 110px
    m.add({ x: 52, label: "B" }); // 114px
    m.add({ x: 51, label: "C" }); // 112px
    m.add({ x: 90, label: "D" }); // 190px, clear of the rest
    const [cluster] = clusterEls(ctx);
    expect(clusterEls(ctx)).toHaveLength(1);
    expect(cluster.getAttribute("data-cluster-size")).toBe("3");
    expect(
      cluster.querySelector(".apexstock-event-marker-badge").textContent
    ).toBe("3");
    expect(cluster.style.display).toBe("block");
    expect(cluster.style.left).toBe("112px"); // the middle of the run
    // The members are hidden; the far marker stands alone.
    ["evt-1", "evt-2", "evt-3"].forEach((id) =>
      expect(byId(ctx, id).style.display).toBe("none")
    );
    expect(byId(ctx, "evt-4").style.display).toBe("block");
  });

  it("clusters each edge on its own", () => {
    make({ cluster: true });
    m.add({ x: 50 });
    m.add({ x: 50, position: "top" });
    expect(clusterEls(ctx)).toHaveLength(0);
    expect(shown(badges(ctx))).toHaveLength(2);
  });

  it("re-clusters on zoom", () => {
    make({ cluster: true });
    m.add({ x: 50 });
    m.add({ x: 51 });
    m.add({ x: 52 });
    expect(clusterEls(ctx)).toHaveLength(1);

    zoomTo(ctx, 49, 53); // 50px apart now
    expect(clusterEls(ctx)).toHaveLength(0);
    expect(shown(badges(ctx))).toHaveLength(3);

    zoomTo(ctx, 0, 100);
    expect(clusterEls(ctx)).toHaveLength(1);
    expect(
      shown(badges(ctx)).filter((el) => el.hasAttribute("data-marker-id"))
    ).toHaveLength(0);
  });

  it("lists the members in the cluster card and emits eventMarkerClusterClick", () => {
    make({ cluster: true });
    m.add({ x: 51, label: "Second" });
    m.add({ x: 50, label: "First" });
    const cluster = clusterEls(ctx)[0];
    cluster.dispatchEvent(new window.MouseEvent("mouseenter"));
    expect(cardPart(ctx, "title").textContent).toBe("2 events");
    expect(cardPart(ctx, "date").textContent).toBe(EPOCH_DAY);
    const items = cardPart(ctx, "list").querySelectorAll("li");
    expect(Array.from(items).map((li) => li.firstChild.textContent)).toEqual([
      "First",
      "Second",
    ]);
    expect(
      cardEl(ctx).classList.contains("apexstock-event-marker-card-cluster")
    ).toBe(true);

    ctx._emitted.length = 0;
    cluster.dispatchEvent(new window.MouseEvent("click"));
    expect(ctx._emitted).toHaveLength(1);
    const { name, payload } = ctx._emitted[0];
    expect(name).toBe("eventMarkerClusterClick");
    expect(payload.ids).toEqual(["evt-2", "evt-1"]); // date order
    expect(payload.markers.map((mk) => mk.label)).toEqual(["First", "Second"]);
    expect(payload).toMatchObject({ min: 50, max: 51 });
    expect(payload.nativeEvent).toBeInstanceOf(window.MouseEvent);
  });

  it("caps the card list at ten and counts the rest", () => {
    make({ cluster: true });
    for (let i = 0; i < 12; i++) m.add({ x: 50, label: "E" + i });
    const cluster = clusterEls(ctx)[0];
    expect(cluster.textContent).toBe("12");
    expect(cluster.getAttribute("aria-label")).toMatch(
      new RegExp(`^12 events, ${EPOCH_DAY}: E0, .*E9, and 2 more$`)
    );
    cluster.dispatchEvent(new window.MouseEvent("mouseenter"));
    const items = cardPart(ctx, "list").querySelectorAll("li");
    expect(items).toHaveLength(11);
    expect(items[10].textContent).toBe("+2 more");
  });

  it("colors a cluster by its members, slate when they differ, or the option", () => {
    make({ cluster: true });
    m.add({ x: 50, type: "earnings" });
    m.add({ x: 51, type: "earnings" });
    const badge = () =>
      clusterEls(ctx)[0].querySelector(".apexstock-event-marker-badge");
    expect(badge().style.background).toBe("rgb(245, 158, 11)"); // earnings amber
    m.add({ x: 52, type: "news" });
    expect(badge().style.background).toBe("rgb(100, 116, 139)"); // #64748b

    m.setOptions({ cluster: { color: "#123456" } });
    m.reapply();
    expect(badge().style.background).toBe("rgb(18, 52, 86)");
  });

  it("merges farther badges with a larger cluster.distance", () => {
    make({ cluster: { distance: 100 } });
    m.add({ x: 50 }); // 110px
    m.add({ x: 90 }); // 190px: 80px apart, inside 100
    expect(clusterEls(ctx)).toHaveLength(1);
  });

  it("turns on and off through setOptions", () => {
    make({ cluster: { enabled: false } });
    m.add({ x: 50 });
    m.add({ x: 51 });
    expect(clusterEls(ctx)).toHaveLength(0);
    m.setOptions({ cluster: true });
    m.reapply();
    expect(clusterEls(ctx)).toHaveLength(1);
    m.setOptions({ cluster: false });
    m.reapply();
    expect(clusterEls(ctx)).toHaveLength(0);
    expect(shown(badges(ctx))).toHaveLength(2);
  });

  it("keeps two clusters of the same size apart", () => {
    m.setOptions({ cluster: true });
    m.add({ x: 10, label: "A" });
    m.add({ x: 11, label: "B" });
    m.add({ x: 80, label: "C" });
    m.add({ x: 81, label: "D" });
    const els = shown(clusterEls(ctx));
    expect(els).toHaveLength(2);
    expect(els.map((el) => el.getAttribute("aria-label"))).toEqual([
      `2 events, ${EPOCH_DAY}: A, B`,
      `2 events, ${EPOCH_DAY}: C, D`,
    ]);
    expect(els[0].style.left).not.toBe(els[1].style.left);
  });

  it("rebuilds a cluster's name when a member changes", () => {
    make({ cluster: true });
    m.add({ x: 50, label: "Old" });
    m.add({ x: 51, label: "Other" });
    m.update("evt-1", { label: "New" });
    expect(clusterEls(ctx)).toHaveLength(1);
    expect(clusterEls(ctx)[0].getAttribute("aria-label")).toContain(
      "New, Other"
    );
  });
});

describe("EventMarkers: the card stays inside the chart", () => {
  let ctx;
  let m;
  beforeEach(() => {
    ctx = fakeCtx();
    m = new EventMarkers(ctx);
    // jsdom lays nothing out: give the card and the chart their widths.
    vi.spyOn(
      window.HTMLElement.prototype,
      "offsetWidth",
      "get"
    ).mockImplementation(function () {
      return this.classList.contains("apexstock-event-marker-card") ? 200 : 0;
    });
    Object.defineProperty(ctx.chartEl, "clientWidth", {
      value: 220,
      configurable: true,
    });
  });
  afterEach(() => {
    m.destroy();
    ctx.chartEl.remove();
    vi.restoreAllMocks();
  });

  it("shifts a card near either end of the plot back inside it", () => {
    m.add({ x: 0, label: "Left" }); // badge at 10px: the card would start at -90px
    m.add({ x: 100, label: "Right" }); // badge at 210px: it would end at 310px
    byId(ctx, "evt-1").dispatchEvent(new window.MouseEvent("mouseenter"));
    expect(cardEl(ctx).style.transform).toBe(
      "translate(calc(-50% + 94px),-100%)"
    );
    byId(ctx, "evt-2").dispatchEvent(new window.MouseEvent("mouseenter"));
    expect(cardEl(ctx).style.transform).toBe(
      "translate(calc(-50% + -94px),-100%)"
    );
  });

  it("leaves a card that fits where it is", () => {
    // The chart is wide enough: no shift.
    Object.defineProperty(ctx.chartEl, "clientWidth", {
      value: 2000,
      configurable: true,
    });
    m.add({ x: 50, label: "Mid" });
    byId(ctx, "evt-1").dispatchEvent(new window.MouseEvent("mouseenter"));
    expect(cardEl(ctx).style.transform).toBe("translate(-50%,-100%)");
  });
});

describe("EventMarkers: window listeners", () => {
  it("removes its resize listener on clear and on destroy", () => {
    const ctx = fakeCtx();
    const m = new EventMarkers(ctx);
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    m.add({ x: 10 });
    const listener = add.mock.calls.find(([t]) => t === "resize")[1];
    m.clear();
    expect(remove).toHaveBeenCalledWith("resize", listener);
    remove.mockClear();
    m.add({ x: 20 });
    m.destroy();
    expect(remove).toHaveBeenCalledWith("resize", listener);
    ctx.chartEl.remove();
    vi.restoreAllMocks();
  });
});

describe("EventMarkers: cost of many markers", () => {
  let ctx;
  let m;
  beforeEach(() => {
    ctx = fakeCtx();
    m = new EventMarkers(ctx);
  });
  afterEach(() => {
    m.destroy();
    ctx.chartEl.remove();
    vi.restoreAllMocks();
  });

  const N = 400;
  const list = () =>
    Array.from({ length: N }, (_, i) => ({ x: (i * 100) / N, label: `#${i}` }));

  it("restores a state's markers with one layout", () => {
    const layout = vi.spyOn(m, "_layout");
    m._restore(list());
    expect(m.getAll()).toHaveLength(N);
    expect(layout).toHaveBeenCalledTimes(1);
    expect(tabStops(ctx)).toHaveLength(1);
    // Every marker is still announced, as add() announces it.
    expect(
      ctx._emitted.filter((e) => e.name === "eventMarkerAdded")
    ).toHaveLength(N);
  });

  it("adds markers one by one without laying all of them out again", () => {
    const layout = vi.spyOn(m, "_layout");
    // Out of date order, with a bottom and a top badge on one x.
    const xs = [70, 10, 50, 50, 90, 30, 250, 20];
    xs.forEach((x, i) =>
      m.add({ x, label: `#${i}`, position: i === 3 ? "top" : "bottom" })
    );
    // The first add lays out; the rest only place their own badge.
    expect(layout).toHaveBeenCalledTimes(1);
    const fast = m._stops.map((s) => [
      s.el.getAttribute("data-marker-id"),
      s.px,
    ]);
    const tab = tabStops(ctx);
    // What a full layout makes of the same markers.
    m._layout();
    expect(
      m._stops.map((s) => [s.el.getAttribute("data-marker-id"), s.px])
    ).toEqual(fast);
    expect(tabStops(ctx)).toEqual(tab);
    expect(fast.map(([id]) => id)).toEqual([
      "evt-2",
      "evt-8",
      "evt-6",
      "evt-3",
      "evt-4",
      "evt-1",
      "evt-5",
    ]);
    expect(byId(ctx, "evt-7").style.display).toBe("none"); // x 250: off the grid
  });

  it("lays everything out when the window moved since the last layout", () => {
    m.add({ x: 20 });
    m.add({ x: 60 });
    // The axis moved, and no range event has repositioned the badges yet.
    ctx.chart.w.globals.minX = 50;
    ctx.chart.w.globals.maxX = 150;
    m.add({ x: 100 });
    expect(byId(ctx, "evt-1").style.display).toBe("none");
    expect(byId(ctx, "evt-2").style.left).toBe("30px");
    expect(byId(ctx, "evt-3").style.left).toBe("110px");
  });

  it("adds markers one by one without rewriting every badge each time", () => {
    const set = vi.spyOn(window.Element.prototype, "setAttribute");
    list().forEach((c) => m.add(c));
    const tabindexWrites = set.mock.calls.filter(
      ([name]) => name === "tabindex"
    ).length;
    // One for each new badge, and at most two for a moved tab stop: not one
    // for every badge on every add (that grew with the square of the count).
    expect(tabindexWrites).toBeLessThan(3 * N);
    expect(tabStops(ctx)).toHaveLength(1);
    expect(tabStops(ctx)[0].getAttribute("data-marker-id")).toBe("evt-1");
    // And a badge that did not move is not placed again.
    const first = byId(ctx, "evt-1");
    const proto = Object.getPrototypeOf(first.style);
    const lefts = [];
    const left = Object.getOwnPropertyDescriptor(proto, "left");
    Object.defineProperty(first.style, "left", {
      configurable: true,
      get: () => left.get.call(first.style),
      set: (v) => {
        lefts.push(v);
        left.set.call(first.style, v);
      },
    });
    m.add({ x: 99.9 });
    expect(lefts).toEqual([]);
    expect(first.style.left).toBe("10px");
    // A zoom that moves it does place it again.
    zoomTo(ctx, -50, 100);
    expect(lefts).toEqual(["76.66666666666666px"]);
  });
});

describe("EventMarkers: keyboard and screen readers", () => {
  let ctx;
  let m;
  const make = (opts) => {
    ctx = fakeCtx(opts);
    m = new EventMarkers(ctx);
  };
  afterEach(() => {
    m.destroy();
    ctx.chartEl.remove();
  });

  it("makes each badge a button named label, date, description", () => {
    make();
    m.add({
      x: 50,
      type: "earnings",
      label: "Q2 earnings",
      description: "Beat by 4%",
    });
    m.add({ x: 60, type: "dividend" });
    const [a, b] = badges(ctx);
    expect(a.getAttribute("role")).toBe("button");
    expect(a.getAttribute("aria-label")).toBe(
      `Q2 earnings, ${EPOCH_DAY}, Beat by 4%`
    );
    expect(b.getAttribute("aria-label")).toBe(`Dividend, ${EPOCH_DAY}`);
    // The glyph and the card repeat the name, so assistive tech skips them.
    expect(
      a
        .querySelector(".apexstock-event-marker-badge")
        .getAttribute("aria-hidden")
    ).toBe("true");
    a.dispatchEvent(new window.MouseEvent("mouseenter"));
    expect(cardEl(ctx).getAttribute("aria-hidden")).toBe("true");
    const layer = ctx.chartEl.querySelector(".apexstock-event-markers");
    expect(layer.getAttribute("role")).toBe("group");
    expect(layer.getAttribute("aria-label")).toBe("Event markers");
  });

  it("is one tab stop, on the earliest marker", () => {
    make();
    m.add({ x: 80 });
    m.add({ x: 20 });
    m.add({ x: 50 });
    const stops = tabStops(ctx);
    expect(stops).toHaveLength(1);
    expect(stops[0].getAttribute("data-marker-id")).toBe("evt-2");
    expect(
      Array.from(badges(ctx)).filter(
        (el) => el.getAttribute("tabindex") === "-1"
      )
    ).toHaveLength(2);
  });

  it("moves in date order with the arrow keys, jumps with Home and End, and does not wrap", () => {
    make();
    m.add({ x: 80 });
    m.add({ x: 20 });
    m.add({ x: 50 });
    const at = () => document.activeElement.getAttribute("data-marker-id");
    byId(ctx, "evt-2").focus();
    expect(at()).toBe("evt-2");

    expect(press(document.activeElement, "ArrowRight").defaultPrevented).toBe(
      true
    );
    expect(at()).toBe("evt-3");
    press(document.activeElement, "ArrowDown");
    expect(at()).toBe("evt-1");
    press(document.activeElement, "ArrowRight");
    expect(at()).toBe("evt-1"); // last: stays
    press(document.activeElement, "Home");
    expect(at()).toBe("evt-2");
    press(document.activeElement, "ArrowLeft");
    expect(at()).toBe("evt-2"); // first: stays
    press(document.activeElement, "End");
    expect(at()).toBe("evt-1");
    press(document.activeElement, "ArrowUp");
    expect(at()).toBe("evt-3");
    // The tab stop moved with focus.
    expect(
      tabStops(ctx).map((el) => el.getAttribute("data-marker-id"))
    ).toEqual(["evt-3"]);
  });

  it("skips markers that are off the visible range", () => {
    make();
    m.add({ x: 20 });
    m.add({ x: 250 }); // beyond maxX
    m.add({ x: 60 });
    byId(ctx, "evt-1").focus();
    press(document.activeElement, "End");
    expect(document.activeElement.getAttribute("data-marker-id")).toBe("evt-3");
    press(document.activeElement, "ArrowRight");
    expect(document.activeElement.getAttribute("data-marker-id")).toBe("evt-3");
    expect(byId(ctx, "evt-2").getAttribute("tabindex")).toBe("-1");
  });

  it("shows the card on focus, hides it on Escape and on blur", () => {
    make();
    m.add({ x: 50, label: "Q2" });
    m.add({ x: 70, label: "Q3" });
    ctx._emitted.length = 0;
    const el = byId(ctx, "evt-1");
    el.focus();
    expect(cardEl(ctx).style.display).toBe("block");
    expect(cardPart(ctx, "title").textContent).toBe("Q2");
    const hover = ctx._emitted.find((e) => e.name === "eventMarkerHover");
    expect(hover.payload.id).toBe("evt-1");
    expect(hover.payload.nativeEvent.type).toBe("focus");

    press(el, "Escape");
    expect(cardEl(ctx).style.display).toBe("none");
    expect(document.activeElement).toBe(el); // focus stays

    press(el, "ArrowRight");
    expect(cardPart(ctx, "title").textContent).toBe("Q3");
    document.activeElement.blur();
    expect(cardEl(ctx).style.display).toBe("none");
  });

  it("keeps a focused marker's card when the pointer leaves another badge", () => {
    make();
    m.add({ x: 50, label: "Focused" });
    m.add({ x: 70, label: "Hovered" });
    byId(ctx, "evt-1").focus();
    const other = byId(ctx, "evt-2");
    other.dispatchEvent(new window.MouseEvent("mouseenter"));
    expect(cardPart(ctx, "title").textContent).toBe("Hovered");
    other.dispatchEvent(new window.MouseEvent("mouseleave"));
    expect(cardEl(ctx).style.display).toBe("block");
    expect(cardPart(ctx, "title").textContent).toBe("Focused");
  });

  it("announces a hover once when a click focuses the hovered badge", () => {
    make();
    m.add({ x: 50, label: "Q2" });
    const el = byId(ctx, "evt-1");
    ctx._emitted.length = 0;
    el.dispatchEvent(new window.MouseEvent("mouseenter"));
    el.focus(); // what a mousedown on a tabindex element does
    expect(
      ctx._emitted.filter((e) => e.name === "eventMarkerHover")
    ).toHaveLength(1);
  });

  it("fires eventMarkerClick on Enter and Space", () => {
    make();
    m.add({ x: 50, label: "Q2" });
    const el = byId(ctx, "evt-1");
    el.focus();
    ctx._emitted.length = 0;
    press(el, "Enter");
    const space = press(el, " ");
    const clicks = ctx._emitted.filter((e) => e.name === "eventMarkerClick");
    expect(clicks).toHaveLength(2);
    expect(clicks[0].payload).toMatchObject({ id: "evt-1" });
    expect(clicks[0].payload.nativeEvent.key).toBe("Enter");
    expect(space.defaultPrevented).toBe(true); // no page scroll
  });

  it("treats a cluster as one stop that Enter activates", () => {
    make({ cluster: true });
    m.add({ x: 20 });
    m.add({ x: 50, label: "A" });
    m.add({ x: 51, label: "B" });
    const cluster = clusterEls(ctx)[0];
    expect(cluster.getAttribute("role")).toBe("button");
    expect(cluster.getAttribute("aria-label")).toBe(
      `2 events, ${EPOCH_DAY}: A, B`
    );
    byId(ctx, "evt-1").focus();
    press(document.activeElement, "ArrowRight");
    expect(document.activeElement).toBe(cluster);
    expect(cardPart(ctx, "title").textContent).toBe("2 events");
    ctx._emitted.length = 0;
    press(cluster, "Enter");
    expect(ctx._emitted.map((e) => e.name)).toEqual([
      "eventMarkerClusterClick",
    ]);
  });

  it("keeps focus on its marker when a zoom merges it into a cluster and splits it out", () => {
    make({ cluster: true });
    m.add({ x: 20 });
    m.add({ x: 50 });
    m.add({ x: 60 });
    zoomTo(ctx, 45, 65); // 100px apart: no cluster
    byId(ctx, "evt-3").focus();

    zoomTo(ctx, 0, 1000); // 50 and 60 now 2px apart: merged
    const cluster = clusterEls(ctx)[0];
    expect(document.activeElement).toBe(cluster);
    expect(tabStops(ctx)).toEqual([cluster]);

    zoomTo(ctx, 45, 65);
    expect(document.activeElement).toBe(byId(ctx, "evt-3"));
  });

  it("lets focus go when its marker scrolls off the range", () => {
    make();
    m.add({ x: 20 });
    m.add({ x: 80 });
    byId(ctx, "evt-2").focus();
    zoomTo(ctx, 0, 50);
    // Not pulled onto another marker; the off-range one is out of the order.
    expect(document.activeElement).not.toBe(byId(ctx, "evt-1"));
    expect(byId(ctx, "evt-2").style.display).toBe("none");
    expect(cardEl(ctx).style.display).not.toBe("block");
    expect(tabStops(ctx)).toEqual([byId(ctx, "evt-1")]);
  });

  it("keeps focus through a rebuild (update / theme change)", () => {
    make();
    m.add({ x: 20 });
    m.add({ x: 50 });
    byId(ctx, "evt-2").focus();
    ctx._emitted.length = 0;
    m.reapply();
    expect(document.activeElement).toBe(byId(ctx, "evt-2"));
    expect(cardEl(ctx).style.display).toBe("block");
    // The rebuild is not the user moving: no hover event for it.
    expect(ctx._emitted.some((e) => e.name === "eventMarkerHover")).toBe(false);

    m.update("evt-2", { label: "Renamed" });
    expect(document.activeElement).toBe(byId(ctx, "evt-2"));
  });

  it("hands the tab stop to the neighbor when the focused marker is removed", () => {
    make();
    m.add({ x: 20 });
    m.add({ x: 50 });
    m.add({ x: 80 });
    byId(ctx, "evt-2").focus();
    m.remove("evt-2");
    expect(document.activeElement).toBe(byId(ctx, "evt-3"));
    expect(tabStops(ctx)).toEqual([byId(ctx, "evt-3")]);
  });

  it("hides a marker whose x is not on the axis and leaves it out of the stops", () => {
    make();
    m.add({ x: "not a date" });
    m.add({ x: 50 });
    expect(byId(ctx, "evt-1").style.display).toBe("none");
    expect(tabStops(ctx)).toEqual([byId(ctx, "evt-2")]);
  });

  it("lets the card of a clicked marker go when the pointer leaves", () => {
    make();
    m.add({ x: 50, label: "Q2" });
    m.add({ x: 70, label: "Q3" });
    const el = byId(ctx, "evt-1");
    // A mouse click, as the browser dispatches it: the press focuses the
    // badge (tabindex -1), then the click.
    el.dispatchEvent(new window.MouseEvent("mouseenter"));
    el.dispatchEvent(new window.MouseEvent("mousedown", { bubbles: true }));
    el.focus();
    el.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    expect(cardEl(ctx).style.display).toBe("block");
    el.dispatchEvent(new window.MouseEvent("mouseleave"));
    expect(document.activeElement).toBe(el);
    expect(cardEl(ctx).style.display).toBe("none");
    // Nor does a zoom or a rebuild bring it back.
    zoomTo(ctx, 0, 90);
    expect(cardEl(ctx).style.display).toBe("none");
    m.reapply();
    expect(cardEl(ctx).style.display).toBe("none");
    // Hovering another badge and leaving it does not snap back to it either.
    const other = byId(ctx, "evt-2");
    other.dispatchEvent(new window.MouseEvent("mouseenter"));
    expect(cardPart(ctx, "title").textContent).toBe("Q3");
    other.dispatchEvent(new window.MouseEvent("mouseleave"));
    expect(cardEl(ctx).style.display).toBe("none");
    // The keyboard brings focus cards back (the rebuild replaced the badge).
    expect(document.activeElement).toBe(byId(ctx, "evt-1"));
    press(document.activeElement, "ArrowRight");
    expect(cardEl(ctx).style.display).toBe("block");
    expect(cardPart(ctx, "title").textContent).toBe("Q3");
  });

  it("keeps the card of the badge under the pointer through a re-layout", () => {
    make();
    m.add({ x: 50, label: "Q2" });
    const el = byId(ctx, "evt-1");
    el.dispatchEvent(new window.MouseEvent("mouseenter"));
    el.dispatchEvent(new window.MouseEvent("mousedown", { bubbles: true }));
    el.focus();
    zoomTo(ctx, 0, 90); // a streamed bar or a zoom while the pointer rests
    expect(cardEl(ctx).style.display).toBe("block");
    el.dispatchEvent(new window.MouseEvent("mouseleave"));
    expect(cardEl(ctx).style.display).toBe("none");
  });

  it("keeps a card Escape dismissed hidden through zooms until focus moves", () => {
    make();
    m.add({ x: 50, label: "Q2" });
    m.add({ x: 70, label: "Q3" });
    const el = byId(ctx, "evt-1");
    el.focus();
    press(el, "Escape");
    expect(cardEl(ctx).style.display).toBe("none");
    zoomTo(ctx, 0, 90); // a zoom, or a streamed bar, re-lays the badges out
    expect(cardEl(ctx).style.display).toBe("none");
    m.reapply(); // a rebuild refocuses the same marker
    expect(document.activeElement).toBe(byId(ctx, "evt-1"));
    expect(cardEl(ctx).style.display).toBe("none");
    // Moving focus brings cards back.
    press(document.activeElement, "ArrowRight");
    expect(cardEl(ctx).style.display).toBe("block");
    press(document.activeElement, "ArrowLeft");
    expect(cardPart(ctx, "title").textContent).toBe("Q2");
    expect(cardEl(ctx).style.display).toBe("block");
  });

  it("refocuses a rebuilt marker without scrolling the page", () => {
    make();
    m.add({ x: 20 });
    m.add({ x: 50 });
    byId(ctx, "evt-2").focus();
    const focus = vi.spyOn(window.HTMLElement.prototype, "focus");
    m.reapply();
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(document.activeElement).toBe(byId(ctx, "evt-2"));
    focus.mockRestore();
  });

  it("returns the tab stop to the last focused marker after it scrolls back in", () => {
    make();
    m.add({ x: 20 });
    m.add({ x: 80 });
    byId(ctx, "evt-2").focus();
    byId(ctx, "evt-2").blur();
    zoomTo(ctx, 0, 50); // evt-2 off range: the first visible takes the stop
    expect(tabStops(ctx)).toEqual([byId(ctx, "evt-1")]);
    zoomTo(ctx, 0, 100);
    expect(tabStops(ctx)).toEqual([byId(ctx, "evt-2")]);
  });
});

describe("ApexStock: the eventMarkers option", () => {
  function installApexChartsMock() {
    global.ApexCharts = vi.fn(function (el, opts) {
      const inst = {
        el,
        options: opts,
        w: {
          globals: {
            chartID: "chart",
            minX: 0,
            maxX: 100,
            translateX: 10,
            translateY: 5,
            gridWidth: 200,
            gridHeight: 100,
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
        updateSeries: vi.fn(),
        updateOptions: vi.fn(),
        removeAnnotation: vi.fn(),
        addYaxisAnnotation: vi.fn(),
        addXaxisAnnotation: vi.fn(),
        addPointAnnotation: vi.fn(),
        zoomX: vi.fn(),
      };
      return inst;
    });
  }
  let inst;
  beforeEach(() => {
    installApexChartsMock();
    const parent = document.createElement("div");
    const container = document.createElement("div");
    parent.appendChild(container);
    document.body.appendChild(parent);
    inst = new ApexStock(container, {
      chart: { height: 400 },
      theme: { mode: "light" },
      eventMarkers: { cluster: true },
      series: [
        {
          name: "Price",
          data: Array.from({ length: 60 }, (_, i) => ({
            x: i,
            y: [10, 12, 9, 11],
          })),
        },
      ],
    });
    inst.render();
  });
  afterEach(() => {
    inst.destroy();
    document.body.innerHTML = "";
    delete global.ApexCharts;
  });

  it("reads it at construction and keeps it out of the ApexCharts config", () => {
    expect(inst.mainChartOptions.eventMarkers).toBeUndefined();
    inst.addEventMarker({ x: 50 });
    inst.addEventMarker({ x: 51 });
    expect(
      inst.chartEl.querySelectorAll(".apexstock-event-marker-cluster")
    ).toHaveLength(1);
  });

  it("changes with setEventMarkerOptions (chainable) and with update()", () => {
    inst.addEventMarker({ x: 50 });
    inst.addEventMarker({ x: 51 });
    expect(inst.setEventMarkerOptions({ cluster: false })).toBe(inst);
    expect(
      inst.chartEl.querySelectorAll(".apexstock-event-marker-cluster")
    ).toHaveLength(0);

    inst.update({ eventMarkers: { cluster: true } });
    expect(
      inst.chartEl.querySelectorAll(".apexstock-event-marker-cluster")
    ).toHaveLength(1);
    const sent = inst.chart.updateOptions.mock.calls.map((c) => c[0]);
    expect(sent.some((o) => o && "eventMarkers" in o)).toBe(false);
  });
});

describe("EventMarkers: updating and removing many markers", () => {
  // add() placed one badge in the last layout, but update() and remove()
  // laid every badge out again per call: moving 2000 flags one by one (the
  // shipped example does) took seconds.
  let ctx;
  let m;
  beforeEach(() => {
    ctx = fakeCtx();
    m = new EventMarkers(ctx);
  });
  afterEach(() => {
    m.destroy();
    ctx.chartEl.remove();
    vi.restoreAllMocks();
  });

  const N = 200;
  const fill = () => {
    for (let i = 0; i < N; i++) m.add({ x: (i * 100) / N, label: `#${i}` });
  };
  const snapshot = () =>
    m._stops.map((s) => [s.el.getAttribute("data-marker-id"), s.px, s.edge]);
  /** What a full layout makes of the same markers. */
  const fullLayout = () => {
    const tab = tabStops(ctx);
    const fast = snapshot();
    m._layout();
    expect(snapshot()).toEqual(fast);
    expect(tabStops(ctx)).toEqual(tab);
  };

  it("updates markers one by one without laying all of them out again", () => {
    fill();
    const layout = vi.spyOn(m, "_layout");
    m.getAll().forEach((mk, i) =>
      m.update(mk.id, {
        position: i % 2 ? "top" : "bottom",
        x: i % 3 ? mk.x : 100 - mk.x,
      })
    );
    expect(layout).not.toHaveBeenCalled();
    expect(tabStops(ctx)).toHaveLength(1);
    fullLayout();
  });

  it("removes markers one by one without laying all of them out again", () => {
    fill();
    const layout = vi.spyOn(m, "_layout");
    m.getAll()
      .filter((_, i) => i % 2)
      .forEach((mk) => m.remove(mk.id));
    expect(layout).not.toHaveBeenCalled();
    expect(m._stops).toHaveLength(N / 2);
    expect(tabStops(ctx)).toHaveLength(1);
    fullLayout();
  });

  it("keeps focus on an updated marker and hands it on from a removed one", () => {
    m.add({ x: 20 });
    m.add({ x: 50 });
    m.add({ x: 80 });
    byId(ctx, "evt-2").focus();
    m.update("evt-2", { label: "Moved", x: 90 });
    expect(document.activeElement).toBe(byId(ctx, "evt-2"));
    expect(m._stops.map((s) => s.el.getAttribute("data-marker-id"))).toEqual([
      "evt-1",
      "evt-3",
      "evt-2",
    ]);
    m.remove("evt-2");
    expect(document.activeElement).toBe(byId(ctx, "evt-3"));
    expect(tabStops(ctx)).toEqual([byId(ctx, "evt-3")]);
  });
});

describe("EventMarkers: Escape and other keys after a click", () => {
  let ctx;
  let m;
  const make = (opts) => {
    ctx = fakeCtx(opts);
    m = new EventMarkers(ctx);
  };
  afterEach(() => {
    m.destroy();
    ctx.chartEl.remove();
  });
  const click = (el) => {
    el.dispatchEvent(new window.MouseEvent("mouseenter"));
    el.dispatchEvent(new window.MouseEvent("mousedown", { bubbles: true }));
    el.focus();
    el.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  };

  it("keeps the card of a clicked marker hidden through re-layouts, whatever key follows", () => {
    // Every key marked the focus as the keyboard's, so after a click and the
    // pointer leaving, Escape (or Shift, Control, a letter) brought the card
    // back on the next zoom or streamed bar.
    make();
    m.add({ x: 50, label: "Q2" });
    m.add({ x: 70, label: "Q3" });
    for (const key of ["Escape", "Shift", "Control", "Meta", "a"]) {
      const el = byId(ctx, "evt-1");
      click(el);
      el.dispatchEvent(new window.MouseEvent("mouseleave"));
      expect(cardEl(ctx).style.display).toBe("none");
      press(el, key);
      zoomTo(ctx, 0, 95);
      expect(cardEl(ctx).style.display, key).toBe("none");
      zoomTo(ctx, 0, 100);
      expect(cardEl(ctx).style.display, key).toBe("none");
      el.blur();
    }
  });

  it("leaves Escape to the page when no card is up, and keeps it when one is", () => {
    make();
    m.add({ x: 50 });
    const el = byId(ctx, "evt-1");
    let reached = 0;
    const onKey = (e) => {
      if (e.key === "Escape") reached++;
    };
    document.addEventListener("keydown", onKey);
    try {
      click(el);
      el.dispatchEvent(new window.MouseEvent("mouseleave"));
      press(el, "Escape"); // no card: the page's panel can close
      expect(reached).toBe(1);
      el.blur();
      el.focus(); // from the keyboard: the card is up
      expect(cardEl(ctx).style.display).toBe("block");
      press(el, "Escape");
      expect(cardEl(ctx).style.display).toBe("none");
      expect(reached).toBe(1);
    } finally {
      document.removeEventListener("keydown", onKey);
    }
  });

  it("lets the card go after a click on a badge the keyboard had focused", () => {
    make();
    m.add({ x: 50 });
    const el = byId(ctx, "evt-1");
    el.focus(); // keyboard focus shows the card
    expect(cardEl(ctx).style.display).toBe("block");
    click(el); // a press on the badge that has focus
    el.dispatchEvent(new window.MouseEvent("mouseleave"));
    expect(cardEl(ctx).style.display).toBe("none");
  });

  it("keeps a cluster's dismissed card hidden when a zoom splits it", () => {
    make({ cluster: true });
    m.add({ x: 50, label: "A" });
    m.add({ x: 51, label: "B" });
    zoomTo(ctx, 49, 53); // apart
    byId(ctx, "evt-2").focus(); // B, from the keyboard
    zoomTo(ctx, 0, 100); // merged: focus moves to the cluster, on B
    expect(document.activeElement).toBe(clusterEls(ctx)[0]);
    press(document.activeElement, "Escape");
    zoomTo(ctx, 49, 53); // split: focus returns to B, still dismissed
    expect(document.activeElement).toBe(byId(ctx, "evt-2"));
    expect(cardEl(ctx).style.display).toBe("none");
  });

  it("keeps a dismissed card hidden when a zoom merges its marker as a later member", () => {
    make({ cluster: true });
    m.add({ x: 50, label: "A" });
    m.add({ x: 51, label: "B" });
    zoomTo(ctx, 49, 53);
    const b = byId(ctx, "evt-2");
    b.focus();
    press(b, "Escape");
    zoomTo(ctx, 0, 100); // B is the cluster's second member
    expect(document.activeElement).toBe(clusterEls(ctx)[0]);
    expect(cardEl(ctx).style.display).toBe("none");
  });
});

describe("EventMarkers: clusters hold only the badges that cover them", () => {
  let ctx;
  let m;
  afterEach(() => {
    m.destroy();
    ctx.chartEl.remove();
    vi.restoreAllMocks();
  });

  it("does not chain evenly spaced markers into one badge", () => {
    // Each badge was compared with the one before it, so a chain of markers
    // 3px apart merged end to end however far it ran: 164 quarterly markers
    // over 40 years became one badge in the middle of the axis.
    ctx = fakeCtx({ cluster: true });
    m = new EventMarkers(ctx);
    for (let i = 0; i < 40; i++) m.add({ x: i * 1.5, label: `Q${i}` });
    expect(shown(clusterEls(ctx)).length).toBeGreaterThanOrEqual(3);
    const g = m._globals();
    // Every member is within reach of its cluster's badge, and the badges
    // stand at least a badge apart.
    m._stops.forEach((s) =>
      s.items.forEach((it) =>
        expect(Math.abs(m._px(it, g) - s.px)).toBeLessThan(20)
      )
    );
    const pxs = m._stops.map((s) => s.px);
    pxs.slice(1).forEach((px, i) => expect(px - pxs[i]).toBeGreaterThan(16));
  });

  it("keeps the clusters a new marker does not join", () => {
    ctx = fakeCtx({ cluster: true });
    m = new EventMarkers(ctx);
    m.add({ x: 10 });
    m.add({ x: 11 });
    m.add({ x: 80 });
    m.add({ x: 81 });
    const [left, right] = shown(clusterEls(ctx));
    m.add({ x: 50 });
    expect(shown(clusterEls(ctx))).toEqual([left, right]);
    // One that joins a cluster replaces that cluster's element only.
    m.add({ x: 81.5 });
    const now = shown(clusterEls(ctx));
    expect(now[0]).toBe(left);
    expect(now[1]).not.toBe(right);
    expect(now[1].getAttribute("data-cluster-size")).toBe("3");
  });

  it("restores a state's markers with one layout, clustering on too", () => {
    ctx = fakeCtx({ cluster: true });
    m = new EventMarkers(ctx);
    const layout = vi.spyOn(m, "_layout");
    m._restore(Array.from({ length: 300 }, (_, i) => ({ x: (i * 100) / 300 })));
    expect(layout).toHaveBeenCalledTimes(1);
    expect(tabStops(ctx)).toHaveLength(1);
  });
});

describe("EventMarkers: what a screen reader meets", () => {
  let ctx;
  let m;
  const make = (opts) => {
    ctx = fakeCtx(opts);
    m = new EventMarkers(ctx);
  };
  afterEach(() => {
    m.destroy();
    ctx.chartEl.remove();
  });
  /** The shown badges' names, in DOM (browse-mode) order. */
  const read = () =>
    shown(ctx.chartEl.querySelectorAll('[role="button"]')).map((el) =>
      el.getAttribute("aria-label")
    );

  it("meets the shown badges in date order, a marker added last included", () => {
    make();
    m.add({ x: 70, label: "C" });
    m.add({ x: 10, label: "A" });
    m.add({ x: 40, label: "B" });
    expect(read().map((n) => n[0])).toEqual(["A", "B", "C"]);
    m.update("evt-2", { x: 90 });
    expect(read().map((n) => n[0])).toEqual(["B", "C", "A"]);
  });

  it("meets a cluster where its dates fall, not after every marker", () => {
    make({ cluster: true });
    m.add({ x: 80, label: "Late" });
    m.add({ x: 50, label: "Mid" });
    m.add({ x: 51, label: "Mid2" });
    m.add({ x: 10, label: "Early" });
    expect(read().map((n) => n.split(",")[0])).toEqual([
      "Early",
      "2 events",
      "Late",
    ]);
  });

  it("reorders around the focused badge without moving it", () => {
    make();
    m.add({ x: 70, label: "C" });
    const c = byId(ctx, "evt-1");
    c.focus();
    m.add({ x: 10, label: "A" });
    m.setOptions({ cluster: true });
    m.add({ x: 11, label: "A2" }); // a cluster forms before the focused badge
    expect(document.activeElement).toBe(c);
    expect(read().map((n) => n.split(",")[0])).toEqual(["2 events", "C"]);
  });

  it("never moves the focused badge to put the others in order", () => {
    // Moving a focused element in the DOM drops its focus in a browser, so
    // the others move around it.
    make();
    m.add({ x: 10, label: "F" });
    m.add({ x: 50, label: "Y" });
    const f = byId(ctx, "evt-1");
    const y = byId(ctx, "evt-2");
    f.focus();
    const layer = f.parentNode;
    layer.insertBefore(y, f); // out of date order, with F focused
    const moved = vi.spyOn(layer, "insertBefore");
    m._layout();
    expect(moved.mock.calls.map(([node]) => node)).not.toContain(f);
    expect(read().map((n) => n[0])).toEqual(["F", "Y"]);
    expect(document.activeElement).toBe(f);
  });

  it("keeps keyboard focus on its marker through a restore of the markers", () => {
    // setState(getState()) dropped focus to the page and put the tab stop
    // back on the first marker.
    make();
    m.add({ x: 20, label: "A" });
    m.add({ x: 50, label: "B" });
    byId(ctx, "evt-2").focus();
    expect(cardEl(ctx).style.display).toBe("block");
    m._restore(m._serialize());
    expect(document.activeElement).toBe(byId(ctx, "evt-2"));
    expect(tabStops(ctx)).toEqual([byId(ctx, "evt-2")]);
    expect(cardEl(ctx).style.display).toBe("block");
  });

  it("isolates a cluster card's label and date from each other's direction", () => {
    // In a right-to-left card a Latin label and the digits of its date formed
    // one left-to-right run: the date sat on the label's right, touching it.
    expect(SOURCE_CSS).toMatch(
      /\.apexstock-event-marker-card-item-label,\s*\.apexstock-event-marker-card-item-date\s*\{\s*unicode-bidi:\s*isolate;/
    );
  });
});

describe("EventMarkers: the zoom control", () => {
  let ctx;
  let m;
  afterEach(() => {
    m.destroy();
    ctx.chartEl.remove();
  });

  it("is moved clear of the bottom badge row, and back when it is gone", () => {
    // The control sat over the bottom badges near the middle of the axis:
    // they could be neither hovered nor clicked (a click zoomed out).
    ctx = fakeCtx();
    ctx.zoomControls = { clearBand: vi.fn() };
    m = new EventMarkers(ctx);
    m.add({ x: 50, position: "top" });
    expect(ctx.zoomControls.clearBand).toHaveBeenLastCalledWith(null);
    m.add({ x: 60 }); // bottom edge: the plot's bottom is at 5 + 100
    expect(ctx.zoomControls.clearBand).toHaveBeenLastCalledWith({
      top: 85,
      bottom: 101,
    });
    zoomTo(ctx, 0, 55); // the bottom badge leaves the window
    expect(ctx.zoomControls.clearBand).toHaveBeenLastCalledWith(null);
    zoomTo(ctx, 0, 100);
    m.remove("evt-2");
    expect(ctx.zoomControls.clearBand).toHaveBeenLastCalledWith(null);
  });

  it("moves up just above a band it overlaps, and stays put otherwise", () => {
    ctx = fakeCtx();
    m = new EventMarkers(ctx);
    const zc = new ZoomControls({
      chartEl: ctx.chartEl,
      chart: {},
      totalHeight: 400,
    });
    const el = ctx.chartEl.querySelector(".apexstock-zoom-controls");
    // Where the stylesheet puts it: 40px off the bottom, 32px tall.
    zc.clearBand({ top: 330, bottom: 346 });
    expect(el.style.bottom).toBe("74px");
    zc.clearBand({ top: 100, bottom: 116 });
    expect(el.style.bottom).toBe("");
    zc.clearBand({ top: 330, bottom: 346 });
    zc.clearBand(null);
    expect(el.style.bottom).toBe("");
    zc.destroy();
  });
});

// Badge text is 10px, so it needs 4.5:1 (WCAG AA) on the badge color. Read
// back from the rendered style (jsdom serializes colors as rgb()).
describe("EventMarkers: badge text contrast", () => {
  let ctx;
  let m;
  const make = (opts) => {
    ctx = fakeCtx(opts);
    m = new EventMarkers(ctx);
  };
  afterEach(() => {
    m.destroy();
    ctx.chartEl.remove();
  });

  const rgb = (css) =>
    css
      .match(/\d+(\.\d+)?/g)
      .slice(0, 3)
      .map(Number);
  const lum = (c) => {
    const [r, g, b] = c.map((v) => {
      const s = v / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const look = (el) => {
    const badge = el.querySelector(".apexstock-event-marker-badge");
    return {
      background: rgb(badge.style.background),
      text: rgb(badge.style.color),
    };
  };

  it("gives every built-in type a color its text reads on at 4.5:1", () => {
    make();
    const types = ["earnings", "dividend", "split", "news", "custom"];
    const seen = types.map((type, i) => {
      const id = m.add({ x: 10 + 20 * i, type });
      const { background, text } = look(byId(ctx, id));
      return {
        type,
        color: m.get(id).color,
        text,
        ratio: ratio(background, text),
      };
    });
    expect(seen.map((s) => s.color)).toEqual([
      "#f59e0b",
      "#10b981",
      "#2563eb",
      "#7c3aed",
      "#64748b",
    ]);
    // Black on the light amber and green, white on the rest.
    expect(seen.map((s) => s.text.join(","))).toEqual([
      "0,0,0",
      "0,0,0",
      "255,255,255",
      "255,255,255",
      "255,255,255",
    ]);
    for (const s of seen) expect(s.ratio).toBeGreaterThanOrEqual(4.5);
  });

  it("adapts the text, not the color, to a page's own badge color", () => {
    make();
    // White reads 3.76:1 on #ef4444 and 1.07:1 on #fafafa; 8.6:1 on #1d4ed8.
    const cases = {
      "#ef4444": "0,0,0",
      "#fafafa": "0,0,0",
      "#1d4ed8": "255,255,255",
    };
    for (const [color, want] of Object.entries(cases)) {
      const id = m.add({ x: 50, color });
      expect(m.get(id).color).toBe(color);
      const { background, text } = look(byId(ctx, id));
      expect(text.join(",")).toBe(want);
      expect(ratio(background, text)).toBeGreaterThanOrEqual(4.5);
      m.remove(id);
    }
  });

  it("recolors the text when update() changes the color", () => {
    make();
    const id = m.add({ x: 50, color: "#1d4ed8" });
    expect(look(byId(ctx, id)).text).toEqual([255, 255, 255]);
    m.update(id, { color: "#fde68a" });
    expect(look(byId(ctx, id)).text).toEqual([0, 0, 0]);
  });

  it("reads a cluster's text on the cluster's own color", () => {
    make({ cluster: true });
    m.add({ x: 50, type: "dividend" });
    m.add({ x: 51, type: "dividend" });
    const cluster = () => look(clusterEls(ctx)[0]);
    expect(cluster().text).toEqual([0, 0, 0]); // on the dividend green
    m.add({ x: 52, type: "split" });
    // Mixed members: the slate, which takes white at 4.76:1.
    expect(cluster().background).toEqual([100, 116, 139]);
    expect(cluster().text).toEqual([255, 255, 255]);
    expect(ratio(cluster().background, cluster().text)).toBeGreaterThan(4.5);
    m.setOptions({ cluster: { color: "#fbbf24" } });
    m.reapply();
    expect(cluster().text).toEqual([0, 0, 0]);
  });

  it("keeps white text on a color it cannot read", () => {
    make();
    const id = m.add({ x: 50, color: "var(--brand)" });
    expect(
      byId(ctx, id).querySelector(".apexstock-event-marker-badge").style.color
    ).toBe("rgb(255, 255, 255)");
  });
});
