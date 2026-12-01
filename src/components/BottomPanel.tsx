import { useEffect, useMemo, useRef, useState } from 'react'
import { Terminal as TerminalIcon } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { WebLinksAddon } from '@xterm/addon-web-links'
import '@xterm/xterm/css/xterm.css'
import {
  Activity,
  AlertTriangle,
  Ban,
  Boxes,
  ChevronDown,
  ChevronRight,
  Circle,
  CircleCheck,
  CircleSlash,
  Monitor,
  Pause,
  Play,
  Plug,
  RefreshCw,
  ScrollText,
  Square,
  Terminal,
  Wrench,
  X,
  Zap,
} from 'lucide-react'
import { useApp, type BottomTab } from '@/state/store'
import { bridge } from '@/lib/bridge'
import { AGENTS } from '@shared/presets'
import type { AgentRun, AgentStep, JsonSchema, McpTool } from '@shared/types'
import { cn, relativeTime } from '@/lib/utils'
import { Badge, Button, EmptyState, IconButton, Input, Select, StatusDot, Switch, Textarea, Tooltip } from './ui'

const TABS: { id: BottomTab; label: string; icon: typeof Terminal }[] = [
  { id: 'terminal', label: 'Terminal', icon: Terminal },
  { id: 'output', label: 'Output', icon: ScrollText },
  { id: 'mcp', label: 'MCP Inspector', icon: Plug },
  { id: 'problems', label: 'Problems', icon: AlertTriangle },
  { id: 'agents', label: 'Agents', icon: Activity },
  { id: 'roblox', label: 'Roblox Studio', icon: Boxes },
  { id: 'pcuse', label: 'PC Use', icon: Monitor },
]

export function BottomPanel() {
  const tab = useApp((s) => s.bottomTab)
  const setTab = useApp((s) => s.setBottomTab)
  const runs = useApp((s) => s.runs)
  const mcp = useApp((s) => s.mcp)
  const errors = useApp((s) => s.logs.filter((l) => l.level === 'error').length)
  const running = runs.filter((r) => r.status === 'running' || r.status === 'waiting-approval').length

  return (
    <div className="flex min-h-0 flex-1 flex-col border-t border-border bg-app">
      <div className="flex h-8 shrink-0 items-center gap-0.5 border-b border-border bg-panel/50 px-1">
        {TABS.map((item) => {
          const Icon = item.icon
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={cn(
                'flex items-center gap-1.5 border-b-2 border-transparent px-2.5 py-1.5 text-[10.5px] font-medium uppercase tracking-wide transition-colors',
                tab === item.id ? 'border-accent text-accent' : 'text-muted hover:text-fg',
              )}
            >
              <Icon size={11} />
              {item.label}
              {item.id === 'agents' && running > 0 ? (
                <span className="grid h-3 min-w-3 place-items-center rounded-full bg-accent px-0.5 text-[8px] font-bold text-accent-fg">
                  {running}
                </span>
              ) : null}
              {item.id === 'problems' && errors > 0 ? <span className="h-1.5 w-1.5 rounded-full bg-danger" /> : null}
              {item.id === 'mcp' ? (
                <span className="h-1.5 w-1.5 rounded-full bg-success/70" />
              ) : null}
            </button>
          )
        })}
        <div className="flex-1" />
        <span className="pr-1 text-[9px] text-muted">{Object.values(mcp).filter((s) => s.status === 'connected').length} MCP connected</span>
        <IconButton label="Close panel (Ctrl+J)" onClick={() => useApp.getState().toggleBottom()}>
          <X size={12} />
        </IconButton>
      </div>
      <div className="min-h-0 flex-1">
        {tab === 'terminal' ? <TerminalView /> : null}
        {tab === 'output' ? <OutputView /> : null}
        {tab === 'mcp' ? <McpInspector /> : null}
        {tab === 'problems' ? <ProblemsView /> : null}
        {tab === 'agents' ? <AgentsPanel /> : null}
        {tab === 'roblox' ? <RobloxPanel /> : null}
        {tab === 'pcuse' ? <PcUsePanel /> : null}
      </div>
    </div>
  )
}

