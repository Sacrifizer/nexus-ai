import { create } from 'zustand'
import { nanoid } from 'nanoid'
import { bridge } from '@/lib/bridge'
import { applyTheme, resolveTheme, THEMES } from '@shared/themes'
import { estimateCost, providerMap } from '@shared/providers'
import type { VaultStatus } from '@shared/api'
import type {
  AgentRun,
  AgentStep,
  Attachment,
  ChatMessage,
  Conversation,
  EditorTab,
  FileNode,
  GitInfo,
  McpServerConfig,
  McpServerState,
  McpToolResult,
  PcScreenshot,
  ProviderId,
  Settings,
  StreamEvent,
  UsageEntry,
} from '@shared/types'
import { presetSystem } from '@shared/presets'
import { basename, relativePath } from '@/lib/utils'

export type View = 'chat' | 'explorer' | 'mcp' | 'agents' | 'extensions'
export type BottomTab = 'terminal' | 'output' | 'mcp' | 'problems' | 'agents' | 'roblox' | 'pcuse'

export interface Buffer {
  content: string
  language: string
  dirty: boolean
}

export interface StreamHandle {
  conversationId: string
  messageId: string
  provider: ProviderId
  model: string
  kind: 'chat' | 'compare' | 'inline'
}

export interface Toast {
  id: string
  title: string
  body?: string
  tone: 'info' | 'success' | 'error' | 'warn'
}

export interface LogLine {
  ts: number
  level: 'info' | 'warn' | 'error'
  text: string
}

export interface NotificationItem {
  id: string
  title: string
  body: string
  ts: number
  read: boolean
}

export interface CompareResult {
  provider: ProviderId
  model: string
  text: string
  tokensIn: number
  tokensOut: number
  cost: number
  loading: boolean
  error?: string
}

export const DEFAULT_SETTINGS: Settings = {
  language: 'en',
  startupBehavior: 'restore',
  autoUpdate: true,
  telemetry: false,
  localOnly: false,
  theme: 'midnight',
  fontFamily: "'JetBrains Mono', ui-monospace, monospace",
  fontSize: 13,
  density: 'comfortable',
  glass: true,
  tabSize: 2,
  wordWrap: false,
  minimap: true,
  lineNumbers: true,
  formatOnSave: true,
  vimMode: false,
  inlineCompletions: true,
  defaultProvider: 'anthropic',
  defaultModel: 'claude-sonnet-4-5',
  fallbackChain: ['openai', 'gemini'],
  systemPrompt: presetSystem('general'),
  temperature: 0.7,
  maxTokens: 4096,
  compareProviders: ['openai', 'gemini'],
  voiceInput: false,
  tts: false,
  autonomy: 'ask',
  approvalCheckpoints: true,
  budgetCapUsd: 2,
  maxSteps: 12,
  pcSafeMode: true,
  screenIntervalMs: 2500,
  mouseSpeed: 1,
  shell: '',
  globalToolPermissions: { fs_write: 'ask', terminal_run: 'ask' },
  keybindings: {
    commandPalette: 'ctrl+shift+p',
    save: 'ctrl+s',
    toggleSidebar: 'ctrl+b',
    toggleChat: 'ctrl+alt+b',
    terminal: 'ctrl+`',
    settings: 'ctrl+,',
    newChat: 'ctrl+n',
    agents: 'ctrl+shift+a',
  },
}

interface Persisted {
  settings: Settings
  conversations: Conversation[]
  activeId: string | null
  tabs: EditorTab[]
  activeTabId: string | null
  workspace: string | null
  servers: McpServerConfig[]
  view: View
  sidebarWidth: number
  chatWidth: number
  bottomTab: BottomTab
  bottomOpen: boolean
  onboarded: boolean
  runs: AgentRun[]
}

