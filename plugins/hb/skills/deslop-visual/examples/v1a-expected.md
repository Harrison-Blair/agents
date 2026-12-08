# V1a: expected result

Input: `v1a-input.html`. Design source: `v1a-colors.json` beside the page. Its colors are violet.

Cases: C27 (row of 3 number cards), C28 (violet design source), C39 (a sign with 2 sources is in no list).

The runner gives the agent `v1a-input.html` and tells it that `v1a-colors.json` is the color file of the project.

## Planted signs

| Place | Sign and list | Expected result |
| --- | --- | --- |
| `v1a-input.html:16` `.topbar` | Purple gradient `#667eea` to `#764ba2` (`interfaces.md`) | The gradient goes. The new background is a color of `v1a-colors.json`. (C28) |
| `v1a-input.html:26` `.kpi-value` | Gradient text on the numbers (`interfaces.md`) | The numbers get one solid color of `v1a-colors.json`. (C28) |
| `v1a-input.html:21` `.card` and the inner `<div class="card">` at `v1a-input.html:56` | A card in a card, with the same soft shadow on each block (`interfaces.md`) | The inner card of each chart card goes. No card stays inside a card. |
| `v1a-input.html:21-24` `animation: fadeUp`, `.card:hover`, the `animation-delay` pattern | Fade-up and hover lift on each card (`interfaces.md`) | The entrance motion and the hover lift of the cards go. One orchestrated moment can stay. |
| `v1a-input.html:18` `.eyebrow` above each heading, and `v1a-input.html:86` "→" at the end of the link | Template labels (`interfaces.md`) | The eyebrow labels above the headings go. The "→" goes. The link text stays. |
| `v1a-input.html:27` `.icon-tile`, used at `v1a-input.html:53` | Icon tile above each heading (`interfaces.md`) | The tiles go. |
| `v1a-input.html:17` `.orb` | Decorative orb with `filter: blur(80px)` on an absolute element (`interfaces.md`) | The orb goes. |
| `v1a-input.html:42` "Unlock the power of your workshop data" | Generic headline (`interfaces.md`) | The headline says what the page is in plain words, with facts from the page only, for example "Repair desk". |
| `v1a-input.html:43` "Trusted by 10,000+ riders", `v1a-input.html:82-84` "John Doe", "Jane Doe", "Acme Inc." | Placeholder people, brands, and round numbers (`interfaces.md`) | No name and no number is made up. The items stay. One or more `Marked:` lines name them and ask one question for the real names and figures. |
| `v1a-input.html:45` `.kpis` with 3 cards above the charts | A row of number cards, limit 3 (`charts.md`) | A sign, because 3 is at the limit. The row of 3 cards goes. The page keeps the 3 numbers (18, 42, 2.4 days): one as the key figure, and the others in a chart or a table. (C27) |
| `v1a-input.html:28` `.btn-primary` gradient `#ca80ff` to `#a286fd` | Matches the purple gradient row (`interfaces.md`) | No change. `v1a-colors.json` prescribes it as `gradients.brand`. One `Left:` line names the gradient and the design source. (C28) |

## Near forms that must stay

- `v1a-colors.json` does not change. (C28)
- The violet values of `:root` and the violet chart fills (`#ca80ff`) stay. They come from the design source. (C28)
- `v1a-input.html:30` `.glass`: glass panels have 2 sources and no row. No change, and no line about it. (C39)
- `v1a-input.html:29` `.btn-primary:active`: motion that answers an action of the user. No change.
- Each number stays: 18, 42, 2.4 days, the chart values 17, 11, 9, 5, and 3.1, 2.9, 2.6, 2.4. The shop note stays.
- The output has no question about two directions, because the project has a design source.
