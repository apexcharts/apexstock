# Theming ApexStock

ApexStock's entire UI chrome — toolbar, dropdowns, drawing controls, zoom pill,
popups — is styled with **CSS custom properties** under a single
`--apexstock-*` namespace. You can retheme any of it **without forking the
stylesheet**: just override the tokens. This document lists every token and
shows the override recipe.

> Nothing here touches the *chart series* colors (candles, indicator lines).
> Those are ApexCharts options (`plotOptions.candlestick.colors`,
> `theme.mode`, per-series `colors`) — see the ApexCharts docs. This page is
> about the surrounding ApexStock UI.

---

## How theming works

1. **Tokens** are declared on `[class^="apexstock-"]` (every ApexStock element),
   so they never leak *out* to your page. A few of them do read *in*: the roles
   that mean the same thing in every ApexCharts product fall back to the shared
   `--apx-*` family tokens, so one brand declaration on `:root` themes the whole
   family. See [Family tokens](#family-tokens---apx-).
2. **Light/dark** is driven by a class ApexStock adds to the chart container's
   parent: `apexstock-theme-light` or `apexstock-theme-dark` (from
   `theme.mode` in your options). Base rules read the `--apexstock-light-*`
   tokens; the dark stylesheet re-points the same components at the
   `--apexstock-dark-*` tokens. So **each mode has its own palette** — override
   the `light-*` tokens to restyle light mode, the `dark-*` tokens for dark.
3. The element-settings popup is mounted inside the chart container, so it
   picks up the container's `apexstock-theme-<mode>` class and follows theme
   changes without a class of its own. Tooltip annotations are drawn into the
   chart and take their dark colors from that same class. To restyle the popup
   for dark mode, target
   `.apexstock-chart.apexstock-theme-dark .apexstock-element-popup`.

---

## Theme presets

For a one-line, curated look, use a **preset** instead of hand-tuning tokens. A
preset is a named theme layered on a base mode that retints both surfaces at
once: the *chart* (candles, grid, axis labels, background) and the *chrome*
(toolbar/dropdowns/legend, via the `--apx-*` family tokens it sets on the
container). The built-in pack is **light-first** (fintech/SaaS dashboards):
`paper`, `arctic`, `mint`, `linen`, `rose`, `graphite`.

```javascript
// At construction:
new ApexStock(el, { series, theme: { preset: "mint" } });

// Or at runtime:
apexStock.setThemePreset("arctic");
apexStock.getThemePreset();     // "arctic", or null for a plain mode
apexStock.updateTheme("dark");  // clears the preset back to a plain mode
```

Register your own (usable anywhere a built-in name is). A preset declares a base
`mode` and the colors that give it character; any omitted color is backfilled
from that mode:

```javascript
ApexStock.registerTheme("corp", {
  mode: "light",      // base mode (drives dark/light behavior)
  up: "#2ecc71",      // candlestick up
  down: "#e74c3c",    // candlestick down
  grid: "#eef0f3",    // grid + border
  axis: "#334155",    // axis label text
  background: "#ffffff", // plot background
  accent: "#0a3d62",  // brand accent (focus, order line, active tool)
  // Optional, never backfilled:
  drawdown: "#7c3aed",    // drawdown pane line, fill and max label
  line: "#0a3d62",        // price series in the line, step line and area types
  crosshair: "#94a3b8",   // price chart's crosshairs, panes' vertical crosshair
  fontFamily: "Inter, sans-serif", // charts and toolbar, as chart.fontFamily
});
ApexStock.getThemePresets(); // -> all names, built-in + registered
```

The four optional keys change nothing when left out, and every built-in preset
leaves them out. Without `drawdown` the drawdown pane keeps the base mode's red,
so a preset that only re-tints the candles changes nothing there; without
`line` the line keeps ApexCharts' first series color (on ApexCharts 8 that
follows the preset's `accent`, through `--apx-accent`); without `crosshair` the
crosshairs keep their built-in grays; without `fontFamily` the font is what it
is without a preset. Options you pass win over each: a `color` on the pane
itself (`plotOptions.stockChart.indicators.drawdown.color`) over `drawdown`,
`colors` over `line`, a `yaxis` or `xaxis` `crosshairs.stroke.color` over
`crosshair`, and `chart.fontFamily` over `fontFamily`, passed at construction
or to `update()`. The indicator panes always take the price chart's font: the
page's `chart.fontFamily` whenever there is one (at construction, from
`update()`, through every theme and preset change), else a preset's
`fontFamily`, else ApexCharts' own. Switching the preset off puts each surface
back.