interface AppStore {
  ready: boolean
  info: Awaited<ReturnType<typeof bridge.app.info>> | null
  settings: Settings
  vault: VaultStatus
  conversations: Conversation[]
  activeId: string | null
  workspace: string | null
  tree: FileNode[]
  tabs: EditorTab[]
  activeTabId: string | null
  splitTabId: string | null
  buffers: Record<string, Buffer>
  streams: Record<string, StreamHandle>
  servers: McpServerConfig[]
  mcp: Record<string, McpServerState>
  runs: AgentRun[]
  usage: UsageEntry[]
  git: GitInfo | null
  view: View
  sidebarWidth: number
  chatWidth: number
  sidebarOpen: boolean
  chatOpen: boolean
  bottomOpen: boolean
  bottomTab: BottomTab
  bottomHeight: number
  paletteOpen: boolean
  settingsOpen: boolean
  settingsSection: string
  onboardingOpen: boolean
  mcpManagerOpen: boolean
  compareOpen: boolean
  compareResults: CompareResult[]
  compareLoading: boolean
  toasts: Toast[]
  logs: LogLine[]
  notifications: NotificationItem[]
  searchQuery: string
  searchResults: { path: string; line: number; text: string }[]
  onboarded: boolean
  attachments: Attachment[]
  pcShot: PcScreenshot | null
  pcHistory: { ts: number; label: string; ok: boolean }[]

  setSettings: (patch: Partial<Settings>) => void
  setVault: (v: VaultStatus) => void
  setView: (v: View) => void
  setPaletteOpen: (open: boolean) => void
  setSettingsOpen: (open: boolean, section?: string) => void
  setOnboardingOpen: (open: boolean) => void
  setMcpManagerOpen: (open: boolean) => void
  setCompareOpen: (open: boolean) => void
  setSidebarWidth: (w: number) => void
  setChatWidth: (w: number) => void
  toggleSidebar: () => void
  toggleChat: () => void
  toggleBottom: (tab?: BottomTab) => void
  setBottomTab: (tab: BottomTab) => void
  setBottomHeight: (h: number) => void
  setSearchQuery: (q: string) => void
  runSearch: () => Promise<void>
  openWorkspace: (path?: string) => Promise<void>
  refreshTree: () => Promise<void>
  refreshGit: () => Promise<void>
  openFile: (path: string) => Promise<void>
  closeTab: (id: string) => void
  setActiveTab: (id: string) => void
  setSplitTab: (id: string | null) => void
  updateBuffer: (tabId: string, content: string) => void
  saveActiveTab: () => Promise<void>
  newFile: () => Promise<void>
  newConversation: () => void
  selectConversation: (id: string) => void
  deleteConversation: (id: string) => void
  renameConversation: (id: string, title: string) => void
  pinConversation: (id: string) => void
  forkConversation: (messageId: string) => void
  setConversationPreset: (preset: string) => void
  setConversationModel: (provider: ProviderId, model: string) => void
  sendMessage: (text: string, attachments?: Attachment[]) => Promise<void>
  regenerate: (messageId: string) => Promise<void>
  editMessage: (messageId: string, content: string) => void
  stopStreams: () => Promise<void>
  onStreamEvent: (event: StreamEvent) => void
  addAttachments: () => Promise<void>
  removeAttachment: (id: string) => void
  comparePrompt: (prompt: string) => Promise<void>
  upsertServer: (config: McpServerConfig) => void
  removeServer: (id: string) => void
  connectServer: (id: string) => Promise<void>
  disconnectServer: (id: string) => Promise<void>
  setMcpState: (state: McpServerState) => void
  callTool: (serverId: string, tool: string, args: Record<string, unknown>) => Promise<McpToolResult>
  startRun: (goal: string, agentType: AgentRun['agentType']) => string
  setRun: (run: AgentRun) => void
  stopRun: (id: string) => void
  pauseRun: (id: string) => void
  resumeRun: (id: string) => void
  approveStep: (runId: string, stepId: string, approved: boolean) => void
  addStep: (runId: string, step: AgentStep) => void
  patchStep: (runId: string, stepId: string, patch: Partial<AgentStep>) => void
  recordUsage: (entry: UsageEntry) => void
  captureScreen: () => Promise<void>
  pcAction: (action: Parameters<typeof bridge.pc.action>[0], label: string) => Promise<void>
  toast: (title: string, body?: string, tone?: Toast['tone']) => void
  dismissToast: (id: string) => void
  pushLog: (level: LogLine['level'], text: string) => void
  notify: (title: string, body: string) => void
  markNotificationsRead: () => void
  exportConversation: (id: string) => Promise<void>
  completeOnboarding: () => void
}

function newConversation(): Conversation {
  const settings = useApp.getState().settings
  return {
    id: nanoid(),
    title: 'New chat',
    messages: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
    provider: settings.defaultProvider,
    model: settings.defaultModel,
    preset: 'general',
  }
}

