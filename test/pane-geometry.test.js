// @vitest-environment jsdom
//
// Where the indicator panes are drawn does not depend on how the page lays
// out the chart element. The panes overlap the main chart (and each other) by
// a fixed offset, and the first pane's pull used to be its own negative
// margin, which reached the container only by collapsing through it. Margins
// collapse in a plain block host, never in a flex or grid one: there the pull
// stayed inside, so the widget grew by twice the offset and a blank band
// opened above the x-axis. The pull now sits on the container itself, and the
// container keeps its children's margins inside it.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import ApexStock from "../src/ApexStock.js";
import LayoutManager from "../src/core/LayoutManager.js";

function ohlcData(n = 60) {
  return Array.from({ length: n }, (_, i) => ({
    x: Date.UTC(2020, 0, i + 1),
    y: [10 + i, 12 + i, 9 + i, 11 + i],
  }));
}

function installApexChartsMock() {
  global.ApexCharts = vi.fn(function (el, opts) {
    return {
      el,
      options: opts,
      w: {
        globals: { chartID: "chart", dataPoints: 60, minX: 0, maxX: 59 },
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
      updateOptions: vi.fn(() => Promise.resolve()),
      removeAnnotation: vi.fn(),
      addYaxisAnnotation: vi.fn(),
      addXaxisAnnotation: vi.fn(),
      addPointAnnotation: vi.fn(),
      zoomX: vi.fn(),
    };
  });
}

function makeInstance() {
  const parent = document.createElement("div");
  const container = document.createElement("div");
  parent.appendChild(container);
  document.body.appendChild(parent);
  const inst = new ApexStock(container, {
    chart: { height: 460 },
    series: [{ name: "Price", data: ohlcData() }],
  });
  inst.render();
  return inst;
}

const OFFSET = LayoutManager.INDICATOR_CHART_TOP_OFFSET;

beforeEach(() => installApexChartsMock());
afterEach(() => {
  document.body.innerHTML = "";
  delete global.ApexCharts;
});

describe("the indicator panes' geometry", () => {
  it("pulls the container up onto the main chart, with no pull on the first pane", () => {
    const inst = makeInstance();
    inst.updateIndicator("rsi");
    inst.updateIndicator("drawdown");
    inst.updateIndicator("macd");
    const box = inst.indicatorContainer;
    // Its own formatting context: no child margin collapses through it.
    expect(box.style.display).toBe("flow-root");
    expect(box.style.marginTop).toBe(`${-2 * OFFSET}px`);
    const panes = Array.from(box.children);
    expect(panes.map((p) => p.style.marginTop)).toEqual([
      "0px",
      `${-2 * OFFSET}px`,
      `${-2 * OFFSET}px`,
    ]);
    // Each pane is still drawn its offset below its slot.
    panes.forEach((p) => expect(p.style.top).toBe(`${OFFSET}px`));
  });

  it("takes the pull off the container when the last pane goes", () => {
    const inst = makeInstance();
    inst.updateIndicator("rsi");
    inst.removeIndicator("rsi");
    expect(inst.indicatorContainer.children).toHaveLength(0);
    expect(inst.indicatorContainer.style.marginTop).toBe("0px");
    expect(inst.indicatorContainer.style.height).toBe("0px");
  });
});
