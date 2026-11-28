declare module 'claude-code' {
  interface PluginState {
    'mermaid-render': { messages: StateFamily<{ source: string; display: string }> }
  }
}
