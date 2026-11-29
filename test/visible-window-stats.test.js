// @vitest-environment jsdom
//
// The PDF summary of the visible window describes exactly the bars on screen.
// A window edge is an instant, not a day name: an edge at UTC midnight must
// not pull in the bar stamped later that day (the calendar-day rule a date
// passed to getRangeStats follows), nor the bar before the edge that a snap
// to the nearest bar would take. The data export's visible range and the
// summary hold the same bars.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import ApexStock from "../src/ApexStock.js";

const HOUR = 3600000;
const DAY = 24 * HOUR;

/** Weekday bars stamped at `hourUtc` from 2020-02-03 to 2020-04-30. */
function weekdayBars(hourUtc) {
  const out = [];
  let c = 50;
  for (let t = Date.UTC(2020, 1, 3); t <= Date.UTC(2020, 3, 30); t += DAY) {
    const dow = new Date(t).getUTCDay();
    if (dow === 0 || dow === 6) continue;
    c += 1;
    out.push({ x: t + hourUtc * HOUR, y: [c - 1, c + 1, c - 2, c], v: 1000 });
  }
  return out;
}

function stub() {
  global.ApexCharts = vi.fn(function (el, opts) {
    const data =
      (opts && opts.series && opts.series[0] && opts.series[0].data) || [];
    return {
      el,
      w: {
        globals: {
          chartID: "chart",
          dataPoints: data.length,
          minX: data.length ? data[0].x : 0,
          maxX: data.length ? data[data.length - 1].x : 0,
        },
        config: {
          chart: { type: "candlestick" },
          series: (opts && opts.series) || [],
          yaxis: [{}],
          annotations: {},
        },
      },
      render: vi.fn().mockResolvedValue(undefined),
      destroy: vi.fn(),
      addEventListener: vi.fn(),
      updateSeries: vi.fn(),
      updateOptions: vi.fn(() => Promise.resolve()),
      removeAnnotation: vi.fn(),
      addYaxisAnnotation: vi.fn(),
      addXaxisAnnotation: vi.fn(),
      zoomX: vi.fn(),
    };
  });
}

function makeChart(data) {
  const parent = document.createElement("div");
  const el = document.createElement("div");
  parent.appendChild(el);
  document.body.appendChild(parent);
  const chart = new ApexStock(el, {
    chart: { height: 400 },
    series: [{ name: "X", data }],
  });
  chart.render();
  return chart;
}

/** The stats the PDF summary is built from, for a window [min, max]. */
function summaryStats(chart, min, max) {
  chart.xaxisRange = { min, max };
  const spy = vi.spyOn(chart, "getRangeStats");
  const lines = chart.exporter._summaryLines({ include: ["analysis"] });
  // No call at all when no bar is in view.
  const last = spy.mock.results.at(-1);
  const stats = last ? last.value : null;
  spy.mockRestore();
  return { stats, lines };
}

/** How many bars the data export's visible range holds. */
function exportedCount(chart) {
  return JSON.parse(chart.exportData({ format: "json", range: "visible" }))
    .length;
}

beforeEach(stub);
afterEach(() => {
  document.body.innerHTML = "";
  delete global.ApexCharts;
  vi.restoreAllMocks();
});

describe("the PDF summary of the visible window", () => {
  it("holds only the bars drawn inside window edges at UTC midnight", () => {
    // Close-stamped bars (21:00 UTC, the New York close).
    const data = weekdayBars(21);
    const chart = makeChart(data);
    const min = Date.UTC(2020, 2, 2);
    const max = Date.UTC(2020, 2, 31);
    const inside = data.filter((p) => p.x >= min && p.x <= max);
    const { stats, lines } = summaryStats(chart, min, max);
    expect(stats.bars).toBe(inside.length);
    expect(stats.from.x).toBe(inside[0].x);
    // The last bar on screen is March 30's; March 31's is 21 hours past the
    // right edge.
    expect(stats.to.x).toBe(inside.at(-1).x);
    expect(stats.to.x).toBe(Date.UTC(2020, 2, 30, 21));
    expect(lines[0]).toContain(`${inside.length} bars`);
  });

  it("takes no bar before the left edge that lies within a snap of it", () => {
    // Bars at 23:00 UTC: the bar an hour before a left edge at midnight is
    // within half a bar spacing of it, but is not drawn.
    const data = weekdayBars(23);
    const chart = makeChart(data);
    const min = Date.UTC(2020, 2, 3);
    const max = Date.UTC(2020, 2, 20, 12);
    const inside = data.filter((p) => p.x >= min && p.x <= max);
    const { stats } = summaryStats(chart, min, max);
    expect(stats.from.x).toBe(inside[0].x);
    expect(stats.to.x).toBe(inside.at(-1).x);
    expect(stats.bars).toBe(inside.length);
  });

  it("matches the data export's visible range, and is empty with no bar in view", () => {
    const data = weekdayBars(21);
    const chart = makeChart(data);
    const min = Date.UTC(2020, 1, 10);
    const max = Date.UTC(2020, 3, 1);
    const { stats } = summaryStats(chart, min, max);
    chart.xaxisRange = { min, max };
    expect(stats.bars).toBe(exportedCount(chart));

    // A weekend: no bar in view, so no window statistics.
    const weekend = summaryStats(
      chart,
      Date.UTC(2020, 2, 7),
      Date.UTC(2020, 2, 8, 12)
    );
    expect(weekend.stats).toBeNull();
    expect(weekend.lines).toEqual([]);
  });

  it('summarizes the whole series with range: "all"', () => {
    const data = weekdayBars(21);
    const chart = makeChart(data);
    chart.xaxisRange = {
      min: Date.UTC(2020, 2, 2),
      max: Date.UTC(2020, 2, 31),
    };
    const spy = vi.spyOn(chart, "getRangeStats");
    chart.exporter._summaryLines({ include: ["analysis"], range: "all" });
    expect(spy.mock.results.at(-1).value.bars).toBe(data.length);
  });
});
