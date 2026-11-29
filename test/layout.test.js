import { describe, it, expect } from "vitest";
import LayoutManager from "../src/core/LayoutManager.js";

describe("LayoutManager.computeHeights", () => {
  it("gives the main chart full available height when there are no indicators", () => {
    const { newMainHeight, indicatorContainerHeight, indicatorHeight } =
      LayoutManager.computeHeights({
        totalHeight: 400,
        xAxisHeight: 30,
        indicatorCount: 0,
      });
    // available = 370; main = floor(0.6*370)=222; indicator area = floor(0.4*370)=148
    expect(newMainHeight).toBe(222);
    expect(indicatorContainerHeight).toBe(148);
    expect(indicatorHeight).toBe(0);
  });

  it("splits the indicator area evenly across indicators", () => {
    const { indicatorContainerHeight, indicatorHeight } =
      LayoutManager.computeHeights({
        totalHeight: 400,
        xAxisHeight: 30,
        indicatorCount: 2,
      });
    expect(indicatorContainerHeight).toBe(148);
    // The pane area is 148 - 18 + 36 = 166 (see paneArea); floor(166 / 2).
    expect(indicatorHeight).toBe(83);
  });

  it("floors fractional indicator heights", () => {
    const { indicatorHeight } = LayoutManager.computeHeights({
      totalHeight: 400,
      xAxisHeight: 30,
      indicatorCount: 3,
    });
    expect(indicatorHeight).toBe(67); // floor((148 - 18 + 72) / 3)
  });
});

describe("LayoutManager.paneArea", () => {
  const O = LayoutManager.INDICATOR_CHART_TOP_OFFSET;

  /**
   * Where the panes are DRAWN inside the container, from the styles
   * ApexStock gives each pane div: `top: O` (relative), `margin-top: -2O`
   * (the first one collapses through the container, so it starts at the
   * container's top) and its height.
   */
  function drawn(heights) {
    let flow = 0;
    return heights.map((h, i) => {
      if (i > 0) flow -= 2 * O;
      const top = flow + O;
      flow += h;
      return { top, bottom: top + h };
    });
  }

  it("lets the drawn panes end exactly at the container's bottom", () => {
    for (const n of [1, 2, 3, 4]) {
      const r = LayoutManager.computeHeights({
        totalHeight: 600,
        xAxisHeight: 30,
        indicatorCount: n,
      });
      const panes = drawn(r.indicatorHeights);
      // Not under the x-axis strip (one pane used to end O below it), and no
      // empty band above it (each further pane used to end O higher).
      expect(panes.at(-1).bottom).toBe(r.indicatorContainerHeight);
      // Each pane after the first still meets the one before it.
      for (let i = 1; i < n; i++) {
        expect(panes[i].top).toBe(panes[i - 1].bottom - 2 * O);
      }
    }
  });

  it("is 0 with no panes", () => {
    expect(LayoutManager.paneArea(148, 0)).toBe(0);
  });
});

describe("LayoutManager weighted panes", () => {
  const heights = (indicatorCount, weights) =>
    LayoutManager.computeHeights({
      totalHeight: 400,
      xAxisHeight: 30,
      indicatorCount,
      weights,
    }).indicatorHeights;

  it("divides the indicator area in proportion to the weights", () => {
    // Two panes share 166, weights 1 + 3 -> 41 and the rest.
    expect(heights(2, [1, 3])).toEqual([41, 125]);
    // Three share 202.
    expect(heights(3, [1, 1, 2])).toEqual([50, 50, 102]);
  });

  it("always adds up to the pane area exactly", () => {
    // The remainder goes to the last pane, so no gap opens at the bottom.
    for (const w of [[1, 1, 1], [1, 1.4], [2, 3, 5, 7], [1]]) {
      const hs = heights(w.length, w);
      expect(hs.reduce((a, b) => a + b, 0)).toBe(
        LayoutManager.paneArea(148, w.length)
      );
    }
  });

  it("falls back to an even split for missing or unusable weights", () => {
    // floor(202/3) twice, then the remainder.
    expect(heights(3, undefined)).toEqual([67, 67, 68]);
    expect(heights(3, [1, 1])).toEqual([67, 67, 68]); // wrong length
    expect(heights(3, [1, 0, 2])).toEqual([67, 67, 68]); // a zero weight
    expect(heights(3, [1, NaN, 2])).toEqual([67, 67, 68]);
    expect(heights(3, [1, -2, 2])).toEqual([67, 67, 68]);
  });

  it("gives a single pane the whole area, weighted or not", () => {
    expect(heights(1, [5])).toEqual([130]);
    expect(heights(1)).toEqual([130]);
  });

  it("returns no heights when there are no panes", () => {
    expect(heights(0, [])).toEqual([]);
    expect(LayoutManager.distribute(100, 0)).toEqual([]);
  });

  it("keeps indicatorHeight as the even split, for the pre-render sizing", () => {
    const r = LayoutManager.computeHeights({
      totalHeight: 400,
      xAxisHeight: 30,
      indicatorCount: 2,
      weights: [1, 3],
    });
    expect(r.indicatorHeight).toBe(83); // unchanged by the weights
    expect(r.indicatorHeights).toEqual([41, 125]);
  });
});
