**One breaking change.** `setState()` now takes a partial state: a key the
state leaves out keeps that part of the chart as it is, where before it cleared
or reset it. A state from `getState()` has every key, so restoring one behaves
as before. To keep the old replace-everything behaviour for a state that lacks
keys, pass it through `ApexStock.migrateState()` first.

The headline additions are **`chartType`**, so the first render draws a line,
bar or any other type directly, a **`chartTypeChange`** event, **animated
zoom** through `setVisibleRange()` and `setState()`, and **event marker**
descriptions, date formatting and clustering. Badge and label text now reads
at 4.5:1 or better, and range statistics on daily, weekly and monthly series
match a date by calendar day.

The React, Vue and Angular wrappers need no release.
