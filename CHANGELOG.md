# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
While the package is pre-1.0, minor version bumps may include breaking changes;
those are called out explicitly below.

## [Unreleased]

## [0.7.2] - 2026-12-19

### Fixed

- **The trial watermark stays until a Premium key is set.** ApexStock is
  sold from Premium up, but its watermark checked only that some key was
  valid, so a Pro key cleared it. It now needs a Premium key or higher, and
  the check after signature verification applies the same rule. Premium,
  Embedded and OEM keys behave as before. Built on apex-commons 0.12.0.

## [0.7.1] - 2026-11-30

### Changed

- **Fluent and Indigo series colours from Ignite UI's own lists.** With the
  `apexstock/ignite-ui` add-on, the series colours a chart takes from the
  Fluent and Indigo themes now come from lists Ignite UI's design team made
  for those themes. Before, Fluent's first colours were near-identical blues
  and Indigo repeated its primary colour. Material, Bootstrap and pages
  without Ignite UI are unchanged. Built on apex-commons 0.11.1.

## [0.7.0] - 2026-11-29

### Added

- **`chartType`: the type the first render draws.** `chartType: "line"` (or
  `"area"`, `"stepline"`, `"bar"`, `"ohlc"`, `"heikinashi"`, `"renko"`)
  builds the chart as that type directly. Until now a chart always rendered
  as candlestick first, and showing a line took a switch after `render()`.
  The chart-type menu shows the type selected and `getState().chartType`
  reports it (before `render()` too), and `chart.initialChartType` holds the
  type the chart was built with. The default stays `"candlestick"`, with
  the same first render as before. The typings name the values as
  `ChartType`. Passed to `update()`, it switches the type when it differs from
  the value passed before, and never reaches the ApexCharts config; the same
  value again leaves a type picked from the menu alone, so the framework
  wrappers, which forward every options change to `update()`, follow it. An
  unknown value passed to `update()` is ignored, with one warning however
  often it is sent (at construction it still draws candlestick). To put back a
  type the page already passed after the reader picked another from the menu,
  use `setState({ chartType })`, which always switches. A `chartType` in a
  `setState()` or an `update()` made before `render()` is the type the first
  render draws. Every way of naming a type (the option, `update()`,
  `setState()`, `chartSwitch.changeChartType()`) ignores case, before and after
  `render()`.
- **A `chartTypeChange` event** with `{ type, source }`, fired once per change
  of the chart type: a pick from the chart-type menu (`source: "menu"`),
  `chartSwitch.changeChartType()` or an `update({ chartType })` that switches
  (`"api"`), and `setState()` (`"state"`), each before or after `render()`. It never
  fires at construction, for the type already on screen, or for a redraw of
  the same type (a theme or preset change, new data, a new Renko brick size).
  A page or a framework wrapper can now follow a type the reader picks from
  the menu. New type: `ChartTypeChangeEvent`; `ApexStockEventName` lists it.
  The React, Vue and Angular wrappers forward no events of their own (an app
  subscribes on `getInstance()`), so they need no change for it.
- **Animated zoom: `setVisibleRange(min, max, { animate: true })`.** The window
  travels from where it is to the new one over `duration` (default 600ms) with
  `easing` (default `"easeInOut"`; also `"linear"`, `"easeIn"`, `"easeOut"`, or
  a function), one chart update per animation frame. The span changes
  geometrically, so a zoom-out from a few months to 40 years runs at a steady
  pace. Every frame fires `rangeChanging` and `rangeChange` fires once at the
  end, as for a wheel gesture. With `animate` the call returns a promise of
  `{ completed, cancelledBy }`: a newer `setVisibleRange` or `setState` zoom
  cancels it (`"replaced"`), so does a zoom, pan or reset by the user or any
  other change to the window (`"interaction"`), and so does `destroy()`
  (`"destroyed"`). The promise never rejects. Under
  `prefers-reduced-motion: reduce` the window is set at once. Without the
  option, `setVisibleRange` returns the chart and behaves as before. Measured
  on 9,547 daily closes as a line with the drawdown pane in desktop Chromium:
  about 20ms a frame, the cost of one wheel-zoom frame; about 5ms with
  `chart.dataReducer`. New types: `RangeAnimationOptions`,
  `RangeAnimationResult`.
- **`setState(state, { animate: true })`** animates to the state's zoom through
  the same animation, after the rest of the state is applied, and returns its
  promise. Without the option the zoom is applied at once, as before.
- **Drawdown pane options.** `plotOptions.stockChart.indicators.drawdown` takes
  `color` (the pane's line, fill and "max" label), `maxLabel: { range,
  formatter }` and `yaxis`, which merges over the pane's own `{ max: 0 }` (its
  `labels` one level deeper, so a style alone keeps the built-in `-12.3%`
  formatter). `maxLabel.formatter(value, { x, y, index })` replaces the
  built-in `max -12.34%` text; returning `null` keeps it. The label's text
  adapts to `color` so it reads at 4.5:1 or better (see Changed). The options
  are read on every rebuild, so a theme change,
  a preset switch or `setState()` keeps them. New types:
  `DrawdownPaneOptions`, `DrawdownMaxLabelOptions`,
  `DrawdownMaxLabelFormatter`.
- **Four optional theme-preset keys: `drawdown`, `line`, `crosshair` and
  `fontFamily`.** `registerTheme()` takes them alongside the existing seven.
  `drawdown` colors the drawdown pane's line, fill and "max" label; `line`
  colors the price in the line, step line and area types; `crosshair` colors
  the price chart's horizontal and vertical crosshairs and the indicator
  panes' vertical one; `fontFamily` sets the font of the charts and the
  toolbar, as `chart.fontFamily` does, and is registered as the family `font`
  token (a theme another product registered with a `font` token passes it on
  too). Options you pass win over each: the pane's own `color`, `colors`, a
  `crosshairs.stroke.color`, `chart.fontFamily`. A preset without them, and
  every built-in preset, looks as before.
- **`ApexStock.stats.resolveRange(series, from, to, opts?, warnings?)`**
  returns the bar indexes `{ from, to }` a range covers, by the rules under
  "Range endpoints" in Changed, or `null` (with a warning) when no bar falls
  inside it. The range statistics and `measureRange()` resolve their endpoints
  through it.
- **The `analysis.measure.label` callback is documented and typed**
  (`MeasureLabelFormatter`). It receives the complete range statistics
  (drawdown, return, annualized, dates) and `{ selection, drawing }`, as it
  always did.
- **Event marker descriptions.** `addEventMarker({ ..., description })` shows a
  line of detail under the title in the marker's card, set as text (never
  parsed as HTML). Without one the card is title and date, as before.
- **Event marker date formatting.** `dateFormatter(x, marker)` on a marker, or
  for every marker in the new chart-level `eventMarkers` option, sets the date
  the card and the badge's accessible name show. Without one the date is the
  day the x-axis prints for `x`, as `YYYY-MM-DD` (see Changed).
- **Event marker clustering, opt-in.** `eventMarkers: { cluster: true }` (or
  `{ distance, color }`) merges markers whose badges would overlap at the
  current zoom into one badge showing the count, and works them out again on
  every zoom, pan and resize. A badge joins a cluster when it would overlap
  the cluster's own badge, which sits in the middle of its members, so a
  cluster stays within a badge or two of the dates it holds: evenly spaced
  markers (quarterly earnings over 40 years) make a row of clusters, never
  one badge for all of them. The cluster's card lists its members; clicking
  it, or Enter or Space on it, fires the new `eventMarkerClusterClick` event
  with `{ ids, markers, min, max, nativeEvent }` (`min` and `max` in epoch
  ms), from which `setVisibleRange(min, max)` zooms in. Off by default. With
  clustering on, adding markers one at a time still works and each call still
  lays out before it returns, but each `addEventMarker()` lays every marker
  out again (about 0.4s for 2,000 added one by one); load many at once
  through `setState()`, which lays them out once, or add them before turning
  clustering on.
- **`setEventMarkerOptions(options)`** changes the `eventMarkers` options after
  construction and redraws the markers; `update({ eventMarkers })` does the
  same. The option no longer reaches the ApexCharts config.
- **Event marker card tokens.** `--apexstock-light-marker-*`,
  `--apexstock-dark-marker-*`, `--apexstock-marker-max-width`,
  `--apexstock-marker-font-size` and `--apexstock-marker-radius` restyle the
  card without a fork (THEMING.md, "Event marker card"), and the theme
  template lists them.

### Changed

- **BREAKING: `setState()` takes a partial state.** A key the state leaves out
  (or sets to `undefined`) now leaves that part of the chart as it is. Before,
  a missing `drawings`, `eventMarkers`, `annotations`, `priceLines` or
  `indicators` key cleared that set, a missing `panes` reset the pane heights,
  a missing `comparison` removed the comparison, and a missing `priceScale`
  reset the scale to linear, so a view preset that carried only a zoom wiped a
  line drawn at $0. A key that is present works as before: `[]` clears, and
  `null` resets `priceScale`, `comparison` and `panes`. A state from
  `getState()` has every key, so restoring one is unchanged, and `getState()`
  after `setState(getState())` returns the same JSON. To keep the old
  replace-everything behaviour for a state that lacks keys, pass it through
  `ApexStock.migrateState()` first, which now also fills a missing
  `indicators` list with `[]`.
- **`setState()` no longer tears down indicators and panes it does not
  change.** It removed every indicator and added them all again, so every
  preset rebuilt the drawdown pane. Now an indicator that is live in the same
  leading order stays standing: with the same params as it is, with new params
  recomputed in its pane as `setIndicatorParams()` does (an overlay keeps its
  place among the main chart's series), so the panes after it stay standing
  too. A pane height ratio is set only when it changes.
  Re-applying a preset on 9,547 bars with the drawdown pane went from 77ms to
  17ms in desktop Chromium, the 17ms being the zoom itself.
- **Range endpoints resolve inside the requested dates, and a date by
  calendar day.** `getRangeStats()`, `measureRange()` and
  `ApexStock.stats.rangeStats()` resolved a date to the nearest bar, which
  could fall outside the range (a start on a holiday could pick the last bar
  of the year before). On a series with no intraday bars (daily, weekly,
  monthly), an endpoint that names a day is now matched by calendar day: the
  start takes the first bar on or after its day, the end the last bar on or
  before its day, and a bar's day is the one the x-axis prints for it (the UTC
  day of a bar at UTC midnight, else its local day). An endpoint names a day
  when it is an ISO date with no time (that UTC day), or a `Date`, an epoch
  number or a date string at UTC midnight (that UTC day) or at local midnight
  (that local day). A string that writes another time of day
  (`"2008-01-02T12:00:00Z"`) is an instant, even in a zone where that instant
  falls on a midnight. So a range never takes a bar from another day, in every
  time zone from UTC-12 to UTC+14, for daily, weekly and monthly bars stamped
  at UTC midnight, at local midnight, at the open or at the close:
  `getRangeStats("2008-01-01", "2008-12-31")` covers exactly the bars the axis
  dates in 2008. Every other endpoint keeps the instant rule: one with a time
  of day, any endpoint on an intraday series, and a pointer position from
  ApexCharts' measure ruler resolve to the bar within half a bar spacing (12
  hours at most for daily bars, 15 for weekly and monthly ones), else to the
  first bar on or after the start and the last bar on or before the end. Bar
  indexes resolve exactly, as before. A range with no bar inside it returns
  `null` with a warning. A window edge from `getVisibleRange()` is an instant,
  but at midnight it reads as a day name, so pass the bars in view by index to
  summarize exactly them (README, "Range statistics").
- **The PDF summary of the visible window describes exactly the bars on
  screen.** It passed the window's edges to `getRangeStats()`, which could take
  a bar just outside the window: the one a snap to the nearest bar reached,
  and, with the calendar-day rule, the bar stamped later on the day of an edge
  at midnight (on close-stamped daily bars, March 31's bar for a window ending
  at midnight March 31). It now summarizes the bars between the edges, the
  ones `exportData({ range: "visible" })` exports.
- **The drawdown pane's "max" label follows the visible window.** It labelled
  the deepest point of the whole series at every zoom; it now labels the
  deepest plotted point between the first and last bar in view, and moves on
  zoom, pan, an animated range change and new bars. The value is still the
  plotted one, measured against the running peak of the whole series, and the
  text is unchanged. `maxLabel: { range: "all" }` keeps the old behaviour.
- **Drawdown below -100% is documented, not clamped.** A price below zero (a
  futures contract that settled negative) is a drawdown below -100%, and the
  pane, its axis, the "max" label, `getDrawdown()` and the range statistics
  report it as is. The pane's axis pins only its top at zero, as before.
- `apex-commons` moves from `^0.10.0` to `^0.11.0` and is inlined into the
  bundle as before, with no change in bundle size.
- **The event marker card follows the chart's theme.** On a light chart it is
  now light (the light palette's surface, text and hairline, so the `--apx-*`
  tokens, a preset and Ignite UI reach it); on a dark chart it keeps the dark
  slate it always had, and takes a dark preset's colors while one is active.
  Its text uses the chart's font. A card near either end of the plot is kept
  inside the chart.
- **The event marker card, the analysis panel and the PDF summary date a bar
  as the x-axis does.** They printed the ISO day of `x` in UTC, so a marker or
  a range made at local midnight (`new Date(2020, 3, 20)`, `fromCSV` with
  MM/DD/YYYY dates) read one day early east of UTC (2020-04-19 in Kolkata or
  Auckland, while the axis, the tooltip and the crosshair label read Apr 20).
  The date is now the day the axis prints, as `YYYY-MM-DD`: the UTC day of a
  date exactly at UTC midnight on a daily series, the local day of any other.
  A marker or chart `dateFormatter`, and the panel's `formatters.date`, still
  win.
- **The zoom control moves clear of the bottom event markers.** It sat centred
  over the badge row of a chart with no indicator pane, so the markers under
  it could be neither hovered nor clicked (a click zoomed the chart out). It
  now lifts just above the badge row only while it would cover a bottom-edge
  marker that is shown; otherwise it stays where it always was.
- **Badge and label text reads at 4.5:1 or better.** The event-marker badges,
  the cluster badges and the drawdown pane's "max" label drew white 10px text,
  which read 2.15:1 to 4.23:1 on the built-in marker colors and 3.49:1 to
  3.84:1 on the drawdown reds, under the 4.5:1 that text this size needs
  (WCAG AA). The text is now white where white reads at least 4.5:1 on the
  badge and black elsewhere, which reaches 4.5:1 on any opaque color. A
  color you pass (a marker's `color`, `cluster.color`, the drawdown pane's
  `color`, a preset's `drawdown`) is used as given, even when it is a
  built-in red; only the text adapts to it. A color given as a CSS variable is
  read where the badge is drawn, so one defined on the chart's container, a
  wrapper or a shadow root gets readable text too. Two built-in marker colors darken one step to keep white text, and the
  drawdown label's built-in badge darkens; the drawdown line and fill keep
  their red. The colors are the same in light and dark mode, so each pairing
  holds in both:

  | Built-in | Before | After |
  | --- | --- | --- |
  | earnings badge | `#f59e0b`, white 2.15:1 | `#f59e0b`, black 9.78:1 |
  | dividend badge | `#10b981`, white 2.54:1 | `#10b981`, black 8.28:1 |
  | split badge | `#3b82f6`, white 3.68:1 | `#2563eb`, white 5.17:1 |
  | news badge | `#8b5cf6`, white 4.23:1 | `#7c3aed`, white 5.70:1 |
  | custom badge, mixed cluster | `#64748b`, white 4.76:1 | unchanged |
  | drawdown label, light | `#EF403C`, white 3.84:1 | `#c62828`, white 5.62:1 |
  | drawdown label, dark | `#EF5350`, white 3.49:1 | `#c62828`, white 5.62:1 |
