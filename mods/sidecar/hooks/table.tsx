import type { Elements, RenderElement } from 'claude-code'

// The row of the plan table of the pane and of a task list in the band: the mark, the task, the agent, and the model.
// `band.tsx` and `pane.tsx` draw their rows with it. It imports only types from `claude-code`.

type Parts = Pick<Elements['terminal'], 'Box' | 'Text'>

// The style of the values of a row.
export type RowStyle = { color?: 'success' | 'warning'; bold?: boolean; strikethrough?: boolean; dimColor?: boolean }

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

// The mark of a task: its indent, and its glyph in the color of the row.
export function markOf({ Text }: Parts, indent: string, glyph: string, { color, bold }: RowStyle) {
  return (
    <Text key="mark" bold={bold}>
      {indent}
      <Text color={color} bold={bold}>{glyph}</Text>{' '}
    </Text>
  )
}

// The cells of a row in three columns after the mark: the task, the agent, and the model. Each column starts at the same
// cell in each row. 1 cell is before the agent column and before the model column. A value that is too long ends with ….
// The style is only on the values, not on the blank cells. `blank` is the most blank cells after the task.
export function rowCells(parts: Parts, mark: RenderElement, values: [string, string, string], style: RowStyle, widths: { agent: number; model: number }, blank: number) {
  const { Box, Text } = parts
  const [text, agent, model] = values
  const column = (key: string, value: string, width: number) =>
    width === 0 ? null : (
      <Box key={key} flexShrink={0} width={width + 1}>
        <Text color={GAP}> </Text>
        <Text wrap="truncate" {...style}>{value}</Text>
        {blankOf(parts, width)}
      </Box>
    )
  return [
    mark,
    <Box key="text" flexGrow={1} width={0}>
      <Text wrap="truncate" {...style}>{text}</Text>
      {blankOf(parts, blank)}
    </Box>,
    column('agent', agent, widths.agent),
    column('model', model, widths.model),
  ]
}
