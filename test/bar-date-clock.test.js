// @vitest-environment jsdom
//
// The date the x-axis, its crosshair label and the line tooltip print for a
// daily bar, in a time zone west of UTC and one east of it. A daily bar names
// a calendar day: stamped at UTC midnight (Date.UTC, an ISO date string) it is
// that UTC day, and the local clock printed the day before west of UTC; at
// local midnight (new Date(y, m, d)) it is that local day everywhere.
//
// Each test sets the zone itself, so it holds in any runner time zone.
import { describe, it, expect, afterEach, vi } from "vitest";
import ApexStock from "../src/ApexStock.js";
import ChartSwitch from "../src/core/ChartSwitch.js";
import XAxis from "../src/components/XAxis.js";

const RUNNER_TZ = process.env.TZ;
function setZone(tz) {
  if (tz === undefined) delete process.env.TZ;
  else process.env.TZ = tz;
}

function installApexChartsMock() {
  global.ApexCharts = vi.fn(function (el, opts) {
    return {
      el,
      options: opts,
      w: {
        globals: { chartID: "chart", dataPoints: 3, minX: 0, maxX: 2 },
        config: {
          chart: { type: (opts && opts.chart && opts.chart.type) || "line" },
          series: (opts && opts.series) || [],
          yaxis: [{}],
          annotations: {},
        },
      },
      render: vi.fn(),
      destroy: vi.fn(),
      addEventListener: vi.fn(),
      updateSeries: vi.fn(),
      updateOptions: vi.fn(() => Promise.resolve()),
      removeAnnotation: vi.fn(),
      addYaxisAnnotation: vi.fn(),
      zoomX: vi.fn(),
    };
  });
}

/** WTI around its negative close, through the documented array adapter. */
const wti = () =>
  ApexStock.fromArrays({
    x: ["2020-04-17", "2020-04-20", "2020-04-21"],
    close: [18.31, -36.98, 8.91],
  });

function makeLine(data) {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const inst = new ApexStock(el, {
    chart: { height: 400 },
    series: [{ name: "WTI", data }],
    chartType: "line",
  });
  inst.render();
  return inst;
}

/** The line tooltip for one bar. */
function tooltip(inst, index) {
  const data = inst.series.map((p) => ({ x: p.x, y: p.y[3] }));
  return inst.chart.options.tooltip.custom({
    seriesIndex: 0,
    dataPointIndex: index,
    w: {
      globals: {
        series: [data.map((p) => p.y)],
        seriesX: [data.map((p) => p.x)],
      },
      config: {
        chart: { type: "line" },
        series: [{ name: "WTI", type: "line", data }],
        yaxis: [{}],
      },
    },
  });
}

afterEach(() => {
  setZone(RUNNER_TZ);
  document.body.innerHTML = "";
  delete global.ApexCharts;
  vi.restoreAllMocks();
});

describe("a daily bar's date west and east of UTC", () => {
  for (const tz of ["America/New_York", "Asia/Kolkata", "UTC"]) {
    it(`prints a UTC-midnight bar's own day in ${tz}`, () => {
      setZone(tz);
      installApexChartsMock();
      const inst = makeLine(wti());
      expect(tooltip(inst, 1)).toContain(
        '<div class="apexstock-tooltip-date">Apr 20, 2020</div>'
      );
      // The crosshair label and the tooltip read the same clock.
      const x = new Date(inst.series[1].x);
      expect(inst.xaxis.formatAxisDate(x, inst.xaxis.crosshairFormat())).toBe(
        "Apr 20, 2020"
      );
      // So does a tick on that day.
      expect(inst.xaxis.formatAxisDate(x, "MMM DD")).toBe("Apr 20");
    });

    it(`prints a local-midnight bar's own day in ${tz}`, () => {
      setZone(tz);
      installApexChartsMock();
      const data = [17, 20, 21].map((d, i) => {
        const c = [18.31, -36.98, 8.91][i];
        return { x: new Date(2020, 3, d).getTime(), y: [c, c, c, c] };
      });
      const inst = makeLine(data);
      expect(tooltip(inst, 1)).toContain(
        '<div class="apexstock-tooltip-date">Apr 20, 2020</div>'
      );
    });
  }

  it("keeps the local clock for intraday bars and for a format with a time", () => {
    setZone("America/New_York");
    const midnight = new Date(Date.UTC(2020, 3, 20));
    // 2020-04-20T00:00Z is 20:00 on the 19th in New York.
    expect(XAxis.isUTCDay(midnight, "MMM DD, YYYY · HH:mm")).toBe(false);
    expect(XAxis.isUTCDay(midnight, "HH:mm")).toBe(false);
    expect(XAxis.isUTCDay(midnight, "MMM DD, YYYY")).toBe(true);
    expect(XAxis.isUTCDay(new Date(Date.UTC(2020, 3, 20, 5)), "MMM DD")).toBe(
      false
    );

    installApexChartsMock();
    const hourly = [0, 1, 2].map((h) => ({
      x: Date.UTC(2020, 3, 20, h),
      y: [1, 1, 1, 1],
    }));
    const inst = makeLine(hourly);
    expect(inst.xaxis.crosshairFormat()).toBe("MMM DD, YYYY · HH:mm");
    expect(inst.xaxis.formatAxisDate(midnight, "MMM DD")).toBe("Apr 19");
  });

  it("formats a bar date with no axis built yet on the same rule", () => {
    setZone("America/New_York");
    expect(ChartSwitch.formatBarDate(null, Date.UTC(2020, 3, 20))).toBe(
      "Apr 20, 2020"
    );
    expect(
      ChartSwitch.formatBarDate(null, new Date(2020, 3, 20).getTime())
    ).toBe("Apr 20, 2020");
  });
});

