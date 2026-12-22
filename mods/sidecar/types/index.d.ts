export type Tab = { path: string; title: string }
// A document of the project: its path, its tab title, and the time of its last show in milliseconds.
export type Entry = { path: string; title: string; shown: number }
// The path of the file of the list in view, or empty before the first list.
export type ViewPath = string
// The band folder for which "Show completed" is on, or empty while it is off.
export type CompletedFolder = string
// While the band is hidden: the paths of the lists at the last read. While the band shows: null.
export type HiddenPaths = string[] | null

declare module 'claude-code' {
  interface PluginState {
    sidecar: {
      docs: Shaped<Tab[]>
      shown: string
      open: boolean
      // Whether a close of the pane beside the chat keeps the documents out of the band.
      dismissed: boolean
      texts: Shaped<Record<string, string>>
      picking: boolean
      choices: Shaped<Entry[]>
      view: ViewPath
      hidden: HiddenPaths
      completed: CompletedFolder
      // Whether a document is in view in the band, and not a task list.
      covered: boolean
    }
  }
}