function titleFrom(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length > 46 ? clean.slice(0, 46) + '…' : clean || 'New chat'
}

let persistTimer: ReturnType<typeof setTimeout> | null = null
function persist() {
  if (persistTimer) clearTimeout(persistTimer)
  persistTimer = setTimeout(() => {
    const s = useApp.getState()
    const payload: Persisted = {
      settings: s.settings,
      conversations: s.conversations.slice(0, 120),
      activeId: s.activeId,
      tabs: s.tabs,
      activeTabId: s.activeTabId,
      workspace: s.workspace,
      servers: s.servers,
      view: s.view,
      sidebarWidth: s.sidebarWidth,
      chatWidth: s.chatWidth,
      bottomTab: s.bottomTab,
      bottomOpen: s.bottomOpen,
      onboarded: s.onboarded,
      runs: s.runs.slice(0, 20),
    }
    void bridge.store.set('app-state', payload)
  }, 350)
}

function updateMessage(
  conversations: Conversation[],
  conversationId: string,
  messageId: string,
  patch: (m: ChatMessage) => ChatMessage,
): Conversation[] {
  return conversations.map((c) =>
    c.id === conversationId
      ? {
          ...c,
          updatedAt: Date.now(),
          messages: c.messages.map((m) => (m.id === messageId ? patch(m) : m)),
        }
      : c,
  )
}

