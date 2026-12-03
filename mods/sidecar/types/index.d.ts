export type Tab = { path: string; title: string }

declare module 'claude-code' {
  interface PluginState {
    sidecar: { docs: Shaped<Tab[]>; shown: string; open: boolean; texts: Shaped<Record<string, string>> }
  }
}
