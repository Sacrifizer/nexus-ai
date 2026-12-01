import type {
  AgentEvent,
  AgentStartConfig,
  AppInfo,
  CompleteRequest,
  CompleteResult,
  Conversation,
  EditorTab,
  FileNode,
  GitInfo,
  McpLogEntry,
  McpServerConfig,
  McpServerState,
  McpToolResult,
  PcActionRequest,
  PcScreenshot,
  ProviderId,
  StreamEvent,
  StreamRequest,
  UsageEntry,
} from './types'

export type VaultStatus = Partial<Record<ProviderId, { has: boolean; last4?: string }>>

export interface PickedFile {
  path: string
  name: string
  size: number
  kind: 'image' | 'file'
  data: string
  mime?: string
}

export interface UpdaterStatus {
  status: 'idle' | 'dev' | 'checking' | 'available' | 'not-available' | 'downloading' | 'downloaded' | 'error'
  version?: string
  notes?: string
  percent?: number
  error?: string
}

export interface NexusApi {
  app: {
    info(): Promise<AppInfo>
    windowAction(action: 'minimize' | 'maximize' | 'close' | 'toggle-fullscreen'): Promise<void>
    openExternal(url: string): Promise<void>
    setThemeSource(source: 'system' | 'light' | 'dark'): Promise<void>
    platform: string
    onMenu(cb: (action: string) => void): () => void
    onShortcut(cb: () => void): () => void
  }
  fs: {
    openFolder(): Promise<string | null>
    readTree(root: string): Promise<FileNode[]>
    readFile(path: string): Promise<{ content: string; language: string }>
    writeFile(path: string, content: string): Promise<void>
    createFile(path: string): Promise<void>
    createDir(path: string): Promise<void>
    rename(from: string, to: string): Promise<void>
    remove(path: string): Promise<void>
    search(root: string, query: string): Promise<{ path: string; line: number; text: string }[]>
    watch(root: string): Promise<void>
    onTreeChange(cb: (root: string) => void): () => void
  }
  terminal: {
    create(id: string, cwd: string, cols: number, rows: number): Promise<{ shell: string; pty: boolean }>
    write(id: string, data: string): Promise<void>
    resize(id: string, cols: number, rows: number): Promise<void>
    kill(id: string): Promise<void>
    onData(cb: (e: { id: string; data: string }) => void): () => void
    onExit(cb: (e: { id: string; code: number }) => void): () => void
  }
  store: {
    get<T = unknown>(key: string): Promise<T | null>
    set(key: string, value: unknown): Promise<void>
  }
  vault: {
    set(provider: ProviderId, key: string): Promise<void>
    remove(provider: ProviderId): Promise<void>
    status(): Promise<VaultStatus>
    test(provider: ProviderId): Promise<{ ok: boolean; message: string }>
  }
  ai: {
    stream(req: StreamRequest): Promise<void>
    abort(streamId: string): Promise<void>
    complete(req: CompleteRequest): Promise<CompleteResult>
    onEvent(cb: (e: StreamEvent) => void): () => void
  }
  mcp: {
    states(): Promise<McpServerState[]>
    connect(config: McpServerConfig): Promise<McpServerState>
    disconnect(serverId: string): Promise<void>
    callTool(serverId: string, tool: string, args: Record<string, unknown>): Promise<McpToolResult & { durationMs: number }>
    readResource(serverId: string, uri: string): Promise<unknown>
    getPrompt(serverId: string, name: string, args: Record<string, string>): Promise<unknown>
    onEvent(cb: (e: { type: 'state'; state: McpServerState } | { type: 'log'; serverId: string; entry: McpLogEntry }) => void): () => void
  }
  agent: {
    start(config: AgentStartConfig): Promise<{ runId: string }>
    stop(runId: string): Promise<void>
    pause(runId: string): Promise<void>
    resume(runId: string): Promise<void>
    approve(runId: string, stepId: string, approved: boolean, note?: string): Promise<void>
    onEvent(cb: (e: AgentEvent) => void): () => void
  }
  exec: {
    run(cwd: string, command: string, timeoutSecs?: number): Promise<{ code: number; stdout: string; stderr: string }>
  }
  pc: {
    screenshot(): Promise<PcScreenshot>
    action(action: PcActionRequest): Promise<{ ok: boolean; error?: string }>
    windows(): Promise<{ title: string; pid: number }[]>
    capabilities(): Promise<{ platform: string; input: boolean; notes: string[] }>
  }
  git: {
    status(cwd: string): Promise<GitInfo>
    diff(cwd: string, file?: string): Promise<string>
    log(cwd: string): Promise<{ hash: string; message: string; author: string; date: string }[]>
    commit(cwd: string, message: string): Promise<{ ok: boolean; error?: string }>
    branches(cwd: string): Promise<string[]>
    checkout(cwd: string, branch: string): Promise<{ ok: boolean; error?: string }>
  }
  usage: {
    add(entry: UsageEntry): Promise<void>
    list(): Promise<UsageEntry[]>
  }
  updater: {
    check(): Promise<UpdaterStatus>
    install(): Promise<void>
    onStatus(cb: (s: UpdaterStatus) => void): () => void
  }
  ui: {
    pickFiles(): Promise<PickedFile[]>
    saveFile(suggestedName: string, content: string): Promise<string | null>
    notify(title: string, body: string): Promise<void>
  }
  window: {
    minimize(): Promise<void>
    maximize(): Promise<void>
    close(): Promise<void>
  }
}

export type { AgentEvent, Conversation, EditorTab, StreamEvent }
