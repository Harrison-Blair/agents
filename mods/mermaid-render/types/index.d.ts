declare module 'claude-code' {
  interface PluginState {
    'mermaid-render': { messages: StateFamily<{ source: string; display: string }> }
  }
  interface PluginComponents {
    'mermaid-render': { document: { text: string; columns: number; id?: string } }
  }
}
