export type Doc = { path: string; title: string; text: string }

declare module 'claude-code' {
  interface PluginState {
    sidecar: { docs: Shaped<Doc[]>; shown: string }
  }
}
