/**
 * LayoutManager — pure layout math for the main chart and indicator panes.
 *
 * Extracted from the ApexStock god-object so the height calculations can be
 * reasoned about and unit-tested without a DOM. No DOM or chart access here.
 */
export default class LayoutManager {
  /** Fraction of the available height (excluding the x-axis) given to the main chart. */
  static MAIN_CHART_RATIO = 0.6;
  /** Fraction of the available height (excluding the x-axis) given to the indicator area. */
  static INDICATOR_AREA_RATIO = 0.4;
  /**
   * Vertical offset (px) applied to each indicator pane for visual spacing:
   * every pane is drawn this far below its slot and pulled up twice this far
   * onto whatever sits above it (see {@link LayoutManager.paneArea}).
   */
  static INDICATOR_CHART_TOP_OFFSET = 18;

  /**
   * The height the panes share, so that drawn with their offsets they fill the
   * indicator container exactly: the last pane ends where the x-axis strip
   * begins, with no gap above it and nothing hidden under it.
   *
   * Each pane is drawn {@link INDICATOR_CHART_TOP_OFFSET} below its slot, and
   * every pane after the first overlaps the one before by twice that (their
   * plot areas meet). Panes that added up to the container height therefore
   * ended one offset below it with one pane (under the x-axis strip, which hid
   * the lowest axis label) and one offset above it per further pane (an empty
   * band over the x-axis). The area counts both.
   *
   * @param {number} containerHeight - The indicator container's height.
   * @param {number} count - Number of panes.
   * @returns {number} 0 when there are no panes.
   */
  static paneArea(containerHeight, count) {
    if (!(count > 0)) return 0;
    const offset = LayoutManager.INDICATOR_CHART_TOP_OFFSET;
    return containerHeight - offset + 2 * offset * (count - 1);
  }

  /**
   * Compute chart heights for the current layout.
   *
   * Panes share the indicator area evenly unless `weights` is given, in which
   * case they divide it in proportion (a pane with weight 2 gets twice the room
   * of one with weight 1). The rounding remainder goes to the last pane, so the
   * pane heights always add up to {@link LayoutManager.paneArea} exactly and,
   * drawn with their offsets, fill the container with no gap at the bottom.
   *
   * @param {Object} params
   * @param {number} params.totalHeight - Total height available to the widget.
   * @param {number} params.xAxisHeight - Height reserved for the shared x-axis.
   * @param {number} params.indicatorCount - Number of indicator panes.
   * @param {number[]} [params.weights] - Relative height per pane, in pane
   *   order. Ignored unless it has one usable positive number per pane.
   * @returns {{ newMainHeight: number, indicatorContainerHeight: number, indicatorHeight: number, indicatorHeights: number[] }}
   *   `indicatorHeight` is the even split (what a single unweighted pane gets);
   *   `indicatorHeights` is the per-pane height, weighted when weights apply.
   */
  static computeHeights({ totalHeight, xAxisHeight, indicatorCount, weights }) {
    const totalHeightWithoutXAxis = totalHeight - xAxisHeight;

    const newMainHeight = Math.floor(
      LayoutManager.MAIN_CHART_RATIO * totalHeightWithoutXAxis
    );

    const indicatorContainerHeight = Math.floor(
      LayoutManager.INDICATOR_AREA_RATIO * totalHeightWithoutXAxis
    );

    const area = LayoutManager.paneArea(
      indicatorContainerHeight,
      indicatorCount
    );
    const indicatorHeight =
      indicatorCount > 0 ? Math.floor(area / indicatorCount) : 0;

    return {
      newMainHeight,
      indicatorContainerHeight,
      indicatorHeight,
      indicatorHeights: LayoutManager.distribute(area, indicatorCount, weights),
    };
  }

  /**
   * Split `total` px across `count` panes, in proportion to `weights` when they
   * are usable and evenly otherwise. The last pane absorbs the remainder.
   * @param {number} total
   * @param {number} count
   * @param {number[]} [weights]
   * @returns {number[]}
   */
  static distribute(total, count, weights) {
    if (!(count > 0)) return [];
    const usable =
      Array.isArray(weights) &&
      weights.length === count &&
      weights.every((w) => Number.isFinite(w) && w > 0);
    const w = usable ? weights : new Array(count).fill(1);
    const sum = w.reduce((a, b) => a + b, 0);

    const out = [];
    let used = 0;
    for (let i = 0; i < count - 1; i++) {
      const h = Math.floor((total * w[i]) / sum);
      out.push(h);
      used += h;
    }
    out.push(total - used);
    return out;
  }
}
