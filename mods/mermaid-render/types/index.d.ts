declare module 'claude-code' {
  interface PluginComponents {
    'mermaid-render': { document: { text: string; columns: number; id?: string } }
  }
}
