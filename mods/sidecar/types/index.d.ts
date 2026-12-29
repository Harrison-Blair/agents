// A tab of the pane (`ReadTab` of hooks/helpers.ts). `unread` is there while the person did not read the document: the number
// of its last show. `isFinished`: the request of the plan is done. `versions`: the paths of the versions before it, the
// oldest first. `old`: the version that the tab shows in the place of its document.
export type Tab = { path: string; title: string; unread?: number; isFinished?: true; versions?: string[]; old?: string }
// A document of the project: its path, its tab title, and the time of its last show in milliseconds.
export type Entry = { path: string; title: string; shown: number }
// While the band is hidden: the paths of the lists at the last read. While the band shows: null.
export type HiddenPaths = string[] | null

declare module 'claude-code' {
  interface PluginState {
    sidecar: {
      docs: Shaped<Tab[]>
      shown: string
      open: boolean
      // Whether a close of the pane beside the chat keeps the pane closed over a load of a different conversation.
      dismissed: boolean
      texts: Shaped<Record<string, string>>
      picking: boolean
      choices: Shaped<Entry[]>
      hidden: HiddenPaths
      // The keys of the shared lines of the band whose names show.
      names: string[]
    }
  }
}
