import { useCallback, useEffect, useMemo, useState } from 'react'
import Editor, { DiffEditor } from '@monaco-editor/react'
import {
  ArrowRightLeft,
  Bot,
  ChevronRight,
  Columns2,
  FileCode,
  FolderOpen,
  MessageSquare,
  Plug,
  Plus,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react'
import { useApp } from '@/state/store'
import { bridge } from '@/lib/bridge'
import { defineMonacoThemes, monaco } from '@/lib/monacoSetup'
import { AGENTS, ROLE_PRESETS } from '@shared/presets'
import { PROVIDERS, providerMap, getModel } from '@shared/providers'
import { cn, formatCost, formatTokens, relativePath, relativeTime } from '@/lib/utils'
import { Badge, Button, IconButton, Kbd, Modal, SectionTitle, Tooltip } from './ui'

interface PendingEdit {
  code: string
  language: string
}

function useApplyListener() {
  const [pending, setPending] = useState<PendingEdit | null>(null)

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<PendingEdit>).detail
      if (detail?.code) setPending(detail)
    }
    window.addEventListener('nexus:apply-code', handler)
    return () => window.removeEventListener('nexus:apply-code', handler)
  }, [])

  return { pending, clear: () => setPending(null) }
}

export function EditorArea() {
  const settings = useApp((s) => s.settings)
  const tabs = useApp((s) => s.tabs)
  const activeTabId = useApp((s) => s.activeTabId)
  const splitTabId = useApp((s) => s.splitTabId)
  const buffers = useApp((s) => s.buffers)
  const workspace = useApp((s) => s.workspace)
  const updateBuffer = useApp((s) => s.updateBuffer)
  const { pending, clear } = useApplyListener()
  const activeTab = tabs.find((t) => t.id === activeTabId)
  const activeBuffer = activeTabId ? buffers[activeTabId] : undefined
  const splitTab = tabs.find((t) => t.id === splitTabId)
  const splitBuffer = splitTabId ? buffers[splitTabId] : undefined

  useEffect(() => {
    defineMonacoThemes()
    const handler = () => defineMonacoThemes()
    window.addEventListener('nexus:theme-changed', handler)
    return () => window.removeEventListener('nexus:theme-changed', handler)
  }, [])

  const handleMount = useCallback(
    (editor: monaco.editor.IStandaloneCodeEditor, monacoApi: typeof monaco) => {
      // Basic vim-style normal mode (Esc, hjkl, i) when enabled in settings.
      if (useApp.getState().settings.vimMode) {
        let normal = true
        editor.updateOptions({ cursorStyle: 'block' })
        const move = (command: string) => editor.trigger('vim', command, null)
        editor.addCommand(monacoApi.KeyCode.Escape, () => {
          normal = true
          editor.updateOptions({ cursorStyle: 'block' })
        })
        editor.addCommand(monacoApi.KeyCode.KeyI, () => {
          if (!normal) return
          normal = false
          editor.updateOptions({ cursorStyle: 'line' })
        })
        for (const [key, command] of [
          [monacoApi.KeyCode.KeyH, 'cursorLeft'],
          [monacoApi.KeyCode.KeyJ, 'cursorDown'],
          [monacoApi.KeyCode.KeyK, 'cursorUp'],
          [monacoApi.KeyCode.KeyL, 'cursorRight'],
        ] as [number, string][]) {
          editor.addCommand(key, () => {
            if (normal) move(command)
          })
        }
      }

      // AI inline completions (ghost text)
      const provider = monacoApi.languages.registerInlineCompletionsProvider({ pattern: '**' }, {
        provideInlineCompletions: async (model: monaco.editor.ITextModel, position: { lineNumber: number; column: number }, _ctx: unknown, token: { isCancellationRequested: boolean }) => {
          const state = useApp.getState()
          if (!state.settings.inlineCompletions) return { items: [] }
          const text = model.getValue()
          if (text.length > 12000) return { items: [] }
          const before = text.slice(0, model.getOffsetAt(position as never)).slice(-3000)
          const after = text.slice(model.getOffsetAt(position as never)).slice(0, 800)
          try {
            const result = await bridge.ai.complete({
              provider: state.settings.defaultProvider,
              model: state.settings.defaultModel,
              temperature: 0.2,
              maxTokens: 120,
              system:
                'You are a code completion engine. Reply with ONLY the exact text to insert at the cursor. No explanations, no code fences, no duplicated context.',
              messages: [
                {
                  role: 'user',
                  content: `Language: ${model.getLanguageId()}\nFile: ${model.uri.path}\n\nBEFORE:\n${before}\n\nAFTER:\n${after}\n\nInsert only the missing code at the cursor.`,
                },
              ],
            })
            if (token.isCancellationRequested) return { items: [] }
            const insert = result.text.replace(/^```[\w-]*\n?|```$/g, '').replace(/^\n+/, '')
            if (!insert.trim()) return { items: [] }
            return {
              items: [
                {
                  insertText: insert,
                  range: new monacoApi.Range(position.lineNumber, position.column, position.lineNumber, position.column),
                },
              ],
            }
          } catch {
            return { items: [] }
          }
        },
        freeInlineCompletions: () => undefined,
      } as never)
      const disposables = [provider, editor]
      window.addEventListener('beforeunload', () => disposables.forEach((d) => d.dispose?.()))
    },
    [],
  )

  if (!tabs.length) return <DashboardView />

  const breadcrumbs = activeTab ? relativePath(workspace ?? '', activeTab.path).split('/') : []

  return (
    <section className="flex min-h-0 flex-1 flex-col bg-app">
      <TabBar />
      {activeTab ? (
        <div className="flex h-6 shrink-0 items-center gap-1 border-b border-border/70 px-3 text-[10px] text-muted">
          {breadcrumbs.map((crumb, index) => (
            <span key={`${crumb}-${index}`} className="flex items-center gap-1">
              {index > 0 ? <ChevronRight size={9} /> : null}
              <span className={index === breadcrumbs.length - 1 ? 'text-fg/80' : ''}>{crumb}</span>
            </span>
          ))}
          <div className="flex-1" />
          {activeTab ? <span className="uppercase">{activeTab.language}</span> : null}
          <Tooltip content="Split editor (Ctrl+\)">
            <button
              onClick={() => useApp.getState().setSplitTab(splitTabId ? null : tabs.find((t) => t.id !== activeTabId)?.id ?? null)}
              className={cn('rounded p-0.5 hover:text-fg', splitTabId && 'text-accent')}
            >
              <Columns2 size={11} />
            </button>
          </Tooltip>
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1">
          {activeTab && activeBuffer ? (
            <Editor
              path={activeTab.path}
              language={activeBuffer.language}
              value={activeBuffer.content}
              theme="nexus"
              onChange={(value) => updateBuffer(activeTab.id, value ?? '')}
              onMount={handleMount}
              options={{
                fontFamily: settings.fontFamily,
                fontSize: settings.fontSize,
                tabSize: settings.tabSize,
                wordWrap: settings.wordWrap ? 'on' : 'off',
                minimap: { enabled: settings.minimap },
                lineNumbers: settings.lineNumbers ? 'on' : 'off',
                stickyScroll: { enabled: true },
                smoothScrolling: true,
                cursorBlinking: 'smooth',
                cursorSmoothCaretAnimation: 'on',
                renderLineHighlight: 'all',
                padding: { top: 12 },
                scrollBeyondLastLine: false,
                automaticLayout: true,
                formatOnPaste: settings.formatOnSave,
                bracketPairColorization: { enabled: true },
                guides: { indentation: true, bracketPairs: true },
                inlineSuggest: { enabled: settings.inlineCompletions },
                fixedOverflowWidgets: true,
              }}
            />
          ) : (
            <div className="grid h-full place-items-center text-xs text-muted">Select a file to start editing</div>
          )}
        </div>
        {splitTab && splitBuffer ? (
          <div className="flex min-w-0 flex-1 flex-col border-l border-border">
            <div className="flex h-7 items-center gap-2 border-b border-border px-2 text-[11px] text-muted">
              <span className="truncate">{splitTab.name}</span>
              <button onClick={() => useApp.getState().setSplitTab(null)} className="ml-auto rounded p-0.5 hover:text-fg">
                <X size={11} />
              </button>
            </div>
            <Editor
              path={splitTab.path}
              language={splitBuffer.language}
              value={splitBuffer.content}
              theme="nexus"
              onChange={(value) => updateBuffer(splitTab.id, value ?? '')}
              options={{
                fontFamily: settings.fontFamily,
                fontSize: settings.fontSize,
                tabSize: settings.tabSize,
                wordWrap: settings.wordWrap ? 'on' : 'off',
                minimap: { enabled: false },
                lineNumbers: settings.lineNumbers ? 'on' : 'off',
                automaticLayout: true,
                padding: { top: 12 },
              }}
            />
          </div>
        ) : null}
      </div>

      <Modal
        open={Boolean(pending)}
        onOpenChange={(open) => !open && clear()}
        title="Review AI edit"
        description={activeTab ? `Apply to ${activeTab.name} — accept or reject the change.` : 'Open a file first.'}
        width="max-w-5xl"
        footer={
          <>
            <Button variant="ghost" onClick={clear}>Reject</Button>
            <Button
              variant="primary"
              disabled={!activeTab}
              onClick={() => {
                if (activeTab && pending) {
                  updateBuffer(activeTab.id, pending.code)
                  useApp.getState().toast('Edit applied', `${activeTab.name} updated — save with Ctrl+S`, 'success')
                }
                clear()
              }}
            >
              Accept change
            </Button>
          </>
        }
      >
        {activeTab && activeBuffer && pending ? (
          <div className="h-[52vh] overflow-hidden rounded-lg border border-border">
            <DiffEditor
              original={activeBuffer.content}
              modified={pending.code}
              language={pending.language || activeBuffer.language}
              theme="nexus"
              options={{ renderSideBySide: true, readOnly: true, fontFamily: settings.fontFamily, fontSize: settings.fontSize, minimap: { enabled: false } }}
            />
          </div>
        ) : (
          <div className="text-xs text-muted">Open a file to review this edit.</div>
        )}
      </Modal>
    </section>
  )
}

function TabBar() {
  const tabs = useApp((s) => s.tabs)
  const activeTabId = useApp((s) => s.activeTabId)
  const setActiveTab = useApp((s) => s.setActiveTab)
  const closeTab = useApp((s) => s.closeTab)

  return (
    <div className="flex h-9 shrink-0 items-stretch overflow-x-auto border-b border-border bg-panel/40">
      {tabs.map((tab) => (
        <div
          key={tab.id}
          className={cn(
            'group flex min-w-[110px] max-w-[220px] items-center gap-1.5 border-r border-border px-2.5 text-[11px]',
            activeTabId === tab.id ? 'bg-app text-fg' : 'text-muted hover:bg-hover/60',
          )}
        >
          <button onClick={() => setActiveTab(tab.id)} className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
            <FileCode size={12} className={activeTabId === tab.id ? 'text-accent' : 'text-muted'} />
            <span className="truncate">{tab.name}</span>
            {tab.dirty ? <span className="h-1.5 w-1.5 rounded-full bg-accent" /> : null}
          </button>
          <button onClick={() => closeTab(tab.id)} className="rounded p-0.5 text-muted opacity-0 hover:text-fg group-hover:opacity-100">
            <X size={11} />
          </button>
        </div>
      ))}
      <div className="flex items-center px-1.5">
        <Tooltip content="New file">
          <button onClick={() => useApp.getState().newFile()} className="rounded p-1 text-muted hover:bg-hover hover:text-fg">
            <Plus size={12} />
          </button>
        </Tooltip>
      </div>
    </div>
  )
}

function DashboardView() {
  const workspace = useApp((s) => s.workspace)
  const conversations = useApp((s) => s.conversations)
  const usage = useApp((s) => s.usage)
  const runs = useApp((s) => s.runs)
  const servers = useApp((s) => s.servers)
  const mcp = useApp((s) => s.mcp)
  const settings = useApp((s) => s.settings)
  const setView = useApp((s) => s.setView)

  const today = new Date().setHours(0, 0, 0, 0)
  const todayUsage = usage.filter((u) => u.ts >= today)
  const cost = todayUsage.reduce((sum, u) => sum + u.cost, 0)
  const tokens = todayUsage.reduce((sum, u) => sum + u.tokensIn + u.tokensOut, 0)
  const connected = Object.values(mcp).filter((m) => m.status === 'connected').length
  const model = getModel(settings.defaultProvider, settings.defaultModel)

  const actions = [
    { icon: FolderOpen, label: 'Open project folder', onClick: () => useApp.getState().openWorkspace() },
    { icon: MessageSquare, label: 'Start a new chat', onClick: () => { useApp.getState().newConversation(); useApp.getState().setView('chat') } },
    { icon: Plug, label: 'Connect an MCP server', onClick: () => useApp.getState().setMcpManagerOpen(true) },
    { icon: Terminal, label: 'Open terminal', onClick: () => useApp.getState().toggleBottom('terminal') },
  ]

  return (
    <div className="nx-scroll flex-1 bg-app">
      <div className="mx-auto max-w-5xl px-8 py-10">
        <div className="mb-8 flex items-start justify-between gap-6">
          <div>
            <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-2 py-0.5 text-[10px] font-medium text-accent">
              <Sparkles size={10} /> Nexus AI workspace
            </div>
            <h1 className="text-balance text-2xl font-semibold tracking-tight">
              {workspace ? workspace.split(/[\\/]/).pop() : 'A desktop AI coding assistant'}
            </h1>
            <p className="mt-1.5 max-w-xl text-[13px] leading-6 text-muted">
              Monaco editing, ten AI providers, MCP tools, autonomous agents and desktop control — all local, in one
              window.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="primary" onClick={() => useApp.getState().newConversation()}>
                <MessageSquare size={14} /> New chat
              </Button>
              <Button onClick={() => useApp.getState().openWorkspace()}>
                <FolderOpen size={14} /> Open folder
              </Button>
            </div>
          </div>
          <div className="hidden w-56 shrink-0 rounded-xl border border-border bg-panel/70 p-4 lg:block">
            <div className="text-[10px] uppercase tracking-wide text-muted">Active model</div>
            <div className="mt-1 text-[13px] font-medium">{model?.label ?? settings.defaultModel}</div>
            <div className="mt-0.5 text-[11px] text-muted">{providerMap[settings.defaultProvider].name}</div>
            <div className="mt-3 flex flex-wrap gap-1">
              {(model?.caps ?? []).map((cap) => (
                <Badge key={cap} tone="accent">{cap}</Badge>
              ))}
            </div>
            <div className="mt-3 text-[10px] text-muted">
              Context {model ? `${Math.round(model.context / 1000)}k` : '—'}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: 'Tokens today', value: formatTokens(tokens) },
            { label: 'Spend today', value: formatCost(cost) },
            { label: 'Agent runs', value: String(runs.length) },
            { label: 'MCP connected', value: `${connected}/${servers.length}` },
          ].map((stat) => (
            <div key={stat.label} className="rounded-lg border border-border bg-panel/50 p-3">
              <div className="text-[10px] uppercase tracking-wide text-muted">{stat.label}</div>
              <div className="mt-1 text-lg font-semibold">{stat.value}</div>
            </div>
          ))}
        </div>

        <div className="mt-8 grid gap-4 lg:grid-cols-[1.3fr_1fr]">
          <div>
            <SectionTitle>Quick actions</SectionTitle>
            <div className="grid grid-cols-2 gap-2">
              {actions.map((action) => (
                <button
                  key={action.label}
                  onClick={action.onClick}
                  className="flex items-center gap-2.5 rounded-lg border border-border bg-panel/40 p-3 text-left text-[12px] hover:border-accent/40 hover:bg-hover"
                >
                  <action.icon size={15} className="text-accent" />
                  {action.label}
                </button>
              ))}
            </div>

            <div className="mt-6">
              <SectionTitle right={<button className="text-[10px] text-accent" onClick={() => setView('chat')}>View all</button>}>
                Recent conversations
              </SectionTitle>
              <div className="space-y-1">
                {conversations.slice(0, 5).map((conv) => (
                  <button
                    key={conv.id}
                    onClick={() => useApp.getState().selectConversation(conv.id)}
                    className="flex w-full items-center justify-between gap-3 rounded-md border border-border px-3 py-2 text-left hover:bg-hover"
                  >
                    <span className="min-w-0 flex-1 truncate text-[12px]">{conv.title}</span>
                    <span className="text-[10px] text-muted">{relativeTime(conv.updatedAt)}</span>
                  </button>
                ))}
                {conversations.length === 0 ? <div className="text-[11px] text-muted">No chats yet.</div> : null}
              </div>
            </div>
          </div>

          <div>
            <SectionTitle>Agents</SectionTitle>
            <div className="space-y-1.5">
              {AGENTS.slice(0, 4).map((agent) => (
                <button
                  key={agent.id}
                  onClick={() => {
                    useApp.getState().setBottomTab('agents')
                    useApp.getState().setView('agents')
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg border border-border p-2.5 text-left hover:border-accent/40 hover:bg-hover"
                >
                  <div className="grid h-7 w-7 place-items-center rounded-md bg-accent/12 text-accent">
                    <Bot size={14} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium">{agent.name}</div>
                    <div className="truncate text-[10px] text-muted">{agent.description}</div>
                  </div>
                </button>
              ))}
            </div>
            <div className="mt-5">
              <SectionTitle>Prompt presets</SectionTitle>
              <div className="flex flex-wrap gap-1">
                {ROLE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    onClick={() => {
                      useApp.getState().setConversationPreset(preset.id)
                      useApp.getState().setView('chat')
                    }}
                    className="rounded-full border border-border px-2 py-0.5 text-[10px] text-muted hover:border-accent/40 hover:text-fg"
                  >
                    {preset.name}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-8 flex items-center gap-2 text-[10px] text-muted">
          <Kbd>Ctrl</Kbd> <Kbd>Shift</Kbd> <Kbd>P</Kbd> command palette · <Kbd>Ctrl</Kbd> <Kbd>Space</Kbd> summon from anywhere
        </div>
      </div>
    </div>
  )
}
