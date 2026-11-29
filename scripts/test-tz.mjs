#!/usr/bin/env node
/**
 * Run the unit suite once per time zone.
 *
 * Range statistics match a date by calendar day and event marker cards print
 * a day, both on the clock the x-axis uses, so a test can pass in the zone it
 * was written in and fail in another. CI runs `yarn test` in UTC and a
 * developer's machine runs it in theirs; this covers the zones in between,
 * from UTC-12 to UTC+14, half- and quarter-hour offsets, and both sides of a
 * clock change.
 *
 *   node scripts/test-tz.mjs            every zone below
 *   node scripts/test-tz.mjs Asia/Tokyo  just the zones named
 *
 * Exits non-zero when any zone fails, after running them all.
 */
import { spawnSync } from "node:child_process";

const ZONES = [
  "UTC",
  "Etc/GMT+12", // UTC-12
  "America/Los_Angeles", // UTC-8, DST
  "America/New_York", // UTC-5, DST
  "Europe/London", // UTC+0, DST (UTC+1 all of 1970)
  "Asia/Kolkata", // UTC+5:30
  "Asia/Kathmandu", // UTC+5:45
  "Australia/Lord_Howe", // UTC+10:30, half-hour DST
  "Pacific/Fiji", // UTC+12
  "Pacific/Kiritimati", // UTC+14 (UTC-10:40 in 1970)
];

const zones = process.argv.length > 2 ? process.argv.slice(2) : ZONES;
const failed = [];
for (const tz of zones) {
  process.stdout.write(`TZ=${tz} `);
  const run = spawnSync("npx", ["vitest", "run", "--reporter=dot"], {
    env: { ...process.env, TZ: tz, NO_COLOR: "1", FORCE_COLOR: "0" },
    encoding: "utf8",
    shell: process.platform === "win32",
  });
  const out = `${run.stdout}${run.stderr}`;
  const summary = /Tests\s+([^\n]+)/.exec(out);
  console.log(summary ? summary[1].trim() : `exit ${run.status}`);
  if (run.status !== 0) {
    failed.push(tz);
    console.log(out);
  }
}
if (failed.length) {
  console.error(`Failed in ${failed.length} zone(s): ${failed.join(", ")}`);
  process.exit(1);
}