- **Indicator panes take the page's `chart.fontFamily`.** Without a theme
  preset, the panes kept ApexCharts' default font while the price chart used
  the page's. Every pane now takes the price chart's font: the page's
  `chart.fontFamily`, whether passed at construction or to `update()` or
  `updateChartOptions()` (panes already on screen take it at once), and
  through every theme and preset change. A preset's `fontFamily` applies only
  where the page set none, the same order as the price chart. A page that sets
  no font is unchanged.

### Fixed

- **Volatility is no longer NaN over a price at or below zero.** A log return
  needs both prices above zero; a return that touched one (the two around a
  negative close) made the range's volatility `NaN`. Those returns are now left
  out in `getRangeStats()`, `measureRange()` and the comparison leaderboard,
  and the range statistics give the count in `warnings`. Annualized and
  volatility figures that would overflow are omitted with a warning instead of
  reading `Infinity`.
- **A percent change from a base below zero is `null`.** A rise from -36.98
  to 35.57 read as -196%, a percentage with its sign backwards. `change.percent`
  in the range statistics (with a warning), the measure box's
  `selection.percent` and the comparison leaderboard's `change.percent` are now
  `null` when the window starts below zero, as they were at zero, so such a row
  is not ranked and no excess return is computed against it. A comparison
  line in the percent or indexed view whose baseline is below zero is left
  out with a warning instead of being drawn upside down, and a ratio line is
  not rebased onto a negative ratio.
- **The drawdown pane's "max" label is redrawn after `update()`.** An in-place
  `update()` of the data left the label on the old deepest point.
- **A switch to line or area keeps your `stroke.curve`.** It always drew a
  `"monotoneCubic"` curve, which smooths daily data; with no curve of yours
  that is still the default.
- **The line, step line, area and column tooltip shows the date and a
  formatted value.** It printed the raw number with no date. It now shows the
  bar's date (as the x-axis crosshair label prints it, or through your
  `tooltip.x.formatter`) and the value through your `tooltip.y.formatter`,
  else your `yaxis.labels.formatter`, else with two decimals. A comparison
  line's value goes through its own axis's formatter.
- **`appendData()` moves the price on every chart type.** It updated the price
  only on the candlestick and OHLC types; on a line, step line, area, column,
  Heikin-Ashi or Renko chart the new bar reached the overlays and panes while
  the price stood still. The price is now redrawn as the type on screen, from
  the closes or by rebuilding the bricks, as a switch to that type draws it.
- **A `chart.fontFamily` passed to `update()` wins over a preset's.** It reached
  the charts but not the toolbar, and the next theme or preset change sent the
  preset's font (or ApexCharts' default) back. It is now kept as the page's
  font, as one passed at construction is, and the indicator panes take it
  too (see Changed).
- **A price series name passed to `update()` is kept.** A line, area, step
  line or column chart went on drawing the price under the construction name,
  and a candlestick chart went back to it on the next theme change.
- **A `setState()` that switches the chart type reaches its zoom.** The switch
  redraws asynchronously and then put back the window from before it, over the
  one the state had just set; with `animate: true` that also cancelled the
  animation as `"interaction"` with no input. The switch now puts back the
  newest window asked for, and an animated zoom starts once the switch is
  drawn. Putting a window back after a switch fires no `rangeChange` (the
  window was reported when it was reached), so such a state fires one, for
  its zoom, and a plain switch from the menu fires none.
- **A theme or preset change keeps the zoomed window.** `updateTheme()`,
  `setThemePreset()` and a `setState()` that changes only the theme redrew the
  chart at the full extent, then reported that as a `rangeChange`. The window
  on screen is now put back, panes included, and no `rangeChange` fires.
- **`setVisibleRange()` before `render()` sets the first window.** ApexCharts
  cannot zoom a chart it has not drawn, so the call threw an unhandled error
  and the window was lost. Before `render()`, `setVisibleRange()` and a
  `setState()` zoom now set the window the first render shows.
- **One `rangeChange` per `setVisibleRange()`, with panes too.** Each
  indicator pane's own zoom event reported the window again, so a chart with
  two panes fired `rangeChange` three times for one call.
- **A `setVisibleRange()` called from a `rangeChanging` listener sticks.** The
  call that raised the event went on to zoom the panes to its own window, and
  the chart group then pulled the main chart back to it.
- **A theme or preset change keeps the chart's height.** On a chart with no
  indicator pane it sent the whole widget's height to the price chart, which
  then ran 30px under the x-axis strip: the lowest y-axis label, the bottom of
  the plot and the bottom event markers were hidden and could not be hovered.
- **The lowest label of the last indicator pane is no longer hidden under
  the x-axis strip.** With one pane, the pane ran 18px under the strip; with
  each further pane, an empty band opened above it instead. The panes now
  fill the indicator area exactly, for any number of panes, so each pane is a
  few pixels taller or shorter than before. This also holds when the chart
  element is a flex or grid container, where the panes' overlap used to stay
  inside the indicator area: the widget grew by 36px and a blank band opened
  above the x-axis.
- **A theme change after `update({ series })` keeps the new data.** On a
  candlestick chart a theme or preset change redrew the price from the data the
  chart was built with, while the panes and statistics kept the new data. It
  now redraws the bars on screen.
- **A daily bar shows its own date west of UTC.** The x-axis ticks and the
  crosshair label read every date on the local clock, so a daily bar stamped
  at UTC midnight (`Date.UTC`, an ISO date string, `fromArrays` with ISO
  dates) printed as the day before anywhere west of UTC: the 2020-04-20 bar
  read "Apr 19, 2020" in New York, and the new line tooltip copied it. A date
  shown without a time, on a series with no intraday bars, that sits exactly
  at UTC midnight now reads on the UTC clock; a bar at local midnight
  (`new Date(y, m, d)`) keeps the local clock, which already showed its day.
  Intraday bars and labels with a time are unchanged. A daily series zoomed
  to three days or less now has day ticks ("Apr 21") rather than times of day
  between its bars ("Apr 20 20:00" on the Apr 21 bar in New York), and a
  daily series with weekend bars is no longer read as intraday across a
  spring-forward clock change (its labels printed "· 00:00").
- **The crosshair date goes when the window moves under a still pointer.** A
  zoom from code, an animated zoom or a wheel zoom left the x-axis date label
  on the bar the pointer had been over; it now hides until the pointer moves,
  as ApexCharts' own tooltip does.
- **Your `tooltip.custom` wins on every chart type.** A switch replaced it
  with ApexStock's own tooltip, on the candle types too.
- **A `chart.background` you pass is kept without a preset.** It was dropped
  at construction and on every theme change unless a theme preset was
  active, so the plot fell back to transparent. A preset's background still
  wins while one is active.
- **A theme change keeps the chart type.** `updateTheme()`,
  `setThemePreset()` and a `setState()` that changes the theme redrew a line
  or area chart as candles, with the menu still on the old type.
- **The chart-type menu follows a switch made from code.** A
  `chartSwitch.changeChartType()` or `setState()` left the menu showing the
  previous type. An unknown type passed to `changeChartType()` now warns and
  leaves the chart as it is, instead of removing the price series.
- **Event markers are reachable from the keyboard and named for screen
  readers.** The markers are one tab stop: arrow keys move between them in date
  order, Home and End jump to the ends, Enter or Space fires
  `eventMarkerClick`, and Escape hides the card until focus moves (with no
  card up, Escape is left to the page). Keyboard focus shows the card and
  fires `eventMarkerHover`; the card of a marker focused by a click goes with
  the pointer, and other keys (a modifier, a letter) do not bring it back.
  Each badge is a button named "label, date, description", in a group named
  "Event markers", which a screen reader meets in date order; markers off the
  visible range are skipped, and focus follows its marker into and out of a
  cluster and through an update, a theme change or a `setState()`, without
  scrolling the page. The card's text follows the page's direction
  (right-to-left too), a label and its date each in their own direction.
- **Long event marker titles wrap inside the card** at its max width (220px)
  instead of running out of it.
- **Event markers whose `x` is not on the axis are hidden** rather than drawn
  at the left edge of the plot.
- **Renko keeps up with the price.** Each brick took the next free bar slot
  and was dropped when none was left, so on a volatile series (several bricks
  a bar) the bricks fell behind the bars and the latest ones were cut off: on
  40 years of daily WTI closes the last brick read $20.96 against a last
  close of $89.53. A bar's bricks now fill the empty slots up to the next bar
  that forms any. When a bar forms more bricks than there are free slots, the
  extra bricks are merged into one tall candle in the last slot, spanning
  them, rather than drawn as separate bricks, so the last brick ends within a
  brick of the last close. Where the bricks fit, the chart is drawn as before.
