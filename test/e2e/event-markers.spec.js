import { test, expect } from "@playwright/test";

// Event markers in a real browser: time-anchored badges render over the plot,
// reproject on zoom (and hide when their x scrolls off the visible grid), and
// show a hover card with the marker's label.
const FIXTURE = "/test/e2e/fixtures/event-markers.html";

const BASE = Date.UTC(2024, 0, 1);
const DAY = 86400000;
const at = (i) => BASE + i * DAY;

async function gotoFixture(page) {
  const errors = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(FIXTURE);
  await page.waitForFunction(() => window.__ready === true, null, {
    timeout: 20000,
  });
  await expect(page.locator("#chart .apexcharts-svg").first()).toBeVisible();
  return errors;
}

test.describe("event markers", () => {
  test("render as badges over the plot and reproject / hide on zoom", async ({
    page,
  }) => {
    const errors = await gotoFixture(page);

    const badges = page.locator("#chart .apexstock-event-marker");
    await expect(badges).toHaveCount(2);

    const midId = await page.evaluate(() => window.__midId);
    const mid = page.locator(`#chart [data-marker-id="${midId}"]`);
    await expect(mid).toBeVisible();

    const before = await mid.evaluate((el) => parseFloat(el.style.left));

    // Zoom to a window that contains the mid marker (day 40) but excludes the
    // end marker (day 100).
    await page.evaluate((r) => window.__chart.setVisibleRange(r.min, r.max), {
      min: at(10),
      max: at(60),
    });
    await page.waitForTimeout(300);

    // Mid marker stays visible but moves right (narrower window spreads it out).
    await expect(mid).toBeVisible();
    const after = await mid.evaluate((el) => parseFloat(el.style.left));
    expect(after).toBeGreaterThan(before);

    // The end marker is now off the visible grid and hidden.
    const hiddenCount = await badges.evaluateAll(
      (els) => els.filter((el) => el.style.display === "none").length
    );
    expect(hiddenCount).toBe(1);

    // Reset the range: both markers are on-grid and visible again.
    await page.evaluate((r) => window.__chart.setVisibleRange(r.min, r.max), {
      min: at(0),
      max: at(119),
    });
    await page.waitForTimeout(300);
    const shownCount = await badges.evaluateAll(
      (els) => els.filter((el) => el.style.display !== "none").length
    );
    expect(shownCount).toBe(2);

    expect(errors).toEqual([]);
  });

  test("hovering a marker shows a card with its label", async ({ page }) => {
    await gotoFixture(page);

    const midId = await page.evaluate(() => window.__midId);
    const mid = page.locator(`#chart [data-marker-id="${midId}"]`);
    await mid.hover();

    const card = page.locator("#chart .apexstock-event-marker-card");
    await expect(card).toBeVisible();
    await expect(card.locator(".apexstock-event-marker-card-title")).toHaveText(
      "Q2 earnings"
    );

    // Moving away hides the card.
    const box = await page
      .locator("#chart .apexcharts-svg")
      .first()
      .boundingBox();
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
    await page.waitForTimeout(50);
    await expect(card).toBeHidden();
  });
});

test.describe("event marker card theming", () => {
  // The card's look lives in the stylesheet tokens, so only a real browser
  // resolves it. Light is the fixture's mode.
  const cardStyle = (page) =>
    page.locator("#chart .apexstock-event-marker-card").evaluate((el) => {
      const cs = getComputedStyle(el);
      const title = el.querySelector(".apexstock-event-marker-card-title");
      return {
        bg: cs.backgroundColor,
        color: cs.color,
        shadow: cs.boxShadow,
        font: getComputedStyle(title).fontFamily,
        width: el.getBoundingClientRect().width,
        height: el.getBoundingClientRect().height,
      };
    });

  // Opened by keyboard focus, which shows the same card as a hover and does
  // not depend on what sits on top of the badge after a theme re-render.
  async function showMidCard(page) {
    const midId = await page.evaluate(() => window.__midId);
    await page.evaluate(
      () => document.activeElement && document.activeElement.blur()
    );
    await page.locator(`#chart [data-marker-id="${midId}"]`).focus();
    await expect(
      page.locator("#chart .apexstock-event-marker-card")
    ).toBeVisible();
  }

  test("is light on a light chart and the dark slate on a dark one", async ({
    page,
  }) => {
    await gotoFixture(page);
    await showMidCard(page);
    const light = await cardStyle(page);
    expect(light.bg).toBe("rgb(255, 255, 255)");
    expect(light.color).toBe("rgb(31, 41, 55)");

    await page.evaluate(() => window.__chart.updateTheme("dark"));
    await page.waitForTimeout(100);
    await showMidCard(page);
    const dark = await cardStyle(page);
    // The look the card had before it was themed.
    expect(dark.bg).toBe("rgba(30, 41, 59, 0.96)");
    expect(dark.color).toBe("rgb(255, 255, 255)");
    expect(dark.shadow).toContain("rgba(0, 0, 0, 0.25) 0px 2px 8px 0px");
  });

  test("follows a dark preset, the family font and a page override", async ({
    page,
  }) => {
    await gotoFixture(page);
    await page.evaluate(() => {
      window.ApexStock.registerTheme("e2e-crude", {
        mode: "dark",
        background: "#0b0d10",
        axis: "#d6d3cb",
        grid: "#2a2d31",
      });
      window.__chart.setThemePreset("e2e-crude");
      document.documentElement.style.setProperty(
        "--apx-font-family",
        "Georgia, serif"
      );
    });
    await page.waitForTimeout(100);
    await showMidCard(page);
    const preset = await cardStyle(page);
    expect(preset.bg).toBe("rgb(11, 13, 16)");
    expect(preset.color).toBe("rgb(214, 211, 203)");
    expect(preset.font).toContain("Georgia");

    // The documented override recipe beats the preset.
    await page.addStyleTag({
      content:
        '.apexstock-theme-dark [class^="apexstock-"] { --apexstock-dark-marker-bg: #123456; }',
    });
    await showMidCard(page);
    expect((await cardStyle(page)).bg).toBe("rgb(18, 52, 86)");
  });

  test("wraps a long label and description inside the max width", async ({
    page,
  }) => {
    await gotoFixture(page);
    const midId = await page.evaluate(() => window.__midId);
    await page.evaluate((id) => {
      window.__chart.updateEventMarker(id, {
        label:
          "A very long event title that would have run straight out of the card",
        description:
          "Storage at the delivery hub filled, so holders of the expiring contract paid to hand it over.",
      });
    }, midId);
    await showMidCard(page);
    const s = await cardStyle(page);
    expect(s.width).toBeLessThanOrEqual(220.5);
    expect(s.height).toBeGreaterThan(60);
    const desc = page.locator("#chart .apexstock-event-marker-card-desc");
    await expect(desc).toHaveText(/^Storage at the delivery hub/);
  });
});

