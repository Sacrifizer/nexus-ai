import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Blocks,
  Bot,
  ChevronRight,
  Download,
  File,
  FileCode,
  FileJson,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Grid2x2,
  ExternalLink,
  PanelLeftClose,
  Pin,
  Plus,
  Puzzle,
  RefreshCw,
  Search,
  Settings,
  Store,
  Terminal,
  Trash2,
  Workflow,
  X,
} from 'lucide-react'
import { useApp } from '@/state/store'
import type { FileNode } from '@shared/types'
import { MCP_MARKETPLACE } from '@shared/mcp-catalog'
import { AGENTS } from '@shared/presets'
import { basename, cn, relativePath, relativeTime } from '@/lib/utils'
import { Badge, Button, EmptyState, IconButton, Input, StatusDot, Tooltip } from './ui'

function fileIcon(name: string) {
  const ext = name.split('.').pop()?.toLowerCase() ?? ''
  if (['ts', 'tsx', 'js', 'jsx', 'lua', 'py', 'rs', 'go'].includes(ext)) return <FileCode size={13} className="text-[#82aaff]" />
  if (['json', 'jsonc'].includes(ext)) return <FileJson size={13} className="text-warn" />
  if (['md', 'txt'].includes(ext)) return <FileText size={13} className="text-muted" />
  return <File size={13} className="text-muted" />
}

