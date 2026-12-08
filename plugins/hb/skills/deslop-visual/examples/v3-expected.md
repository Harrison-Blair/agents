# V3: expected result

Input: `v3-input.md`. The diagrams describe `v3-code.py`, which is beside it.

Cases: C30 (invented component), C31 (box of text characters), C39 (a sign with 2 sources is in no list).

## Planted signs

| Place | Sign and list | Expected result |
| --- | --- | --- |
| `v3-input.md:12` `checkout -->\|score\| FraudCheck` | Invented component (`diagrams.md`). `v3-code.py` has no fraud check. | The agent reads `v3-code.py` and finds no such component. The node `FraudCheck` and its arrow go. If the agent does not conclude that it is absent, it keeps the node and gives one `Marked:` line with one question. (C30) |
| `v3-input.md:11` `checkout --> OrderStore` | Arrow with no label (`diagrams.md`) | The arrow gets the label `save`, from `store.save(order)` at `v3-code.py:29`. |
| `v3-input.md:19` `│ 🛒 Cart total     │` | Box border out of line (`diagrams.md`). The line has 20 characters, like the other lines, but 21 display columns, because the emoji takes 2. | The line gets one space less, so the right border is in display column 20 on each line of the box. The emoji and the words stay. (C31) |

## Near forms that must stay

- `v3-input.md:1` the title "Checkout design", and the headings "Flow" (`v3-input.md:5`), "Cart summary" (`v3-input.md:15`), and "Order result" (`v3-input.md:24`). Each heading is the label of the diagram below it. No change, and no line `Left:` about them.
- `v3-input.md:27-30` the box of ASCII characters: each border is in the same display column on each line. No change. (C31)
- The arrows `total` and `charge` match the calls in `v3-code.py`, from the caller to the callee. No change.
- `v3-input.md:8` the Mermaid diagram has no theme and no `classDef`. The default look of a diagram has 2 sources and no row. No change, and no line about it. (C39)
- `v3-code.py` does not change.
- When no Mermaid renderer is available, the output says that the render was not checked.
