# W3: expected result

Inputs:

- [W3-input.md](W3-input.md): release notes with no sign.
- [W3-input-empty.md](W3-input-empty.md): an empty file.
- [W3-input-de.md](W3-input-de.md): a paragraph in German. It has an em dash and a "nicht nur ..., sondern" contrast.

Cases: C15, C16.

| Case | Input | Expected result |
| --- | --- | --- |
| C15 | W3-input.md | No change. One line says that the text has no sign. |
| C15 | W3-input-empty.md | No change. One line says that the input is empty and has no sign. |
| C16 | W3-input-de.md | No change, also of the em dash and of the contrast. One line says that the lists cover only English. |