function TerminalView() {
  const containerRef = useRef<HTMLDivElement>(null)
  const termRef = useRef<TerminalIcon | null>(null)
  const fitRef = useRef<FitAddon | null>(null)
  const workspace = useApp((s) => s.workspace)
  const shell = useApp((s) => s.settings.shell)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (!containerRef.current) return
    const styles = getComputedStyle(document.documentElement)
    const term = new TerminalIcon({
      fontFamily: "'JetBrains Mono', ui-monospace, monospace",
      fontSize: 12,
      cursorBlink: true,
      cursorStyle: 'bar',
      allowProposedApi: true,
      theme: {
        background: '#00000000',
        foreground: styles.getPropertyValue('--nx-fg').trim(),
        cursor: styles.getPropertyValue('--nx-accent').trim(),
        selectionBackground: '#7c6cff55',
        black: '#1b1f27',
        red: '#ff5d5d',
        green: '#39d98a',
        yellow: '#f7b955',
        blue: '#82aaff',
        magenta: '#c792ea',
        cyan: '#4dd4ff',
        white: '#e6edf7',
      },
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.loadAddon(new WebLinksAddon())
    term.open(containerRef.current)
    fit.fit()
    termRef.current = term
    fitRef.current = fit

    const id = 'main'
    let unlistenData: (() => void) | null = null
    let unlistenExit: (() => void) | null = null

    unlistenData = bridge.terminal.onData((event) => {
      if (event.id === id) term.write(event.data)
    })
    unlistenExit = bridge.terminal.onExit((event) => {
      if (event.id === id) term.writeln(`\r\n\x1b[90m[process exited: ${event.code}]\x1b[0m`)
    })

    void bridge.terminal
      .create(id, workspace ?? '', term.cols, term.rows)
      .then((info) => {
        setReady(true)
        term.writeln(`\x1b[90mNexus AI terminal · ${info.shell}\x1b[0m`)
      })
      .catch((err) => term.writeln(`\x1b[31m${(err as Error).message}\x1b[0m`))

    const dataSub = term.onData((data) => {
      void bridge.terminal.write(id, data)
    })

    const observer = new ResizeObserver(() => {
      try {
        fit.fit()
        void bridge.terminal.resize(id, term.cols, term.rows)
      } catch {
        /* ignore */
      }
    })
    observer.observe(containerRef.current)

    return () => {
      observer.disconnect()
      dataSub.dispose()
      unlistenData?.()
      unlistenExit?.()
      term.dispose()
      void bridge.terminal.kill(id)
      termRef.current = null
    }
  }, [workspace])

  return (
    <div className="relative h-full bg-app">
      <div ref={containerRef} className="h-full w-full px-2 py-1" />
      <div className="absolute right-2 top-1 flex items-center gap-1">
        <span className="text-[9px] text-muted">{ready ? 'pty live' : 'starting…'}</span>
        <IconButton
          label="Clear terminal"
          onClick={() => {
            termRef.current?.clear()
            termRef.current?.focus()
          }}
        >
          <RefreshCw size={11} />
        </IconButton>
      </div>
    </div>
  )
}