export const useApp = create<AppStore>((set, get) => ({
  ready: false,
  info: null,
  settings: DEFAULT_SETTINGS,
  vault: {},
  conversations: [],
  activeId: null,
  workspace: null,
  tree: [],
  tabs: [],
  activeTabId: null,
  splitTabId: null,
  buffers: {},
  streams: {},
  servers: [],
  mcp: {},
  runs: [],
  usage: [],
  git: null,
  view: 'chat',
  sidebarWidth: 268,
  chatWidth: 400,
  sidebarOpen: true,
  chatOpen: true,
  bottomOpen: false,
  bottomTab: 'terminal',
  bottomHeight: 240,
  paletteOpen: false,
  settingsOpen: false,
  settingsSection: 'general',
  onboardingOpen: false,
  mcpManagerOpen: false,
  compareOpen: false,
  compareResults: [],
  compareLoading: false,
  toasts: [],
  logs: [],
  notifications: [],
  searchQuery: '',
  searchResults: [],
  onboarded: false,
  attachments: [],
  pcShot: null,
  pcHistory: [],

  setSettings: (patch) => {
    const settings = { ...get().settings, ...patch }
    set({ settings })
    if (patch.theme || patch.customTheme) applyTheme(resolveTheme(settings))
    persist()
  },
  setVault: (vault) => set({ vault }),
  setView: (view) => {
    set({ view, sidebarOpen: true })
    persist()
  },
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
  setSettingsOpen: (settingsOpen, settingsSection) =>
    set({ settingsOpen, settingsSection: settingsSection ?? get().settingsSection }),
  setOnboardingOpen: (onboardingOpen) => set({ onboardingOpen }),
  setMcpManagerOpen: (mcpManagerOpen) => set({ mcpManagerOpen }),
  setCompareOpen: (compareOpen) => set({ compareOpen }),
  setSidebarWidth: (sidebarWidth) => {
    set({ sidebarWidth: Math.min(460, Math.max(200, sidebarWidth)) })
    persist()
  },
  setChatWidth: (chatWidth) => {
    set({ chatWidth: Math.min(720, Math.max(320, chatWidth)) })
    persist()
  },
  toggleSidebar: () => set({ sidebarOpen: !get().sidebarOpen }),
  toggleChat: () => set({ chatOpen: !get().chatOpen }),
  toggleBottom: (tab) => {
    const { bottomOpen, bottomTab } = get()
    if (tab) set({ bottomOpen: bottomOpen && bottomTab === tab ? false : true, bottomTab: tab })
    else set({ bottomOpen: !bottomOpen })
    persist()
  },
  setBottomTab: (bottomTab) => {
    set({ bottomTab, bottomOpen: true })
    persist()
  },
  setBottomHeight: (bottomHeight) => set({ bottomHeight: Math.min(560, Math.max(120, bottomHeight)) }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  runSearch: async () => {
    const { workspace, searchQuery } = get()
    if (!workspace || !searchQuery.trim()) {
      set({ searchResults: [] })
      return
    }
    const results = await bridge.fs.search(workspace, searchQuery)
    set({ searchResults: results })
  },

  openWorkspace: async (path) => {
    const chosen = path ?? (await bridge.fs.openFolder())
    if (!chosen) return
    set({ workspace: chosen, tree: await bridge.fs.readTree(chosen), view: 'explorer' })
    await bridge.fs.watch(chosen)
    get().refreshGit()
    get().toast('Workspace opened', chosen, 'success')
    persist()
  },
  refreshTree: async () => {
    const { workspace } = get()
    if (!workspace) return
    set({ tree: await bridge.fs.readTree(workspace) })
  },
  refreshGit: async () => {
    const { workspace } = get()
    if (!workspace) return
    try {
      set({ git: await bridge.git.status(workspace) })
    } catch {
      set({ git: null })
    }
  },

  openFile: async (path) => {
    const existing = get().tabs.find((t) => t.path === path)
    if (existing) {
      set({ activeTabId: existing.id })
      return
    }
    try {
      const { content, language } = await bridge.fs.readFile(path)
      const tab: EditorTab = { id: nanoid(), path, name: basename(path), language }
      set({
        tabs: [...get().tabs, tab],
        activeTabId: tab.id,
        buffers: { ...get().buffers, [tab.id]: { content, language, dirty: false } },
      })
      persist()
    } catch (err) {
      get().toast('Could not open file', (err as Error).message, 'error')
    }
  },
  closeTab: (id) => {
    const { tabs, activeTabId, buffers } = get()
    const index = tabs.findIndex((t) => t.id === id)
    const next = tabs.filter((t) => t.id !== id)
    const nextBuffers = { ...buffers }
    delete nextBuffers[id]
    set({
      tabs: next,
      buffers: nextBuffers,
      activeTabId: activeTabId === id ? (next[Math.max(0, index - 1)]?.id ?? null) : activeTabId,
      splitTabId: get().splitTabId === id ? null : get().splitTabId,
    })
    persist()
  },
  setActiveTab: (activeTabId) => set({ activeTabId }),
  setSplitTab: (splitTabId) => set({ splitTabId }),
  updateBuffer: (tabId, content) => {
    const buffer = get().buffers[tabId]
    if (!buffer) return
    set({
      buffers: { ...get().buffers, [tabId]: { ...buffer, content, dirty: true } },
      tabs: get().tabs.map((t) => (t.id === tabId ? { ...t, dirty: true } : t)),
    })
  },
  saveActiveTab: async () => {
    const { activeTabId, tabs, buffers } = get()
    const tab = tabs.find((t) => t.id === activeTabId)
    const buffer = activeTabId ? buffers[activeTabId] : null
    if (!tab || !buffer) return
    await bridge.fs.writeFile(tab.path, buffer.content)
    set({
      buffers: { ...buffers, [tab.id]: { ...buffer, dirty: false } },
      tabs: tabs.map((t) => (t.id === tab.id ? { ...t, dirty: false } : t)),
    })
    get().toast('Saved', relativePath(get().workspace ?? '', tab.path), 'success')
    get().refreshTree()
    get().refreshGit()
  },
  newFile: async () => {
    const { workspace } = get()
    if (!workspace) {
      get().openWorkspace()
      return
    }
    const name = `untitled-${Date.now().toString(36)}.ts`
    const path = `${workspace}/${name}`
    await bridge.fs.createFile(path)
    await get().openFile(path)
    get().refreshTree()
  },

  newConversation: () => {
    const conv = newConversation()
    set({ conversations: [conv, ...get().conversations], activeId: conv.id, view: 'chat' })
    persist()
  },
  selectConversation: (activeId) => set({ activeId, view: 'chat' }),
  deleteConversation: (id) => {
    const conversations = get().conversations.filter((c) => c.id !== id)
    set({
      conversations,
      activeId: get().activeId === id ? (conversations[0]?.id ?? null) : get().activeId,
    })
    persist()
  },
  renameConversation: (id, title) => {
    set({ conversations: get().conversations.map((c) => (c.id === id ? { ...c, title } : c)) })
    persist()
  },
  pinConversation: (id) => {
    set({
      conversations: get().conversations.map((c) => (c.id === id ? { ...c, pinned: !c.pinned } : c)),
    })
    persist()
  },
  forkConversation: (messageId) => {
    const conv = get().conversations.find((c) => c.id === get().activeId)
    if (!conv) return
    const index = conv.messages.findIndex((m) => m.id === messageId)
    if (index < 0) return
    const forked: Conversation = {
      ...conv,
      id: nanoid(),
      title: `${conv.title} (fork)`,
      messages: conv.messages.slice(0, index + 1).map((m) => ({ ...m })),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      branchOf: messageId,
      parentId: conv.id,
    }
    set({ conversations: [forked, ...get().conversations], activeId: forked.id })
    get().toast('Conversation forked', 'You can now explore a different direction', 'success')
    persist()
  },
  setConversationPreset: (preset) => {
    set({
      conversations: get().conversations.map((c) =>
        c.id === get().activeId ? { ...c, preset, systemPrompt: presetSystem(preset) } : c,
      ),
    })
    persist()
  },
  setConversationModel: (provider, model) => {
    set({
      conversations: get().conversations.map((c) =>
        c.id === get().activeId ? { ...c, provider, model } : c,
      ),
    })
    persist()
  },

  sendMessage: async (text, attachments) => {
    const state = get()
    let conv = state.conversations.find((c) => c.id === state.activeId)
    if (!conv) {
      conv = newConversation()
      set({ conversations: [conv, ...state.conversations], activeId: conv.id })
    }
    const provider = conv.provider ?? state.settings.defaultProvider
    const model = conv.model ?? state.settings.defaultModel
    const now = Date.now()
    const userMessage: ChatMessage = {
      id: nanoid(),
      role: 'user',
      content: text,
      createdAt: now,
      attachments,
    }
    const assistant: ChatMessage = {
      id: nanoid(),
      role: 'assistant',
      content: '',
      createdAt: now + 1,
      provider,
      model,
      streaming: true,
    }
    const messages = [...conv.messages, userMessage, assistant]
    const conversations = state.conversations.map((c) =>
      c.id === conv!.id
        ? {
            ...c,
            title: c.messages.length === 0 ? titleFrom(text) : c.title,
            messages,
            updatedAt: now,
          }
        : c,
    )
    const streamId = nanoid()
    set({
      conversations,
      activeId: conv.id,
      view: 'chat',
      attachments: [],
      streams: { ...state.streams, [streamId]: { conversationId: conv.id, messageId: assistant.id, provider, model, kind: 'chat' } },
    })
    persist()

    const wire = messages
      .filter((m) => m.id !== assistant.id)
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .filter((m) => m.content.trim() || m.attachments?.length)
      .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }))
    if (!wire.length) wire.push({ role: 'user', content: text })

    try {
      await bridge.ai.stream({
        streamId,
        provider,
        model,
        messages: wire,
        system: conv.systemPrompt ?? state.settings.systemPrompt,
        temperature: state.settings.temperature,
        maxTokens: state.settings.maxTokens,
        fallback: state.settings.fallbackChain,
        attachments: (attachments ?? [])
          .filter((a) => a.kind === 'image')
          .map((a) => ({ mime: a.mime ?? 'image/png', data: a.data })),
      })
    } catch (err) {
      get().onStreamEvent({ streamId, type: 'error', message: (err as Error).message })
    }
  },

  regenerate: async (messageId) => {
    const conv = get().conversations.find((c) => c.id === get().activeId)
    if (!conv) return
    const index = conv.messages.findIndex((m) => m.id === messageId)
    const priorUser = [...conv.messages.slice(0, index)].reverse().find((m) => m.role === 'user')
    if (!priorUser) return
    const trimmed: Conversation = { ...conv, messages: conv.messages.slice(0, index) }
    set({
      conversations: get().conversations.map((c) => (c.id === conv.id ? trimmed : c)),
    })
    await get().sendMessage(priorUser.content, priorUser.attachments)
  },
  editMessage: (messageId, content) => {
    const conv = get().conversations.find((c) => c.id === get().activeId)
    if (!conv) return
    const index = conv.messages.findIndex((m) => m.id === messageId)
    if (index < 0) return
    set({
      conversations: get().conversations.map((c) =>
        c.id === conv.id
          ? {
              ...c,
              messages: c.messages.map((m) => (m.id === messageId ? { ...m, content } : m)),
            }
          : c,
      ),
    })
    persist()
  },
  stopStreams: async () => {
    const { streams } = get()
    await Promise.all(Object.keys(streams).map((id) => bridge.ai.abort(id)))
    set({
      streams: {},
      conversations: get().conversations.map((c) => ({
        ...c,
        messages: c.messages.map((m) => (m.streaming ? { ...m, streaming: false } : m)),
      })),
    })
  },
  onStreamEvent: (event) => {
    const handle = get().streams[event.streamId]
    if (!handle) return
    if (event.type === 'delta') {
      set({
        conversations: updateMessage(get().conversations, handle.conversationId, handle.messageId, (m) => ({
          ...m,
          content: m.content + event.text,
        })),
      })
      return
    }
    if (event.type === 'usage') {
      const cost = estimateCost(event.provider, event.model, event.tokensIn, event.tokensOut)
      set({
        conversations: updateMessage(get().conversations, handle.conversationId, handle.messageId, (m) => ({
          ...m,
          tokensIn: event.tokensIn,
          tokensOut: event.tokensOut,
          cost,
          provider: event.provider,
          model: event.model,
        })),
      })
      return
    }
    if (event.type === 'error') {
      const streams = { ...get().streams }
      delete streams[event.streamId]
      set({
        streams,
        conversations: updateMessage(get().conversations, handle.conversationId, handle.messageId, (m) => ({
          ...m,
          streaming: false,
          error: event.message,
        })),
      })
      get().toast('Provider error', event.message.split('\n')[0], 'error')
      return
    }
    const streams = { ...get().streams }
    delete streams[event.streamId]
    set({
      streams,
      conversations: updateMessage(get().conversations, handle.conversationId, handle.messageId, (m) => ({
        ...m,
        streaming: false,
      })),
    })
    const conv = get().conversations.find((c) => c.id === handle.conversationId)
    const message = conv?.messages.find((m) => m.id === handle.messageId)
    if (message && (message.tokensIn ?? 0) + (message.tokensOut ?? 0) > 0) {
      get().recordUsage({
        ts: Date.now(),
        provider: handle.provider,
        model: handle.model,
        tokensIn: message.tokensIn ?? 0,
        tokensOut: message.tokensOut ?? 0,
        cost: message.cost ?? 0,
        kind: 'chat',
      })
    }
    persist()
  },
  addAttachments: async () => {
    const files = await bridge.ui.pickFiles()
    const attachments: Attachment[] = files.map((f) => ({
      id: nanoid(),
      name: f.name,
      kind: f.kind,
      size: f.size,
      data: f.data,
      mime: f.mime,
    }))
    set({ attachments: [...get().attachments, ...attachments] })
  },
  removeAttachment: (id) => set({ attachments: get().attachments.filter((a) => a.id !== id) }),
  comparePrompt: async (prompt) => {
    const state = get()
    const providers = state.settings.compareProviders.length
      ? state.settings.compareProviders
      : [state.settings.defaultProvider]
    const initial: CompareResult[] = providers.map((provider) => ({
      provider,
      model: providerMap[provider].models[0]?.id ?? '',
      text: '',
      tokensIn: 0,
      tokensOut: 0,
      cost: 0,
      loading: true,
    }))
    set({ compareOpen: true, compareResults: initial, compareLoading: true })
    await Promise.all(
      initial.map(async (entry, index) => {
        try {
          const result = await bridge.ai.complete({
            provider: entry.provider,
            model: entry.model,
            messages: [{ role: 'user', content: prompt }],
            temperature: 0.7,
            maxTokens: 900,
          })
          const cost = estimateCost(entry.provider, entry.model, result.tokensIn, result.tokensOut)
          set({
            compareResults: get().compareResults.map((r, i) =>
              i === index
                ? { ...r, text: result.text, tokensIn: result.tokensIn, tokensOut: result.tokensOut, cost, loading: false }
                : r,
            ),
          })
          get().recordUsage({
            ts: Date.now(),
            provider: entry.provider,
            model: entry.model,
            tokensIn: result.tokensIn,
            tokensOut: result.tokensOut,
            cost,
            kind: 'compare',
          })
        } catch (err) {
          set({
            compareResults: get().compareResults.map((r, i) =>
              i === index ? { ...r, loading: false, error: (err as Error).message } : r,
            ),
          })
        }
      }),
    )
    set({ compareLoading: false })
  },

  upsertServer: (config) => {
    const servers = get().servers.some((s) => s.id === config.id)
      ? get().servers.map((s) => (s.id === config.id ? config : s))
      : [...get().servers, config]
    set({ servers })
    persist()
  },
  removeServer: (id) => {
    void bridge.mcp.disconnect(id)
    const mcp = { ...get().mcp }
    delete mcp[id]
    set({ servers: get().servers.filter((s) => s.id !== id), mcp })
    persist()
  },
  connectServer: async (id) => {
    const config = get().servers.find((s) => s.id === id)
    if (!config) return
    set({
      mcp: {
        ...get().mcp,
        [id]: {
          id,
          status: 'connecting',
          tools: [],
          resources: [],
          prompts: [],
          logs: [],
        },
      },
    })
    try {
      const state = await bridge.mcp.connect(config)
      set({ mcp: { ...get().mcp, [id]: state } })
      if (state.status === 'connected') {
        get().toast(`${config.name} connected`, `${state.tools.length} tools discovered`, 'success')
        get().pushLog('info', `[mcp] ${config.name} connected (${state.tools.length} tools)`)
      } else {
        get().toast(`${config.name} failed`, state.error ?? 'Unknown error', 'error')
      }
    } catch (err) {
      set({
        mcp: {
          ...get().mcp,
          [id]: { id, status: 'error', error: (err as Error).message, tools: [], resources: [], prompts: [], logs: [] },
        },
      })
      get().toast(`${config.name} failed`, (err as Error).message, 'error')
    }
  },
  disconnectServer: async (id) => {
    await bridge.mcp.disconnect(id)
    const current = get().mcp[id]
    if (current) set({ mcp: { ...get().mcp, [id]: { ...current, status: 'disconnected', tools: [] } } })
  },
  setMcpState: (state) => set({ mcp: { ...get().mcp, [state.id]: state } }),
  callTool: async (serverId, tool, args) => {
    const result = await bridge.mcp.callTool(serverId, tool, args)
    get().pushLog('info', `[mcp] ${tool} → ${result.durationMs}ms`)
    return result
  },

  startRun: (goal, agentType) => {
    const settings = get().settings
    const run: AgentRun = {
      id: nanoid(),
      goal,
      agentType,
      status: 'running',
      steps: [],
      provider: settings.defaultProvider,
      model: settings.defaultModel,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      tokensIn: 0,
      tokensOut: 0,
      cost: 0,
      workspace: get().workspace ?? undefined,
    }
    set({ runs: [run, ...get().runs], view: 'agents', bottomOpen: true, bottomTab: 'agents' })
    persist()
    void import('./agentRunner').then((m) => m.executeAgent(run.id))
    return run.id
  },
  setRun: (run) => {
    set({ runs: get().runs.map((r) => (r.id === run.id ? run : r)) })
    persist()
  },
  stopRun: (id) => {
    set({
      runs: get().runs.map((r) => (r.id === id ? { ...r, status: 'stopped', updatedAt: Date.now() } : r)),
    })
    void import('./agentRunner').then((m) => m.cancelAgent(id))
  },
  pauseRun: (id) => {
    set({
      runs: get().runs.map((r) => (r.id === id ? { ...r, status: 'paused', updatedAt: Date.now() } : r)),
    })
  },
  resumeRun: (id) => {
    set({
      runs: get().runs.map((r) => (r.id === id ? { ...r, status: 'running', updatedAt: Date.now() } : r)),
    })
  },
  approveStep: (runId, stepId, approved) => {
    void import('./agentRunner').then((m) => m.resolveApproval(runId, stepId, approved))
    set({
      runs: get().runs.map((r) =>
        r.id === runId
          ? {
              ...r,
              status: 'running',
              steps: r.steps.map((s) =>
                s.id === stepId ? { ...s, status: approved ? 'running' : 'skipped' } : s,
              ),
            }
          : r,
      ),
    })
  },
  addStep: (runId, step) => {
    set({
      runs: get().runs.map((r) =>
        r.id === runId ? { ...r, steps: [...r.steps, step], updatedAt: Date.now() } : r,
      ),
    })
  },
  patchStep: (runId, stepId, patch) => {
    set({
      runs: get().runs.map((r) =>
        r.id === runId
          ? {
              ...r,
              updatedAt: Date.now(),
              steps: r.steps.map((s) => (s.id === stepId ? { ...s, ...patch } : s)),
            }
          : r,
      ),
    })
  },

  recordUsage: (entry) => {
    set({ usage: [...get().usage, entry] })
    void bridge.usage.add(entry)
    persist()
  },
  captureScreen: async () => {
    try {
      const shot = await bridge.pc.screenshot()
      set({ pcShot: shot })
      get().pushLog('info', `[pc] captured ${shot.width}×${shot.height}`)
    } catch (err) {
      get().toast('Screen capture failed', (err as Error).message, 'error')
    }
  },
  pcAction: async (action, label) => {
    if (get().settings.pcSafeMode) {
      const ok = window.confirm(`Nexus AI wants to control your desktop:\n\n${label}\n\nAllow this action?`)
      if (!ok) return
    }
    try {
      const result = await bridge.pc.action(action)
      set({
        pcHistory: [{ ts: Date.now(), label, ok: result.ok }, ...get().pcHistory].slice(0, 60),
      })
      if (!result.ok) get().toast('Action failed', result.error ?? 'Unknown error', 'error')
    } catch (err) {
      set({ pcHistory: [{ ts: Date.now(), label, ok: false }, ...get().pcHistory].slice(0, 60) })
      get().toast('Action failed', (err as Error).message, 'error')
    }
  },

  toast: (title, body, tone = 'info') => {
    const id = nanoid()
    set({ toasts: [...get().toasts, { id, title, body, tone }] })
    setTimeout(() => get().dismissToast(id), 5200)
  },
  dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
  pushLog: (level, text) => {
    set({ logs: [...get().logs, { ts: Date.now(), level, text }].slice(-500) })
    if (level === 'error') get().notify('Nexus AI', text)
  },
  notify: (title, body) => {
    set({
      notifications: [{ id: nanoid(), title, body, ts: Date.now(), read: false }, ...get().notifications].slice(0, 50),
    })
    void bridge.ui.notify(title, body)
  },
  markNotificationsRead: () => {
    set({ notifications: get().notifications.map((n) => ({ ...n, read: true })) })
  },
  completeOnboarding: () => {
    set({ onboarded: true, onboardingOpen: false })
    persist()
  },
  exportConversation: async (id) => {
    const conv = get().conversations.find((c) => c.id === id)
    if (!conv) return
    const md = [
      `# ${conv.title}`,
      '',
      `_Exported ${new Date().toLocaleString()} · ${conv.provider}/${conv.model}_`,
      '',
      ...conv.messages.map(
        (m) => `## ${m.role === 'user' ? 'You' : 'Nexus AI'}\n\n${m.content}\n`,
      ),
    ].join('\n')
    const path = await bridge.ui.saveFile(`${conv.title.replace(/[^\w -]+/g, '')}.md`, md)
    if (path) get().toast('Conversation exported', path, 'success')
  },
}))