test.describe("event marker keyboard access", () => {
  test("one tab stop, arrows in date order, Enter clicks, Escape hides", async ({
    page,
  }) => {
    await gotoFixture(page);
    const stops = page.locator('#chart .apexstock-event-marker[tabindex="0"]');
    await expect(stops).toHaveCount(1);
    await expect(stops).toHaveAttribute("role", "button");
    await expect(stops).toHaveAttribute(
      "aria-label",
      /^Q2 earnings, 2024-02-10$/
    );

    await page.evaluate(() => {
      window.__clicks = [];
      window.__chart.on("eventMarkerClick", (e) => window.__clicks.push(e.id));
    });
    await stops.focus();
    const card = page.locator("#chart .apexstock-event-marker-card");
    await expect(card).toBeVisible();

    await page.keyboard.press("ArrowRight");
    const focusedLabel = () =>
      page.evaluate(() => document.activeElement.getAttribute("aria-label"));
    expect(await focusedLabel()).toBe("Dividend, 2024-04-10");
    await expect(
      page.locator('#chart .apexstock-event-marker[tabindex="0"]')
    ).toHaveCount(1);

    await page.keyboard.press("Enter");
    expect(await page.evaluate(() => window.__clicks.length)).toBe(1);

    await page.keyboard.press("Escape");
    await expect(card).toBeHidden();

    await page.keyboard.press("Home");
    expect(await focusedLabel()).toMatch(/^Q2 earnings/);

    // Tab leaves the markers: they are one stop, not one per marker.
    await page.keyboard.press("Tab");
    const inMarkers = await page.evaluate(
      () => !!document.activeElement.closest(".apexstock-event-markers")
    );
    expect(inMarkers).toBe(false);
  });
});

test.describe("event marker clustering", () => {
  test("merges close markers at full range and splits them when zoomed", async ({
    page,
  }) => {
    await gotoFixture(page);
    await page.evaluate(() => {
      const DAY = 86400000;
      const BASE = Date.UTC(2024, 0, 1);
      window.__chart.setEventMarkerOptions({ cluster: true });
      window.__chart.addEventMarker({
        x: BASE + 60 * DAY,
        type: "news",
        label: "One",
      });
      window.__chart.addEventMarker({
        x: BASE + 61 * DAY,
        type: "news",
        label: "Two",
      });
    });
    const cluster = page.locator("#chart .apexstock-event-marker-cluster");
    await expect(cluster).toHaveCount(1);
    await expect(cluster).toHaveText("2");

    await page.evaluate((r) => window.__chart.setVisibleRange(r.min, r.max), {
      min: at(55),
      max: at(66),
    });
    await page.waitForTimeout(300);
    await expect(cluster).toHaveCount(0);
  });
});