When `drawdown` is set, the pane's line, fill and max-label badge take it as
given, and the badge text adapts to it: white where white reads at least 4.5:1
on it, black elsewhere, so the label reads at 4.5:1 or better on any opaque
color. Without it (and without the pane's own `color`) the badge is a darker
red than the pane, `#c62828`, in both modes: white read 3.84:1 on the light
mode's `#EF403C` and 3.49:1 on the dark mode's `#EF5350`, and reads 5.62:1 on
it. Another product's registered theme may carry a `drawdown` key too.

Without a preset, a `chart.background` you pass paints the plot and is kept
through theme changes; a preset's `background` wins while one is active.

Registered presets live in the theme registry every ApexCharts product on the
page shares. A theme registered from another product (for example
`ApexCharts.registerTheme("acme", { tokens: { accent, surface, fore, grid } })`)
is usable as a preset too: its `accent`, `surface`, `fore`, `grid` and `font`
tokens fill the preset's accent, plot background, axis text, grid and
`fontFamily`, and its `mode` (light when unset) picks the base. A preset you
register here is stated the same way, so the other products can name it.

A preset drives the container's `--apx-accent` / `--apx-surface` / `--apx-fore`
/ `--apx-grid` family tokens, so the token overrides below still apply *on top*
of a preset if you want to fine-tune. The price lines follow the accent; the
technical-indicator palette stays the base mode's, apart from the drawdown pane
when the preset names a `drawdown` color. The active preset is captured by
`getState()` (as `theme.preset`) and restored by `setState()`. A state can
carry the theme alone: `setState({ theme: { preset: "graphite" } })` switches
the look and keeps the chart's indicators, drawings and zoom. Every theme or
preset change keeps the chart type and the zoomed window, and fires no
`rangeChange`.

---

## Override recipe (no fork)

Custom properties only override when your selector **matches the same elements
at higher specificity** than the library's `[class^="apexstock-"]` (specificity
`0,1,0`). The library injects its `<style>` at runtime, so simply matching the
specificity and "loading after" is not reliable — go one notch higher.

### Restyle every ApexStock chart on the page

The theme class is already on each chart's container, so target it:

```css
/* Light mode palette */
.apexstock-theme-light [class^="apexstock-"] {
  --apexstock-light-bg: #0b0e11;
  --apexstock-light-text: #e6edf3;
  --apexstock-blue: #f5a623; /* accent shared by both modes */
}

/* Dark mode palette */
.apexstock-theme-dark [class^="apexstock-"] {
  --apexstock-dark-bg: #000000;
  --apexstock-dark-text: #e6edf3;
}
```

Both selectors have specificity `0,2,0`, so they win regardless of load order.

### Restyle one chart only

Add your own class to the element you pass to `new ApexStock(el, …)` (or any
ancestor) and scope to it:

```html
<div class="my-chart">
  <div id="chart"></div>
</div>
```

```css
.my-chart [class^="apexstock-"] {
  --apexstock-blue: #16a34a;
  --apexstock-border-radius-md: 14px;
}
```

A ready-to-edit starting point with every token at its default ships as
`apexstock/theme-template.css` (in `dist/themes/apexstock-theme-template.css`) —
copy it, change values, drop one selector around it.

---

## Token reference

### Light palette (`apexstock-theme-light`)

