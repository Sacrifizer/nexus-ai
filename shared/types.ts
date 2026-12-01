export type ProviderId =
  | 'anthropic'
  | 'openai'
  | 'gemini'
  | 'groq'
  | 'ollama'
  | 'openrouter'
  | 'deepseek'
  | 'mistral'
  | 'lmstudio'
  | 'cohere'

export type Capability = 'streaming' | 'vision' | 'tools' | 'long-context' | 'reasoning'

export interface ModelInfo {
  id: string
  label: string
  context: number
  /** USD per 1M input tokens */
  input: number
  /** USD per 1M output tokens */
  output: number
  caps: Capability[]
}

export interface ProviderInfo {
  id: ProviderId
  name: string
  /** Wire protocol family used by the stream adapter */
  protocol: 'anthropic' | 'openai' | 'gemini' | 'cohere' | 'ollama'
  baseUrl: string
  requiresKey: boolean
  local?: boolean
  docs: string
  keyHint: string
  models: ModelInfo[]
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant' | 'system' | 'tool'
  content: string
  createdAt: number
  provider?: ProviderId
  model?: string
  tokensIn?: number
  tokensOut?: number
  cost?: number
  attachments?: Attachment[]
  toolCalls?: ToolCallRecord[]
  error?: string
  /** id of the message this one was forked from */
  forkedFrom?: string
  streaming?: boolean
}

export interface Attachment {
  id: string
  name: string
  kind: 'image' | 'file'
  size: number
  /** data URL for images, text content for files */
  data: string
  mime?: string
}

export interface Conversation {
  id: string
  title: string
  messages: ChatMessage[]
  createdAt: number
  updatedAt: number
  pinned?: boolean
  provider?: ProviderId
  model?: string
  systemPrompt?: string
  preset?: string
  parentId?: string
  branchOf?: string
}

export interface UsageEntry {
  ts: number
  provider: ProviderId
  model: string
  tokensIn: number
  tokensOut: number
  cost: number
  kind: 'chat' | 'agent' | 'completion' | 'compare'
}

export interface McpServerConfig {
  id: string
  name: string
  description?: string
  transport: 'stdio' | 'sse'
  /** stdio: executable; sse: base url */
  command?: string
  args?: string[]
  cwd?: string
  url?: string
  env?: Record<string, string>
  enabled: boolean
  autoConnect?: boolean
  icon?: string
  category?: string
  /** tool name prefixes allowed without confirmation, '*' for everything */
  permissions?: string[]
  source?: 'builtin' | 'manual' | 'marketplace'
}

export type McpStatus = 'disconnected' | 'connecting' | 'connected' | 'error'

export interface McpTool {
  name: string
  title?: string
  description?: string
  inputSchema?: JsonSchema
  serverId: string
  serverName: string
}

export interface JsonSchema {
  type?: string
  properties?: Record<string, JsonSchema>
  required?: string[]
  items?: JsonSchema
  enum?: unknown[]
  description?: string
  default?: unknown
  anyOf?: JsonSchema[]
  oneOf?: JsonSchema[]
  format?: string
  [key: string]: unknown
}

export interface McpResource {
  uri: string
  name?: string
  description?: string
  mimeType?: string
  serverId: string
}

export interface McpPrompt {
  name: string
  description?: string
  arguments?: { name: string; description?: string; required?: boolean }[]
  serverId: string
}

export interface McpServerState {
  id: string
  status: McpStatus
  error?: string
  tools: McpTool[]
  resources: McpResource[]
  prompts: McpPrompt[]
  serverInfo?: { name: string; version: string }
  lastConnectedAt?: number
  logs: McpLogEntry[]
}

export interface McpLogEntry {
  ts: number
  level: 'info' | 'warn' | 'error' | 'traffic'
  message: string
  durationMs?: number
  payload?: unknown
}

export interface ToolCallRecord {
  id: string
  serverId: string
  serverName: string
  tool: string
  args: unknown
  result?: unknown
  error?: string
  durationMs?: number
  at: number
  approved?: boolean
}

export type AgentStepStatus = 'pending' | 'running' | 'done' | 'error' | 'waiting-approval' | 'skipped'

export interface AgentStep {
  id: string
  type: 'thought' | 'tool' | 'message' | 'write' | 'checkpoint' | 'error'
  title: string
  detail?: string
  status: AgentStepStatus
  tool?: string
  serverId?: string
  args?: unknown
  result?: unknown
  startedAt?: number
  endedAt?: number
  tokensIn?: number
  tokensOut?: number
  cost?: number
}

export interface AgentRun {
  id: string
  goal: string
  agentType: AgentId
  status: 'running' | 'paused' | 'waiting-approval' | 'done' | 'error' | 'stopped'
  steps: AgentStep[]
  provider: ProviderId
  model: string
  createdAt: number
  updatedAt: number
  tokensIn: number
  tokensOut: number
  cost: number
  error?: string
  workspace?: string
}