/**
 * The crosshair chip after one pointer move over bar `index`: the main chart
 * gets the crosshair and plot elements ApexCharts would draw, and ApexCharts'
 * hovered index.
 */
function hoverChip(inst, index) {
  const main = inst.mainChartDiv;
  if (!main.querySelector(".apexcharts-xcrosshairs")) {
    const cross = document.createElement("div");
    cross.className = "apexcharts-xcrosshairs";
    const plot = document.createElement("div");
    plot.className = "apexcharts-inner apexcharts-graphical";
    main.append(cross, plot);
  }
  inst.chart.w.globals.capturedDataPointIndex = index;
  inst.xaxis.handleMouseMove({ clientX: 0 });
  return inst.xaxis.tooltipElement;
}

/** The labels of the ticks the axis draws for a window. */
function tickLabels(inst, min, max) {
  inst.xaxisRange = { min, max };
  return inst.xaxis.calculateTicks().map((t) => t.label);
}

describe("every axis surface on the same clock", () => {
  it("prints a UTC-midnight bar's own day in the crosshair chip west of UTC", () => {
    setZone("America/New_York");
    installApexChartsMock();
    const inst = makeLine(wti());
    expect(hoverChip(inst, 1).textContent).toBe("Apr 20, 2020");
  });

  it("prints the ticks of a UTC-midnight series on their own days west of UTC", () => {
    setZone("America/New_York");
    installApexChartsMock();
    const inst = makeLine(wti());
    // Weekly ticks land on UTC midnights (Thursdays): Apr 02, 09, 16, ...
    const labels = tickLabels(
      inst,
      Date.UTC(2020, 3, 1),
      Date.UTC(2020, 4, 10)
    );
    expect(labels).toContain("Apr 09");
    expect(labels).not.toContain("Apr 08");
  });

  it("prints days, never times, on the ticks of a daily series zoomed to a few days", () => {
    // A window of three days or less picked "MMM DD HH:mm" ticks every few
    // hours. On the local clock the tick on the 2020-04-21 bar read
    // "Apr 20 20:00" in New York, while the chip over that bar said Apr 21.
    setZone("America/New_York");
    installApexChartsMock();
    const inst = makeLine(wti());
    const labels = tickLabels(
      inst,
      Date.UTC(2020, 3, 20),
      Date.UTC(2020, 3, 22)
    );
    expect(labels).toEqual(["Apr 20", "Apr 21", "Apr 22"]);
    expect(labels.every((l) => !l.includes(":"))).toBe(true);
    // An intraday series keeps its times.
    const hourly = makeLine(
      [0, 1, 2, 3].map((h) => ({
        x: Date.UTC(2020, 3, 20, h),
        y: [1, 1, 1, 1],
      }))
    );
    const intraday = tickLabels(
      hourly,
      Date.UTC(2020, 3, 20),
      Date.UTC(2020, 3, 22)
    );
    expect(intraday.some((l) => l.includes(":"))).toBe(true);
  });

  it("hides the chip once the window moves without a pointer move", () => {
    // The chip kept the date of the bar under the pointer before a zoom from
    // code, an animation or the wheel, over a different bar, until the
    // pointer moved again.
    setZone("UTC");
    installApexChartsMock();
    const inst = makeLine(wti());
    const chip = hoverChip(inst, 1);
    expect(chip.style.display).toBe("flex");
    // A redraw of the same window (a resize) keeps it.
    inst.xaxis.render();
    expect(chip.style.display).toBe("flex");
    inst.xaxisRange = {
      min: Date.UTC(2020, 3, 18),
      max: Date.UTC(2020, 3, 21),
    };
    inst.xaxis.render();
    expect(chip.style.display).toBe("none");
    // The next pointer move brings it back.
    hoverChip(inst, 2);
    expect(chip.style.display).toBe("flex");
    expect(chip.textContent).toBe("Apr 21, 2020");
  });

  it("reads a seven-day daily series across a clock change as daily", () => {
    // Two local midnights either side of a spring-forward change are 23 hours
    // apart. That read as an intraday gap, so the chip and the tooltip of a
    // crypto-style daily series printed "Mar 10, 2020 · 00:00".
    setZone("America/Los_Angeles");
    const bars = Array.from({ length: 80 }, (_, i) => ({
      x: new Date(2020, 1, 20 + i).getTime(),
      y: [1, 1, 1, 1],
    }));
    expect(XAxis.hasIntradayBars(bars)).toBe(false);
    installApexChartsMock();
    const inst = makeLine(bars);
    expect(inst.xaxis.crosshairFormat()).toBe("MMM DD, YYYY");
    // Twelve-hour bars are still intraday.
    const halfDays = Array.from({ length: 6 }, (_, i) => ({
      x: Date.UTC(2020, 2, 1) + i * 12 * 3600000,
      y: [1, 1, 1, 1],
    }));
    expect(XAxis.hasIntradayBars(halfDays)).toBe(true);
  });
});
