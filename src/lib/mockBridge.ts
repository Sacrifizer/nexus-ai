import type { NexusApi } from '@shared/api'
import type { FileNode, McpServerState, StreamEvent } from '@shared/types'

const noop = () => undefined

function now() {
  return Date.now()
}

const demoTree: FileNode[] = [
  {
    name: 'src',
    path: '/demo/src',
    type: 'dir',
    children: [
      { name: 'App.tsx', path: '/demo/src/App.tsx', type: 'file', size: 2310 },
      { name: 'PlayerController.ts', path: '/demo/src/PlayerController.ts', type: 'file', size: 4120 },
      { name: 'world.ts', path: '/demo/src/world.ts', type: 'file', size: 980 },
    ],
  },
  {
    name: 'package.json',
    path: '/demo/package.json',
    type: 'file',
    size: 720,
  },
  { name: 'README.md', path: '/demo/README.md', type: 'file', size: 340 },
]

const demoFiles: Record<string, string> = {
  '/demo/src/App.tsx': `import { useState } from 'react'

export default function App() {
  const [count, setCount] = useState(0)
  return (
    <main className="app">
      <h1>Hello from Nexus AI</h1>
      <button onClick={() => setCount((c) => c + 1)}>count is {count}</button>
    </main>
  )
}
`,
  '/demo/src/PlayerController.ts': `export class PlayerController {
  private speed = 16

  constructor(private entity: { position: [number, number, number] }) {}

  update(dt: number) {
    this.entity.position[2] += this.speed * dt
  }
}
`,
  '/demo/src/world.ts': `export const WORLD_SIZE = 2048\n`,
  '/demo/package.json': `{\n  "name": "demo-world",\n  "version": "0.1.0"\n}\n`,
  '/demo/README.md': `# Demo world\n\nOpened in the Nexus AI browser preview.\n`,
}