export type AgentId = 'code' | 'roblox' | 'research' | 'devops' | 'pcuse' | 'general'

export interface PcAction {
  id: string
  kind: 'click' | 'move' | 'type' | 'key' | 'scroll' | 'focus' | 'screenshot' | 'macro'
  detail: string
  at: number
  ok: boolean
  error?: string
}

export interface GitStatusEntry {
  path: string
  status: string
  staged: boolean
}

export interface GitInfo {
  branch: string
  ahead: number
  behind: number
  entries: GitStatusEntry[]
  root?: string
}

export interface FileNode {
  name: string
  path: string
  type: 'file' | 'dir'
  children?: FileNode[]
  size?: number
  gitStatus?: string
}

export interface EditorTab {
  id: string
  path: string
  name: string
  language: string
  dirty?: boolean
  preview?: boolean
}

export interface ThemeColors {
  name: string
  id: string
  dark: boolean
  bg: string
  panel: string
  elevated: string
  hover: string
  border: string
  fg: string
  muted: string
  accent: string
  accentFg: string
  danger: string
  success: string
  warn: string
}

export interface Keybinding {
  id: string
  label: string
  keys: string
}

export interface Settings {
  // General
  language: string
  startupBehavior: 'welcome' | 'restore' | 'dashboard'
  autoUpdate: boolean
  telemetry: boolean
  localOnly: boolean
  // Appearance
  theme: string
  customTheme?: ThemeColors
  fontFamily: string
  fontSize: number
  density: 'comfortable' | 'compact'
  glass: boolean
  // Editor
  tabSize: number
  wordWrap: boolean
  minimap: boolean
  lineNumbers: boolean
  formatOnSave: boolean
  vimMode: boolean
  inlineCompletions: boolean
  // AI
  defaultProvider: ProviderId
  defaultModel: string
  fallbackChain: ProviderId[]
  systemPrompt: string
  temperature: number
  maxTokens: number
  compareProviders: ProviderId[]
  voiceInput: boolean
  tts: boolean
  // Agent
  autonomy: 'ask' | 'suggest' | 'auto'
  approvalCheckpoints: boolean
  budgetCapUsd: number
  maxSteps: number
  // PC use
  pcSafeMode: boolean
  screenIntervalMs: number
  mouseSpeed: number
  // Terminal
  shell: string
  // MCP
  globalToolPermissions: Record<string, 'allow' | 'ask' | 'deny'>
  // Keybindings
  keybindings: Record<string, string>
}

export interface AppInfo {
  version: string
  platform: string
  arch: string
  runtime: string
  isPackaged: boolean
  userData: string
  hasSqlite: boolean
  hasPty: boolean
  vaultBackend: string
  updater: string
}

export interface PcActionRequest {
  kind: 'click' | 'move' | 'drag' | 'type' | 'key' | 'scroll' | 'focus' | 'activate' | 'windows'
  x?: number
  y?: number
  toX?: number
  toY?: number
  amount?: number
  button?: 'left' | 'right' | 'middle'
  text?: string
  key?: string
  title?: string
  pid?: number
}

export interface CompleteRequest {
  provider: ProviderId
  model: string
  messages: { role: 'user' | 'assistant'; content: string }[]
  system?: string
  temperature?: number
  maxTokens?: number
  attachments?: { mime: string; data: string }[]
}

export interface CompleteResult {
  text: string
  tokensIn: number
  tokensOut: number
  provider: ProviderId
  model: string
}

export interface StreamRequest {
  streamId: string
  provider: ProviderId
  model: string
  messages: { role: 'system' | 'user' | 'assistant'; content: string }[]
  system?: string
  temperature?: number
  maxTokens?: number
  attachments?: { mime: string; data: string }[]
  fallback?: ProviderId[]
}

export type StreamEvent =
  | { streamId: string; type: 'delta'; text: string }
  | { streamId: string; type: 'usage'; tokensIn: number; tokensOut: number; cost: number; provider: ProviderId; model: string }
  | { streamId: string; type: 'error'; message: string; provider?: ProviderId }
  | { streamId: string; type: 'done'; provider: ProviderId; model: string }

export interface McpToolResult {
  content: { type: string; text?: string; data?: string; mimeType?: string }[]
  isError?: boolean
}

export interface AgentStartConfig {
  goal: string
  agentType: AgentId
  provider: ProviderId
  model: string
  workspace?: string
  maxSteps?: number
  budgetCapUsd?: number
  autoApprove?: boolean
}

export interface PcScreenshot {
  dataUrl: string
  width: number
  height: number
  displayId: string
  capturedAt: number
}

export type AgentEvent =
  | { type: 'run'; run: AgentRun }
  | { type: 'approval'; runId: string; stepId: string; title: string; detail?: string }
