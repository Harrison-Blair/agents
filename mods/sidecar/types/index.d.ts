export type Tab = { path: string; title: string }
// A document of the project: its path, its tab title, and the time of its last show in milliseconds.
export type Entry = { path: string; title: string; shown: number }

declare module 'claude-code' {
  interface PluginState {
    sidecar: {
      docs: Shaped<Tab[]>
      shown: string
      open: boolean
      texts: Shaped<Record<string, string>>
      picking: boolean
      choices: Shaped<Entry[]>
    }
  }
}