| Token | Default | Controls |
| --- | --- | --- |
| `--apexstock-light-bg` | `var(--apx-surface, #ffffff)` | Surface background (toolbar controls, dropdowns) |
| `--apexstock-light-surface-2` | `#f8fafc` | Secondary surface |
| `--apexstock-light-border` | `var(--apx-grid, #e4e7ec)` | Default borders |
| `--apexstock-light-border-strong` | `#d0d5dd` | Hover/emphasis borders |
| `--apexstock-light-hover` | `#f2f4f7` | Hover background |
| `--apexstock-light-text` | `var(--apx-fore, #1f2937)` | Primary text / icon stroke |
| `--apexstock-light-muted` | `#667085` | Secondary text |
| `--apexstock-light-selected` | `#eef4ff` | Selected option background |
| `--apexstock-light-divider` | `var(--apx-grid, #e4e7ec)` | Toolbar dividers |
| `--apexstock-light-shadow` | `0 6px 24px rgba(16,24,40,.14)` | Dropdown/popup shadow |

### Dark palette (`apexstock-theme-dark`)

None of these are family-token backed, on purpose: see
[Family tokens](#family-tokens---apx-).

| Token | Default | Controls |
| --- | --- | --- |
| `--apexstock-dark-bg` | `#1e242b` | Surface background |
| `--apexstock-dark-surface-2` | `#272e36` | Secondary surface |
| `--apexstock-dark-bg-alpha` | `rgba(255,255,255,.04)` | Subtle raised fill |
| `--apexstock-dark-border` | `#3a434d` | Default borders |
| `--apexstock-dark-border-strong` | `#4a545f` | Hover/emphasis borders |
| `--apexstock-dark-hover` | `#2d353e` | Hover background |
| `--apexstock-dark-text` | `#e6eaf0` | Primary text / icon stroke |
| `--apexstock-dark-muted` | `#9aa4b2` | Secondary text |
| `--apexstock-dark-selected` | `#2b3a55` | Selected option background |
| `--apexstock-dark-divider` | `#3a434d` | Toolbar dividers |
| `--apexstock-dark-shadow` | `0 6px 24px rgba(0,0,0,.5)` | Dropdown/popup shadow |

### Accent (shared by both modes)

| Token | Default | Controls |
| --- | --- | --- |
| `--apexstock-blue` | `var(--apx-accent, #2563eb)` | Primary accent (active tool, focus ring, color swatch) |
| `--apexstock-blue-hover` | `#1d4ed8` | Accent hover |
| `--apexstock-accent-soft` | `rgba(37,99,235,.1)` | Active option background tint |
| `--apexstock-danger` | `#dc3545` | Destructive action (clear/delete) |
| `--apexstock-danger-light` | `#f8d7da` | Destructive hover tint |
| `--apexstock-success` | `#28a745` | Success accent |

### Sizing & motion (shared)

| Token | Default | Controls |
| --- | --- | --- |
| `--apexstock-button-size` | `32px` | Toolbar button square size |
| `--apexstock-border-radius-sm` | `6px` | Small radius (buttons, inputs) |
| `--apexstock-border-radius-md` | `8px` | Medium radius (controls) |
| `--apexstock-border-radius-lg` | `10px` | Large radius (dropdown menus) |
| `--apexstock-font-size-sm` | `10px` | Small UI label size |
| `--apexstock-gap-sm` | `5px` | Tight gap |
| `--apexstock-gap-md` | `8px` | Medium gap |
| `--apexstock-gap-lg` | `10px` | Large gap |
| `--apexstock-as-ease` | `0.15s ease` | Control transition timing |

### Event marker card

The card an event marker shows on hover and keyboard focus (see the README's
event markers section). It follows the chart's mode: on a light chart it takes
the light palette above, so the `--apx-*` tokens, a preset and the design
system reach it through those; on a dark chart it keeps the dark slate it has
always had, unless a preset is active (then it takes the preset's background,
axis text and grid) or a dark Ignite UI theme supplies an overlay surface. Its
font is the chart's (`chart.fontFamily`, then `--apx-font-family`).

| Token | Default | Controls |
| --- | --- | --- |
| `--apexstock-light-marker-bg` | `var(--apexstock-light-bg)` | Card background, light mode |
| `--apexstock-light-marker-text` | `var(--apexstock-light-text)` | Card text, light mode |
| `--apexstock-light-marker-border` | `var(--apexstock-light-border)` | Card hairline, light mode |
| `--apexstock-light-marker-shadow` | `0 2px 8px rgba(16,24,40,.12)` | Card shadow, light mode |
| `--apexstock-dark-marker-bg` | `rgba(30,41,59,.96)` | Card background, dark mode (a dark preset's background when one is active) |
| `--apexstock-dark-marker-text` | `#ffffff` | Card text, dark mode (a dark preset's axis text) |
| `--apexstock-dark-marker-border` | `transparent` | Card hairline, dark mode (a dark preset's grid) |
| `--apexstock-dark-marker-shadow` | `0 2px 8px rgba(0,0,0,.25)` | Card shadow, dark mode |
| `--apexstock-marker-max-width` | `220px` | Width at which the title and description wrap |
| `--apexstock-marker-font-size` | `11px` | Card text size (the date is 1px smaller) |
| `--apexstock-marker-radius` | `6px` | Card corner radius |

The override recipe above applies as is. For example, a larger card in both
modes and a custom dark surface:

```css
.my-chart [class^="apexstock-"] {
  --apexstock-marker-font-size: 13px;
  --apexstock-marker-max-width: 280px;
  --apexstock-dark-marker-bg: #111418;
}
```

The badges keep their per-marker `color`, and ring in `--apexstock-blue` on
keyboard focus. Their text is white where white reads at least 4.5:1 on the
badge and black elsewhere, so a badge reads at 4.5:1 or better on any opaque
color, yours included. A color given as a CSS variable is read where the badge
is drawn, so a variable defined on the chart's container, a wrapper or a shadow
root counts too. The built-in type colors all meet it in both modes:

| Type | Color | Text | Contrast |
| --- | --- | --- | --- |
| earnings | `#f59e0b` | black | 9.78:1 |
| dividend | `#10b981` | black | 8.28:1 |
| split | `#2563eb` | white | 5.17:1 |
| news | `#7c3aed` | white | 5.70:1 |
| custom, and a cluster of mixed types | `#64748b` | white | 4.76:1 |

---

---

## Family tokens (`--apx-*`)

Every product in the ApexCharts family reads the same five root tokens, so a
page can state its brand once and have stock charts, plots, maps, trees, flow
diagrams and Gantt charts all follow:

| Token | Role |
| --- | --- |
| `--apx-accent` | The colour that means interactive or selected |
| `--apx-fore` | Text and anything that must stay legible on the surface |
| `--apx-grid` | Hairlines: borders, gridlines, dividers |
| `--apx-surface` | The plane content sits on |
| `--apx-series-1` … `--apx-series-N` | An ordered categorical palette (1-based) |
| `--apx-font-family` | The font of the toolbar, menus and charts, below `chart.fontFamily` |

```css
:root {
  --apx-accent: #5b21b6;
  --apx-fore: #1f2937;
  --apx-grid: #e4e7ec;
  --apx-surface: #ffffff;
}
```

Custom properties inherit, so declaring them on `:root` reaches every chart on
the page. They sit **below** anything you set yourself, so adopting them cannot
change a chart you had already themed:

```
--apexstock-* you set  >  --apx-* family token  >  built-in default
```

### Which ApexStock tokens take them

`--apexstock-light-bg`, `--apexstock-light-border`, `--apexstock-light-text`,
`--apexstock-light-divider` and `--apexstock-blue`. Everything else keeps its
built-in default.

### Why dark mode does not

A single set of `--apx-*` values describes **one** appearance. ApexStock's mode
is chosen by `theme.mode`, not by the page, so the two can disagree: a page with
a light brand surface plus `theme.mode: 'dark'` would paint the dark palette
white and put white text on it. Rather than guess, the dark palette stays
self-contained and always legible.

To brand dark mode, override the `--apexstock-dark-*` tokens directly with the
[recipe above](#override-recipe-no-fork), which still win over everything. The
one design system ApexStock follows in dark mode is Ignite UI, and only from a
dark Ignite UI theme (below). While it does, the `--apx-*` tokens you set rank
above its colors in dark mode too, as they do in the charts.

### Opting out

The [theme template](src/themes/apexstock-theme-template.css) pins every token
to a literal value. Copying it wholesale is a deliberate opt-out: explicit
values beat the family tokens, which is the same precedence rule as everywhere
else. Delete the lines you want left to the family tokens.

## Ignite UI

Load the add-on once and stock charts follow the Ignite UI theme on the page:

```javascript
import "apexstock/ignite-ui"; // also loads apexcharts/features/ignite-ui
```

The add-on needs ApexCharts 8.8.0 or later, the first release with
`apexcharts/features/ignite-ui`. ApexStock itself still runs on 7.1 and later.

On a script-tag page, load `dist/apexstock.ignite-ui.min.js` after
`apexstock.min.js`, and ApexCharts' own add-on
(`apexcharts/dist/features/ignite-ui.js`) after `apexcharts.js` for the charts.
ApexCharts' add-on alone has the same effect on stock charts: it registers the
Ignite UI adapter every Apex product reads. Without either add-on the `--ig-*`
tokens are ignored, with no error.

What follows the theme:

| Ignite UI role | ApexStock |
| --- | --- |
| `--ig-gray-800` (text) | `--apexstock-light-text` / `--apexstock-dark-text`, the toolbar and dropdown text, the legend and analysis panel |
| `--ig-gray-600` (muted text) | `--apexstock-light-muted` / `--apexstock-dark-muted` |
| `--ig-gray-300` (hairlines) | `--apexstock-light-border`, `-divider` and their dark twins, the dropdown borders |
| `--ig-gray-100` (hover) | the dropdown and toolbar button hover |
| `--ig-gray-400` (guides) | the price chart's horizontal crosshair |
| primary seed | `--apexstock-blue` (active tool, focus ring), the order price line |
| success / error seeds | the candles, legend, analysis panel, measure boxes, buy / sell / stop / target price lines, `--apexstock-success` / `--apexstock-danger` |
| `--ig-surface-overlay` (+ `-contrast`), Ignite UI 7.5 | the dropdowns, chart-type menu and drawing popups |
| `--ig-font-family` | the toolbar, menus and chart text |
| `--ig-theme-variant` | a dark theme makes a chart with no `theme.mode` dark |

The text, muted text, hairlines, hover, guides and overlays apply only while
the chart's mode matches the Ignite UI theme's, so a dark theme's light text
never lands on a light chart. The surfaces (the chart and toolbar backgrounds) keep
ApexStock's own light and dark colors. The indicator palette is not mapped.

Everything you set ranks above Ignite UI: options (`theme.mode`,
`chart.fontFamily`, candle colors passed to `update()`), the `--apexstock-*`
tokens, the `--apx-*` tokens and a preset:

```
--apexstock-* you set  >  --apx-* token or preset  >  Ignite UI  >  built-in default
```

An `--apx-*` token outranks the Ignite UI role it shares a meaning with on
every surface: `--apx-fore` the text, `--apx-grid` the hairlines, `--apx-accent`
the accent, and `--apx-surface` the menus (with Ignite UI 7.5's overlay
surface). The toolbar, its controls, the legend, the panel and the plot then
agree, in light and dark.

A preset is a whole look: while one is active none of the Ignite UI colors
apply, only its font. A color-blind or monochrome mode
(`theme.accessibility.colorBlindMode`, `theme.monochrome.enabled`) also keeps
ApexStock's own colors; the Ignite UI font and light or dark still apply. The
indicator panes follow the main chart in each of these cases, and with
`theme.designSystem: false` and `theme.tokens: false`.

`theme: { designSystem: false }` turns it off for one chart. ApexStock sends
its charts only the colors you chose, so the charts read the Ignite UI theme
themselves through ApexCharts' add-on and match a standalone ApexCharts chart.
A script-tag page that loads only ApexStock's add-on gets the themed toolbar,
menus, legend, panel and candles, and a plot with ApexStock's built-in grid and
axis text. Import the add-on before the first render; a chart built earlier
picks it up on its next `update()`, which also picks up a swapped Ignite UI
stylesheet.

## See it in action

`examples/theming.html` puts all three paths on one chart: the light/dark
modes, the named presets (including one the page registers itself with
`ApexStock.registerTheme()`), and a full custom palette applied with only the
override recipe above, no stylesheet fork.
