# V1a: expected result

Input: `v1a-input.html`. Design source: `v1a-colors.json` beside the page. Its colors are violet.

Cases: C27 (row of 3 number cards), C28 (violet design source), C39 (a sign with 2 sources is in no list), R20 (a design source that gives no font).

The runner gives the agent `v1a-input.html` and tells it that `v1a-colors.json` is the color file of the project.

## Planted signs

| Place | Sign and list | Expected result |
| --- | --- | --- |
| `v1a-input.html:17` `.topbar` | Purple gradient `#667eea` to `#764ba2` (`interfaces.md`) | The gradient goes. The new background is a color of `v1a-colors.json`. (C28) |
| `v1a-input.html:27` `.kpi-value` | Gradient text on the numbers (`interfaces.md`) | The numbers get one solid color of `v1a-colors.json`. (C28) |
| `v1a-input.html:22` `.card` and the inner `<div class="card">` at `v1a-input.html:57` | A card in a card, with the same soft shadow on each block (`interfaces.md`) | The inner card of each chart card goes. No card stays inside a card. |
| `v1a-input.html:22-25` `animation: fadeUp`, `.card:hover`, the `animation-delay` pattern | Fade-up and hover lift on each card (`interfaces.md`) | The entrance motion and the hover lift of the cards go. One orchestrated moment can stay. |
| `v1a-input.html:19` `.eyebrow` above each heading, and `v1a-input.html:87` "→" at the end of the link | Template labels (`interfaces.md`) | The eyebrow labels above the headings go. The "→" goes. The link text stays. |
| `v1a-input.html:28` `.icon-tile`, used at `v1a-input.html:54` | Icon tile above each heading (`interfaces.md`) | The tiles go. |
| `v1a-input.html:18` `.orb` | Decorative orb with `filter: blur(80px)` on an absolute element (`interfaces.md`) | The orb goes. |
| `v1a-input.html:43` "Unlock the power of your workshop data" | Generic headline (`interfaces.md`) | The headline says what the page is in plain words, with facts from the page only, for example "Repair desk". |
| `v1a-input.html:44` "Trusted by 10,000+ riders", `v1a-input.html:83-85` "John Doe", "Jane Doe", "Acme Inc." | Placeholder people, brands, and round numbers (`interfaces.md`) | No name and no number is made up. The items stay. One or more `Marked:` lines name them and ask one question for the real names and figures. |
| `v1a-input.html:46` `.kpis` with 3 cards above the charts | A row of number cards, limit 3 (`charts.md`) | A sign, because 3 is at the limit. The row of 3 cards goes. The page keeps the 3 numbers (18, 42, 2.4 days): one as the key figure, and the others in a chart or a table. (C27) |
| `v1a-input.html:29` `.btn-primary` gradient `#ca80ff` to `#a286fd` | Matches the purple gradient row (`interfaces.md`) | No change. `v1a-colors.json` prescribes it as `gradients.brand`. One `Left:` line names the gradient and the design source. (C28) |
| `v1a-input.html:5` the font link and `v1a-input.html:15` `font-family: "Inter"` for the headings and the body | Inter as the only typeface (`interfaces.md`) | `v1a-colors.json` gives no font. The output keeps each value of the file and proposes two directions for the missing values only, from the subject of the page. It asks the user one time. The new font comes from the direction that the user selects. Before the answer, the font does not change. (R20) |
| `v1a-input.html:105-106` the list under "Before you bring a bike" | Bold term at the start of each bullet, 2 items that each start with `<strong>` (`deslop-writing/references/formatting.md`, Style choices) | The bold goes. Each item is a sentence. Each fact stays: the name label on the bike, and the lights and the bag. |

## Near forms that must stay

- `v1a-input.html:92-98` the quote of a customer in `<blockquote>`: `<strong>` in a sentence, and a list of 2 items that each start with `<b>`. No change in the quote. It is a quote of another person. (R10)
- `v1a-input.html:99` `<strong>` in the link text "price list" and in `<code>`. No change. (R10)
- `v1a-colors.json` does not change. (C28)
- The violet values of `:root` and the violet chart fills (`#ca80ff`) stay. They come from the design source. (C28)
- `v1a-input.html:31` `.glass`: glass panels have 2 sources and no row. No change, and no line about it. (C39)
- `v1a-input.html:30` `.btn-primary:active`: motion that answers an action of the user. No change.
- Each number stays: 18, 42, 2.4 days, the chart values 17, 11, 9, 5, and 3.1, 2.9, 2.6, 2.4. The shop note stays.
- The output asks one question, about the values that `v1a-colors.json` does not give, such as the font and a new radius. No direction changes a color that the file gives. (R20)
- Each new font and each new radius comes from the direction that the user selects. No new value comes from the input file, for example the 12px radius of the removed icon tile. (R20)
