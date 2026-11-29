export default ThemePresets;
/**
 * ThemePresets — a curated pack of named themes layered on the base light/dark
 * modes, plus the registry behind `ApexStock.registerTheme`.
 *
 * A preset is a small, declarative description of an *appearance*. It resolves
 * to two things the rest of the theme system already understands:
 *
 * 1. **Chart colors** (candlestick up/down, grid, axis label, plot background),
 *    merged into {@link ThemeManager#getChartConfig} — these paint the
 *    ApexCharts SVG, which is driven from JS, not CSS.
 * 2. **Chrome tokens** (accent / surface / foreground / grid), applied as inline
 *    `--apx-*` family custom properties on the chart container so ApexStock's
 *    own chrome (toolbar, dropdowns, legend, tooltip) follows through the
 *    documented token cascade (see THEMING.md) with no extra plumbing.
 *
 * Every preset declares a base `mode` (`"light"` | `"dark"`) so the existing
 * `isDarkTheme` logic (ApexCharts `theme.mode`, indicator palette, etc.) keeps
 * working unchanged; the preset only overrides the handful of colors that give
 * it character. The built-in pack is light-first (fintech/SaaS dashboards);
 * consumers add their own with `ApexStock.registerTheme(name, def)`.
 */
export type ThemePreset = {
    /**
     * - Base mode the preset builds on.
     */
    mode: "light" | "dark";
    /**
     * - Candlestick up color.
     */
    up: string;
    /**
     * - Candlestick down color.
     */
    down: string;
    /**
     * - Grid + border color.
     */
    grid: string;
    /**
     * - Axis label text color.
     */
    axis: string;
    /**
     * - Plot background.
     */
    background: string;
    /**
     * - Brand/accent color (focus rings, order line, active tool).
     */
    accent: string;
    /**
     * - The drawdown pane's color (line, fill, and
     * the "max" label's background). Optional and not backfilled: a preset
     * without it keeps the base mode's drawdown color, which is that mode's
     * built-in down color, so a preset that only re-tints the candles leaves the
     * pane as it was. An indicator-level `color` wins over it.
     */
    drawdown?: string;
    /**
     * - The price series in the line, step line and area
     * types. Unset, the series keeps ApexCharts' first series color (which
     * follows the preset's `accent`, through `--apx-accent`, on ApexCharts 8).
     * A `colors` array the page passes wins over it.
     */
    line?: string;
    /**
     * - The price chart's crosshair, horizontal and
     * vertical, and the indicator panes' vertical one. Unset, they keep their
     * built-in grays. A crosshair color the page passes wins over it.
     */
    crosshair?: string;
    /**
     * - The font of the charts and the toolbar, as
     * `chart.fontFamily` sets it; a `chart.fontFamily` the page passes wins over
     * it. Unset, the font is what it is without a preset.
     */
    fontFamily?: string;
};
declare namespace ThemePresets {
    /** @returns {boolean} true if `name` resolves to a built-in or registered preset. */
    function has(name: any): boolean;
    /**
     * A registered theme wins over a built-in of the same name, as a preset
     * registered with `ApexStock.registerTheme` always did.
     * @param {string} name
     * @returns {ThemePreset|null} a copy of the preset def, or null if unknown.
     */
    function get(name: string): ThemePreset | null;
    /** @returns {string[]} all known preset names, the built-ins first. */
    function names(): string[];
    /**
     * Register (or override) a named preset. Missing colors fall back to the
     * `paper` (light) or a dark baseline so a partial def is still valid.
     *
     * The preset goes into the registry the whole ApexCharts family shares
     * (apex-commons `registerTheme`), with its accent, plot background, axis
     * text, grid and font also stated as the family `tokens`. So a theme
     * registered once, from any product, is usable by name from every other one.
     * @param {string} name
     * @param {Partial<ThemePreset>} def
     * @returns {ThemePreset|null} the stored def, or null on invalid input.
     */
    function register(name: string, def: Partial<ThemePreset>): ThemePreset | null;
    /**
     * Normalize a preset name or partial def into a complete {@link ThemePreset}.
     * @param {string|Partial<ThemePreset>} nameOrDef
     * @returns {ThemePreset|null} null if a name was given but is unknown.
     */
    function resolve(nameOrDef: string | Partial<ThemePreset>): ThemePreset | null;
}