test.describe("badge text on a color scoped to the chart", () => {
  test("a var() defined on the chart's own element gets text that reads at 4.5:1", async ({
    page,
  }) => {
    await gotoFixture(page);
    const seen = await page.evaluate(() => {
      const DAY = 86400000;
      const BASE = Date.UTC(2024, 0, 1);
      // Defined on the chart's element only: the body cannot resolve it.
      document
        .querySelector("#chart")
        .style.setProperty("--scoped-yellow", "#fde047");
      const id = window.__chart.addEventMarker({
        x: BASE + 70 * DAY,
        type: "custom",
        color: "var(--scoped-yellow)",
      });
      window.__chart.setEventMarkerOptions({
        cluster: { color: "var(--scoped-yellow)" },
      });
      window.__chart.addEventMarker({ x: BASE + 20 * DAY, type: "news" });
      window.__chart.addEventMarker({ x: BASE + 21 * DAY, type: "split" });
      const rgb = (css) =>
        css
          .match(/\d+(\.\d+)?/g)
          .slice(0, 3)
          .map(Number);
      const lum = (c) => {
        const [r, g, b] = c.map((v) => {
          const x = v / 255;
          return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const ratio = (a, b) => {
        const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
        return (hi + 0.05) / (lo + 0.05);
      };
      const read = (el) => {
        const cs = getComputedStyle(
          el.querySelector(".apexstock-event-marker-badge")
        );
        return {
          background: cs.backgroundColor,
          ratio: ratio(rgb(cs.backgroundColor), rgb(cs.color)),
        };
      };
      return {
        marker: read(document.querySelector(`[data-marker-id="${id}"]`)),
        cluster: read(
          document.querySelector("#chart .apexstock-event-marker-cluster")
        ),
      };
    });
    for (const badge of [seen.marker, seen.cluster]) {
      // The page's color is painted as given; the text adapts to it.
      expect(badge.background).toBe("rgb(253, 224, 71)");
      expect(badge.ratio).toBeGreaterThanOrEqual(4.5);
    }
  });
});

test.describe("event markers and the chart around them", () => {
  test("a bottom marker under the zoom control can be hovered and clicked", async ({
    page,
  }) => {
    // The zoom +/- control sat over the badge row at the middle of the axis:
    // a click on the marker there zoomed the chart out instead.
    await gotoFixture(page);
    const id = await page.evaluate(() => {
      const DAY = 86400000;
      const BASE = Date.UTC(2024, 0, 1);
      window.__clicks = [];
      window.__chart.on("eventMarkerClick", (e) => window.__clicks.push(e.id));
      return window.__chart.addEventMarker({
        x: BASE + 60 * DAY,
        type: "news",
        label: "Centre",
      });
    });
    const badge = page.locator(`#chart [data-marker-id="${id}"]`);
    await expect(badge).toBeVisible();
    const hit = await badge.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(
        r.left + r.width / 2,
        r.top + r.height / 2
      );
      return !!top && el.contains(top);
    });
    expect(hit).toBe(true);
    const before = await page.evaluate(() => window.__chart.getVisibleRange());
    await badge.click();
    expect(await page.evaluate(() => window.__clicks)).toEqual([id]);
    expect(await page.evaluate(() => window.__chart.getVisibleRange())).toEqual(
      before
    );
    // The control is still there, clear of the badge row.
    const controls = page.locator("#chart .apexstock-zoom-controls");
    const [c, b] = await Promise.all([
      controls.boundingBox(),
      badge.boundingBox(),
    ]);
    expect(c.y + c.height).toBeLessThanOrEqual(b.y);
  });

  test("a right-to-left cluster card keeps a Latin label apart from its date", async ({
    page,
  }) => {
    await gotoFixture(page);
    await page.evaluate(() => {
      const DAY = 86400000;
      const BASE = Date.UTC(2024, 0, 1);
      document.querySelector("#chart").setAttribute("dir", "rtl");
      window.__chart.setEventMarkerOptions({ cluster: true });
      window.__chart.addEventMarker({ x: BASE + 30 * DAY, label: "Price war" });
      window.__chart.addEventMarker({ x: BASE + 31 * DAY, label: "Expiry" });
    });
    await page.locator("#chart .apexstock-event-marker-cluster").hover();
    const gap = await page.evaluate(() => {
      const li = document.querySelector(".apexstock-event-marker-card-list li");
      const label = li
        .querySelector(".apexstock-event-marker-card-item-label")
        .getBoundingClientRect();
      const date = li
        .querySelector(".apexstock-event-marker-card-item-date")
        .getBoundingClientRect();
      // Right to left: the date reads after the label, on its left.
      return label.left - date.right;
    });
    expect(gap).toBeGreaterThanOrEqual(5);
  });

  test("a theme or preset change keeps the zoomed window", async ({ page }) => {
    await gotoFixture(page);
    const target = { min: at(20), max: at(70) };
    await page.evaluate(
      (r) => window.__chart.setVisibleRange(r.min, r.max),
      target
    );
    await page.waitForTimeout(300);
    for (const step of [
      () => window.__chart.updateTheme("dark"),
      () => window.__chart.setThemePreset("graphite"),
      () => window.__chart.setState({ theme: { mode: "light", preset: null } }),
    ]) {
      await page.evaluate(step);
      await page.waitForTimeout(400);
      const r = await page.evaluate(() => {
        const g = window.__chart.chart.w.globals;
        return {
          visible: window.__chart.getVisibleRange(),
          drawn: { min: g.minX, max: g.maxX },
        };
      });
      expect(r.visible).toEqual(target);
      expect(r.drawn).toEqual(target);
    }
  });
});
