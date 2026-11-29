// @vitest-environment jsdom
//
// A badge or label color given as a CSS variable scoped to the chart (on its
// container, a wrapper below the body, a shadow root) gets readable text: the
// text color is read where the badge is painted, not on the document body.
//
// jsdom does not substitute var() in computed colors, so apex-commons'
// parseColor is wrapped to do what a browser does: a `var(--name)` resolves
// from the element it is read inside, up through its ancestors, and not at all
// with no element (the body, where the scoped variable is not defined). Every
// other value goes to the real parseColor. The browser check is in
// test/e2e/event-markers.spec.js.
import { describe, it, expect, afterEach, vi } from "vitest";

vi.mock("apex-commons", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    parseColor: (value, el) => {
      const m = /^var\((--[\w-]+)\)$/.exec(String(value).trim());
      if (!m) return actual.parseColor(value, el);
      for (let n = el; n && n.style; n = n.parentElement) {
        const v = n.style.getPropertyValue(m[1]).trim();
        if (v) return actual.parseColor(v);
      }
      return null;
    },
  };
});

const { default: Utils } = await import("../src/utils/Utils.js");
const { default: EventMarkers } =
  await import("../src/overlays/EventMarkers.js");
const { default: ApexStock } = await import("../src/ApexStock.js");
const { drawdownSeries } = await import("./fixtures.js");

const YELLOW = "#fde047"; // white reads 1.32:1 on it, black 15.9:1

/** A chart element with `--scoped-yellow` defined on it alone. */
function scopedHost() {
  const parent = document.createElement("div");
  const host = document.createElement("div");
  host.style.setProperty("--scoped-yellow", YELLOW);
  parent.appendChild(host);
  document.body.appendChild(parent);
  return host;
}

afterEach(() => {
  document.body.innerHTML = "";
  delete global.ApexCharts;
});

describe("Utils.textOn reads the color where it is painted", () => {
  it("resolves a var() scoped to the element, and keeps white where it is not defined", () => {
    const host = scopedHost();
    const inner = document.createElement("span");
    host.appendChild(inner);
    expect(Utils.textOn("var(--scoped-yellow)", inner)).toBe("#000");
    expect(Utils.textOn("var(--scoped-yellow)")).toBe("#fff");
    // A plain color reads the same with or without an element.
    expect(Utils.textOn(YELLOW, inner)).toBe("#000");
    expect(Utils.textOn("#1d4ed8", inner)).toBe("#fff");
  });
});

describe("a marker or cluster color scoped to the chart", () => {
  function fakeCtx(chartEl, eventMarkers) {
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
      _emitter: { emit: () => {} },
      on: () => () => {},
    };
  }
  const textOf = (el) =>
    el.querySelector(".apexstock-event-marker-badge").style.color;

  it("gets black text on a scoped yellow marker", () => {
    const host = scopedHost();
    const m = new EventMarkers(fakeCtx(host));
    const id = m.add({ x: 50, type: "custom", color: "var(--scoped-yellow)" });
    const el = host.querySelector(`[data-marker-id="${id}"]`);
    // The page's color is used as given; only the text adapts to it.
    expect(
      el.querySelector(".apexstock-event-marker-badge").style.background
    ).toBe("var(--scoped-yellow)");
    expect(textOf(el)).toMatch(/^(#000|rgb\(0, 0, 0\))$/);
    m.destroy();
  });

  it("gets black text on a scoped yellow cluster", () => {
    const host = scopedHost();
    const m = new EventMarkers(
      fakeCtx(host, { cluster: { color: "var(--scoped-yellow)" } })
    );
    // Two markers at the same x overlap, so they draw as one cluster.
    m.add({ x: 50, type: "earnings" });
    m.add({ x: 50, type: "news" });
    const cluster = host.querySelector(".apexstock-event-marker-cluster");
    expect(cluster).not.toBeNull();
    expect(textOf(cluster)).toMatch(/^(#000|rgb\(0, 0, 0\))$/);
    m.destroy();
  });
});

describe("a drawdown color scoped to the chart", () => {
  function installApexChartsMock() {
    global.ApexCharts = vi.fn(function (el, opts) {
      const inst = {
        el,
        options: opts,
        w: {
          globals: { chartID: "chart", dataPoints: 8, minX: 0, maxX: 7 },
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
        updateOptions: vi.fn(),
        removeAnnotation: vi.fn(),
        addYaxisAnnotation: vi.fn(),
        zoomX: vi.fn(),
      };
      return inst;
    });
  }

  it("gets black text on the max label", () => {
    installApexChartsMock();
    const host = scopedHost();
    const inst = new ApexStock(host, {
      chart: { height: 500 },
      theme: { mode: "light" },
      series: [{ name: "Price", data: drawdownSeries() }],
      plotOptions: {
        stockChart: {
          indicators: { drawdown: { color: "var(--scoped-yellow)" } },
        },
      },
    });
    inst.updateIndicator("drawdown");
    const pane = inst.indicatorChartMap.drawdown;
    // The pane's element is inside the chart's, where the variable lives.
    expect(host.contains(pane.el)).toBe(true);
    const style = pane.addYaxisAnnotation.mock.calls.at(-1)[0].label.style;
    expect(style.background).toBe("var(--scoped-yellow)");
    expect(style.color).toBe("#000");
  });
});