- **A column chart no longer prints a value over every bar.** ApexCharts turns
  data labels on for columns by default; on thousands of bars that froze the
  page for seconds (past 90 on the full WTI series). The switch now turns them
  off, unless the page passed `dataLabels` of its own.
- **`destroy()` takes the toolbar off the page.** The toolbar sits beside the
  chart element, and destroy() left it there, with the theme class on the
  wrapper: mounting again on the same element (React StrictMode, a Vue
  `v-if`) stacked one toolbar per mount, the dead one on top, whose menus
  reached no chart.

## [0.6.1] - 2026-11-10

### Fixed

- **The price chart's horizontal crosshair follows the theme.** Its color was
  fixed at construction from the mode the chart was built in, so after
  `updateTheme()`, `setThemePreset()`, `update({ theme: { mode } })` or an
  Ignite UI stylesheet swap picked up by `update({})` it kept the first
  render's gray. It now repaints on every theme change, also while a
  comparison is active or one is added or removed later, and with the
  `apexstock/ignite-ui` add-on it takes the Ignite UI guide gray
  (`--ig-gray-400`) while the chart's mode matches the theme's light or dark.
  A `yaxis.crosshairs.stroke.color` you set wins and is kept through theme
  changes. Without a design system, under a preset, and with
  `theme.designSystem: false` it stays `#90A4AE` in light and `#6c757d` in
  dark, as before.
- **`update()` no longer writes into the options object you pass.** When
  the options named no `yaxis`, the chart's current axes were written into
  your object, so passing the same object to `update()` again pinned that
  call's axis-text and crosshair colors through later theme changes. A
  reused options object now follows the theme.

## [0.6.0] - 2026-11-08

### Added

