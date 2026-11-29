// @vitest-environment jsdom
// Real data with a negative close: WTI crude settled at -36.98 on 2020-04-20.
// The analysis engine has to report what that does arithmetically (a drawdown
// below -100%), leave out what it makes undefined (a log return, a percentage
// from a negative base), and never let a NaN through.
import { describe, it, expect, vi } from "vitest";
import Statistics from "../src/analysis/Statistics.js";
import Drawdown from "../src/analysis/Drawdown.js";
import ApexStock from "../src/ApexStock.js";
import { wti2008, wti2020, wtiBoth } from "./wti-fixture.js";

const day = (s, date) => s.findIndex((b) => b.date === date);

/** Every number reachable in `value`, with its path. */
function numbers(value, path = "stats", out = []) {
  if (typeof value === "number") out.push([path, value]);
  else if (Array.isArray(value)) {
    value.forEach((v, i) => numbers(v, `${path}[${i}]`, out));
  } else if (value && typeof value === "object") {
    Object.keys(value).forEach((k) => numbers(value[k], `${path}.${k}`, out));
  }
  return out;
}

describe("a drawdown below -100%", () => {
  it("is reported as is, never clamped", () => {
    const s = wtiBoth();
    const dd = Drawdown.compute(s);
    const i = day(s, "2020-04-20");
    // (-36.98 - 145.31) / 145.31: the price fell by 125.45% of the peak.
    expect(dd.values[i]).toBeCloseTo(-125.44904, 6);
    expect(dd.values[day(s, "2020-04-17")]).toBeCloseTo(-87.4, 1);
    expect(dd.values[day(s, "2020-04-21")]).toBeCloseTo(-93.87, 2);
    expect(dd.max).toBe(dd.values[i]);

    const worst = dd.episodes[dd.maxEpisodeIndex];
    expect(worst.peak.value).toBe(145.31);
    expect(s[worst.peak.index].date).toBe("2008-07-03");
    expect(worst.trough.value).toBe(-36.98);
    expect(worst.depth).toBeLessThan(-100);
  });

  it("is what the range statistics report for a range holding the negative close", () => {
    const s = wti2020();
    const st = Statistics.rangeStats(s, "2020-03-01", "2020-05-31");
    // The peak resets at the range start, so it is the window's own high
    // before the trough (47.27 on 2020-03-03).
    const peak = Math.max(
      ...s.slice(0, day(s, "2020-04-20")).map((b) => b.y[3])
    );
    expect(peak).toBe(47.27);
    expect(st.drawdown.peak.value).toBe(peak);
    expect(st.drawdown.trough.value).toBe(-36.98);
    expect(st.drawdown.max).toBeCloseTo(((-36.98 - peak) / peak) * 100, 10);
    expect(st.drawdown.max).toBeLessThan(-100);
  });
});

describe("statistics over the 2020-03-01 to 2020-05-31 window", () => {
  const s = wti2020();
  const st = Statistics.rangeStats(s, "2020-03-01", "2020-05-31");

  it("returns a finite volatility, skipping the two returns that touch -36.98", () => {
    expect(st.volatility).not.toBeNull();
    expect(Number.isFinite(st.volatility.stdev)).toBe(true);
    expect(Number.isFinite(st.volatility.annualized)).toBe(true);

    // The same figure by hand: log returns of every pair with both closes > 0.
    const closes = s.map((b) => b.y[3]);
    const r = [];
    for (let i = 1; i < closes.length; i++) {
      if (closes[i - 1] > 0 && closes[i] > 0) {
        r.push(Math.log(closes[i] / closes[i - 1]) * 100);
      }
    }
    expect(r).toHaveLength(closes.length - 1 - 2);
    const mean = r.reduce((a, b) => a + b, 0) / r.length;
    const sd = Math.sqrt(
      r.reduce((a, v) => a + (v - mean) ** 2, 0) / (r.length - 1)
    );
    expect(st.volatility.stdev).toBeCloseTo(sd, 10);
    expect(st.warnings.join(" ")).toMatch(
      /2 return\(s\) left out because a price at or below zero/
    );
  });

  it("holds no NaN or Infinity anywhere: null, never NaN", () => {
    const bad = numbers(st).filter(([, v]) => !Number.isFinite(v));
    expect(bad).toEqual([]);
  });

  it("gives null log returns, not NaN, around the negative close", () => {
    const { values } = Statistics.returns(s);
    expect(values[day(s, "2020-04-20")]).toBeNull();
    expect(values[day(s, "2020-04-21")]).toBeNull();
    expect(values.every((v) => v === null || Number.isFinite(v))).toBe(true);
    // A simple return INTO a negative close has a positive base, so it exists;
    // one out of it does not.
    const simple = Statistics.returns(s, { mode: "simple" }).values;
    expect(simple[day(s, "2020-04-20")]).toBeCloseTo(
      (-36.98 / 18.31 - 1) * 100,
      10
    );
    expect(simple[day(s, "2020-04-21")]).toBeNull();
  });

  it("leaves change.percent null for a range that starts below zero", () => {
    const from = Statistics.rangeStats(s, "2020-04-20", "2020-05-29");
    expect(from.change.absolute).toBeCloseTo(35.57 - -36.98, 10);
    // From -36.98, a rise to 35.57 would read about -196%: no meaningful base.
    expect(from.change.percent).toBeNull();
    expect(from.annualized).toBeNull();
    expect(from.warnings.join(" ")).toMatch(/starts below zero/);
    expect(numbers(from).filter(([, v]) => !Number.isFinite(v))).toEqual([]);
  });

  it("keeps the volatility contract on the static namespace too", () => {
    const v = ApexStock.stats.volatility(s, 0, s.length - 1);
    expect(Number.isFinite(v.stdev)).toBe(true);
  });
});

