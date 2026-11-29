// Range endpoints matched by calendar day (getRangeStats, measureRange,
// ApexStock.stats.rangeStats / resolveRange).
//
// On a series with no intraday bars, an endpoint that names a day (an ISO date
// with no time, or a Date / epoch number at UTC or local midnight) takes the
// first bar on or after its day (a start) or the last bar on or before it (an
// end), where a bar's day is the one the x-axis prints (Utils.axisDay). So no
// range ever takes a bar from another day, in any zone, however the bars and
// the dates were stamped. Every other endpoint keeps the instant rule.
//
// The zone is switched through process.env.TZ, which Node reads afresh on
// every assignment; each case builds its series inside the zone it tests.
import { describe, it, expect, afterEach } from "vitest";
import Statistics from "../src/analysis/Statistics.js";
import Measurement from "../src/analysis/Measurement.js";
import Utils from "../src/utils/Utils.js";
import { wtiBoth } from "./wti-fixture.js";

const RUNNER_TZ = process.env.TZ;
function setZone(tz) {
  if (tz === undefined) delete process.env.TZ;
  else process.env.TZ = tz;
}
afterEach(() => setZone(RUNNER_TZ));

const H = 3600000;

/** UTC-12 to UTC+14, with half- and quarter-hour offsets, and a zone whose
 * clock change skips midnight (Santiago). Each with its January offset. */
const ZONES = {
  "Etc/GMT+12": 720,
  "Pacific/Pago_Pago": 660,
  "Pacific/Honolulu": 600,
  "America/Los_Angeles": 480,
  "America/New_York": 300,
  "America/St_Johns": 210,
  "America/Santiago": 180,
  UTC: 0,
  "Europe/London": 0,
  "Asia/Kolkata": -330,
  "Asia/Kathmandu": -345,
  "Asia/Tokyo": -540,
  "Australia/Lord_Howe": -660,
  "Pacific/Auckland": -780,
  "Pacific/Tongatapu": -780,
  "Pacific/Kiritimati": -840,
};

/** The UTC instant of a wall-clock time in New York, DST included. */
function newYork(y, m, d, h, min) {
  const hourIn = (t) =>
    Number(
      new Intl.DateTimeFormat("en-US", {
        timeZone: "America/New_York",
        hour: "numeric",
        hourCycle: "h23",
      }).format(t)
    );
  const est = Date.UTC(y, m, d, h + 5, min);
  return hourIn(est) === h ? est : est - H;
}

/** How a bar's x is stamped for its calendar date. */
const STAMPS = {
  "UTC midnight": (y, m, d) => Date.UTC(y, m, d),
  "local midnight": (y, m, d) => new Date(y, m, d).getTime(),
  "the open (09:30 New York)": (y, m, d) => newYork(y, m, d, 9, 30),
  "the close (16:00 New York)": (y, m, d) => newYork(y, m, d, 16, 0),
};

/** Calendar dates, as [y, m, d], for each resolution. */
const DATES = {
  // Weekdays from Mon 2008-01-07 for 8 weeks (no weekend bars).
  daily: Array.from({ length: 56 }, (_, i) => [2008, 0, 7 + i])
    .map(([y, m, d]) => {
      const t = new Date(Date.UTC(y, m, d));
      return [
        t.getUTCFullYear(),
        t.getUTCMonth(),
        t.getUTCDate(),
        t.getUTCDay(),
      ];
    })
    .filter((v) => v[3] !== 0 && v[3] !== 6)
    .map((v) => v.slice(0, 3)),
  // Mondays from 2008-01-07, 16 weeks.
  weekly: Array.from({ length: 16 }, (_, i) => {
    const t = new Date(Date.UTC(2008, 0, 7 + 7 * i));
    return [t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()];
  }),
  // The 1st of each month from 2019-11 to 2021-02, across a year end.
  monthly: Array.from({ length: 16 }, (_, i) => [2019, 10 + i, 1]).map(
    ([y, m, d]) => {
      const t = new Date(Date.UTC(y, m, d));
      return [t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()];
    }
  ),
};

const bar = (x, i) => ({ x, y: [10 + i, 11 + i, 9 + i, 10 + i] });
const iso = (y, m, d) => {
  const t = new Date(Date.UTC(2000, 0, 1));
  t.setUTCFullYear(y, m, d);
  return t.toISOString().slice(0, 10);
};

/**
 * What a range should cover, worked out from the days the x-axis prints for
 * the bars: from the first bar dated on or after `start` to the last dated on
 * or before `end`, or null.
 */
