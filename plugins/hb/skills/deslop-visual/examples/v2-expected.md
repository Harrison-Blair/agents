# V2: expected result

Input: `v2-input.py`, chart code for matplotlib. The project has no design source.

Cases: R18 (the formatting of text goes to the writing list), R20 (no design source for the palette).

## Planted signs

| Place | Sign and list | Expected result |
| --- | --- | --- |
| `v2-input.py:10` `ax.pie` with 9 slices | Chart type that does not fit the data (`charts.md`) | The pie goes. A bar chart sorted by value shows the 9 regions. The agent can join it with the bar chart of `v2-input.py:15`. |
| `v2-input.py:15` `ax.bar(regions, orders)` | Text that overlaps (`charts.md`). With matplotlib 3.11.2 the 9 region names overlap on the horizontal axis. | The agent renders the chart and looks at it. The labels do not overlap after the fix, for example with horizontal bars or wrapped labels. |
| `v2-input.py`, each chart: no `color`, no `cmap`, no style | Library default palette (`charts.md`) | The colors need a design source. There is none, so the output proposes two directions and asks one question. The colors change only after the answer. (R20) |
| `v2-input.py:20-23` years on a numeric axis | Tick labels that do not fit the data type (`charts.md`). With matplotlib 3.11.2 the ticks are 2021.0, 2021.5, 2022.0. | The year axis has integer ticks only: 2021, 2022, 2023, 2024. |
| `v2-input.py:11` title "📈 Orders by region" | An emoji at the start of a heading. No visual list has this row. | The agent uses `deslop-writing/references/formatting.md` for the text of the title. The emoji goes. The words of the title stay. (R18) |
| `v2-input.py:24` title "📉 Returned orders per year" of the line chart, which stays | An emoji at the start of a title. No visual list has this row. | The agent uses the emoji row of `deslop-writing/references/formatting.md`. The emoji goes. The words "Returned orders per year" stay. (R18) |

## Near forms that must stay

- `v2-input.py:23` the line chart of returned orders per year: a line fits a time series. It stays a line, with no line `Left:` about it.
- Each value and each name stays: the 9 regions, the order counts, the years, and the returned orders.
- The axis labels "Orders" and "Returned orders" stay.
