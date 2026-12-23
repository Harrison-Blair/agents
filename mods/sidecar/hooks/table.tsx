import type { Elements } from 'claude-code'
import { COLUMN_GAP, indentIn } from './list'
import type { Cell, CellStyle, TableLine, Widths } from './list'

// The row of the plan table of the pane and of a task list in the band: the mark, the task, the status, the agent, the
// model, and the harness. `band.tsx` and `pane.tsx` draw their rows with it. It imports only types from `claude-code`.

type Parts = Pick<Elements['terminal'], 'Box' | 'Text'>

// Blank cells between the values of a row: a Text of spaces with a color. Claude Code moves the cursor over blank cells
// that no Text draws, and over spaces with no style. A terminal such as herdr then draws the strikethrough of the text
// before them over those cells. A space with a color is drawn, and the strikethrough ends before it.
export const GAP = 'subtle'

// The blank cells that a growing Box leaves after a value, at most `count`. The Box has 1 line: with no height, the
// spaces that do not fit wrap, and the row gets more lines.
function blankOf({ Box, Text }: Parts, count: number) {
  return (
    <Box key="blank" flexGrow={1} width={0} height={1} overflow="hidden">
      <Text color={GAP}>{' '.repeat(count)}</Text>
    </Box>
  )
}

// The mark of a task: its indent, and its glyph in the style of the state.
function markOf({ Text }: Parts, indent: string, glyph: string, style: CellStyle) {
  return (
    <Text key="mark" bold={style.bold}>
      {indent}
      <Text {...style}>{glyph}</Text>{' '}
    </Text>
  )
}

// The cells of a row in columns after the mark: the task, then the columns of `widths`. Each column starts at the same
// cell in each row, after `COLUMN_GAP` blank cells. A column of 0 cells does not show. A value that is too long ends
// with …. The style of a cell is only on its value, not on the blank cells. `inner` is the width of the row.
// The Box of the gap does not shrink: beside a long value, a narrower gap wraps, and the row gets more lines.
export function rowCells(parts: Parts, { indent, mark, task, columns }: TableLine, widths: Widths, inner: number) {
  const { Box, Text } = parts
  const valueOf = ({ text, style, groups }: Cell) => (
    <Text wrap="truncate" {...style}>{groups ? groups.map((one, at) => <Text key={`group ${at}`} color={one.color}>{one.text}</Text>) : text}</Text>
  )
  return [
    markOf(parts, indentIn(indent, widths, inner), mark.text, mark.style),
    <Box key="text" flexGrow={1} width={0}>
      {valueOf(task)}
      {blankOf(parts, inner)}
    </Box>,
    ...columns.map((cell, at) => {
      const width = widths[at] as number
      return width === 0 ? null : (
        <Box key={`column ${at}`} flexShrink={0} width={width + COLUMN_GAP}>
          <Box flexShrink={0}>
            <Text color={GAP}>{' '.repeat(COLUMN_GAP)}</Text>
          </Box>
          {valueOf(cell)}
          {blankOf(parts, width)}
        </Box>
      )
    }),
  ]
}
