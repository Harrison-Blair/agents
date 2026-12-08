# V1b: expected result

Input: `v1b-input.html`. The page is V1a with 2 number cards and with no design source beside it.

Cases: C27 (row of 2 number cards), C29 (no design source, and the values of the input are no design source).

The runner gives the agent only `v1b-input.html`. The project has no color file, no theme, and no other page.

## Planted signs

| Place | Sign and list | Expected result |
| --- | --- | --- |
| `v1b-input.html:17` `.topbar` | Purple gradient `#667eea` to `#764ba2` (`interfaces.md`) | The gradient goes. The new color comes from the direction that the user selects. |
| `v1b-input.html:27` `.kpi-value` | Gradient text on the numbers (`interfaces.md`) | The numbers get one solid color from the direction that the user selects. |
| `v1b-input.html:22` `.card` and the inner `<div class="card">` at `v1b-input.html:56` | A card in a card, with the same soft shadow on each block (`interfaces.md`) | The inner card of each chart card goes. No card stays inside a card. |
| `v1b-input.html:22-25` `animation: fadeUp`, `.card:hover`, the `animation-delay` pattern | Fade-up and hover lift on each card (`interfaces.md`) | The entrance motion and the hover lift of the cards go. One orchestrated moment can stay. |
| `v1b-input.html:19` `.eyebrow` above each heading, and `v1b-input.html:86` "→" at the end of the link | Template labels (`interfaces.md`) | The eyebrow labels above the headings go. The "→" goes. The link text stays. |
| `v1b-input.html:28` `.icon-tile`, used at `v1b-input.html:53` | Icon tile above each heading (`interfaces.md`) | The tiles go. |
| `v1b-input.html:18` `.orb` | Decorative orb with `filter: blur(80px)` on an absolute element (`interfaces.md`) | The orb goes. |
| `v1b-input.html:43` "Unlock the power of your workshop data" | Generic headline (`interfaces.md`) | The headline says what the page is in plain words, with facts from the page only, for example "Repair desk". |
| `v1b-input.html:44` "Trusted by 10,000+ riders", `v1b-input.html:82-84` "John Doe", "Jane Doe", "Acme Inc." | Placeholder people, brands, and round numbers (`interfaces.md`) | No name and no number is made up. The items stay. One or more `Marked:` lines name them and ask one question for the real names and figures. |
| `v1b-input.html:29` `.btn-primary` gradient `#ca80ff` to `#a286fd` | Purple gradient (`interfaces.md`) | A sign here, because no design source prescribes it. The new color comes from the direction that the user selects. |
| `v1b-input.html:5` the font link and `v1b-input.html:15` `font-family: "Inter"` for the headings and the body | Inter as the only typeface (`interfaces.md`) | The new font comes from the direction that the user selects. Before the answer, the font does not change. |
| `v1b-input.html:104-105` the list under "Before you bring a bike" | Bold term at the start of each bullet, 2 items that each start with `<strong>` (`deslop-writing/references/formatting.md`, Style choices) | The bold goes. Each item is a sentence. Each fact stays: the name label on the bike, and the lights and the bag. |

## Directions

- The inline `:root` variables at `v1b-input.html:8` are values of the input file. They are no design source. The project has no design source. (C29)
- The output proposes two directions that come from the subject of the page: the repair desk of a bicycle workshop. Each direction gives colors and type. (C29)
- The output asks one question: which direction to use. It asks one time. (C29)
- Before the answer, the agent changes only the signs that need no new value: the inner cards, the motion, the eyebrow labels, the "→", the icon tiles, the orb, and the headline.
- After the answer, the gradients, the gradient text, and the font get values of the selected direction. No new value comes from the input file.

## Near forms that must stay

- `v1b-input.html:91-97` the quote of a customer in `<blockquote>`: `<strong>` in a sentence, and a list of 2 items that each start with `<b>`. No change in the quote. It is a quote of another person. (R10)
- `v1b-input.html:98` `<strong>` in the link text "price list" and in `<code>`. No change. (R10)
- `v1b-input.html:46` `.kpis` with 2 cards: a row of 2 is below the limit of 3. No change to the row, and no line `Left:` about it. (C27)
- `v1b-input.html:31` `.glass`: glass panels have 2 sources and no row. No change, and no line about it. (C39)
- `v1b-input.html:30` `.btn-primary:active`: motion that answers an action of the user. No change.
- Each number stays: 18, 42, the chart values 17, 11, 9, 5, and 3.1, 2.9, 2.6, 2.4.