- **Ignite UI theming, as an opt-in add-on: `apexstock/ignite-ui`.** Import it
  once (or load `dist/apexstock.ignite-ui.min.js`) and stock charts follow the
  Ignite UI theme on the page: the toolbar, its menus and popups, the legend,
  the analysis panel, the font, the accent, and the rise and fall colors of the
  candles, measure boxes and price lines (the theme's success and error
  colors). A dark Ignite UI theme makes a chart with no `theme.mode` dark, with
  a transparent main plot. Everything the page sets outranks it: options, the
  `--apexstock-*` and `--apx-*` tokens, and presets (a preset replaces the
  Ignite UI colors). ApexStock sends its charts only the colors the page chose,
  so they read the theme through ApexCharts' own add-on, which the bundler
  entry imports (a script-tag page loads `apexcharts/dist/features/ignite-ui.js`
  itself; without it the plot keeps ApexStock's grid and axis text).
  `theme.designSystem: false` turns it off for one chart. Without the add-on
  nothing changes and the `--ig-*` tokens are ignored. See THEMING.md. The
  bundler entry needs ApexCharts 8.8.0 or later, the first release that
  ships `apexcharts/features/ignite-ui`; the main `apexstock` entry keeps its
  ApexCharts 7.1 and 8.x range.
- **`--apx-font-family`** sets the font of the toolbar, menus and charts, below
  `chart.fontFamily`.
- **Types for the ApexCharts `theme` keys ApexStock passes on**: `palette`,
  `monochrome` and `accessibility`.

### Changed

- **Theme presets share the ApexCharts family theme registry.**
  `ApexStock.registerTheme()` stores the preset in the registry every
  ApexCharts product reads (apex-commons), with its accent, plot background,
  axis text and grid also stated as the family tokens. A theme registered from
  another product is now usable as `theme.preset` and listed by
  `getThemePresets()`. Nothing changes for pages that register presets only
  with ApexStock.

### Fixed

- **The main chart follows a runtime theme change.** After `updateTheme()`,
  `setThemePreset()` or `update({ theme: { mode } })`, the OHLC tooltip, text
  color and plot background switch with the theme instead of staying in the one
  the chart was built with, on every supported ApexCharts version (7.1 and
  later). A plain light or dark mode leaves the main plot transparent so the
  ApexStock surface shows through, as on the indicator panes; a preset keeps its
  own plot background. After a switch to dark, main-pane series without their
  own colors use ApexCharts' dark palette, as a chart built dark does. A
  `tooltip.theme`, `chart.foreColor` or `theme.palette` you set yourself is
  kept, and ApexStock no longer writes into the options objects you pass to
  `update()`.
- **The legend and analysis panel rise/fall colors match the candles** with a
  theme preset active or candle colors passed to `update()`.
- **A chart-type switch and the measure box follow the theme's rise and fall
  colors.** After a switch (including back to candlestick) the candles kept a
  fixed green and red over a preset or candle colors passed to `update()`, and
  a measure box was teal and red under every theme. Both now take the same
  colors as the candles. In a plain light or dark mode they keep their own
  colors, so charts without a preset look the same; a measure drawn with
  `upColor` or `downColor` keeps them.
- **The drawing settings popup follows its own chart's theme**, including after
  a theme switch, and no longer turns dark because of `body.dark-mode` or
  another dark chart on the page. To restyle it for dark mode, target
  `.apexstock-chart.apexstock-theme-dark .apexstock-element-popup` (THEMING.md
  is updated).
- **The toolbar's light and dark colors and the font reach every chart.** They
  were generated per chart into one `<style>` in the document `<head>`, so a
  chart inside a shadow root kept the browser's font and the stylesheet's
  dropdown colors, and each chart's render replaced the dropdown colors and
  the font of every other chart on the page (a light chart rendered after a
  dark one left the dark chart's dropdowns light). They are rules in the
  stylesheet now, and `chart.fontFamily` applies to its own chart only. A
  single chart in the light DOM looks the same as before.
- **A chart inside a shadow root shows the x-axis hover label and pins
  tooltips.** Both looked the chart up on `document`, which never sees into a
  shadow root, so the label never appeared, a double-click pinned nothing and
  a pinned tooltip annotation could not be removed by id. They look it up in
  the chart's own root now.

## [0.5.2] - 2026-10-09

### Changed

- **ApexCharts 8 installs next to apexstock without a peer conflict.** The
  `apexcharts` peer range is now `^7.1.0 || ^8.0.0` (it was `^7.1.0`, which
  excludes 8.0.0). No code change: every chart apexstock draws (line, area,
  rangeArea, bar, candlestick) stays in the ApexCharts 8 default bundle. The
  three framework wrappers ship at 0.2.3 with the same range.
- `apex-commons` moves from `^0.7.0` to `^0.8.0` and is inlined into the bundle
  as before. 0.8.0 ranks `embedded` and `oem` licences equal to `premium`, so a
  feature gated on either is reachable by a purchasable licence.

### Fixed

- **Every package ships the licence its manifest points at.** The three
  wrappers' tarballs carried no licence file at all (each said "see LICENSE in
  LICENSE", and npm does not look in a parent directory), and after the file
  became `LICENSE.md` ngx-apexstock's build would again have left it out. All
  four packages now ship `LICENSE.md`.
- The licence text no longer describes a free Community tier, which ApexStock
  does not have: it is licensed from the Premium plan. The file is renamed
  `LICENSE.md` so GitHub renders it.

## [0.5.1] - 2026-09-10

### Changed

- **The simple moving average is now the shared one from `apex-commons`, and
  every number it draws is unchanged.** The same window arithmetic sat here and
  in the analysis layer, so it moved to the package both depend on; the OHLC
  accessor, the memo cache and the 2-decimal display rounding stay here, since
  those belong to this product rather than to the average. Verified exact
  rather than assumed: over 360,000 sampled positions (120 price-like series,
  periods 5 to 200) the shared implementation and the one it replaces agreed on
  every one. `apex-commons` moves from `^0.4.0` to `^0.7.0` and is inlined into
  the bundle as before, which grows by 223 bytes.

  Only the simple average moved. The exponential average and the Bollinger
  bands stay local on purpose and now say why in their own comments: the EMA
  rounds inside its recursion, which the streaming steppers for EMA, MACD and
  TSI reproduce step for step and an exactness test pins, and the bands measure
  their deviation against the rounded middle band that is actually drawn.
  Delegating either would change values the product displays.

- **A window average no longer depends on how much history precedes it.** This
  was already true and is now a test, because the shared implementation could
  have quietly cost it. Computing a rolling mean with a running total (add the
  new value, subtract the old) is the obvious faster shape and makes the result
  carry the rounding error of everything before it, so the same window averaged
  inside a long series and averaged alone occasionally round to a different
  cent. That property is what lets the `appendData()` path extend an indicator
  by recomputing only the tail window and still match a full recompute exactly.

- **The test harness and the examples now load the ApexCharts a user installs.**
  Nothing in the repo declared the engine it renders with: every e2e fixture,
  example, and framework demo pulled `apexcharts.js` from a sibling checkout on
  the maintainer's disk. A clone plus `yarn install` could not run the e2e suite
  at all, and when it did run it validated whatever happened to be in that
  directory, which is not what the manifest promises or what a user gets. The
  Angular demo's lockfile shows how far that can drift: it had the engine pinned
  at 5.15.2, two majors behind the peer range declared at the time. ApexCharts
  is now a devDependency pinned to the same range as the peer; fixtures load
  `/node_modules/apexcharts/dist/apexcharts.js` from a server rooted at the repo
  (it used to be rooted at the parent directory), and examples and demos use the
  relative equivalent. No runtime code changed: the newly installed 7.1.0 is
  byte identical to the checkout the suite had been running against, so the 83
  e2e tests, visual baselines included, pass unchanged.
- **The three framework wrappers ship at 0.2.2 with peer ranges that agree with
  each other.** `react-apexstock`, `vue-apexstock`, and `ngx-apexstock` had
  gained the `apexcharts` peer without a release, so npm still served 0.2.1,
  which declared no engine requirement at all. Bumping them surfaced a defect in
  the pairing: `apexstock: ">=0.5.0 <1"` is the only range that agrees with
  `apexcharts: "^7.1.0"`, because apexstock 0.3.x requires `^5.15.0` and 0.4.x
  requires `^6.7.0`. Left as `">=0.3.0 <1"` the two peers were mutually
  unsatisfiable, and `npm ci` (in the publish workflow) and `npm install` (for a
  user) both failed with ERESOLVE. Their lockfiles were stale for the same
  reason and now resolve apexstock 0.5.0 and apexcharts 7.1.0.

## [0.5.0] - 2026-08-31

### Added

- **Drawdown as a first-class pane, and per-pane heights.** Phase 4 of the
  financial-analysis workspace (see `plans/financial-analysis-workspace.md`):
  price on top, how far underwater it is below, on one shared x-axis and zoom.
  - `updateIndicator("drawdown")` toggles an analysis pane plotting percent below
    the running peak, with zero pinned to the top of the axis (a drawdown is
    never positive) and the deepest point labelled on the pane itself. It is an
    ordinary oscillator-registry entry, so it inherits the whole pane machinery:
    stacking with other panes, the shared zoom, the theme rebuild, `getDataAt`,
    `getState`/`setState`, and the settings-free dropdown entry. No new pane
    system, and no separate API.
  - It measures on the chart's `analysis.drawdownBasis`, so the pane,
    `getRangeStats()`, and `getDrawdown()` cannot disagree, and the basis
    round-trips in state with the pane.
  - It streams incrementally on `appendData`: the state is the running peak, so
    the step is O(1) with no warm-up period. The pane's "max" label is
    re-asserted after each append, so a new deeper trough moves it instead of
    leaving a stale line behind.
  - The indicators dropdown groups it under an **Analysis** heading (a new
    optional `group` on a registry entry), keeping analysis views distinct from
    technical indicators without adding a second control.
  - **Per-pane heights.** Panes now divide the indicator area in proportion to a
    relative `heightRatio` rather than always evenly: the drawdown pane takes 1.4
    shares (it is cumulative, so it earns the room) and everything else takes 1.
    Configure with `panes: { drawdown: { heightRatio: 2 } }` at construction, or
    `setPaneHeightRatio(key, ratio)` / `getPaneHeightRatios()` at runtime (null
    restores the pane's default). The heights always add up to the container
    exactly, and the ratios you set are captured by `getState()` as a new `panes`
    key.
  See the README "The drawdown pane" section.

- **Comparison persists, and the analysis can be exported.** Phase 5 of the
  financial-analysis workspace (see `plans/financial-analysis-workspace.md`).
  - `getState()` gains a `comparison` key: the mode, benchmark, alignment policy,
    and each instrument's name and color. **Instrument data is deliberately not
    captured**: your app fetches it, it runs to thousands of bars per instrument,
    and it would be stale the moment it was written to storage. So `setState()`
    restores the setup, keeps any instrument whose data is still loaded, and
    emits the new **`comparisonRestoreNeeded`** event with `{ names }` for the
    rest, which the consumer re-supplies with `addComparison` (the remembered
    color is reapplied). A benchmark whose instrument has not come back yet is
    remembered by name, with the primary filling the role until it does. Same
    division of labour as the price lines' interactive callbacks.
  - Measurements need no state key of their own: a measurement *is* a `measure`
    drawing, so it already round-tripped inside `drawings`.
  - `exportData` / `export` gain **`include`**, which carries the analysis into an
    export and means something appropriate to each medium. For `csv`/`json`:
    `"indicators"` adds one column per active indicator series (main-chart
    overlays *and* oscillator panes, `null` through each warm-up) and
    `"analysis"` adds `return` and `drawdown` per bar. For `pdf`: `"analysis"`
    sets a text summary below the chart image (the window's dates and bar count,
    change, high, low, average, volume, annualized return, volatility, max
    drawdown, and the comparison leaderboard when one is active), overridable
    with `summary: string[]`. The PDF summary follows `range`, defaulting to the
    visible window there, so the exported numbers describe what you were looking
    at.
  - The OHLC columns are always present, so a CSV keeps round-tripping through
    `ApexStock.fromCSV` whatever you add, and an extra column whose name collides
    with a spine column is suffixed rather than overwriting it. Range statistics
    are a summary, not a per-bar value, so they are not columns; read them from
    `getRangeStats()`.
  - The PDF summary is still dependency-free: `buildPdfFromJpeg` grows the page
    for a text band below the image and sets it in Helvetica, one of the PDF
    base-14 fonts, so there is nothing to embed.
  See the README "State Persistence" and "Exporting the analysis" sections.

- **Comparison v2: instrument alignment, baseline policies, indexed / relative /
  ratio modes, the benchmark role, and `getComparisonStats()`.** Phase 3 of the
  financial-analysis workspace (see `plans/financial-analysis-workspace.md`):
  comparison mode now answers "who's up more" fairly even when the instruments
  do not share a calendar.
  - Every instrument, **the primary included**, is aligned onto one shared x grid
    before anything is normalized, so a newer listing, a different holiday
    calendar, or a missing day no longer skews the comparison.
    `setComparisonOptions({ join, fill, baseline, indexBase, source,
    rebaseRatio, resample })` / `getComparisonOptions()` expose the policies:
    `join` (`"union"` by default, or `"primary"` to resample onto the primary's
    bars, or `"intersection"`) and `fill` (`"hold"` by default, or `"gap"`, or
    `"drop"`).
  - A carried-forward value is used for the math but is **not plotted**, so a
    line never shows a bar its instrument does not have.
    `getComparisonStats()` reports how many points were filled.
    `resample: true` plots the filled grid instead (the default for
    `join: "primary"`, which exists to resample).
  - **Baseline policies**: `"common"` (the new default) rebases at the first x
    where every instrument has data; earlier history still plots, as a negative
    percent, rather than being hidden. `"own"` is the previous behavior, kept for
    compatibility. `"visible"` rebases to the left edge of the visible window and
    follows the zoom. A number is an explicit x value.
  - Three new modes on top of `absolute` and `percent`: `indexed` (the baseline
    reads `indexBase`, default 100, the "100 = starting value" view), `relative`
    (`percentChange(asset) - percentChange(benchmark)`, in percentage points,
    where zero means "kept pace"), and `ratio` (`asset / benchmark`, rebased to
    `indexBase`).
  - **The benchmark is a role, not a ticker**:
    `setComparisonBenchmark(name | "__primary__")` /
    `getComparisonBenchmark()` points it at any added instrument or the chart's
    own symbol (the default). In `relative` and `ratio` mode the benchmark's own
    line becomes the flat reference, so what everything is measured against is
    visible on the chart. Removing that instrument hands the role back to the
    primary. No symbol is hard-coded anywhere in the library.
  - `getComparisonStats({ from?, to? })` returns the leaderboard ready to render:
    one row per instrument (primary included) with change, excess return vs the
    benchmark, high and low, volatility, worst drawdown, rank, and grid coverage.
    The window runs from the baseline to the last observation, so with
    `baseline: "visible"` the rows follow the zoom. Volatility and drawdown are
    measured on each instrument's **own** observations, so a weekly line on a
    daily grid is not annualized as if it had 252 bars a year.
  - New event `comparisonChange`
    (`{ reason, mode, benchmark, baseline, instruments, stats, warnings }`),
    carrying the recomputed leaderboard and skipped entirely when nothing is
    subscribed. `baseline` reports the policy actually *applied*, which can fall
    back to `"own"` when no x value has data for every instrument.
  - Declarative defaults via
    `analysis: { comparison: { mode, benchmark, join, fill, baseline, indexBase,
    source } }`. A benchmark named there is remembered until its instrument is
    added, with the primary filling the role (and saying so in `warnings`) until
    then. Unknown option values are warned about and ignored rather than
    silently changing what the numbers mean.
  See the README "Comparison mode" section and `examples/comparison.html`.

- **Range measurement: `measureRange()`, the analysis panel, and the
  `rangeMeasured` event.** Phase 2 of the financial-analysis workspace (see
  `plans/financial-analysis-workspace.md`): the `measure` drawing tool now
  reports what happened over the region it spans, not just the distance between
  its two anchors.
  - `measureRange(from, to, opts?)` creates a persistent measurement and returns
    its region statistics. It is a real `measure` drawing, so it renders, can be
    selected and dragged, stays anchored to its bars through zoom and pan, and
    round-trips through `getState()`/`setState()` with the other drawings (no
    separate state key). `getMeasurements()`, `getMeasurement(id)`, and
    `clearMeasurement(id?)` complete the surface.
  - A measurement reports **two** changes, separately named, because they answer
    different questions: `stats.change` is the instrument's close-to-close move
    over the spanned bars (the figure every other statistic is consistent with),
    and `selection` is the delta between the two anchors the user dragged (what
    the box's height shows, and the right number for a low-to-high swing). They
    agree when the anchors sit on the closes; `analysis: { measure: { snap } }`
    pulls hand-drawn anchors onto the bar values.
  - **Analysis panel**: an on-chart readout of the region statistics (change,
    duration, true high and low, average price and volume, volatility,
    annualized return, max drawdown, and the decline and recovery durations).
    Automatic by default (it appears while a measurement exists and hides when
    the last one is cleared), configurable via `analysis.panel`
    (`position`, `metrics`, `formatters`, `title`, `placeholder`), controllable
    with `showAnalysisPanel()` / `hideAnalysisPanel()` /
    `isAnalysisPanelVisible()`, and suppressible with `analysis: { panel: false }`
    for headless use. Every row carries a `data-metric` attribute for styling.
  - The on-chart measure label is now multi-line and comes from the same engine;
    `analysis.measure.label(stats, { selection, drawing })` replaces it wholesale.
  - New events: `rangeMeasured` (`{ id, from, to, selection, stats, source }`,
    where `source` is `"drag"`, `"api"`, or `"coreRuler"`) and
    `measurementRemoved` (`{ id }`). `rangeMeasured` fires once per **settled**
    change: one drag produces one event, and a plain zoom or pan produces none.
  - **ApexCharts measure-ruler interop.** When a consumer loads the optional
    `apexcharts/features/measure` bundle and sets `chart: { measure: { enabled:
    true } }`, ApexStock supplies `chart.measure.label` from the same statistics
    engine and re-emits the core `measured` event as `rangeMeasured` with
    `source: "coreRuler"`, so both gestures produce one consistent readout.
    ApexStock keeps its own measure drawing as the primary gesture: the core
    ruler's pins live on the chart instance rather than in ApexStock's state, and
    its numbers are geometric only.
  - `Utils.compactNumber(value)` (1.20B / 3.40M / 5.60K), now shared by the
    legend's volume row and the analysis panel.
  See the README "Measuring a region" section and `examples/analysis.html`.

- **Analysis engine: `getRangeStats(from, to)`, `getDrawdown()`, and the
  `ApexStock.stats` static namespace.** Window statistics over the series, as
  the first phase of the financial-analysis workspace (see
  `plans/financial-analysis-workspace.md`).
  - `getRangeStats(from, to, opts?)` returns everything about a selected region:
    absolute and percent change, bar count and calendar span, an annualized
    return, the true high and low, average close and volume, volatility (sample
    standard deviation of log returns, annualized), and the deepest drawdown
    *within* the region with its peak, trough, recovery, and three separate
    durations (`barsToTrough` for the decline, `barsToRecovery` for the
    recovery, `barsUnderwater` for the whole episode). Endpoints may be given in
    either order as a bar index, an epoch-ms `x`, a `Date`, or a date string.
  - `getDrawdown(opts?)` returns per-bar drawdown as a plottable series plus
    every drawdown episode, the deepest, and the current one.
    `basis: "intrabar"` measures each bar's low against the running high.
  - `ApexStock.stats` exposes the whole engine (`rangeStats`, `drawdown`,
    `returns`, `volatility`, `annualize`, `inferPeriodsPerYear`, `align`,
    `baseline`, `rebase`, `relative`) with no chart or DOM required, for
    server-side reports, tests, and workers.
  - `ApexStock.stats.align` is the multi-instrument primitive for comparing
    instruments that do not share a calendar: a configurable x grid (`join`), a
    missing-data policy (`fill`), and a baseline policy (`common` by default, the
    first date every instrument actually has data). A point before an
    instrument's first observation is always `null`, never backfilled.
    `rebase` gives percent-change or "100 = starting value" columns; `relative`
    gives a benchmark spread or ratio, with the benchmark as a role rather than
    a hard-coded symbol.
  - New construction option `analysis: { source, drawdownBasis, periodsPerYear,
    minAnnualizeDays, by }`, overridable per call.
  - Contracts: values are unrounded (the consumer formats), every percent-like
    value is in percent units, and anything the data cannot support is `null`
    with the reason in `warnings`. An annualized return is omitted for spans
    under `minAnnualizeDays` (default 30) rather than extrapolated; an
    annualized volatility is omitted for intraday bars unless `periodsPerYear`
    is supplied; and bar counts are called bars, not trading sessions, because
    ApexStock owns no market calendar.
  See the README "Analysis: range statistics and drawdown" section.
- **Crosshair data-readout API: `getDataAt(index)`.** A read-only, structured
  snapshot at a data-point index: OHLC, volume, change vs the previous close, and
  every active indicator's value across both the main-chart overlays and the
  oscillator panes (`{ name, value, color, pane, key? }`). The programmatic
  complement to the on-chart legend and the `crosshairMove` event: pass the
  event's `dataPointIndex` to build a custom legend, side panel, or tooltip.
  Values are plain numbers (unformatted); unavailable ones are `null` (volume,
  change) or omitted (warm-up). Defaults to the latest bar when the index is
  omitted or out of range.
- **Toolbar customization: a `toolbar` construction option plus `addToolbarItem`
  / `removeToolbarItem` / `getToolbarItems`.** Hide the whole primary toolbar
  (`toolbar: { show: false }`) or individual built-in sections
  (`toolbar: { items: { chartType, indicators, drawing, download } }`, each
  shown by default), and inject custom controls: a button from
  `{ id, title, icon | html, onClick(chart, event) }` or a ready-made `element`,
  placed `left` / `left-start` / `right` and sorted by `order`. Custom items can
  also be added/removed at runtime and carry `.apexstock-toolbar-button` so they
  follow the active theme. See `examples/toolbar.html`.
- **Theme preset pack + `registerTheme`: `setThemePreset(name)` /
  `getThemePreset()`, a `theme: { preset }` construction option, and the statics
  `ApexStock.registerTheme(name, def)` / `ApexStock.getThemePresets()`.** A
  curated, light-first pack of named themes (`paper`, `arctic`, `mint`, `linen`,
  `rose`, `graphite`) layered on the base light/dark modes. Each preset retints
  both surfaces at once: the chart (candles, grid, axis labels, plot background)
  and the chrome (toolbar/dropdowns/legend, via the `--apx-*` family tokens it
  sets on the container); the price lines follow the accent, and the indicator
  palette stays the base mode's. A preset carries its own base mode, survives
  theme/chart-type switches and data updates, is captured by `getState()` (as
  `theme.preset`), and is cleared by `updateTheme()`. Register custom presets
  with any subset of `{ mode, up, down, grid, axis, background, accent }` (the
  rest backfilled from the mode). See `examples/theming.html` and THEMING.md.
- **Primary price-scale modes: `setPriceScale(mode, opts?)` / `getPriceScale()`,
  plus a `priceScale` construction option.** Four modes for the price y-axis:
  `linear` (default), `logarithmic` (native log axis, optional `logBase`),
  `percent` (% change from the first bar or an explicit `base`), and `indexed`
  (index where the baseline = `indexBase`, default 100). `percent` and `indexed`
  are affine relabelings of the axis, so indicators, drawings, annotations, and
  trading price lines stay in true price space and are unaffected; only
  `logarithmic` changes the gridline distribution. The mode persists across
  theme/chart-type switches and `appendData` (the baseline is recomputed from the
  current first bar), is captured by `getState()` (schema v2 gains `priceScale`),
  and emits a `priceScaleChange` event. See `examples/price-scale.html`.
- **Unified `export({ format })` API** over `png` / `svg` / `pdf` / `csv` /
  `json`, returning a `Promise` of a consistent `{ format, blob, url }` (plus
  `text` for data formats). Folds the existing `exportImage` (still available) and
  `exportData` (still available) under one entry point and adds **PDF export**: a
  single-page document with the chart (price + oscillator panes) embedded as a
  raster, built without any external PDF library. `png` still falls back to `svg`
  on browsers that block raster capture. See `examples/export.html`.
- **On-chart data legend: `showLegend` / `hideLegend` / `toggleLegend` /
  `isLegendVisible`, plus a `legend` construction option.** A corner panel that
  reads out the instrument's OHLC, change (vs the previous close), and volume at
  the crosshair (falling back to the latest bar), plus the value of each
  main-chart overlay indicator. Tracks the pointer via the `crosshairMove` event,
  stays in sync as indicators toggle, and is `pointer-events:none` so it never
  intercepts chart interaction. Configurable `position`
  (`top-left`/`top-right`/`bottom-left`/`bottom-right`), `showChange`,
  `showVolume`, `showIndicators`. See `examples/data-legend.html`.
- **`getState()` / `setState()` now persist annotations and trading price lines**
  (schema v2 gains `annotations` and `priceLines`). Combined with the drawings
  and event markers already captured, a saved state now round-trips the full set
  of on-chart overlays. Price lines are captured as declarative config only:
  their interactive callbacks (`onCross` / `onMove` / `onRemove`) are not
  serializable and are re-bound by the consumer after `setState` (e.g.
  `updatePriceLine(id, { onCross })`). Older states migrate automatically.
- **Event markers / timeline: `addEventMarker` / `updateEventMarker` /
  `removeEventMarker` / `clearEventMarkers` / `getEventMarker` /
  `getEventMarkers`.** Time-anchored flags (`earnings` / `dividend` / `split` /
  `news` / `custom`, each with a default glyph + color) that float along the
  x-axis with a hover card. Drawn on a lightweight HTML overlay that reprojects
  through zoom/pan and hides markers scrolled off the visible range. Configurable
  `label`, `color`, `glyph`, `position` (`"top"` / `"bottom"`), and `meta`. Emits
  `eventMarkerAdded` / `eventMarkerUpdated` / `eventMarkerRemoved` /
  `eventMarkersCleared`, plus `eventMarkerHover` / `eventMarkerClick`. Markers are
  captured by `getState()` and restored by `setState()` (state schema v2 gains an
  `eventMarkers` field). See `examples/event-markers.html`.
- **Cross-chart synchronization: `ApexStock.sync(instances, { zoom?, crosshair? })`.**
  Links independent ApexStock instances so panning/zooming one mirrors the
  visible range to the others, and a crosshair on one draws a vertical guide at
  the same x on the others. Returns a handle with `disconnect()`. Built on the
  public event bus + `setVisibleRange` (not ApexCharts' native `group`), with
  echo suppression so there is no feedback loop; the crosshair guide is a
  lightweight per-chart DOM overlay positioned from each chart's own axis.

- **Measurements (and every two-anchor drawing) can be reshaped.** Selecting a
  measure box, trend line, ray or fib now puts a drag handle on each of its two
  anchors: drag one to change what it covers from that end and the statistics
  recompute over the bars it now spans. Previously a measurement could only be
  translated, so its span was frozen at whatever created it and re-measuring
  meant deleting and redrawing. Dragging the body still translates with the span
  intact, which is deliberate: that is how a measured move is projected onto a
  later breakout. A `locked: true` drawing shows no handles.
- **`rangeChanging`, a per-frame companion to `rangeChange`.** `rangeChange`
  keeps its once-per-gesture semantics (the right rhythm for fetching data or
  writing the range to a URL); `rangeChanging` fires on every animation frame of
  an in-progress zoom or pan, with the same payload and `source: "live"`, for
  overlays that have to stay glued to the axis while the gesture runs. See
  [Tracking a gesture](README.md#tracking-a-gesture).

### Changed

- **BREAKING: the `apexcharts` peer requirement is now `^7.1.0`** (was
  `^6.7.0`). Two reasons. The declared range had gone stale: it did not admit
  the 7.x line that every example, fixture, and e2e run here actually loads, so
  the suite was validating a combination the manifest forbade. And the crosshair
  fix above lives in ApexCharts 7.1.0, so a correct crosshair on a zoomed chart
  with indicators is not available below it. Run `npm install apexcharts@^7.1.0`
  when upgrading. The three framework wrappers carry the same requirement.
- **The price crosshair label now matches the date chip.** ApexCharts draws the
  price (y) readout and ApexStock draws the date (x) one, so nothing kept them in
  step: the date chip was redrawn as a filled cell and the price label stayed a
  white pill with a hairline border. It is restyled here by setting ApexCharts'
  four `--apx-axt-*` tokens, which its pointer triangle also derives its colors
  from, so the whole label retints with no geometry to override. Both readouts
  resolve the same `--apexstock-*` tokens, so they follow a mode change and a
  theme preset together.
- **The example set no longer ships two demos of the same thing, twice over.**
  `theming.html` and `theme-presets.html` covered two halves of one story and
  are now a single page showing all three theming paths (modes, presets, CSS
  token overrides) on one chart, including a preset the page registers itself
  with `ApexStock.registerTheme()`. `advanced.html` and `timeframe.html` both
  demonstrated period-plus-interval, the former through a 700-line controller
  class predating the public API; `timeframe.html` now covers both, built on
  `setVisibleRange()` and `ApexStock.aggregateOHLC()`, and makes the point the
  pair of them blurred: range and interval are independent.
- **The x-axis crosshair readout has been redrawn.** ApexStock turns ApexCharts'
  x-axis and its tooltip off and draws both itself, so this is ApexStock's own
  chip. It was a pale bordered box (`#eceff1` with a `#90a4ae` outline) pinned to
  one palette. It is now a filled cell spanning the axis strip: the fill is the
  text color and the text is the surface color, so it inverts with the theme and
  follows a theme preset's `--apx-fore` / `--apx-surface`. Set in tabular
  figures, because the value changes on every pointer move and proportional
  digits made the chip resize under the cursor. Axis tick labels now read muted
  rather than at full text strength.
- **The default comparison baseline is now `"common"`, not each instrument's own
  first point.** With more than one instrument, or one whose history starts
  before or after the primary's, the previous default made each line start at 0%
  on a different date, which quietly overstated the newest listing. The old
  behavior is one option away (`setComparisonOptions({ baseline: "own" })`) and a
  single instrument on a matching calendar renders identically either way.
- **A comparison instrument may no longer take the primary series' name.**
  `addComparison({ name })` refuses the name of `series[0]` (and the reserved
  `"__primary__"`), which previously filtered the price series off the chart.

### Fixed

- **The crosshair drifted off the cursor on a zoomed chart with indicators.**
  Fixed upstream in ApexCharts (`tooltip/Utils.getNearestValues`), with a guard
  added here: an indicator's warm-up period is a run of leading nulls, and the
  hovered bar was resolved against a null-stripped copy of the series, so each
  chart landed short by its own warm-up length. The error is one bar-width per
  warm-up bar, which hid it at full extent and grew it without bound on zoom
  (259px three wheel notches in, 2056px at nine). Because the warm-ups differ,
  the main chart and each oscillator pane disagreed with each other, and the
  date chip, which mirrors the main crosshair, inherited the error and pinned
  itself to the edge of the axis strip. Carried by the `apexcharts@^7.1.0` peer
  below; `test/e2e/pane-sync.spec.js` now asserts the panes agree on screen at
  every zoom level, not just that they share an x-window.
- **A bottom-corner data legend had its lower rows sliced off.** The panel is
  positioned inside the widget, whose bottom band is the custom x-axis strip, so
  `bottom-left` and `bottom-right` placed it inside the date axis. The strip is
  opaque and painted far above the legend, so whatever fell in the overlap was
  simply not drawn: with two overlay indicators, an entire indicator row and the
  panel's own border went missing, with nothing to suggest a row was there at
  all. A bottom corner now clears the strip, so it means the bottom of the plot.
  The offset is measured from the rendered strip on each rebuild rather than
  assumed, and the top corners are untouched.
- **The crosshair's date chip was positioned in the wrong coordinate space.** It
  was placed at the crosshair's `x1`, which is an offset inside ApexCharts' plot
  group, but the chip lives in the custom axis strip, whose box starts at the
  widget's left edge. The two only coincide when nothing is drawn to the left of
  the plot, so any left-hand y-axis shifted the chip left by the width of the
  gutter: a few pixels normally, and over 140 on a comparison chart, which
  stacks a percentage axis and a price axis there. The chip is now placed by
  measuring the rendered crosshair, which is origin-independent, and it clamps
  against the strip rather than the plot so it is never clipped at either end.
- **Rebasing a comparison threw away the zoom.** `Comparison.reapply()` rebuilds
  the series, and a series update clears `xaxis.min`/`max` and refits to the
  whole data extent, so adding or removing an instrument, or switching mode,
  snapped a zoomed chart back to its full history and desynced the indicator
  panes (separate charts a series update does not reach). Worst under
  `baseline: "visible"`, where a zoom is what triggers the rebase: the gesture
  undid itself, leaving the chart at full extent while the leaderboard still
  described the window that had been asked for. The window is now restored after
  the rebuild, across the panes too, and only when the chart was genuinely
  zoomed, so an instrument whose history reaches further back than the primary's
  still widens the view instead of being clipped to it.
- **The bottom-most y-axis label was sliced in half.** The custom x-axis strip
  was pulled up over the plot with a hard-coded `margin-top: -15px`, closing the
  band ApexCharts reserves below the grid for x-axis labels. That band is not
  empty even with those labels turned off: a y-axis label is centred on its
  gridline, so the lowest one hangs half its height into it, and the strip's
  opaque background cut it in two. Most visible with a secondary axis, where
  both scales lost their bottom label. The strip now sits in normal flow, which
  also makes the widget exactly the height it was asked for rather than 15px
  short.
- **The chart container kept its construction-time surface.** It was painted
  inline from `colors.toolbar.background`, which is not preset-aware and, being
  written once, could not follow a later `updateTheme()` or `setThemePreset()`:
  a chart switched to dark kept a white container around it. The same inline
  color was also written onto the container's PARENT, an element the consumer
  owns, overriding their own stylesheet and then going stale (the theming
  example had to repaint its card by hand to compensate). The surface now comes
  from the stylesheet, keyed off a new `apexstock-chart` marker class on the
  container, so it follows both the mode and a preset's `--apx-surface`. The
  wrapper keeps its mirrored theme class (a host card styles itself from it) and
  that mirror is now re-applied on every theme change instead of only at
  construction.
- **The custom x-axis stayed in the light palette after `updateTheme("dark")`.**
  Its surface and top rule were assigned inline at construction from
  `colors.toolbar`, which runs once, so a dark chart kept a white band under it
  for the life of the instance. Tick colors had the mirror-image problem: they
  were read per render, so they only caught up on the next zoom or pan, leaving
  near-black labels on the dark strip until then. Both now come from the
  stylesheet, which also means a theme preset retints the axis, something a
  value copied out of `colors.toolbar` never did.
- **The x-axis crosshair printed a time on daily data.** The label was hard-coded
  to `MMM DD, YYYY HH:mm`. A daily series carries one timestamp per bar, so the
  time was noise; with bars stamped at UTC midnight and read in any other zone it
  was wrong, labelling a bar that is simply March 5th as "Mar 05, 2024 05:30".
  The format is now chosen from the data's own bar spacing (not the zoom level,
  since minute bars are still minute bars when zoomed out to a year): intraday
  series keep the time, daily and coarser ones do not.
- **A moved measurement reported the move it was created on.** With
  `analysis.measure.snap`, the box is drawn on the bar values while the raw
  anchors keep whatever they were dragged to. A move translates those raw
  anchors, so their delta survives by construction, but `selection` was read
  from them rather than from the drawn geometry: drag a box off a -24% decline
  onto a rise and the on-chart label still read `-39.13 (-24.62%)` over a
  stretch that had gained 16%. The selection is now read from the coordinates
  the box is drawn at, restoring the documented invariant that with `snap` on it
  agrees with `stats.change`. Unsnapped measurements are unaffected: there, a
  translation genuinely does preserve the dragged delta.
- **Selecting a drawing made it undraggable.** The selection outline is drawn on
  top of the element it surrounds and carries `pointer-events="none"`, but a
  blanket `pointer-events: all` on overlay shapes beat that presentation
  attribute, so the outline swallowed every click and drag meant for the
  element underneath.
- **The style popup opened on top of the drawing it belonged to.** It is ~220px
  wide and anchored at the pointer, which is on the drawing, so it covered the
  selection (including its new resize handles). It is now placed clear of the
  element's box: below, above, right or left, whichever fits inside the chart.
- **The chart's chrome lagged a mouse-wheel zoom by ~135ms.** ApexCharts
  re-renders the plot on every animation frame of a wheel or pinch zoom, but its
  `zoomed` callback is deliberately once-per-gesture and arrives ~150ms after the
  last wheel notch. Everything ApexStock draws *around* the plot hung off
  `zoomed`/`scrolled` alone, so during a scroll the candles moved while the
  custom x-axis, the event markers, the draggable price-line handles and any
  linked chart stood still, then all snapped into place once the gesture ended.
  Measured over a 12-notch gesture: the plot redrew 12/12 frames and the x-axis
  repainted 0 of them, once, 135ms late.

  The chrome now also tracks ApexCharts' per-frame `updated` signal, guarded on
  the x-window having actually moved, so it follows the gesture frame by frame
  (12/12, ~1.3ms of work for the whole gesture) and the settled callback no
  longer repeats work the live path already did. `rangeChange` still fires once
  per gesture; the per-frame signal is the new `rangeChanging`. Drag-panning was
  never affected, because ApexCharts' pan path does report `scrolled` per move.

  Two related wastes went with it: a linked chart was re-zoomed to the window it
  was already showing when a gesture settled, and drawing overlays repositioned
  on a 300ms timer scheduled once per frame, so they queued one redraw per frame
  and each landed 300ms after the geometry it measured. The reposition is now
  coalesced into a single animation frame.
- **`getDrawdown()` ignored `analysis.drawdownBasis`.** The chart-level
  convention is spelled `drawdownBasis` (alongside `source` and
  `periodsPerYear`) while the engine takes `basis`, and the method passed the
  options through untranslated, so a chart configured for the conservative
  intrabar basis still got close-against-close from `getDrawdown()`.
  `getRangeStats()` was unaffected. An explicit per-call `basis` still wins.
- **`analysis` construction options were partly ignored.** The option object was
  assigned to the instance *after* the managers that read it were constructed, so
  the entire `analysis.panel` config (position, metrics, formatters, title, and
  `panel: false`) was silently dropped. It is now assigned before any manager is
  built.
- **Drawing-toolbar icons no longer render undersized.** The tool `<button>`s
  never zeroed their native user-agent padding, and with `box-sizing: border-box`
  that padding shrank the 32px button's content box and squished each icon to
  ~18px wide. Zeroing the padding (plus a bump to a 20px glyph, heavier stroke,
  and a touch more spacing) makes them render at full size and read clearly next
  to the color swatch and dropdowns.

## [0.4.0] - 2026-08-10

### Changed

- **ApexCharts peer dependency bumped to `^6.7.0`** (from `^5.15.0`). ApexStock
  now targets ApexCharts 6.x; consumers should upgrade their ApexCharts install
  accordingly.
- **Indicator display labels are now title-cased per word** (e.g. "Bollinger
  Bands", "Stochastic Oscillator" instead of "Bollinger bands"). Affects the
  dropdown labels and `listIndicators()`/`getIndicator()` `label` fields;
  indicator keys and series names are unchanged.
- **Multiple oscillator panes can now be active at once.** The previous
  one-oscillator-at-a-time cap is lifted: the indicators dropdown treats
  oscillators as independent toggles (like overlays), so RSI + MACD + Volume can
  be stacked together. Each oscillator gets its own pane and the panes share the
  indicator area evenly (auto-resized on add/remove). Adding a new oscillator no
  longer evicts the current one. Multiple oscillators round-trip through
  `getState`/`setState`.

### Added

- **Programmatic drawing API (data-space, price/time-anchored).** New instance
  methods `addDrawing(config)`, `updateDrawing(id, patch)`, `removeDrawing(id)`,
  `clearDrawings()`, `getDrawing(id)`, and `getDrawings()`. Drawings are anchored
  in data coordinates (price/time) and re-project through zoom/pan/resize like a
  mouse-drawn shape. Supported types: `trendline` (alias `line`), `ray`,
  `horizontalLine` (alias `hline`), `verticalLine` (alias `vline`), and
  `rectangle` (alias `zone`), `fibRetracement` / `fibExtension` (Fibonacci
  level lines between two anchor prices, with configurable `levels` and
  `showLabels`), and `measure` (a box labeled with the price change, percent
  change, and bar count, tinted by direction). Each takes `points: [{x, y}]`
  plus optional `color`, `width`, `fill`, `fillOpacity`, `dashArray`, `locked`,
  and `visible`. A `snap` option (`true` or `"open"` / `"high"` / `"low"` /
  `"close"`) snaps points to the nearest bar's OHLC values. The line-family
  drawings (trend/ray/level/time/fib/measure) are also draggable in the UI.
  `getDrawings()` also reports shapes made with the mouse toolbar. Adding,
  patching, removing, and clearing drawings emit `drawingAdded` / `drawingUpdated`
  / `drawingRemoved` / `drawingsCleared` events.
- **Interactive mouse tools for the anchored drawings.** The drawing toolbar now
  includes ray, horizontal line, vertical line, Fibonacci retracement, and measure
  tools alongside the existing freehand tools, so the anchored types can be drawn
  by dragging on the chart (not only via `addDrawing()`). They share the same
  data-space model, so mouse-drawn ones reproject, drag, serialize, and appear in
  `getDrawings()` identically. The former "Line" tool is now labeled "Trend line".
- **Custom drawing tools via `ApexStock.registerDrawingTool(name, def)`.** Register
  a new data-space drawing type globally (the drawing-layer analogue of
  `registerIndicator`); `def.render(data, helpers)` returns an SVG element from
  the drawing's data-space record, with `helpers` exposing the data<->screen
  projection. Afterwards `addDrawing({ type: name, points, ...customFields })`
  creates it, and it reprojects, drags, and serializes like a built-in. Custom
  types may not shadow built-ins; pass `overwrite: true` to replace one.
- **State serialization now persists drawings (schema v2).** `getState()`
  captures the full data-space drawing set and `setState()` restores it
  losslessly; `ApexStock.STATE_VERSION` is now `2`. Older v1 states migrate
  forward automatically (drawings default to empty).
- **Three new studies: ATR, Donchian Channels, Keltner Channels.**
  - **ATR (`"atr"`)** - Average True Range volatility as an oscillator pane
    (Wilder-smoothed true range, `period` default 14).
  - **Donchian Channels (`"donchian channels"`)** - a band overlay of the
    highest high / lowest low over a trailing `period` (default 20).
  - **Keltner Channels (`"keltner channels"`)** - a band overlay of an EMA
    midline offset by `multiplier * ATR` (`emaPeriod` 20, `atrPeriod` 10,
    `multiplier` 2).
  Each ships with a streaming twin (exact under `appendData()`; Keltner composes
  the EMA + ATR steppers), round-trips through `getState`/`setState`, and
  appears in `listIndicators()` and the dropdown like the built-ins.
- **VWAP indicator (`"vwap"`).** Volume-weighted average price as a main-chart
  overlay, cumulative from the first bar: `sum(price*volume)/sum(volume)`, where
  `price` is the typical price `(high+low+close)/3` (`source: "hlc3"`, default)
  or the close (`source: "close"`), e.g. `updateIndicator("vwap", { source:
  "close" })`. Volume-less bars contribute 0 (the line uses the price until
  volume accrues). Ships with a streaming twin, so it stays exact under
  `appendData()` in O(1), and it round-trips through `getState`/`setState` and
  appears in `listIndicators()` like the built-ins. Heavily requested; a common
  gap. Session-anchored resets (per trading day) are a planned follow-up.
- **`llms.txt` (agent-readable API surface).** A machine-readable summary of
  ApexStock at the repo root (and shipped in the npm tarball) following the
  llmstxt.org convention: setup, the data-point shape, the public `ApexStock`
  API grouped by area, event names and payloads, indicator keys, and the
  framework wrappers, so an LLM/coding agent can drive the library accurately.
- **Programmatic export: images and data (`exportImage` / `exportData`).**
  `exportImage({ format: "png" | "svg", scale, download, filename })` returns a
  `Promise<{ format, blob, url, fallback? }>`. **PNG now produces a real raster**
  by compositing the price chart and any oscillator panes via each ApexChart's
  native `dataURI()` (pure SVG, so the canvas isn't tainted); browsers that
  can't rasterize fall back to SVG and set `fallback: true`. SVG remains a full
  vector snapshot. `exportData({ format: "csv" | "json", range: "all" |
  "visible", includeVolume, raw, pretty, download, filename })` serializes the
  OHLC series (columns `time, open, high, low, close[, volume]`; ISO-8601 time
  by default) and round-trips through `ApexStock.fromCSV`. The toolbar download
  button now uses this path (real PNG, with the SVG fallback). Backed by a new
  `DataExport` helper and a reworked `Export` module. See the README "Export"
  section.
- **Optional ApexCharts injection.** ApexStock no longer forces you to assign
  `window.ApexCharts` in a bundler/framework app. Pass the imported constructor
  per instance (`new ApexStock(el, options, { ApexCharts })`) or register it
  once app-wide (`ApexStock.setApexCharts(ApexCharts)`). Resolution order is
  per-instance injection → app-wide default → the `window.ApexCharts` global, so
  the existing global path (script tags) keeps working unchanged. The resolved
  constructor is used for the oscillator panes too. The "not found" error now
  spells out all three options. The React/Vue/Angular wrappers expose it as an
  optional `apexCharts` prop/input that is forwarded at mount. See the README
  "Using a bundler" section.
- **Data adapters (`ApexStock.normalize` / `ApexStock.fromArrays` /
  `ApexStock.fromCSV`).** Convert the common real-world shapes into the
  `{ x, y: [open, high, low, close], v? }` point shape without hand-mapping:
  arrays of objects/tuples (`normalize`), parallel column arrays (`fromArrays`),
  and CSV text (`fromCSV`). Columns are matched by case-insensitive alias
  (`date/time` -> x, `o` -> open, `vol` -> volume, ...) with an optional
  `mapping` override; only `close` is required (missing OHLC is derived from it).
  `fromCSV` handles quoted fields, embedded delimiters, headerless data, custom
  delimiters, and CRLF/LF endings. Output is validated and time-sorted (reusing
  the render pipeline's cleaning). Backed by a new `DataAdapter` helper
  (`src/utils/DataAdapter.js`). See the README "Data adapters" section.
- **Comparison mode (`addComparison` / `removeComparison` / `clearComparisons` /
  `getComparisons` / `setComparisonMode` / `getComparisonMode`).** Overlay
  additional instruments (e.g. AAPL vs MSFT vs SPY) as lines on a dedicated
  **secondary y-axis**, so differing price scales never distort the primary
  candlestick. Two modes: `"percent"` (default) shows indexed performance —
  each instrument as % change from its first point — and `"absolute"` shows raw
  prices. Comparisons persist across zoom, theme, chart-type switch, indicator
  toggles, and `appendData` (the multi-axis binding is rebuilt safely around
  each). Backed by a new `Comparison` manager (`src/overlays/Comparison.js`).
  See the README "Comparison mode" section.
- **Data-space annotation API (`addAnnotation` / `updateAnnotation` /
  `removeAnnotation` / `clearAnnotations` / `getAnnotation` / `getAnnotations`).**
  Place horizontal/vertical lines, bands, point markers, and text at data
  coordinates (price/time): `type` is `"yLine"`, `"yBand"`, `"xLine"`,
  `"xBand"`, `"point"`, or `"text"`. Distinct from the freehand drawing tools
  (screen space) and the trading price lines. Annotations are id-based, persist
  across update/theme/chart-type switches (re-applied like trading overlays),
  and are removed by id so they never disturb price lines or indicator
  annotations. Backed by a new `Annotations` manager
  (`src/overlays/Annotations.js`). See the README "Annotations" section.
- **Programmatic indicator params (`updateIndicator(key, params)` /
  `setIndicatorParams(key, params)`).** Configure an indicator without the
  settings popover, e.g. `updateIndicator("rsi", { period: 21 })`. The two-arg
  form sets params and ensures the indicator is active (it never toggles it
  off): an inactive indicator is added with the params; an active one is
  recomputed in place (data + streaming state), preserving zoom. This also makes
  overlay periods (e.g. moving average) configurable for the first time. The
  one-arg `updateIndicator(key)` keeps its toggle behavior.
- **Visible-range accessors (`getVisibleRange()` / `setVisibleRange(min, max)`).**
  Read the currently visible x-window (the same values the `rangeChange` event
  reports) or set it across the main chart and every indicator pane (fires
  `rangeChange`, like an interactive zoom). Handy for lazy-loading data for the
  visible window or syncing an external control.
- **Indicator introspection (`listIndicators()` / `getIndicator(key)`).**
  Enumerate every available indicator (built-in + custom) with its metadata and
  live state — `key`, `label`, `type` (`"overlay"`/`"oscillator"`), `kind`,
  `builtin`, `active` (on this instance), `streamable`, and current `params` —
  for building custom indicator pickers and settings panels. `getIndicator` is
  case-insensitive and returns null for unknown keys. See the README
  "Introspecting indicators" section.
- **Custom indicators (`ApexStock.registerIndicator(name, def)`).** Register your
  own indicators without forking — they work with `updateIndicator(key)`, appear
  in the indicators dropdown, and round-trip through `getState`/`setState`. A
  declarative form (`{ type: "overlay"|"oscillator", calc(series, params),
  defaultParams, colors, yaxis, chartOptions, ... }`) covers most cases; `calc`
  may return one aligned line, a named multi-line map, or ready-made ApexCharts
  series. An advanced form (`{ kind, build/apply/remove }`) plugs a raw registry
  entry in verbatim. An optional `stream` twin (`{ seed, step, render }`) enables
  incremental `appendData()` updates; without one, custom indicators are
  recomputed from the full series on append (still exact). The previously
  internal indicator registry (`INDICATOR_REGISTRY`) and streaming map
  (`STREAM_MAP`) now have public registration surfaces
  (`IndicatorHandlers.register`, `IndicatorStep.register`). See the README
  "Custom Indicators" section.
- **State serialization (`getState()` / `setState()`).** Capture the chart's
  configurable state as portable, schema-versioned JSON (theme mode, active
  chart type, active indicators with their params, and the visible x-range) and
  restore it later, so a user's layout survives a reload or moves between
  sessions/devices. `getState()` returns a `JSON.stringify`-safe object;
  `setState(state)` reconciles theme, chart type, indicators (+params), the
  toolbar selection, and zoom, and accepts any supported version (older states
  are migrated internally; `ApexStock.migrateState(state)` and
  `ApexStock.STATE_VERSION` are also exposed). Backed by a new internal
  `StateSerializer` (`src/core/StateSerializer.js`), the serialization backbone
  that later releases extend (drawings, trading overlays, event markers, panes).
  Drawings and trading price lines are intentionally not part of v1 (they carry
  non-serializable callbacks). See the README "State Persistence" section.
- **Public event API.** Subscribe to chart events with `on(name, handler)`
  (returns an unsubscribe function), plus `off(name, handler?)`, `once(name,
  handler)`, and `emit(name, payload)`. Four built-in events are emitted:
  `crosshairMove` and `click` (`{ dataPointIndex, seriesIndex, x, ohlc, volume,
  nativeEvent }`, with `dataPointIndex: -1` and null fields when the pointer is
  not over a candle), `rangeChange` (`{ min, max, source }` where `source` is
  `"zoom"`, `"pan"`, or `"reset"`), and `indicatorToggle` (`{ key, active }`).
  Subscribing is safe before `render()`; all subscriptions are dropped on
  `destroy()`. See the README "Events" section. Backed by a new internal
  `EventEmitter` (`src/core/EventEmitter.js`).

### Fixed

- **`destroy()` now fully tears the chart down (no leaks on SPA unmount).**
  Previously `destroy()` left the underlying ApexCharts instances alive and
  several `window`/`document` listeners registered, so unmounting/remounting in
  a single-page app (the framework wrappers, or manual use) leaked listeners,
  observers, and detached DOM over time. `destroy()` now: destroys the main
  chart and every oscillator-pane ApexCharts instance; removes all listeners and
  observers added by the axis, drawing tools, chart-type switch, overlay/event/
  interaction managers, the element popup, and the indicator dropdowns (several
  of which were previously anonymous and unremovable); drops the shared
  stylesheet; and clears all event subscriptions. It is now idempotent and safe
  to call before `render()` or more than once (e.g. React StrictMode). Also
  hardened `syncOverlayPosition` against a pending post-`destroy()` timer firing
  on detached DOM. Guarded by new mount/unmount leak tests.

## [0.3.1] - 2026-07-17

### Fixed

- **Chart-type switch duplicated the candles when the price series was not named
  `"Price"`.** `ChartSwitch` identified the price series by a hard-coded name
  (`"Price"` / `"Heikin-Ashi"` / `"Renko"`) when deciding which existing series
  were indicators to carry across a switch. A series with any other name (e.g. a
  ticker like `"AAPL"`) was mistaken for an indicator and kept, so switching to
  Heikin-Ashi (or any other type) added a second candlestick series alongside
  the original: every candle rendered duplicated side by side, and the duplicate
  persisted (and compounded) on subsequent switches. The price series is now
  identified by position (index 0, with overlays appended after it), and its
  user-supplied name is preserved across switches.
- **`appendData()` did not stream into a price series that was not named
  `"Price"`.** The streaming path matched the price series by the same
  hard-coded `"Price"` name, so a renamed series (e.g. a ticker) silently
  stopped receiving new candles on `appendData()`. It is now matched by position
  (index 0), consistent with the chart-type-switch fix above. Streaming while a
  non-candlestick transform (Heikin-Ashi, Renko, line, ...) is displayed remains
  unsupported (unchanged behavior); switch back to candlestick/OHLC to stream.

### Changed

- **`update()` refreshes indicators in place on a series-only change.** Previously
  every data `update()` tore down and recreated each active indicator, destroying
  and recreating oscillator panes (a fresh ApexCharts instance + render per pane).
  Now a series-only update recomputes indicator data and pushes it into the
  existing overlays and oscillator panes in place (no teardown), preserving zoom
  and re-seeding streaming state. Theme changes still do a full rebuild (they also
  restyle pane chrome). Measured in a browser, `update()`-per-tick with an active
  oscillator dropped from ~590ms/bar to ~190ms/bar.

### Added

- **Real-time streaming via `appendData()`.** A new incremental path appends a
  bar (or replaces a forming one) and updates the price candles, every active
  overlay and oscillator pane, the volume pane, and the x-axis in
  O(active indicators x small tail) instead of the full teardown/rebuild
  `update()` performs (no `normalizeOHLC` over all history, no memoized full
  indicator recompute, no pane destroy/recreate). API:
  `appendData(point | point[], { view, maxPoints, updateLast })` where
  `view: "follow" | "preserve"` rides the right edge or keeps the current zoom
  window, `maxPoints` caps a rolling window (running indicators keep their carried
  state, so values reflect all history seen, not the trimmed buffer), and
  `updateLast` replaces the last bar for a forming candle. Backed by exact
  streaming twins for all 17 indicators (`IndicatorStep`); ADX and TSI run as O(1)
  running state. Measured ~12-14x faster than `update()`-per-tick in a browser.
  A forming candle's close commits in O(1) (no full re-seed). The README
  documents the options and tick-aggregation recipes (append completed bars, or
  keep a forming candle live via `updateLast`). See `examples/streaming.html`.
- **Trading overlays (price lines).** Order lines, stop-loss, take-profit, and
  alert lines as horizontal y-axis annotations on the main chart, via
  `addPriceLine`, `addOrderLine`, `addStopLoss`, `addTakeProfit`, `addAlert`,
  `updatePriceLine`, `removePriceLine`, `clearPriceLines`, `getPriceLine`, and
  `getPriceLines`. Each line takes a price, optional label, side (buy/sell),
  color, dash, width, and label position; colors default from a new themeable
  `colors.tradingOverlays` group. Lines persist across `update()`, theme change,
  chart-type switch, and streaming appends. See `examples/trading-overlays.html`.
  Interactivity (opt-in per line): `draggable` enables drag-to-reprice (fires
  `onMove({id, price})` on drop), `closable` adds a click-to-remove ✕ button
  (fires `onRemove({id})`), and `onCross({id, type, price, direction, bar})`
  fires when a newly-closed bar (from `appendData`) crosses the line.

### Fixed

- `updateTheme()` no longer throws: it called `this.zoomControls.updateTheme`
  without checking the method exists (the zoom control restyles via CSS theme
  classes and exposes no such method). Guarded like the sibling calls.
- README: corrected the OHLC candle shape in the examples to
  `{ x, y: [open, high, low, close], v? }` (a single `y` array, not flat
  `o`/`h`/`l`/`c` keys — the latter were silently dropped by `normalizeOHLC`),
  and documented the ApexCharts-as-global requirement. Following the old example
  produced an empty chart.

## [0.2.0] - 2026-06-22

### Added

- **Framework wrappers (separate packages).** Thin, typed component wrappers
  now live under `packages/`: `react-apexstock`, `vue-apexstock`, and
  `ngx-apexstock`. Each wraps the imperative `ApexStock` class for its framework
  (create on mount, forward prop/input changes to `update()`, tear down on
  unmount), exposes the instance via a ref, ships its own types/README and a
  runnable browser demo, and peer-depends on this core. They are versioned and
  published independently of `apexstock`.
- **Consumer theming API (no stylesheet fork).** The toolbar/UI chrome is fully
  styled with `--apexstock-*` custom properties; you can now retheme any of it
  by overriding those tokens instead of forking the CSS. New `THEMING.md`
  documents all 36 tokens (light palette, dark palette, accent, sizing) and a
  reliable override recipe (`.apexstock-theme-light [class^="apexstock-"] { … }`,
  specificity `0,2,0`, so it wins regardless of stylesheet load order). A
  copy-ready starting point ships as `apexstock/theme-template.css`
  (`dist/themes/apexstock-theme-template.css`), and `examples/theming.html`
  demonstrates a full custom palette with a light/dark toggle. Covered by an
  e2e test asserting overridden tokens reach the rendered controls, plus a
  visual baseline.
- **End-to-end + visual-regression tests (Playwright).** A new `test/e2e` suite
  drives a deterministic fixture (animations disabled, fixed data) in a real
  browser: the toolbar renders all control groups, the candlestick bodies draw,
  the chart-type dropdown switches type, and a trendline can be drawn on the
  overlay. Two committed visual baselines (toolbar + chart) guard against
  styling/layout regressions, with a small per-pixel tolerance for cross-machine
  font rendering. Run with `yarn test:e2e`; regenerate baselines intentionally
  with `yarn test:e2e:update`. Baselines are generated on the maintainer's
  machine — review diffs rather than blindly accepting churn.
- **Expanded unit coverage for the DOM-heavy modules' logic**: the Heikin-Ashi
  and Renko conversions (`ChartSwitch`) and the x-axis timestamp helper
  (`XAxis`) now have focused tests, plus indicator edge-case and
  `Utils.normalizeOHLC` suites.
- **SSR / import-time safety.** The library is now verified import-safe in a
  Node/server environment — importing `apexstock` (and its transitive deps and
  the CSS-injection shim) touches no `window`/`document` at module load, and the
  pure `ApexStock.aggregateOHLC` / `ApexStock.INTERVALS` helpers run
  server-side. Rendering still needs a DOM: constructing an `ApexStock` without
  one now throws a clear, actionable error ("No DOM is available … create the
  chart on the client") instead of a cryptic `document is not defined`. Covered
  by a node-environment test suite (`test/ssr.test.js`).
- **Time-frame aggregation**: `ApexStock.aggregateOHLC(series, interval)` rolls
  fine-grained candles up into a coarser time frame (`1m`,`5m`,`15m`,`30m`,`1h`,
  `2h`,`4h`,`12h`,`1d`,`1w`,`1M`) — open = first, high = max, low = min,
  close = last, volume summed. UTC/epoch-aligned buckets (`1w` Monday-anchored,
  `1M` by calendar month); accepts timestamp/`Date`/date-string `x`; pure (no
  mutation). `ApexStock.INTERVALS` lists the accepted keys. See
  `examples/timeframe.html` for an interval switcher wired to `update()`.
- **Large-dataset performance options pass through to the whole stock chart.**
  `chart.dataReducer` (zoom-aware LTTB / OHLC downsampling) and
  `chart.zoom.autoScaleYaxis` (rescale Y to the visible window) — both native
  ApexCharts v5 options — now reach the main chart *and* the indicator panes,
  so a multi-thousand-candle chart decimates consistently across panes and the
  Y-axis tracks the zoomed range. See `examples/large-dataset.html` (4,000
  candles → ~300 rendered per view). `autoScaleYaxis` defaults on; both are
  overridable per chart.
- **Indicator registry**: technical indicators are defined in a single
  `INDICATOR_REGISTRY` (overlay | oscillator | custom). Adding an indicator is
  one registry entry; the available-indicator config is derived from it.
- **Keyboard accessibility**: the indicator **and** chart-type dropdowns are now
  fully keyboard operable (ARIA listbox pattern) — the trigger is focusable and
  responds to `Enter`/`Space`/`ArrowDown` to open; `↑`/`↓`/`Home`/`End` move
  between options via a roving tabindex; `Enter`/`Space` selects; `Esc` closes
  and returns focus to the trigger; `Tab` closes. On the drawing canvas, `Esc`
  cancels an in-progress drawing and deselects the selected element (`Delete`/
  `Backspace` already removed it). Builds on the existing ARIA roles/labels
  (`aria-expanded`/`aria-selected` kept in sync) on the zoom controls, drawing
  toolbar, and dropdowns.
- **Standalone `dist/apexstock.css`** (in addition to the inlined CSS), exposed
  via the `apexstock/apexstock.css` export subpath.
- `CONTRIBUTING.md` with an architecture overview and the testing approach.
- **TypeScript type definitions**: shipped `.d.ts` files (generated from JSDoc
  via `tsc`, no TS rewrite). Core domain types live in `src/types.js`
  (`OHLCPoint`, `Series`, `StockChartOptions`, `IndicatorConfig`,
  `IndicatorPoint`, `ThemeMode`, `ZoomState`); the public `ApexStock` API and
  all `Indicators.*` methods are annotated. `package.json` now exposes `types`
  and a `types` export condition (`dist/types/ApexStock.d.ts`). New scripts:
  `build:types` and `typecheck`; `build` now also emits declarations.
- **Production-readiness foundation**: ESLint (flat config) + Prettier, a Vitest
  test suite (unit coverage for all indicator math plus an ApexStock construction
  smoke test), and a GitHub Actions CI pipeline (`install → lint → test → build`)
  on Node 20.x and 22.x.
- `Utils.rafThrottle()` helper for coalescing high-frequency events into one
  update per animation frame.
- `Utils.log` / `Utils.warn` / `Utils.error` logger wrapper with a `Utils.silent`
  flag so consumers can suppress non-error library output.
- Validation guards at the `ApexStock` constructor boundary that throw clear,
  actionable errors for an invalid container, a missing `ApexCharts` global, or
  malformed `chartOptions`/series data.
- `package.json` `exports` map, `sideEffects: false`, and a `browserslist` field.

### Changed

- **BREAKING: the `apexcharts` peer dependency is now `^5.15.0`** (was `^4.7.0`).
  v5 carries the candlestick/large-dataset performance fixes and changed some
  config handling (e.g. it no longer back-fills an explicit `theme: undefined`),
  which is the version the library is now built and verified against. Note:
  ApexStock relies on ApexCharts' annotations, toolbar, and zoom features, so
  consumers must use the **full** `apexcharts` bundle (the default import) — a
  v5 tree-shaken sub-entry would silently drop Fibonacci annotations and the
  zoom controls.
- **Licensing & watermark now come from the shared `apex-commons` package**
  instead of being duplicated in-tree. `ApexStock.setLicense()` delegates to
  `apex-commons`' `LicenseManager` (which adds domain-locking and a more robust
  key parser), and the licensing watermark is the shared `apex-commons` overlay.
  The local `src/licensing/LicenseManager.js` and `Watermark.js` were removed,
  along with the now-unused `.apexstock-watermark` CSS. `apex-commons` is bundled
  inline, so the standalone builds remain self-contained. Note: the watermark
  changed from the small "Powered by apexcharts.com" corner badge to the shared
  repeating-diagonal overlay.
- **Modernized the toolbar UI**: replaced the inconsistent Unicode-glyph/emoji
  drawing-tool icons with a consistent monochrome SVG icon set (theme-aware via
  `currentColor`); refreshed buttons, dropdowns, color/width inputs, and the
  zoom control (pill); softened the toolbar divider; added keyboard focus rings;
  and gave the indicator dropdown proper dark-theme styling (previously unstyled
  in dark mode).
- **Indicator math is memoized** per series-array identity (SMA/EMA/RSI/Bollinger
  and everything that builds on them), avoiding recomputation within an update.
- `IndicatorHandlers` replaced its 28-branch `if/else` dispatch with the registry
  (behavior-preserving; cyclomatic complexity ~28 → ~4).
- `update()` now rebuilds indicators only when the series data or theme actually
  changed (option-only updates no longer churn the panes).
- Pure layout/height math extracted into `LayoutManager`; shared indicator-refresh
  loop extracted into `refreshIndicators()`.
- `redrawElements()` batches drawn-element DOM writes through a `DocumentFragment`.
- Swapped the deprecated `rollup-plugin-terser` for the maintained
  `@rollup/plugin-terser`.
- Drawing drag updates (`mousemove`) are now rAF-throttled, reducing coordinate
  conversions and DOM mutations during drawing.
- Browser targets are now sourced from the `browserslist` field instead of being
  hardcoded in the Babel config.
- Scattered `console.*` calls across the library now route through the
  `Utils` logger.

### Fixed

- **Zoom buttons and the custom x-axis now work on numeric/datetime axes**
  (e.g. epoch-timestamp `x` data, as produced by `aggregateOHLC` and used in
  `examples/timeframe.html`). The zoom controls previously clamped the new
  range to `dataPoints` — an index count — which is meaningless against a
  timestamp range, so the buttons silently no-op'd; and the scroll/zoom handlers
  always treated `e.xaxis.min/max` as data indices, so on a numeric axis they
  read past the end of the array, produced `NaN`, and froze the x-axis labels
  while the candles panned. Both now detect index-vs-value by magnitude and
  operate in the axis's own value space, so category (index) axes and
  numeric/datetime (timestamp) axes both zoom and keep their labels in sync.
- **Data edge-case hardening.** Malformed or out-of-order input no longer throws
  or silently corrupts output:
  - A new `Utils.normalizeOHLC()` runs at the data boundary (constructor and
    `update()`): it drops malformed points (nullish/unparseable `x`, or a `y`
    that isn't four finite `[open, high, low, close]` numbers) and stably
    reorders out-of-sequence points by timestamp, emitting a single suppressible
    warning per problem class. The whole pipeline — chart, indicators, x-axis,
    drawing-coordinate math — now sees clean, ascending data. An empty series
    renders an empty chart instead of misbehaving.
  - `calculateEMA` no longer throws when `period > series.length` (and so
    `calculateMACD`, which builds on it, no longer throws on short series) — it
    returns the all-null warm-up array.
  - `calculateFibonacciRetracements` returns zeroed levels for an empty series
    instead of `NaN` (from `Math.max`/`min` of an empty array).
  - `calculateStochastic` reports `0` instead of `NaN` on a perfectly flat
    window, and `calculatePVT` guards a zero previous close instead of emitting
    `Infinity`.
- **`require("apexstock")` returned an empty object** in CommonJS/Node consumers
  (the common SSR interop path). Because `package.json` is `"type": "module"`,
  the `.js` UMD bundle the `require`/`default` export conditions pointed at was
  parsed as ESM, so its `module.exports` branch never ran. The CommonJS bundle
  is now emitted as `dist/apexstock.cjs` (and `main`/`require`/`default` point at
  it), so `require("apexstock")` correctly yields the `ApexStock` class. The
  former `dist/apexstock.umd.js` is gone; browser `<script>` users should keep
  loading the IIFE `dist/apexstock.min.js`.
- **Oscillator panes threw `theme.mode` errors under ApexCharts 5**: the pane
  chart options passed a top-level `theme: mainChartOptions.theme`, which is
  `undefined` (the main chart only sets `chart.theme`). An explicit
  `theme: undefined` overwrites ApexCharts' default rather than being back-filled
  like an absent key, so `cnf.theme.mode` threw in the core's `setupElements`
  (surfaced against the v5 core; v4 tolerated it). Panes now pass a proper
  `theme: { mode }` object.
- **Main chart hardened against an explicit `theme: undefined`.** Because the
  option merge propagates explicit-undefined values, a caller passing
  `theme: undefined` (e.g. `theme: someUnsetVar`) would hit the same v5
  `theme.mode` throw on the *main* chart. A `theme` key that is present but
  nullish is now stripped before reaching ApexCharts (a valid theme object is
  left intact), in both the constructor and `update()`.
- **CSS variable leakage into the host page**: the injected stylesheet declared
  ~27 generic, un-namespaced custom properties (`--font-size-sm`, `--blue`,
  `--danger`, `--border-radius-*`, `--gap-*`, `--light-*`/`--dark-*`, …) on the
  global `:root`. Because the `<style>` is appended after the host's sheets, it
  won the cascade and clobbered any host design token of the same name (most
  visibly `--font-size-sm: 10px`, shrinking host text). Every property is now
  prefixed `--apexstock-*` and the block is scoped to `[class^="apexstock-"]`
  instead of `:root`, so nothing touches the host document. The injected
  `<style>` is also reference-counted and removed from `<head>` when the last
  instance is destroyed, so it no longer lingers across SPA navigation.
- Removed a redundant 1-second `setInterval` overlay-sync poll in `EventManager`
  (the `MutationObserver` and chart events already cover syncing) and disconnect
  the observer on `destroy()` to avoid a leak.
- Removed a duplicate `toolbar` key in the indicator chart options.
- Unknown indicator keys are now a no-op instead of creating a broken empty chart.