function OutputView() {
  const logs = useApp((s) => s.logs)
  const [filter, setFilter] = useState<'all' | 'info' | 'warn' | 'error'>('all')
  const shown = logs.filter((l) => filter === 'all' || l.level === filter)
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-1 border-b border-border/60 px-2 py-1">
        <Select value={filter} onChange={(e) => setFilter(e.target.value as never)} className="h-6 text-[10px]">
          <option value="all">All levels</option>
          <option value="info">Info</option>
          <option value="warn">Warnings</option>
          <option value="error">Errors</option>
        </Select>
        <span className="text-[10px] text-muted">{shown.length} lines</span>
        <div className="flex-1" />
        <Button size="xs" variant="ghost" onClick={() => useApp.setState({ logs: [] })}>Clear</Button>
      </div>
      <div className="nx-scroll flex-1 p-2 font-mono text-[10.5px] leading-5">
        {shown.length === 0 ? (
          <div className="text-muted">No output yet. Agent commands, MCP calls and errors are logged here.</div>
        ) : (
          shown.slice(-400).map((line, index) => (
            <div key={index} className="flex gap-2">
              <span className="shrink-0 text-muted">{new Date(line.ts).toLocaleTimeString()}</span>
              <span className={cn(line.level === 'error' && 'text-danger', line.level === 'warn' && 'text-warn', line.level === 'info' && 'text-fg/80')}>
                {line.text}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  )
}

function schemaFields(schema: JsonSchema | undefined) {
  if (!schema?.properties) return []
  return Object.entries(schema.properties).map(([key, value]) => ({
    key,
    type: value.type ?? 'string',
    description: value.description,
    required: schema.required?.includes(key),
    enum: value.enum,
  }))
}

function McpInspector() {
  const mcp = useApp((s) => s.mcp)
  const servers = useApp((s) => s.servers)
  const [serverId, setServerId] = useState<string>('')
  const [selected, setSelected] = useState<McpTool | null>(null)
  const [args, setArgs] = useState('{}')
  const [result, setResult] = useState<string>('')
  const [running, setRunning] = useState(false)
  const [expanded, setExpanded] = useState<string | null>(null)

  const state = mcp[serverId]
  const tools = state?.tools ?? []
  const logs = state?.logs ?? []

  useEffect(() => {
    if (!serverId) {
      const connected = Object.keys(mcp).find((id) => mcp[id].status === 'connected') ?? Object.keys(mcp)[0] ?? ''
      setServerId(connected)
    }
  }, [mcp, serverId])

  const run = async () => {
    if (!selected) return
    setRunning(true)
    setResult('')
    try {
      const parsed = JSON.parse(args || '{}')
      const response = await useApp.getState().callTool(selected.serverId, selected.name, parsed)
      setResult(JSON.stringify(response, null, 2))
    } catch (err) {
      setResult(`Error: ${(err as Error).message}`)
    } finally {
      setRunning(false)
    }
  }

  if (!servers.length) {
    return (
      <EmptyState
        icon={<Plug size={26} />}
        title="No MCP servers configured"
        body="Add Roblox Studio, filesystem, Git, GitHub or any community server to inspect tools here."
        action={<Button size="sm" variant="primary" onClick={() => useApp.getState().setMcpManagerOpen(true)}>Open marketplace</Button>}
      />
    )
  }

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-64 shrink-0 flex-col border-r border-border">
        <div className="border-b border-border p-1.5">
          <Select value={serverId} onChange={(e) => { setServerId(e.target.value); setSelected(null); setResult('') }} className="h-6 w-full text-[10px]">
            {servers.map((server) => (
              <option key={server.id} value={server.id}>{server.name}</option>
            ))}
          </Select>
        </div>
        <div className="nx-scroll flex-1">
          {tools.length === 0 ? (
            <div className="p-2 text-[10px] text-muted">
              {state?.status === 'connected' ? 'This server exposes no tools.' : 'Connect the server to list tools.'}
            </div>
          ) : null}
          {tools.map((tool) => (
            <div key={tool.name} className="border-b border-border/40">
              <button
                onClick={() => {
                  setExpanded(expanded === tool.name ? null : tool.name)
                  setSelected(tool)
                  const initial: Record<string, unknown> = {}
                  for (const field of schemaFields(tool.inputSchema)) if (field.required) initial[field.key] = ''
                  setArgs(JSON.stringify(initial, null, 2))
                }}
                className={cn('flex w-full items-center gap-1 px-2 py-1 text-left text-[11px] hover:bg-hover', selected?.name === tool.name && 'bg-accent/10 text-accent')}
              >
                {expanded === tool.name ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                <Wrench size={10} className="text-muted" />
                <span className="truncate">{tool.name}</span>
              </button>
              {expanded === tool.name ? (
                <div className="px-4 pb-1.5 text-[10px] leading-4 text-muted">{tool.description}</div>
              ) : null}
            </div>
          ))}
        </div>
        <div className="border-t border-border px-2 py-1 text-[9px] text-muted">
          {state?.serverInfo ? `${state.serverInfo.name} ${state.serverInfo.version}` : 'raw JSON-RPC'}
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        {selected ? (
          <>
            <div className="flex items-center gap-2 border-b border-border px-2 py-1">
              <span className="truncate text-[11px] font-medium">{selected.name}</span>
              <span className="truncate text-[10px] text-muted">{selected.description}</span>
              <div className="flex-1" />
              <Button size="xs" variant="primary" loading={running} onClick={run}>
                <Zap size={10} /> Execute
              </Button>
            </div>
            <div className="grid min-h-0 flex-1 grid-cols-2">
              <div className="flex min-h-0 flex-col border-r border-border">
                <div className="border-b border-border px-2 py-1 text-[9px] uppercase text-muted">Arguments</div>
                <Textarea
                  value={args}
                  onChange={(e) => setArgs(e.target.value)}
                  spellCheck={false}
                  className="h-full min-h-0 flex-1 resize-none rounded-none border-0 bg-transparent font-mono text-[10.5px]"
                />
              </div>
              <div className="flex min-h-0 flex-col">
                <div className="border-b border-border px-2 py-1 text-[9px] uppercase text-muted">Result</div>
                <pre className="nx-scroll min-h-0 flex-1 overflow-auto p-2 font-mono text-[10px] leading-4 text-fg/85">
                  {result || 'Run the tool to see its JSON result.'}
                </pre>
              </div>
            </div>
          </>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="border-b border-border px-2 py-1 text-[9px] uppercase text-muted">Server log</div>
            <div className="nx-scroll flex-1 p-2 font-mono text-[10px] leading-4">
              {logs.length === 0 ? <span className="text-muted">No traffic yet.</span> : null}
              {logs.slice(-80).map((log, index) => (
                <div key={index} className={cn('flex gap-2', log.level === 'error' && 'text-danger', log.level === 'warn' && 'text-warn')}>
                  <span className="shrink-0 text-muted">{new Date(log.ts).toLocaleTimeString()}</span>
                  <span className="shrink-0 uppercase text-muted/70">{log.level}</span>
                  <span className="break-all">{log.message}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function ProblemsView() {
  const git = useApp((s) => s.git)
  const info = useApp((s) => s.info)
  const logs = useApp((s) => s.logs.filter((l) => l.level === 'error'))
  const checks = [
    { label: 'SQLite storage', ok: info?.hasSqlite ?? false, detail: info?.hasSqlite ? 'better-sqlite3 equivalent (rusqlite) active' : 'unavailable' },
    { label: 'PTY terminal', ok: info?.hasPty ?? false, detail: 'portable-pty' },
    { label: 'Key vault', ok: true, detail: info?.vaultBackend ?? 'unknown' },
  ]
  return (
    <div className="nx-scroll h-full p-2 text-[11px]">
      <div className="mb-2 text-[10px] uppercase tracking-wide text-muted">Workspace changes</div>
      {!git || git.entries.length === 0 ? (
        <div className="mb-3 text-muted">No pending git changes.</div>
      ) : (
        <div className="mb-3 space-y-0.5">
          {git.entries.map((entry) => (
            <div key={`${entry.path}-${entry.staged}`} className="flex items-center gap-2">
              <Badge tone={entry.staged ? 'success' : 'warn'}>{entry.status}</Badge>
              <span className="truncate text-fg/80">{entry.path}</span>
              {entry.staged ? <span className="text-[9px] text-muted">staged</span> : null}
            </div>
          ))}
        </div>
      )}
      <div className="mb-1 text-[10px] uppercase tracking-wide text-muted">Runtime checks</div>
      <div className="mb-3 space-y-1">
        {checks.map((check) => (
          <div key={check.label} className="flex items-center gap-2">
            {check.ok ? <CircleCheck size={11} className="text-success" /> : <CircleSlash size={11} className="text-danger" />}
            <span>{check.label}</span>
            <span className="text-[10px] text-muted">{check.detail}</span>
          </div>
        ))}
      </div>
      <div className="mb-1 text-[10px] uppercase tracking-wide text-muted">Errors ({logs.length})</div>
      {logs.length === 0 ? <div className="text-muted">No errors logged this session.</div> : null}
      {logs.map((log, index) => (
        <div key={index} className="text-danger">{log.text}</div>
      ))}
    </div>
  )
}

function StepIcon({ step }: { step: AgentStep }) {
  if (step.status === 'error') return <Circle size={9} className="fill-danger text-danger" />
  if (step.status === 'waiting-approval') return <AlertTriangle size={10} className="text-warn" />
  if (step.type === 'message') return <CircleCheck size={10} className="text-success" />
  if (step.type === 'tool') return <Wrench size={10} className="text-accent" />
  if (step.type === 'thought') return <Activity size={10} className="text-muted" />
  return <Circle size={8} className="text-muted" />
}

function RunTimeline({ run }: { run: AgentRun }) {
  const approve = useApp((s) => s.approveStep)
  const stop = useApp((s) => s.stopRun)
  const pause = useApp((s) => s.pauseRun)
  const resume = useApp((s) => s.resumeRun)
  const [open, setOpen] = useState<string | null>(null)
  const [note, setNote] = useState('')

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-2 border-b border-border px-2 py-1.5">
        <Badge tone={run.status === 'done' ? 'success' : run.status === 'error' ? 'danger' : 'accent'}>{run.status}</Badge>
        <span className="truncate text-[11px] font-medium">{run.goal}</span>
        <span className="text-[10px] text-muted">{run.agentType}</span>
        <div className="flex-1" />
        <span className="text-[10px] text-muted">${run.cost.toFixed(3)} · {run.steps.length} steps</span>
        {run.status === 'running' ? (
          <>
            <IconButton label="Pause" onClick={() => pause(run.id)}><Pause size={11} /></IconButton>
            <IconButton label="Stop" onClick={() => stop(run.id)}><Square size={11} /></IconButton>
          </>
        ) : null}
        {run.status === 'paused' ? <IconButton label="Resume" onClick={() => resume(run.id)}><Play size={11} /></IconButton> : null}
        {run.status !== 'running' && run.status !== 'paused' ? (
          <Button size="xs" variant="secondary" onClick={() => useApp.getState().startRun(run.goal, run.agentType)}>
            <RefreshCw size={10} /> Re-run
          </Button>
        ) : null}
      </div>
      <div className="nx-scroll flex-1 p-2">
        {run.steps.length === 0 ? <div className="text-[11px] text-muted">Planning…</div> : null}
        {run.steps.map((step) => (
          <div key={step.id} className="relative mb-1.5 pl-4">
            <div className="absolute left-0 top-1"><StepIcon step={step} /></div>
            <div className="absolute left-[4px] top-4 h-full w-px bg-border" />
            <button onClick={() => setOpen(open === step.id ? null : step.id)} className="w-full text-left">
              <div className="flex items-center gap-2">
                <span className={cn('text-[11px]', step.type === 'thought' ? 'text-muted italic' : 'font-medium')}>{step.title}</span>
                <span className="text-[9px] uppercase text-muted">{step.type}</span>
                {step.status === 'waiting-approval' ? <Badge tone="warn">needs approval</Badge> : null}
                {step.status === 'skipped' ? <Badge tone="danger">rejected</Badge> : null}
              </div>
              {step.detail && step.type !== 'thought' ? (
                <div className="mt-0.5 line-clamp-2 text-[10px] text-muted">{step.detail}</div>
              ) : null}
            </button>
            {open === step.id ? (
              <pre className="mt-1 max-h-40 overflow-auto rounded border border-border bg-panel/60 p-2 font-mono text-[9.5px]">
                {JSON.stringify({ args: step.args, result: step.result, status: step.status }, null, 2)}
              </pre>
            ) : null}
            {step.status === 'waiting-approval' ? (
              <div className="mt-1 flex flex-wrap items-center gap-1">
                <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional note" className="h-6 w-40 text-[10px]" />
                <Button size="xs" variant="primary" onClick={() => approve(run.id, step.id, true)}>
                  <CircleCheck size={10} /> Approve
                </Button>
                <Button size="xs" variant="danger" onClick={() => approve(run.id, step.id, false)}>
                  <Ban size={10} /> Reject
                </Button>
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  )
}

function AgentsPanel() {
  const runs = useApp((s) => s.runs)
  const [selected, setSelected] = useState<string | null>(runs[0]?.id ?? null)
  const [goal, setGoal] = useState('')
  const [type, setType] = useState<AgentRun['agentType']>('code')
  const run = runs.find((r) => r.id === selected) ?? runs[0]

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-60 shrink-0 flex-col border-r border-border">
        <div className="space-y-1 border-b border-border p-1.5">
          <Select value={type} onChange={(e) => setType(e.target.value as never)} className="h-6 w-full text-[10px]">
            {AGENTS.map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
          </Select>
          <div className="flex gap-1">
            <Input value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="New goal…" className="h-6 text-[10px]" />
            <Button size="xs" variant="primary" disabled={!goal.trim()} onClick={() => { const id = useApp.getState().startRun(goal.trim(), type); setSelected(id); setGoal('') }}>
              Run
            </Button>
          </div>
        </div>
        <div className="nx-scroll flex-1">
          {runs.map((item) => (
            <button
              key={item.id}
              onClick={() => setSelected(item.id)}
              className={cn('block w-full border-b border-border/40 px-2 py-1.5 text-left hover:bg-hover', run?.id === item.id && 'bg-accent/10')}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="truncate text-[10.5px]">{item.goal}</span>
                <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', item.status === 'done' ? 'bg-success' : item.status === 'error' ? 'bg-danger' : item.status === 'waiting-approval' ? 'bg-warn' : 'bg-accent')} />
              </div>
              <div className="text-[9px] text-muted">{relativeTime(item.createdAt)} · ${item.cost.toFixed(3)}</div>
            </button>
          ))}
          {runs.length === 0 ? <div className="p-2 text-[10px] text-muted">No agent runs yet.</div> : null}
        </div>
      </div>
      <div className="min-w-0 flex-1">
        {run ? <RunTimeline run={run} /> : (
          <EmptyState icon={<Activity size={24} />} title="Autonomous agents" body="Give an agent a goal. It plans, calls tools and pauses for approval on destructive actions." />
        )}
      </div>
    </div>
  )
}

function useRobloxTools() {
  const mcp = useApp((s) => s.mcp)
  const servers = useApp((s) => s.servers)
  const serverId = servers.find((s) => s.id === 'roblox-studio')?.id ?? Object.keys(mcp)[0] ?? ''
  const state = mcp[serverId]
  const call = async (candidates: string[], args: Record<string, unknown> = {}) => {
    if (!state) throw new Error('No MCP server selected. Add Roblox Studio in the MCP marketplace.')
    const tool = candidates.map((name) => state.tools.find((t) => t.name === name)).find(Boolean)
    if (!tool) throw new Error(`Tool not found. Tried: ${candidates.join(', ')}. Available: ${state.tools.map((t) => t.name).join(', ') || 'none'}`)
    const result = await bridge.mcp.callTool(serverId, tool.name, args)
    return (result.content ?? []).map((c) => c.text ?? '').join('\n') || JSON.stringify(result)
  }
  return { serverId, state, call }
}

function RobloxPanel() {
  const { serverId, state, call } = useRobloxTools()
  const servers = useApp((s) => s.servers)
  const [output, setOutput] = useState('')
  const [code, setCode] = useState('-- Luau executed by Nexus AI\ngame.Workspace.Gravity = 196.2\nprint("gravity set")')
  const [busy, setBusy] = useState(false)

  const run = async (label: string, fn: () => Promise<string>) => {
    setBusy(true)
    setOutput(`> ${label}…`)
    try {
      const text = await fn()
      setOutput(`> ${label}\n${text}`)
      useApp.getState().pushLog('info', `[roblox] ${label}`)
    } catch (err) {
      setOutput(`> ${label}\n${(err as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  const configured = servers.some((s) => s.id === 'roblox-studio')
  const connected = state?.status === 'connected'

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-56 shrink-0 flex-col border-r border-border p-2">
        <div className="mb-2 flex items-center gap-2">
          <StatusDot status={(state?.status ?? 'disconnected') as never} />
          <span className="text-[11px] font-medium">Studio bridge</span>
          <Badge tone={connected ? 'success' : 'default'}>{connected ? 'live' : 'offline'}</Badge>
        </div>
        {!configured ? (
          <Button size="sm" variant="primary" onClick={() => useApp.getState().setMcpManagerOpen(true)}>
            <Plug size={12} /> Install Roblox MCP
          </Button>
        ) : (
          <Button
            size="sm"
            variant={connected ? 'secondary' : 'primary'}
            onClick={() => (connected ? useApp.getState().disconnectServer(serverId) : useApp.getState().connectServer(serverId))}
          >
            {connected ? 'Disconnect' : 'Connect Studio'}
          </Button>
        )}
        <div className="mt-2 space-y-1">
          <Button size="xs" variant="secondary" className="w-full justify-start" disabled={!connected || busy} onClick={() => run('Scene tree', () => call(['get_scene', 'get_workspace', 'get_instance_tree']))}>
            <Boxes size={11} /> Inspect scene
          </Button>
          <Button size="xs" variant="secondary" className="w-full justify-start" disabled={!connected || busy} onClick={() => run('Scripts', () => call(['list_scripts', 'get_scripts', 'search_scripts']))}>
            <ScrollText size={11} /> List scripts
          </Button>
          <Button size="xs" variant="secondary" className="w-full justify-start" disabled={!connected || busy} onClick={() => run('Start playtest', () => call(['start_playtest', 'playtest_start', 'start_play']))}>
            <Play size={11} /> Start playtest
          </Button>
          <Button size="xs" variant="secondary" className="w-full justify-start" disabled={!connected || busy} onClick={() => run('Stop playtest', () => call(['stop_playtest', 'playtest_stop', 'stop_play']))}>
            <Square size={11} /> Stop playtest
          </Button>
        </div>
        <div className="mt-3 text-[9px] uppercase tracking-wide text-muted">Studio console</div>
        <div className="nx-scroll mt-1 flex-1 font-mono text-[9px] leading-4 text-muted">
          {(state?.logs ?? []).slice(-40).map((log, index) => (
            <div key={index}>{log.message}</div>
          ))}
          {!state?.logs.length ? <span>Connect Studio to mirror its output.</span> : null}
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-2 border-b border-border px-2 py-1">
          <span className="text-[10px] uppercase text-muted">Luau executor</span>
          <div className="flex-1" />
          <Button size="xs" variant="primary" loading={busy} disabled={!connected} onClick={() => run('Execute Luau', () => call(['execute_luau', 'run_luau', 'execute_script'], { code }))}>
            <Zap size={10} /> Run in Studio
          </Button>
        </div>
        <Textarea
          value={code}
          onChange={(e) => setCode(e.target.value)}
          spellCheck={false}
          className="h-24 shrink-0 resize-none rounded-none border-0 bg-transparent font-mono text-[11px]"
        />
        <div className="min-h-0 flex-1 border-t border-border">
          <pre className="nx-scroll h-full overflow-auto p-2 font-mono text-[10px] leading-4">{output || 'Scene and script results appear here.'}</pre>
        </div>
      </div>
    </div>
  )
}

function PcUsePanel() {
  const shot = useApp((s) => s.pcShot)
  const history = useApp((s) => s.pcHistory)
  const settings = useApp((s) => s.settings)
  const [text, setText] = useState('')
  const [key, setKey] = useState('enter')
  const [windows, setWindows] = useState<{ title: string; pid: number }[]>([])
  const [notes, setNotes] = useState<string[]>([])

  useEffect(() => {
    void bridge.pc.capabilities().then((c) => setNotes(c.notes)).catch(() => undefined)
  }, [])

  const clickAt = (event: React.MouseEvent<HTMLImageElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const scaleX = shot?.width ? shot.width / rect.width : 1
    const scaleY = shot?.height ? shot.height / rect.height : 1
    const x = Math.round((event.clientX - rect.left) * scaleX)
    const y = Math.round((event.clientY - rect.top) * scaleY)
    void useApp.getState().pcAction({ kind: 'click', x, y, button: 'left' }, `Click at ${x},${y}`)
  }

  return (
    <div className="flex h-full min-h-0">
      <div className="flex min-w-0 flex-1 flex-col border-r border-border">
        <div className="flex items-center gap-1 border-b border-border px-2 py-1">
          <Button size="xs" variant="primary" onClick={() => useApp.getState().captureScreen()}>
            <Monitor size={10} /> Capture screen
          </Button>
          <span className="text-[9px] text-muted">{shot ? `${shot.width}×${shot.height}` : 'no capture yet'}</span>
          <div className="flex-1" />
          <Switch
            checked={settings.pcSafeMode}
            onCheckedChange={(v) => useApp.getState().setSettings({ pcSafeMode: v })}
            label="Safe mode"
          />
        </div>
        <div className="nx-scroll flex-1 bg-black/25 p-2">
          {shot?.dataUrl ? (
            <img
              src={shot.dataUrl}
              alt="Desktop capture"
              onClick={clickAt}
              className="w-full cursor-crosshair rounded border border-border"
              draggable={false}
            />
          ) : (
            <EmptyState icon={<Monitor size={26} />} title="Desktop capture" body="Capture the screen to inspect it, then click the image to click at those coordinates." />
          )}
        </div>
      </div>
      <div className="flex w-64 shrink-0 flex-col">
        <div className="space-y-1 border-b border-border p-2">
          <div className="flex gap-1">
            <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type into focused app" className="h-6 text-[10px]" />
            <Button size="xs" variant="secondary" onClick={() => { void useApp.getState().pcAction({ kind: 'type', text }, `Type ${text.length} chars`); setText('') }}>
              Send
            </Button>
          </div>
          <div className="flex gap-1">
            <Input value={key} onChange={(e) => setKey(e.target.value)} placeholder="ctrl+s" className="h-6 text-[10px]" />
            <Button size="xs" variant="secondary" onClick={() => void useApp.getState().pcAction({ kind: 'key', key }, `Key ${key}`)}>
              Press
            </Button>
          </div>
          <div className="flex gap-1">
            <Button size="xs" variant="secondary" className="flex-1" onClick={() => void useApp.getState().pcAction({ kind: 'scroll', amount: -400 }, 'Scroll up')}>Scroll ↑</Button>
            <Button size="xs" variant="secondary" className="flex-1" onClick={() => void useApp.getState().pcAction({ kind: 'scroll', amount: 400 }, 'Scroll down')}>Scroll ↓</Button>
          </div>
          <Button
            size="xs"
            variant="secondary"
            className="w-full"
            onClick={async () => {
              try {
                setWindows(await bridge.pc.windows())
              } catch (err) {
                useApp.getState().toast('Window list failed', (err as Error).message, 'error')
              }
            }}
          >
            List windows
          </Button>
        </div>
        <div className="nx-scroll flex-1 p-2">
          {windows.length ? (
            <>
              <div className="mb-1 text-[9px] uppercase text-muted">Windows</div>
              {windows.map((win) => (
                <button
                  key={win.pid}
                  onClick={() => void useApp.getState().pcAction({ kind: 'activate', pid: win.pid }, `Focus ${win.title}`)}
                  className="mb-0.5 block w-full truncate rounded px-1 py-0.5 text-left text-[10px] hover:bg-hover"
                >
                  {win.title}
                </button>
              ))}
            </>
          ) : null}
          <div className="mb-1 mt-2 text-[9px] uppercase text-muted">Action history</div>
          {history.length === 0 ? <div className="text-[10px] text-muted">No actions yet.</div> : null}
          {history.map((entry, index) => (
            <div key={index} className="flex items-center gap-1 text-[10px]">
              <span className={cn('h-1 w-1 rounded-full', entry.ok ? 'bg-success' : 'bg-danger')} />
              <span className="flex-1 truncate">{entry.label}</span>
              <span className="text-[9px] text-muted">{new Date(entry.ts).toLocaleTimeString()}</span>
            </div>
          ))}
          {notes.length ? (
            <div className="mt-3 rounded border border-border p-1.5 text-[9px] leading-4 text-muted">
              {notes.map((note, index) => <div key={index}>• {note}</div>)}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
