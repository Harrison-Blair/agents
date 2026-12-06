// The path of the file of the list in view, or empty before the first list.
export type ViewPath = string

declare module 'claude-code' {
  interface PluginState {
    ledger: {
      view: ViewPath
    }
  }
}