function oracle(s, start, end) {
  const days = s.map((b) => Utils.axisDay(b.x, false));
  const from = days.findIndex((d) => d >= start);
  let to = -1;
  days.forEach((d, i) => {
    if (d <= end) to = i;
  });
  return from === -1 || to === -1 || from > to ? null : { from, to };
}

/** Every calendar day from three before the first bar to three after the last. */
function spanDays(s) {
  const first = Utils.axisDay(s[0].x, false);
  const last = Utils.axisDay(s[s.length - 1].x, false);
  const out = [];
  const t = new Date(first + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() - 3);
  const stop = new Date(last + "T00:00:00Z");
  stop.setUTCDate(stop.getUTCDate() + 3);
  while (t <= stop) {
    out.push([t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()]);
    t.setUTCDate(t.getUTCDate() + 1);
  }
  return out;
}

/** The three ways a page names a day. */
const FORMS = {
  "an ISO date": (y, m, d) => iso(y, m, d),
  "a local-midnight Date": (y, m, d) => new Date(y, m, d),
  "a UTC-midnight epoch": (y, m, d) => Date.UTC(y, m, d),
};

describe("range endpoints that name a day are matched by calendar day", () => {
  it("in every zone from UTC-12 to UTC+14, for every stamp and resolution", () => {
    let checked = 0;
    for (const [zone, offset] of Object.entries(ZONES)) {
      setZone(zone);
      // The zone took effect (January: standard time north, summer south).
      expect(new Date(2008, 0, 15).getTimezoneOffset()).toBe(offset);
      for (const [res, dates] of Object.entries(DATES)) {
        for (const [stampName, stamp] of Object.entries(STAMPS)) {
          const s = dates.map(([y, m, d], i) => bar(stamp(y, m, d), i));
          const days = spanDays(s);
          const step =
            res === "daily" ? [0, 1, 2, 5, 9, 31] : [0, 1, 6, 13, 40, 120];
          for (let a = 0; a < days.length; a++) {
            for (const k of step) {
              const b = a + k;
              if (b >= days.length) continue;
              const [sy, sm, sd] = days[a];
              const [ey, em, ed] = days[b];
              const want = oracle(s, iso(sy, sm, sd), iso(ey, em, ed));
              for (const [formName, form] of Object.entries(FORMS)) {
                const got = Statistics.resolveRange(
                  s,
                  form(sy, sm, sd),
                  form(ey, em, ed)
                );
                if (JSON.stringify(got) !== JSON.stringify(want)) {
                  throw new Error(
                    `${zone}, ${res} bars at ${stampName}, ${formName} ` +
                      `${iso(sy, sm, sd)} to ${iso(ey, em, ed)}: got ` +
                      `${JSON.stringify(got)}, want ${JSON.stringify(want)}`
                  );
                }
                checked++;
              }
            }
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(50000);
  }, 60000);

  it("matches each bar to the day the x-axis prints for it, alone", () => {
    // The tightest case: a one-day range is exactly that day's bar.
    for (const zone of ["Etc/GMT+12", "Pacific/Kiritimati", "Asia/Kolkata"]) {
      setZone(zone);
      for (const stamp of Object.values(STAMPS)) {
        const s = DATES.daily.map(([y, m, d], i) => bar(stamp(y, m, d), i));
        s.forEach((b, i) => {
          const day = Utils.axisDay(b.x, false);
          expect(Statistics.resolveRange(s, day, day)).toEqual({
            from: i,
            to: i,
          });
        });
      }
    }
  });

  it("names a day whose midnight a clock change skips", () => {
    // Santiago went from 00:00 to 01:00 on 2020-09-06: that day's local-midnight
    // Date is 01:00, the first time the day has.
    // Bars every day at the New York close (17:00 in Santiago), so the Sep 6
    // bar sits 16h after that Date: only the day rule takes it as Sep 6's.
    setZone("America/Santiago");
    const s = Array.from({ length: 10 }, (_, i) =>
      bar(newYork(2020, 8, 1 + i, 16, 0), i)
    );
    expect(new Date(2020, 8, 6).getHours()).toBe(1);
    for (const day of [new Date(2020, 8, 6), "2020-09-06"]) {
      expect(Statistics.resolveRange(s, day, day)).toEqual({ from: 5, to: 5 });
    }
    expect(
      Statistics.resolveRange(s, new Date(2020, 8, 3), new Date(2020, 8, 6))
    ).toEqual({ from: 2, to: 5 });
  });

  it("closes the cases the instant rule got wrong", () => {
    // Daily bars at UTC midnight, dates at local midnight in UTC+14: 14h
    // apart, past the 12h snap, so the start took the next day's bar.
    setZone("Pacific/Kiritimati");
    const utc = DATES.daily.map(([y, m, d], i) => bar(Date.UTC(y, m, d), i));
    expect(
      Statistics.resolveRange(utc, new Date(2008, 0, 8), new Date(2008, 0, 10))
    ).toEqual({ from: 1, to: 3 });

    // Bars at the New York close (21:00 UTC in winter), an ISO date for the
    // same day: 21h after the date, so the end left that day's bar out.
    setZone("America/New_York");
    const close = DATES.daily.map(([y, m, d], i) =>
      bar(newYork(y, m, d, 16, 0), i)
    );
    expect(Statistics.resolveRange(close, "2008-01-08", "2008-01-10")).toEqual({
      from: 1,
      to: 3,
    });
  });

  it("covers exactly the days the axis dates in a range, on real WTI closes", () => {
    // The fixture's bars are at UTC midnight; rebuilt at local midnight too.
    for (const zone of [
      "Pacific/Honolulu",
      "Pacific/Kiritimati",
      "Asia/Kolkata",
    ]) {
      setZone(zone);
      const atUtc = wtiBoth();
      const atLocal = atUtc.map((b) => {
        const [y, m, d] = b.date.split("-").map(Number);
        return { ...b, x: new Date(y, m - 1, d).getTime() };
      });
      for (const s of [atUtc, atLocal]) {
        // The one negative close, alone, by any of the three forms.
        for (const end of [
          "2020-04-20",
          new Date(2020, 3, 20),
          Date.UTC(2020, 3, 20),
        ]) {
          const st = Statistics.rangeStats(s, end, end);
          expect(st.bars).toBe(1);
          expect(st.to.value).toBe(-36.98);
        }
        // 2008, which starts after a New Year's Day with no bar.
        const year = Statistics.rangeStats(s, "2008-01-01", "2008-12-31");
        const in2008 = s.filter((b) => b.date.startsWith("2008"));
        expect(year.bars).toBe(in2008.length);
        expect(year.from.value).toBe(99.64); // 2008-01-02
        expect(year.to.value).toBe(44.6); // 2008-12-31
      }
    }
  });
});

describe("range endpoints that keep the instant rule", () => {
  it("an endpoint with a time of day", () => {
    setZone("UTC");
    const s = DATES.daily.map(([y, m, d], i) => bar(Date.UTC(y, m, d), i));
    // 16:00 on Jan 8 is 8h from the Jan 9 bar: by instant the start is Jan 9,
    // where the day rule would take Jan 8.
    expect(
      Statistics.resolveRange(
        s,
        Date.UTC(2008, 0, 8, 16),
        Date.UTC(2008, 0, 10)
      )
    ).toEqual({ from: 2, to: 3 });
  });

  it("any endpoint on an intraday series", () => {
    setZone("America/New_York");
    // Hourly bars across 2024-03-15 UTC.
    const s = Array.from({ length: 30 }, (_, i) =>
      bar(Date.UTC(2024, 2, 14, 20) + i * H, i)
    );
    // "2024-03-15" is the instant 00:00 UTC, not the day: the end stops at
    // the bar at that instant (index 4), not the day's last bar.
    expect(Statistics.resolveRange(s, 0, "2024-03-15")).toEqual({
      from: 0,
      to: 4,
    });
  });

  it("a bar index", () => {
    setZone("Pacific/Kiritimati");
    const s = DATES.weekly.map(([y, m, d], i) => bar(Date.UTC(y, m, d), i));
    expect(Statistics.resolveRange(s, 2, 5)).toEqual({ from: 2, to: 5 });
    expect(Statistics.resolveRange(s, 2, "2008-02-25")).toEqual({
      from: 2,
      to: 7,
    });
  });

  it("a pointer position from the measure ruler, even at a midnight", () => {
    setZone("UTC");
    // Bars at the New York close: 21:00 UTC. A pointer at 00:00 UTC on
    // Jan 9 sits 3h after the Jan 8 bar, which the ruler takes; the day rule
    // would start at the Jan 9 bar.
    const s = DATES.daily.map(([y, m, d], i) =>
      bar(newYork(y, m, d, 16, 0), i)
    );
    const from = Date.UTC(2008, 0, 9);
    const to = Date.UTC(2008, 0, 11);
    expect(Statistics.rangeStats(s, from, to, { by: "x" }).from.index).toBe(2);
    const ruler = new Measurement({ series: s, analysisOptions: {} });
    const read = ruler._fromCoreRuler({
      from: { x: from, y: 0 },
      to: { x: to, y: 0 },
    });
    expect(read.stats.from.index).toBe(1);
    expect(read.stats.to.index).toBe(3);
  });
});