describe("range endpoints never reach outside the requested dates", () => {
  const s = wti2008();

  it("resolves '2008-01-01' to the first 2008 bar, not the last 2007 one", () => {
    // New Year's Day has no bar; the nearest-bar reading picked 2007-12-31.
    expect(s[Statistics.resolveIndex(s, "2008-01-01")].date).toBe("2007-12-31");
    const st = Statistics.rangeStats(s, "2008-01-01", "2008-12-31");
    expect(s[st.from.index].date).toBe("2008-01-02");
    expect(st.from.value).toBe(99.64);
    expect(s[st.to.index].date).toBe("2008-12-31");
  });

  it("matches the audited 2008 drawdown", () => {
    const st = Statistics.rangeStats(s, "2008-01-01", "2008-12-31");
    expect(st.drawdown.max).toBeCloseTo(-79.16, 2);
    expect(st.drawdown.peak.value).toBe(145.31);
    expect(s[st.drawdown.peak.index].date).toBe("2008-07-03");
    expect(st.drawdown.trough.value).toBe(30.28);
    expect(s[st.drawdown.trough.index].date).toBe("2008-12-23");
  });

  it("resolves an end date to the last bar on or before it", () => {
    // 2008-01-06 is a Sunday: the range ends on Friday 2008-01-04.
    const st = Statistics.rangeStats(s, "2008-01-01", "2008-01-06");
    expect(s[st.from.index].date).toBe("2008-01-02");
    expect(s[st.to.index].date).toBe("2008-01-04");
    expect(st.bars).toBe(3);
  });

  it("reads endpoints in either order", () => {
    const st = Statistics.rangeStats(s, "2008-01-06", "2008-01-01");
    expect(s[st.from.index].date).toBe("2008-01-02");
    expect(s[st.to.index].date).toBe("2008-01-04");
  });

  it("returns the documented empty result (null) when no bar falls inside", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    // A weekend, and a span after the data.
    expect(Statistics.rangeStats(s, "2008-01-05", "2008-01-06")).toBeNull();
    expect(Statistics.rangeStats(s, "2030-01-01", "2031-01-01")).toBeNull();
    expect(warn.mock.calls.flat().join(" ")).toMatch(/no bar falls inside/);
    warn.mockRestore();
  });

  it("clips a span that overhangs the data to the bars it holds", () => {
    const st = Statistics.rangeStats(s, "1990-01-01", "2008-01-03");
    expect(st.from.index).toBe(0);
    expect(s[st.to.index].date).toBe("2008-01-03");
  });

  it("exposes the resolution as ApexStock.stats.resolveRange", () => {
    const r = ApexStock.stats.resolveRange(s, "2008-01-01", "2008-01-06");
    expect(s[r.from].date).toBe("2008-01-02");
    expect(s[r.to].date).toBe("2008-01-04");
    expect(ApexStock.stats.resolveRange(s, "2008-01-05", "2008-01-06")).toBe(
      null
    );
  });
});

describe("comparisons from a negative base", () => {
  // The leaderboard and the rebased lines divide by the window's first value,
  // as change.percent does, so they follow the same rule: no percent change
  // from a base at or below zero.
  function installApexChartsMock() {
    global.ApexCharts = vi.fn(function (el, opts) {
      const inst = {
        el,
        options: opts,
        w: {
          globals: { chartID: "chart", dataPoints: 0 },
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
        addYaxisAnnotation: vi.fn(),
        removeAnnotation: vi.fn(),
        zoomX: vi.fn(),
      };
      return inst;
    });
  }

  it("leaves the leaderboard's percent change null, never -196%", () => {
    vi.useFakeTimers();
    installApexChartsMock();
    try {
      const s = wti2020();
      const el = document.createElement("div");
      document.body.appendChild(el);
      const stock = new ApexStock(el, {
        chart: { height: 400 },
        series: [{ name: "WTI", data: s }],
      });
      stock.addComparison({
        name: "Other",
        data: s.map((b) => ({ x: b.x, y: b.y[3] + 50 })),
      });
      const rows = stock.getComparisonStats({
        from: Date.UTC(2020, 3, 20),
        to: Date.UTC(2020, 4, 29),
      });
      const wti = rows.find((r) => r.name === "WTI");
      const other = rows.find((r) => r.name === "Other");
      expect(wti.start).toBe(-36.98);
      expect(wti.end).toBe(35.57);
      expect(wti.change.absolute).toBeCloseTo(72.55, 10);
      expect(wti.change.percent).toBeNull();
      expect(wti.rank).toBe(0);
      // The benchmark (the primary) has no percent change, so no excess
      // return is computed from it either.
      expect(other.change.percent).toBeCloseTo((85.57 / 13.02 - 1) * 100, 8);
      expect(other.relative).toBeNull();
      expect(other.rank).toBe(1);
      // The same window through the range statistics agrees.
      expect(
        stock.getRangeStats("2020-04-20", "2020-05-29").change.percent
      ).toBeNull();
    } finally {
      document.body.innerHTML = "";
      delete global.ApexCharts;
      vi.useRealTimers();
    }
  });

  it("leaves a rebased line out rather than drawing it upside down", () => {
    const s = wti2020();
    const i = day(s, "2020-04-20");
    const aligned = ApexStock.stats.align({
      WTI: s.slice(i).map((b) => ({ x: b.x, y: b.y[3] })),
    });
    for (const mode of ["percent", "indexed"]) {
      const out = ApexStock.stats.rebase(aligned, { mode });
      expect(out.columns.WTI.every((v) => v === null)).toBe(true);
      expect(out.warnings.join(" ")).toMatch(/baseline value below zero/);
    }
  });
});
