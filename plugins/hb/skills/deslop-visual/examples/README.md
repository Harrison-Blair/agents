# Samples of deslop-visual

Each sample has an input file and an expected file. The expected file lists each planted sign with its place and its expected result, and each near form that must stay.
The output of a run can differ in its words. Compare it with each line of the expected file.

| Id | Content | Cases |
| --- | --- | --- |
| V1a | [v1a-input.html](v1a-input.html): a dashboard page with planted interface signs a row of 3 number cards above the charts, and Inter as the only typeface. [v1a-colors.json](v1a-colors.json) beside it is the design source, with violet colors. Expected: [v1a-expected.md](v1a-expected.md) | C27, C28, C39 |
| V1b | [v1b-input.html](v1b-input.html): the same page with a row of 2 number cards and no design source. Expected: [v1b-expected.md](v1b-expected.md) | C27, C29, C39 |
| V2 | [v2-input.py](v2-input.py): chart code with the default palette, a pie with 9 slices, labels that overlap, decimal year ticks, and an emoji at the start of two titles. Expected: [v2-expected.md](v2-expected.md) | R18, R20 |
| V3 | [v3-input.md](v3-input.md): a Mermaid diagram of [v3-code.py](v3-code.py) with one invented component and one arrow with no label, a box of text characters with a border that an emoji shifts, and an aligned box. Expected: [v3-expected.md](v3-expected.md) | C30, C31, C39 |
