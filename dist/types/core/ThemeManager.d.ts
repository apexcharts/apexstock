export default class ThemeManager {
    /**
     * The chart-type switch's own candle pair in a plain mode (a 2025 design
     * choice: a different green and red after a switch). A preset, a design
     * system's success and error colors and colors passed to update() still win
     * over it.
     */
    static SWITCH_UP_DOWN: Readonly<{
        up: "#34D399";
        down: "#F87171";
    }>;
    /**
     * The measure box's own tint in a plain mode. A preset, a design system's
     * success and error colors and colors passed to update() still win over it;
     * colors passed with the drawing win over everything.
     */
    static MEASURE_UP_DOWN: Readonly<{
        up: "#26a69a";
        down: "#ef5350";
    }>;
    /**
     * The price chart's horizontal (y) crosshair in each plain mode, which a
     * preset keeps too. The design system's guide gray and a color the page
     * passed win over it ({@link crosshairColor}).
     */
    static CROSSHAIR: Readonly<{
        light: "#90A4AE";
        dark: "#6c757d";
    }>;
    /**
     * ApexCharts' own vertical (x) crosshair gray, which a preset's `crosshair`
     * is put back to when the preset that set it goes (ApexCharts keeps a value
     * it was sent).
     * @private
     */
    private static X_CROSSHAIR;
    /**
     * ApexCharts' own chart font, which a preset's `fontFamily` is put back to
     * when the preset that set it goes.
     * @private
     */
    private static CHART_FONT;
    /**
     * The `--apx-*` tokens as the page set them at `el`. A preset writes its own
     * on the container ({@link applyThemeStyles}); they are left out, so a
     * reading taken while a preset is still on (or before its values are
     * cleared) never stands in for the page's once the preset is off.
     * @param {HTMLElement} el - The chart container.
     * @returns {import("apex-commons").ApxTokens}
     */
    static pageTokens(el: HTMLElement): import("apex-commons").ApxTokens;
    /**
     * Whether the charts ApexStock draws read the design system themselves:
     * ApexCharts' own add-on (`apexcharts/features/ignite-ui`, which the
     * `apexstock/ignite-ui` bundler entry imports) registered it, in the feature
     * registry every ApexCharts copy on the page shares. Without it a chart
     * cannot follow the design system, so ApexStock keeps sending its built-in
     * grid and axis-text colors and the plot looks as it does without one.
     * @returns {boolean}
     */
    static chartsReadDesignSystem(): boolean;
    /**
     * Built-in candle up/down colors for a plain mode.
     * @param {boolean} dark
     * @returns {{up: string, down: string}}
     */
    static modeUpDown(dark: boolean): {
        up: string;
        down: string;
    };
    /**
     * Creates a new ThemeManager
     * @param {Object} ctx - The ApexStock context
     * @param {string} initialTheme - The initial theme ('light' or 'dark')
     */
    constructor(ctx: any, initialTheme?: string);
    ctx: any;
    /** Active preset def ({@link ThemePresets}), or null for a plain mode. */
    preset: import("./ThemePresets").ThemePreset;
    presetName: string;
    /**
     * Candle up/down the page passed to update(), or null. It wins over the
     * preset and mode colors until the candles go back to theme colors.
     * @type {{up: string, down: string}|null}
     */
    explicitUpDown: {
        up: string;
        down: string;
    } | null;
    /**
     * Who chose the mode: the page (`theme.mode`, updateTheme), a preset, the
     * design system's variant, or nobody (the light default). Only the last
     * two follow the variant when it changes.
     * @type {"page"|"preset"|"variant"|"default"}
     */
    modeSource: "page" | "preset" | "variant" | "default";
    /**
     * The design system read at the chart container (an add-on such as
     * `apexstock/ignite-ui` registers it), or null. See {@link readDesignSystem}.
     * @type {import("apex-commons").DesignSystemLayer|null}
     */
    designSystem: import("apex-commons").DesignSystemLayer | null;
    /** The `--apx-*` tokens read with the design system (and only then). */
    cssTokens: {};
    /**
     * The page's `theme.tokens` and `theme.designSystem` switches, and
     * whether a color-blind or monochrome mode blocks the design system's
     * colors (its mode and font still apply), as it does in ApexCharts.
     */
    switches: {
        tokens: boolean;
        designSystem: boolean;
        colorBlind: boolean;
        monochrome: boolean;
    };
    /**
     * Grid, axis-text, y and x crosshair and plot background colors, and
     * whether a `colors` array was passed, as the page passed them at
     * construction or to update(); they pass to the charts over the theme's.
     * @type {{grid?: string, axis?: string|string[], crosshair?: string, xCrosshair?: string, background?: string, series?: boolean}}
     */
    pageChartColors: {
        grid?: string;
        axis?: string | string[];
        crosshair?: string;
        xCrosshair?: string;
        background?: string;
        series?: boolean;
    };
    /** Whether a grid color was ever sent to the main chart. */
    gridSent: boolean;
    /**
     * Whether a preset's x crosshair color, font or line color was sent to
     * the main chart, so it is taken back when the preset goes.
     * @private
     */
    private xCrosshairSent;
    /** @private */
    private fontSent;
    /** @private */
    private lineSent;
    /**
     * Read the page's design system at the chart container, through the
     * apex-commons lookup. Only an add-on (`apexstock/ignite-ui`) registers one:
     * without it this is null before any style is read, so a page that did not
     * load it pays nothing and looks exactly as before. Off for this chart with
     * `theme.designSystem: false` or `theme.tokens: false`; its colors are off
     * with `theme.accessibility.colorBlindMode` or `theme.monochrome.enabled`.
     * @param {Element|null|undefined} el - The chart container.
     * @param {object} [themeOpt] - A `theme` option the page passed; its
     *   switches are kept for later reads.
     * @returns {import("apex-commons").DesignSystemLayer|null}
     */
    readDesignSystem(el: Element | null | undefined, themeOpt?: object): import("apex-commons").DesignSystemLayer | null;
    /**
     * The mode an unset mode takes from the design system's variant (plan 36
     * D6): dark for a dark variant, else light. A light variant writes nothing,
     * since light is the default anyway.
     * @returns {"light"|"dark"|null} null when the page or a preset chose the mode.
     */
    variantMode(): "light" | "dark" | null;
    /**
     * Set the mode from the design system's variant, when nothing else chose it.
     * @returns {boolean} whether the mode changed.
     */
    applyVariantMode(): boolean;
    /**
     * One design-system role for this chart's mode, or undefined. A chrome role
     * (text, hairlines, overlays) applies only while the mode is the sheet's
     * variant, so a dark sheet's light text never lands on a light chart; the
     * brand and semantic roles always apply. A preset is a whole look and ranks
     * above the design system (plan 36 D5), and a color-blind or monochrome
     * mode bypasses it, so with either no role applies; the design system's
     * font and mode still do.
     * @param {import("apex-commons").DesignSystemColorRole} role
     * @returns {string|undefined}
     */
    dsColor(role: import("apex-commons").DesignSystemColorRole): string | undefined;
    /**
     * One role where the design system fills it ({@link dsColor}), outranked by
     * the page's `--apx-*` token for it (plan 36 D5), else undefined. The one
     * resolution for the surfaces styled from JS ({@link chromeColor}), the
     * stylesheet's chains ({@link applyDesignSystemProps}) and a grid color
     * sent to the chart, so they agree in either mode. Without a design-system
     * value nothing applies and each keeps its built-in color, as before.
     * @param {import("apex-commons").DesignSystemColorRole} role
     * @returns {string|undefined}
     */
    roleColor(role: import("apex-commons").DesignSystemColorRole): string | undefined;
    /**
     * A chrome color for a surface ApexStock styles from JS (the toolbar, the
     * legend, the analysis panel): {@link roleColor}, else `fallback`.
     * @param {import("apex-commons").DesignSystemColorRole} role
     * @param {string} fallback
     * @returns {string}
     */
    chromeColor(role: import("apex-commons").DesignSystemColorRole, fallback: string): string;
    /**
     * The font for a surface ApexStock styles from JS, as {@link chromeColor}:
     * the design system's family, outranked by `--apx-font-family`. A page that
     * chose `chart.fontFamily` keeps `fallback` there, as without one.
     * @param {string} fallback
     * @returns {string}
     */
    chromeFont(fallback: string): string;
    /**
     * The grid or axis-text color ApexStock sends its charts, or undefined to
     * send none. A preset's first. Where the design system fills the role and
     * the charts read it ({@link chartsReadDesignSystem}), only a color the page
     * passed is sent, so the chart reads the design system itself and matches a
     * standalone chart (plan 36 OPEN-11); once a grid color was sent, ApexCharts
     * holds it as the page's, so the value the chart would have read goes
     * instead: `--apx-grid`, else the design system's ({@link roleColor}).
     * Otherwise `builtin`.
     * @param {"grid"|"axis"} role
     * @param {string} builtin
     * @returns {string|string[]|undefined}
     */
    chartColor(role: "grid" | "axis", builtin: string): string | string[] | undefined;
    /**
     * Note the grid, axis-text, crosshair and plot background colors and the
     * `colors` array the page passed in `options`, at construction or to
     * update(); they go to the charts over the theme's ({@link chartColor},
     * {@link crosshairColor}, {@link lineColor}, {@link syncChartOptionsToTheme}).
     * A key `options` does not carry keeps what was noted before.
     * @param {object} [options] - Chart options as the page passed them.
     */
    notePageChartColors(options?: object): void;
    /**
     * The price chart's y crosshair color: one the page passed, else the
     * preset's `crosshair`, else the design system's guide gray
     * ({@link roleColor}: gated on the mode matching the sheet's variant, off
     * under a preset, a color-blind or a monochrome mode), else the mode's
     * built-in gray ({@link CROSSHAIR}). ApexCharts does not read the guide role
     * itself, so ApexStock always sends one.
     * @returns {string}
     */
    crosshairColor(): string;
    /**
     * The vertical (x) crosshair color ApexStock sends, or undefined to send
     * none (ApexCharts' own gray, as without a preset): the preset's
     * `crosshair`, unless the page passed `xaxis.crosshairs.stroke.color`,
     * which the chart then keeps as given.
     * @returns {string|undefined}
     * @private
     */
    private xCrosshairColor;
    /**
     * Write {@link crosshairColor} into every y axis of a chart-options object,
     * keeping the axis's other crosshair keys, and {@link xCrosshairColor} into
     * its x axis (ApexCharts' gray again once a preset that set one is gone).
     * Each axis is replaced by a copy, so an axis object the page passed to
     * update() is never written into.
     * @param {object} options - The chart-options object to mutate.
     * @returns {object} the same object.
     */
    syncCrosshairToTheme(options: object): object;
    /**
     * The color of the price series in the line, step line and area types: the
     * preset's `line`, or undefined (ApexCharts' first series color, which
     * follows a preset's accent through `--apx-accent`). A `colors` array the
     * page passed wins, so then it is undefined.
     * @returns {string|undefined}
     * @private
     */
    private lineColor;
    /**
     * The `colors` key a chart-type payload carries for {@link lineColor}:
     * `{ colors: [line] }` for a line type with one, `{ colors: undefined }`
     * once one was sent and no longer applies (ApexCharts then takes its own
     * palette again; a series `color` could not be taken back, since
     * ApexCharts fills a missing one from the series the chart was built
     * with), else no key. Overlays carry their own colors, so only the price
     * series takes it. Never a key while the page's own `colors` apply.
     * @param {boolean} lineType - Whether the type draws a line (line, step
     *   line or area).
     * @returns {{colors?: string[]}}
     * @private
     */
    private lineColors;
    /**
     * Note a `chart.fontFamily` the page passed after construction (to
     * `update()` or `updateChartOptions()`): from then on it is the page's font
     * ({@link pageFont}), over a preset's, through every theme change.
     * @param {object} [options] - Chart options as the page passed them.
     * @private
     */
    private notePageFont;
    /**
     * The page's own `chart.fontFamily`: the latest one passed to update()
     * ({@link notePageFont}), else the one in the construction options, else
     * undefined.
     * @returns {string|undefined}
     * @private
     */
    private pageFont;
    /**
     * The font a preset sets where `chart.fontFamily` would: its `fontFamily`,
     * unless the page passed a `chart.fontFamily`, which wins. Undefined
     * otherwise.
     * @returns {string|undefined}
     * @private
     */
    private presetFont;
    /**
     * The font the main chart resolves without a preset's: the page's
     * `--apx-font-family` (unless `theme.tokens: false`), else the design
     * system's, else ApexCharts' default. Sent when a preset that set a font
     * goes, since ApexCharts keeps a font it was sent.
     * @returns {string}
     * @private
     */
    private chartFontWithoutPreset;
    /**
     * The grid color an indicator pane is built with. Panes are rebuilt on
     * every theme change, so nothing is held over: `builtin` (the pane's own
     * hairline, which a preset does not change), or, where the design system
     * fills the grid and the charts read it, only a grid color the page passed.
     * @param {string} builtin
     * @returns {string|undefined}
     */
    paneGridColor(builtin: string): string | undefined;
    /**
     * The `theme` and font an indicator pane is built with. A pane is a chart
     * of its own that reads the design system itself, so it gets the main
     * chart's switches: off with `theme.designSystem: false` or
     * `theme.tokens: false`, and off for its colors under a preset, a
     * color-blind or a monochrome mode, where the font goes to it instead (as
     * the main chart keeps it). A page's `chart.fontFamily` outranks the design
     * system's font there too. Without a design system the pane takes the main
     * chart's font: the page's `chart.fontFamily` (at construction or from
     * update()), else a preset's `fontFamily` ({@link presetFont}), else none,
     * which leaves ApexCharts' own. A preset's `crosshair` comes as `crosshair`
     * ({@link xCrosshairColor}), for the pane's vertical crosshair.
     * @returns {{theme: {mode: string, designSystem?: boolean}, fontFamily?: string, crosshair?: string}}
     */
    paneTheme(): {
        theme: {
            mode: string;
            designSystem?: boolean;
        };
        fontFamily?: string;
        crosshair?: string;
    };
    /**
     * {@link paneTheme} without the crosshair.
     * @returns {{theme: {mode: string, designSystem?: boolean}, fontFamily?: string}}
     * @private
     */
    private _paneThemeAndFont;
    /**
     * Write the design system's roles as private custom properties on the
     * chart's own elements (the stylesheet's chains read them), or clear them.
     * Each is the role as {@link roleColor} resolves it, so a page's `--apx-*`
     * token outranks the design system in the rules that read only these (the
     * toolbar controls, the dark palette) as it does on the surfaces styled
     * from JS.
     * @param {Array<HTMLElement|null|undefined>} elements - The chart container
     *   and the toolbar, which sits beside it.
     */
    applyDesignSystemProps(elements: Array<HTMLElement | null | undefined>): void;
    setTheme(themeName: any): void;
    theme: any;
    isDarkTheme: boolean;
    /**
     * Apply a named preset (or a resolved def). Sets the base mode from the
     * preset so all `isDarkTheme` logic keeps working; the preset then overrides
     * the chart colors ({@link getChartConfig}) and chrome tokens
     * ({@link applyThemeStyles}).
     * @param {string|object} nameOrDef
     * @returns {boolean} false if a name was given but is unknown.
     */
    applyPreset(nameOrDef: string | object): boolean;
    /** @returns {string|null} the active preset name, or null for a plain mode. */
    getPreset(): string | null;
    /**
     * Write the current theme's chart colors (candlestick, grid, axis labels,
     * crosshairs, background) and a preset's font into a chart-options object
     * in place. A background the page passed stays when no preset is active.
     * This is the source of
     * truth for `mainChartOptions`: at construction and on every theme change,
     * `updateTheme` re-applies `Utils.extend(themeConfig, mainChartOptions)` with
     * `mainChartOptions` winning, so a preset's colors must live here or they are
     * overridden. For a plain mode it writes the exact built-in defaults, so
     * switching a preset off restores the original appearance with no drift.
     * @param {object} options - The chart-options object to mutate.
     * @returns {object} the same object.
     */
    syncChartOptionsToTheme(options: object): object;
    /**
     * Write the mode-dependent ApexCharts keys for a RUNTIME theme change into a
     * chart-options object in place. ApexCharts reads the top-level
     * `theme.mode`, so without it a switch left the OHLC tooltip, foreColor and
     * plot background in the construction theme. Not used at construction: a
     * chart built without a `theme` option keeps ApexCharts' own unset mode.
     *
     * - `theme.mode` is merged into the consumer's own theme keys (palette,
     *   monochrome); the ApexStock-only `preset` key is dropped.
     * - `tooltip.theme` is written every time, since ApexCharts 8.x keeps an
     *   existing value on a mode change. Skipped when the page named it.
     * - A plain mode gets a transparent plot (the ApexStock surface shows
     *   through, as for the indicator panes), because a mode with no background
     *   makes ApexCharts paint its own white or #343A3F slab. A background the
     *   page passed is kept. Where ApexCharts painted the plot from a
     *   `--apx-surface` token, an empty value hands it back to that token:
     *   ApexCharts takes 'transparent' as the page's own and stops applying it.
     *
     * @param {object} options - The chart-options object to mutate.
     * @param {{tooltipTheme?: boolean, chartBackground?: boolean, tokenSurface?: boolean}} [explicit]
     *   Keys the page set itself, and whether a `--apx-surface` token paints
     *   the plot.
     * @returns {object} the same object.
     */
    syncChartModeToTheme(options: object, explicit?: {
        tooltipTheme?: boolean;
        chartBackground?: boolean;
        tokenSurface?: boolean;
    }): object;
    /**
     * The active up/down colors: the ones the page passed to update(), else the
     * preset's when one is active, else the design system's, else the built-in
     * pair. The one source for
     * the candles and every surface that colors a rise or a fall to match them
     * (legend, analysis panel, chart-type switch, measure box). Colors passed at
     * construction are not tracked (the theme colors replace them).
     * @param {{up: string, down: string}} [builtin] - The surface's own pair for
     *   a plain mode, for the surfaces that have one ({@link SWITCH_UP_DOWN},
     *   {@link MEASURE_UP_DOWN}); the mode's candle defaults otherwise.
     * @returns {{up: string, down: string}}
     */
    getUpDown(builtin?: {
        up: string;
        down: string;
    }): {
        up: string;
        down: string;
    };
    /**
     * The theme's own up/down: the preset's when one is active, else the
     * design system's success and error colors, else the built-in pair,
     * ignoring colors the page passed.
     * @param {{up: string, down: string}} [builtin] - As for {@link getUpDown}.
     * @returns {{up: string, down: string}}
     */
    getThemeUpDown(builtin?: {
        up: string;
        down: string;
    }): {
        up: string;
        down: string;
    };
    getTheme(): any;
    isDark(): boolean;
    getColors(): any;
    /**
     * Initializes the color schemes for light and dark themes
     */
    initColorSchemes(): void;
    colorSchemes: {
        light: {
            toolbar: {
                background: string;
                text: string;
                border: string;
            };
            dropdown: {
                background: string;
                hover: string;
                text: string;
                border: string;
                selectedBackground: string;
            };
            indicators: {
                movingAverage: string;
                ema: string;
                vwap: string;
                bollingerBands: string;
                donchian: string;
                keltner: string;
                fibonacci: string[];
                linearRegression: string;
                tenkanSen: string;
                kijunSen: string;
                volume: string;
                rsi: string;
                macd: string;
                signal: string;
                histogramPositive: string;
                histogramNegative: string;
                pvt: string;
                stochasticK: string;
                stochasticD: string;
                stdDev: string;
                adx: string;
                atr: string;
                chaikin: string;
                cci: string;
                tsi: string;
                ac: string;
                bPercent: string;
                bWidth: string;
                drawdown: string;
            };
            tradingOverlays: {
                buy: string;
                sell: string;
                stopLoss: string;
                takeProfit: string;
                alert: string;
                order: string;
                labelText: string;
            };
        };
        dark: {
            toolbar: {
                background: string;
                text: string;
                border: string;
            };
            dropdown: {
                background: string;
                hover: string;
                text: string;
                border: string;
                selectedBackground: string;
            };
            indicators: {
                movingAverage: string;
                ema: string;
                vwap: string;
                bollingerBands: string;
                donchian: string;
                keltner: string;
                fibonacci: string[];
                linearRegression: string;
                tenkanSen: string;
                kijunSen: string;
                volume: string;
                rsi: string;
                macd: string;
                signal: string;
                histogramPositive: string;
                histogramNegative: string;
                pvt: string;
                stochasticK: string;
                stochasticD: string;
                stdDev: string;
                adx: string;
                atr: string;
                chaikin: string;
                cci: string;
                tsi: string;
                ac: string;
                bPercent: string;
                bWidth: string;
                drawdown: string;
            };
            tradingOverlays: {
                buy: string;
                sell: string;
                stopLoss: string;
                takeProfit: string;
                alert: string;
                order: string;
                labelText: string;
            };
        };
    };
    /**
     * Apply theme styles to UI elements
     * @param {HTMLElement} chartContainer - The chart container element
     * @param {HTMLElement} toolbar - The toolbar element
     */
    applyThemeStyles(chartContainer: HTMLElement, toolbar: HTMLElement): void;
    /**
     * Write `chart.fontFamily` as `--_apexstock-font` on this chart's own
     * elements, for the stylesheet's font rule (ApexStock.css, section 15).
     *
     * The per-mode toolbar and dropdown colors used to be generated here into
     * one `<style>` in the document `<head>`. That missed a chart inside a shadow
     * root, and each chart's render replaced the rules and the font of every
     * other chart on the page, so they are static rules in the stylesheet now,
     * which ApexStock injects into the chart's own root.
     * @param {Array<HTMLElement|null|undefined>} elements - The chart container
     *   and the toolbar, which sits beside it.
     */
    applyFontFamily(elements: Array<HTMLElement | null | undefined>): void;
    /**
     * Apply theme to an element's style based on element type
     * @param {HTMLElement} element - The element to style
     * @param {string} elementType - Type of element ('dropdown', 'option', etc.)
     */
    applyElementStyle(element: HTMLElement, elementType: string): void;
    /**
     * Get theme-specific configuration for ApexCharts
     * @returns {Object} Theme-specific chart configuration
     */
    getChartConfig(): any;
}