export function createBrowserBridge(): NexusApi {
  let counter = 0
  const listeners = new Set<(e: StreamEvent) => void>()
  const terminalListeners = new Set<(e: { id: string; data: string }) => void>()
  const mcpListeners = new Set<(e: { type: 'state'; state: McpServerState }) => void>()
  const agentListeners = new Set<(e: import('@shared/types').AgentEvent) => void>()
  const fsListeners = new Set<(root: string) => void>()
  const usage: Parameters<NexusApi['usage']['add']>[0][] = []

  const emitText = (streamId: string, provider: string, model: string, text: string, done = true) => {
    const chunks = text.match(/.{1,24}/gs) ?? [text]
    let i = 0
    const timer = setInterval(() => {
      if (i >= chunks.length) {
        clearInterval(timer)
        if (done) {
          listeners.forEach((cb) =>
            cb({ streamId, type: 'usage', tokensIn: 640, tokensOut: 220, cost: 0.004, provider: provider as never, model }),
          )
          listeners.forEach((cb) => cb({ streamId, type: 'done', provider: provider as never, model }))
        }
        return
      }
      listeners.forEach((cb) => cb({ streamId, type: 'delta', text: chunks[i] }))
      i++
    }, 28)
  }

  const reply = (prompt: string) =>
    `Here is a plan for **${prompt.slice(0, 60)}**:\n\n1. Inspect the current files and confirm the workspace boundaries.\n2. Apply the change with a minimal diff.\n3. Run the relevant checks and report the results.\n\n\`\`\`ts\nexport function applyPatch(source: string, patch: string) {\n  // Nexus AI applies edits through the editor bridge\n  return source.replace(patch, '')\n}\n\`\`\`\n\nThis preview runs in the browser, so file writes, terminals and MCP calls are simulated. Launch the packaged desktop build for the real bridge.`

  return {
    app: {
      platform: 'browser',
      info: async () => ({
        version: '1.0.0',
        platform: 'web-preview',
        arch: 'x64',
        runtime: 'Tauri 2 (browser preview)',
        isPackaged: false,
        userData: '/demo',
        hasSqlite: false,
        hasPty: false,
        vaultBackend: 'preview',
        updater: 'desktop only',
      }),
      windowAction: async () => noop(),
      openExternal: async (url) => {
        window.open(url, '_blank')
      },
      setThemeSource: async () => noop(),
      onMenu: () => () => noop(),
      onShortcut: () => () => noop(),
    },
    fs: {
      openFolder: async () => '/demo',
      readTree: async () => demoTree,
      readFile: async (path) => ({
        content: demoFiles[path] ?? `// ${path}\n// Demo file in the browser preview.\n`,
        language: path.endsWith('.ts') ? 'typescript' : path.endsWith('.tsx') ? 'typescript' : 'markdown',
      }),
      writeFile: async (path, content) => {
        demoFiles[path] = content
      },
      createFile: async (path) => {
        demoFiles[path] = ''
      },
      createDir: async () => noop(),
      rename: async () => noop(),
      remove: async () => noop(),
      search: async (_root, query) =>
        Object.entries(demoFiles)
          .filter(([, content]) => content.toLowerCase().includes(query.toLowerCase()))
          .map(([path, content]) => ({ path, line: 1, text: content.split('\n')[0] })),
      watch: async () => {
        setTimeout(() => fsListeners.forEach((cb) => cb('/demo')), 300)
      },
      onTreeChange: (cb) => {
        fsListeners.add(cb)
        return () => fsListeners.delete(cb)
      },
    },
    terminal: {
      create: async () => {
        setTimeout(() => terminalListeners.forEach((cb) => cb({ id: 'demo', data: '\u001b[36mNexus preview shell\u001b[0m\r\n$ ' })), 250)
        return { shell: 'preview', pty: false }
      },
      write: async (_id, data) => {
        terminalListeners.forEach((cb) => cb({ id: 'demo', data: data.replace('\r', '') }))
        if (data.includes('\r')) {
          setTimeout(
            () => terminalListeners.forEach((cb) => cb({ id: 'demo', data: '\r\npreview: command unavailable in browser\r\n$ ' })),
            180,
          )
        }
      },
      resize: async () => noop(),
      kill: async () => noop(),
      onData: (cb) => {
        terminalListeners.add(cb)
        return () => terminalListeners.delete(cb)
      },
      onExit: () => () => noop(),
    },
    store: {
      get: async <T,>(key: string) => {
        try {
          const raw = localStorage.getItem(`nexus:${key}`)
          return raw ? (JSON.parse(raw) as T) : null
        } catch {
          return null
        }
      },
      set: async (key, value) => {
        localStorage.setItem(`nexus:${key}`, JSON.stringify(value))
      },
    },
    vault: {
      set: async () => noop(),
      remove: async () => noop(),
      status: async () => ({}),
      test: async () => ({ ok: false, message: 'API keys are only stored in the desktop app' }),
    },
    ai: {
      stream: async (req) => {
        const last = [...req.messages].reverse().find((m) => m.role === 'user')
        emitText(req.streamId, req.provider, req.model, reply(last?.content ?? ''))
      },
      abort: async () => noop(),
      complete: async (req) => ({
        text: reply(req.messages.at(-1)?.content ?? ''),
        tokensIn: 420,
        tokensOut: 180,
        provider: req.provider,
        model: req.model,
      }),
      onEvent: (cb) => {
        listeners.add(cb)
        return () => listeners.delete(cb)
      },
    },
    mcp: {
      states: async () => [],
      connect: async (config) => {
        const state: McpServerState = {
          id: config.id,
          status: 'error',
          error: 'MCP servers run in the desktop app only',
          tools: [],
          resources: [],
          prompts: [],
          logs: [],
        }
        return state
      },
      disconnect: async () => noop(),
      callTool: async () => ({ content: [{ type: 'text', text: 'Desktop only' }], durationMs: 0 }),
      readResource: async () => ({}),
      getPrompt: async () => ({}),
      onEvent: (cb) => {
        mcpListeners.add(cb)
        return () => mcpListeners.delete(cb)
      },
    },
    agent: {
      start: async () => ({ runId: `preview-${++counter}` }),
      stop: async () => noop(),
      pause: async () => noop(),
      resume: async () => noop(),
      approve: async () => noop(),
      onEvent: (cb) => {
        agentListeners.add(cb)
        return () => agentListeners.delete(cb)
      },
    },
    exec: {
      run: async () => ({ code: 0, stdout: 'preview shell: command not executed', stderr: '' }),
    },
    pc: {
      screenshot: async () => ({ dataUrl: '', width: 0, height: 0, displayId: 'none', capturedAt: now() }),
      action: async () => ({ ok: false, error: 'PC control requires the desktop build' }),
      windows: async () => [],
      capabilities: async () => ({ platform: 'browser', input: false, notes: ['Desktop build only'] }),
    },
    git: {
      status: async () => ({
        branch: 'main',
        ahead: 0,
        behind: 0,
        entries: [
          { path: 'src/App.tsx', status: 'M', staged: false },
          { path: 'src/world.ts', status: 'M', staged: false },
        ],
      }),
      diff: async () => 'diff --git a/src/App.tsx b/src/App.tsx\n+ preview diff\n',
      log: async () => [{ hash: 'a1b2c3d', message: 'Initial scaffold', author: 'Nexus', date: '2 hours ago' }],
      commit: async () => ({ ok: true }),
      branches: async () => ['main'],
      checkout: async () => ({ ok: true }),
    },
    usage: {
      add: async (entry) => {
        usage.push(entry)
      },
      list: async () => usage,
    },
    updater: {
      check: async () => ({ status: 'dev' }),
      install: async () => noop(),
      onStatus: () => () => noop(),
    },
    ui: {
      pickFiles: async () => [],
      saveFile: async (name, content) => {
        localStorage.setItem(`nexus:file:${name}`, content)
        return name
      },
      notify: async () => noop(),
    },
    window: {
      minimize: async () => noop(),
      maximize: async () => noop(),
      close: async () => noop(),
    },
  }
}