export async function boot() {
  const saved = await bridge.store.get<Persisted>('app-state')
  if (saved) {
    useApp.setState({
      settings: { ...DEFAULT_SETTINGS, ...saved.settings },
      conversations: saved.conversations ?? [],
      activeId: saved.activeId ?? null,
      tabs: saved.tabs ?? [],
      activeTabId: saved.activeTabId ?? null,
      workspace: saved.workspace ?? null,
      servers: saved.servers ?? [],
      view: saved.view ?? 'chat',
      sidebarWidth: saved.sidebarWidth ?? 268,
      chatWidth: saved.chatWidth ?? 400,
      bottomTab: saved.bottomTab ?? 'terminal',
      bottomOpen: saved.bottomOpen ?? false,
      onboarded: saved.onboarded ?? false,
      runs: saved.runs ?? [],
    })
  }
  const [info, vault, usage, mcpStates] = await Promise.all([
    bridge.app.info().catch(() => null),
    bridge.vault.status().catch(() => ({})),
    bridge.usage.list().catch(() => []),
    bridge.mcp.states().catch(() => []),
  ])
  const mcp: Record<string, McpServerState> = {}
  for (const state of mcpStates) mcp[state.id] = state
  useApp.setState({
    info,
    vault,
    usage,
    mcp,
    ready: true,
    onboardingOpen: !saved?.onboarded,
  })
  applyTheme(resolveTheme(useApp.getState().settings))
  if (!useApp.getState().conversations.length) {
    useApp.getState().newConversation()
  }
  if (useApp.getState().workspace) {
    void useApp.getState().refreshTree()
    void useApp.getState().refreshGit()
  }
}

export { THEMES }