function TreeItem({ node, depth, filter }: { node: FileNode; depth: number; filter: string }) {
  const [open, setOpen] = useState(depth === 0)
  const openFile = useApp((s) => s.openFile)
  const activePath = useApp((s) => s.tabs.find((t) => t.id === s.activeTabId)?.path)
  const git = useApp((s) => s.git)

  const status = git?.entries.find((e) => e.path === relativePath(useApp.getState().workspace ?? '', node.path))?.status

  if (filter && node.type === 'file' && !node.name.toLowerCase().includes(filter.toLowerCase())) return null

  if (node.type === 'dir') {
    const childMatches =
      !filter || node.children?.some((c) => c.name.toLowerCase().includes(filter.toLowerCase()))
    if (!childMatches) return null
    return (
      <div>
        <button
          onClick={() => setOpen((v) => !v)}
          className="group flex w-full items-center gap-1 rounded px-1.5 py-[3px] text-left text-[12px] text-fg/90 hover:bg-hover"
          style={{ paddingLeft: 6 + depth * 12 }}
        >
          <ChevronRight size={12} className={cn('shrink-0 text-muted transition-transform', open && 'rotate-90')} />
          {open ? <FolderOpen size={13} className="text-accent/80" /> : <Folder size={13} className="text-accent/70" />}
          <span className="truncate">{node.name}</span>
        </button>
        <AnimatePresence initial={false}>
          {open ? (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
              {node.children?.map((child) => (
                <TreeItem key={child.path} node={child} depth={depth + 1} filter={filter} />
              ))}
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    )
  }

  return (
    <button
      onClick={() => openFile(node.path)}
      className={cn(
        'flex w-full items-center gap-1.5 rounded px-1.5 py-[3px] text-left text-[12px] text-fg/85 hover:bg-hover',
        activePath === node.path && 'bg-accent/12 text-accent',
      )}
      style={{ paddingLeft: 18 + depth * 12 }}
    >
      {fileIcon(node.name)}
      <span className="flex-1 truncate">{node.name}</span>
      {status ? (
        <span className={cn('text-[9px] font-bold', status === 'M' ? 'text-warn' : status === 'U' ? 'text-success' : 'text-danger')}>
          {status}
        </span>
      ) : null}
    </button>
  )
}

function ExplorerView() {
  const workspace = useApp((s) => s.workspace)
  const tree = useApp((s) => s.tree)
  const searchQuery = useApp((s) => s.searchQuery)
  const searchResults = useApp((s) => s.searchResults)
  const setSearchQuery = useApp((s) => s.setSearchQuery)
  const runSearch = useApp((s) => s.runSearch)
  const openFile = useApp((s) => s.openFile)
  const git = useApp((s) => s.git)
  const [query, setQuery] = useState('')

  if (!workspace) {
    return (
      <EmptyState
        icon={<FolderOpen size={28} />}
        title="No folder open"
        body="Open a project folder to browse files, search and let agents edit code."
        action={<Button variant="primary" size="sm" onClick={() => useApp.getState().openWorkspace()}>Open folder</Button>}
      />
    )
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-1 border-b border-border/70 px-2 py-1.5">
        <button
          onClick={() => useApp.getState().openWorkspace()}
          className="flex min-w-0 flex-1 items-center gap-1.5 rounded px-1 text-left"
        >
          <FolderOpen size={13} className="shrink-0 text-accent" />
          <span className="truncate text-[11px] font-semibold uppercase tracking-wide text-muted">
            {basename(workspace)}
          </span>
        </button>
        <IconButton label="New file" onClick={() => useApp.getState().newFile()}>
          <FilePlus size={13} />
        </IconButton>
        <IconButton label="New folder" onClick={() => useApp.getState().toast('New folder', 'Create folders from the file tree context menu (coming soon)', 'info')}>
          <FolderPlus size={13} />
        </IconButton>
        <IconButton label="Refresh" onClick={() => { useApp.getState().refreshTree(); useApp.getState().refreshGit() }}>
          <RefreshCw size={13} />
        </IconButton>
      </div>

      <div className="p-2">
        <div className="relative">
          <Search size={12} className="absolute left-2 top-2 text-muted" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                setSearchQuery(query)
                void runSearch()
              }
            }}
            placeholder="Search in files…"
            className="h-7 pl-6 text-[11px]"
          />
        </div>
        {searchQuery && searchResults.length > 0 ? (
          <div className="mt-1">
            <div className="flex items-center justify-between px-1 py-1 text-[10px] uppercase text-muted">
              {searchResults.length} results
              <button onClick={() => setSearchQuery('')}>
                <X size={11} />
              </button>
            </div>
            <div className="max-h-40 overflow-y-auto">
              {searchResults.map((result) => (
                <button
                  key={`${result.path}:${result.line}`}
                  onClick={() => openFile(result.path)}
                  className="block w-full truncate rounded px-1.5 py-1 text-left text-[11px] hover:bg-hover"
                >
                  <span className="text-fg/80">{basename(result.path)}</span>
                  <span className="text-muted">:{result.line}</span>
                  <div className="truncate text-[10px] text-muted">{result.text}</div>
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      <div className="nx-scroll flex-1 px-1 pb-2">
        {tree.length === 0 ? (
          <div className="p-3 text-[11px] text-muted">Folder is empty.</div>
        ) : (
          tree.map((node) => <TreeItem key={node.path} node={node} depth={0} filter={query} />)
        )}
      </div>

      {git && git.entries.length > 0 ? (
        <div className="max-h-44 shrink-0 overflow-y-auto border-t border-border">
          <div className="flex items-center justify-between px-2 py-1.5 text-[10px] uppercase tracking-wide text-muted">
            <span className="flex items-center gap-1"><Workflow size={11} /> Changes ({git.entries.length})</span>
            <Badge tone="warn">{git.branch}</Badge>
          </div>
          {git.entries.slice(0, 40).map((entry) => (
            <button
              key={`${entry.path}-${entry.staged}`}
              onClick={() => openFile(`${git.root ?? workspace}/${entry.path}`)}
              className="flex w-full items-center gap-1.5 px-2 py-1 text-left text-[11px] hover:bg-hover"
            >
              <span className={cn('text-[9px] font-bold', entry.status === 'U' ? 'text-success' : 'text-warn')}>
                {entry.status}
              </span>
              <span className="flex-1 truncate text-muted">{entry.path}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}

function ConversationsView() {
  const conversations = useApp((s) => s.conversations)
  const activeId = useApp((s) => s.activeId)
  const select = useApp((s) => s.selectConversation)
  const remove = useApp((s) => s.deleteConversation)
  const pin = useApp((s) => s.pinConversation)
  const exportConversation = useApp((s) => s.exportConversation)
  const [filter, setFilter] = useState('')

  const filtered = conversations.filter((c) => c.title.toLowerCase().includes(filter.toLowerCase()))
  const sorted = [...filtered].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.updatedAt - a.updatedAt)

  return (
    <div className="flex h-full flex-col">
      <div className="p-2">
        <Button variant="primary" size="sm" className="w-full justify-start" onClick={() => useApp.getState().newConversation()}>
          <Plus size={13} /> New conversation
        </Button>
        <div className="relative mt-2">
          <Search size={12} className="absolute left-2 top-2 text-muted" />
          <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter chats" className="h-7 pl-6 text-[11px]" />
        </div>
      </div>
      <div className="nx-scroll flex-1 px-1 pb-2">
        {sorted.length === 0 ? <div className="p-3 text-[11px] text-muted">No conversations yet.</div> : null}
        {sorted.map((conv) => (
          <div
            key={conv.id}
            className={cn(
              'group mb-0.5 rounded-md px-2 py-1.5',
              activeId === conv.id ? 'bg-accent/12' : 'hover:bg-hover',
            )}
          >
            <button onClick={() => select(conv.id)} className="flex w-full items-center gap-1.5 text-left">
              {conv.pinned ? <Pin size={10} className="text-accent" /> : null}
              <span className={cn('flex-1 truncate text-[12px]', activeId === conv.id ? 'text-accent' : 'text-fg/90')}>
                {conv.title}
              </span>
            </button>
            <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-muted">
              <span>{relativeTime(conv.updatedAt)}</span>
              <span>· {conv.messages.length} msg</span>
              {conv.branchOf ? <Badge tone="accent">fork</Badge> : null}
            </div>
            <div className="mt-1 hidden items-center gap-1 group-hover:flex">
              <button onClick={() => pin(conv.id)} className="rounded p-0.5 text-muted hover:text-accent" title="Pin">
                <Pin size={11} />
              </button>
              <button onClick={() => exportConversation(conv.id)} className="rounded p-0.5 text-muted hover:text-fg" title="Export markdown">
                <Download size={11} />
              </button>
              <button onClick={() => remove(conv.id)} className="rounded p-0.5 text-muted hover:text-danger" title="Delete">
                <Trash2 size={11} />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function McpView() {
  const servers = useApp((s) => s.servers)
  const mcp = useApp((s) => s.mcp)
  const connect = useApp((s) => s.connectServer)
  const disconnect = useApp((s) => s.disconnectServer)
  const setManager = useApp((s) => s.setMcpManagerOpen)
  const [busy, setBusy] = useState<string | null>(null)

  return (
    <div className="flex h-full flex-col">
      <div className="flex gap-1 p-2">
        <Button variant="primary" size="sm" className="flex-1" onClick={() => setManager(true)}>
          <Plus size={13} /> Add server
        </Button>
        <Button variant="secondary" size="sm" onClick={() => setManager(true)}>
          <Store size={13} /> Market
        </Button>
      </div>
      <div className="nx-scroll flex-1 px-2 pb-2">
        {servers.length === 0 ? (
          <EmptyState
            icon={<Grid2x2 size={24} />}
            title="No MCP servers"
            body="Connect Roblox Studio, the filesystem, Git, GitHub, Docker and more."
            action={<Button size="sm" variant="primary" onClick={() => setManager(true)}>Browse marketplace</Button>}
          />
        ) : null}
        {servers.map((server) => {
          const state = mcp[server.id]
          const status = state?.status ?? 'disconnected'
          return (
            <div key={server.id} className="mb-1.5 rounded-lg border border-border bg-elevated/40 p-2">
              <div className="flex items-center gap-2">
                <StatusDot status={status as never} />
                <button onClick={() => setManager(true)} className="min-w-0 flex-1 text-left">
                  <div className="truncate text-[12px] font-medium">{server.name}</div>
                  <div className="truncate text-[10px] text-muted">
                    {status === 'connected' ? `${state?.tools.length ?? 0} tools` : status === 'error' ? state?.error : server.transport}
                  </div>
                </button>
                <button
                  onClick={async () => {
                    setBusy(server.id)
                    if (status === 'connected' || status === 'connecting') await disconnect(server.id)
                    else await connect(server.id)
                    setBusy(null)
                  }}
                  disabled={busy === server.id}
                  className={cn(
                    'rounded px-1.5 py-0.5 text-[10px] font-medium',
                    status === 'connected' ? 'bg-success/15 text-success' : 'bg-accent/15 text-accent',
                  )}
                >
                  {busy === server.id ? '…' : status === 'connected' ? 'Stop' : 'Connect'}
                </button>
              </div>
              {state?.tools.length ? (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {state.tools.slice(0, 5).map((tool) => (
                    <Badge key={tool.name}>{tool.name}</Badge>
                  ))}
                  {state.tools.length > 5 ? <Badge>+{state.tools.length - 5}</Badge> : null}
                </div>
              ) : null}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function AgentsView() {
  const runs = useApp((s) => s.runs)
  const [goal, setGoal] = useState('')
  const [type, setType] = useState<typeof AGENTS[number]['id']>('code')

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2 p-2">
        <div className="grid grid-cols-2 gap-1">
          {AGENTS.slice(0, 4).map((agent) => (
            <button
              key={agent.id}
              onClick={() => setType(agent.id)}
              className={cn(
                'rounded-md border p-1.5 text-left text-[11px] transition-colors',
                type === agent.id ? 'border-accent/60 bg-accent/10 text-accent' : 'border-border text-muted hover:bg-hover',
              )}
            >
              <div className="font-medium">{agent.name}</div>
              <div className="mt-0.5 line-clamp-2 text-[9px] text-muted">{agent.description}</div>
            </button>
          ))}
        </div>
        <textarea
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          placeholder="Describe a goal… e.g. add auth tests to this repo"
          className="h-16 w-full resize-none rounded-md border border-border bg-app/60 px-2 py-1.5 text-[11px] outline-none focus:border-accent/60"
        />
        <Button
          variant="primary"
          size="sm"
          className="w-full"
          disabled={!goal.trim()}
          onClick={() => {
            useApp.getState().startRun(goal.trim(), type)
            setGoal('')
          }}
        >
          <Bot size={13} /> Start agent
        </Button>
      </div>
      <div className="nx-scroll flex-1 px-2 pb-2">
        <div className="mb-1 text-[10px] uppercase tracking-wide text-muted">Recent runs</div>
        {runs.length === 0 ? <div className="text-[11px] text-muted">No runs yet.</div> : null}
        {runs.slice(0, 12).map((run) => (
          <button
            key={run.id}
            onClick={() => useApp.getState().setBottomTab('agents')}
            className="mb-1 block w-full rounded-md border border-border px-2 py-1.5 text-left hover:bg-hover"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-[11px]">{run.goal}</span>
              <Badge tone={run.status === 'done' ? 'success' : run.status === 'error' ? 'danger' : run.status === 'waiting-approval' ? 'warn' : 'accent'}>
                {run.status}
              </Badge>
            </div>
            <div className="mt-0.5 text-[10px] text-muted">
              {run.agentType} · {run.steps.length} steps · {relativeTime(run.createdAt)}
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}

function ExtensionsView() {
  const setManager = useApp((s) => s.setMcpManagerOpen)
  return (
    <div className="nx-scroll h-full p-2">
      <div className="mb-3 rounded-lg border border-accent/25 bg-accent/5 p-3">
        <div className="flex items-center gap-2 text-[12px] font-medium text-accent">
          <Puzzle size={14} /> Extension API
        </div>
        <p className="mt-1 text-[11px] leading-4 text-muted">
          Extensions are `.nexus-ext` packages that register commands, themes and MCP servers. Drop a package in the
          extensions folder and it appears here.
        </p>
        <Button size="xs" variant="outline" className="mt-2" onClick={() => useApp.getState().toast('Extension API', 'Extension loading lands in the next release. MCP servers work today.', 'info')}>
          <ExternalLink size={11} /> Folder
        </Button>
      </div>
      <div className="mb-1 text-[10px] uppercase tracking-wide text-muted">MCP integrations</div>
      {MCP_MARKETPLACE.map((entry) => (
        <button
          key={entry.key}
          onClick={() => setManager(true)}
          className="mb-1 flex w-full items-center gap-2 rounded-md border border-border p-2 text-left hover:bg-hover"
        >
          <div className="grid h-7 w-7 place-items-center rounded bg-elevated text-accent">
            <Terminal size={14} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[11px] font-medium">{entry.name}</div>
            <div className="truncate text-[10px] text-muted">{entry.category}</div>
          </div>
          <Plus size={12} className="text-muted" />
        </button>
      ))}
      <div className="mt-4 flex items-center gap-2 rounded-lg border border-border p-3 text-[11px] text-muted">
        <Blocks size={16} /> Theme builder, icon packs and panel plugins are available from Settings → Appearance.
      </div>
    </div>
  )
}

export function PrimarySidebar() {
  const view = useApp((s) => s.view)
  const settings = useApp((s) => s.settings)
  const titles: Record<string, string> = {
    chat: 'Conversations',
    explorer: 'Explorer',
    mcp: 'MCP Servers',
    agents: 'Agents',
    extensions: 'Extensions',
  }

  return (
    <aside className="flex h-full min-w-0 flex-col border-r border-border bg-panel/55">
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-border px-2">
        <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">{titles[view]}</span>
        <div className="flex items-center gap-0.5">
          <Tooltip content="Settings">
            <button onClick={() => useApp.getState().setSettingsOpen(true)} className="rounded p-1 text-muted hover:bg-hover hover:text-fg">
              <Settings size={12} />
            </button>
          </Tooltip>
          <Tooltip content="Toggle sidebar (Ctrl+B)">
            <button onClick={() => useApp.getState().toggleSidebar()} className="rounded p-1 text-muted hover:bg-hover hover:text-fg">
              <PanelLeftClose size={12} />
            </button>
          </Tooltip>
        </div>
      </div>
      <div className="min-h-0 flex-1">
        {view === 'chat' ? <ConversationsView /> : null}
        {view === 'explorer' ? <ExplorerView /> : null}
        {view === 'mcp' ? <McpView /> : null}
        {view === 'agents' ? <AgentsView /> : null}
        {view === 'extensions' ? <ExtensionsView /> : null}
      </div>
      <div className="shrink-0 border-t border-border px-2 py-1.5 text-[10px] text-muted">
        <div className="flex items-center justify-between">
          <span>{settings.density === 'compact' ? 'Compact' : 'Comfortable'} UI</span>
          <span className="truncate">{settings.theme}</span>
        </div>
      </div>
    </aside>
  )
}
