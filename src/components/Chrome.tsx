import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Activity,
  Bell,
  Blocks,
  Bot,
  Check,
  Command,
  Files,
  GitBranch,
  MessageSquare,
  Minus,
  Plug,
  Search,
  Settings,
  Square,
  WifiOff,
  X,
  Zap,
} from 'lucide-react'
import { useApp, type View } from '@/state/store'
import { bridge, isTauri } from '@/lib/bridge'
import { cn, formatCost, formatTokens, shortcutLabel } from '@/lib/utils'
import { getModel, providerMap } from '@shared/providers'
import { Badge, IconButton, Kbd, StatusDot, Tooltip } from './ui'

export function TitleBar() {
  const info = useApp((s) => s.info)
  const workspace = useApp((s) => s.workspace)
  const settings = useApp((s) => s.settings)
  const notifications = useApp((s) => s.notifications)
  const setPaletteOpen = useApp((s) => s.setPaletteOpen)
  const setSettingsOpen = useApp((s) => s.setSettingsOpen)
  const markRead = useApp((s) => s.markNotificationsRead)
  const [bellOpen, setBellOpen] = useState(false)
  const unread = notifications.filter((n) => !n.read).length
  const isMac = info?.platform === 'macos'

  useEffect(() => {
    if (!bellOpen) return
    const close = () => setBellOpen(false)
    window.addEventListener('click', close)
    return () => window.removeEventListener('click', close)
  }, [bellOpen])

  return (
    <header
      data-tauri-drag-region
      className="relative z-30 flex h-10 shrink-0 items-center gap-2 border-b border-border bg-panel/80 px-2 backdrop-blur-md select-none"
    >
      {isMac ? (
        <div className="mr-1 flex items-center gap-1.5 pl-1 no-drag">
          <button
            aria-label="Close"
            onClick={() => bridge.window.close()}
            className="h-3 w-3 rounded-full bg-[#ff5f57] hover:brightness-110"
          />
          <button
            aria-label="Minimize"
            onClick={() => bridge.window.minimize()}
            className="h-3 w-3 rounded-full bg-[#febc2e] hover:brightness-110"
          />
          <button
            aria-label="Maximize"
            onClick={() => bridge.window.maximize()}
            className="h-3 w-3 rounded-full bg-[#28c840] hover:brightness-110"
          />
        </div>
      ) : (
        <div className="flex items-center gap-2 pl-1">
          <div className="grid h-6 w-6 place-items-center rounded-md bg-gradient-to-br from-accent to-[#4dd4ff] text-[11px] font-black text-accent-fg shadow-lg shadow-accent/25">
            N
          </div>
          <span className="text-[12px] font-semibold tracking-tight">Nexus AI</span>
        </div>
      )}

      <div className="mx-1 h-4 w-px bg-border" />
      <button
        data-tauri-drag-region
        className="flex min-w-0 items-center gap-1.5 rounded px-1.5 py-1 text-[11px] text-muted hover:bg-hover hover:text-fg"
        onClick={() => useApp.getState().openWorkspace()}
        title="Open folder"
      >
        <Files size={12} />
        <span className="max-w-[220px] truncate">{workspace ? workspace.split(/[\\/]/).pop() : 'No folder open'}</span>
      </button>

      <div className="flex flex-1 justify-center">
        <button
          onClick={() => setPaletteOpen(true)}
          className="no-drag flex h-6 w-[340px] max-w-[42vw] items-center gap-2 rounded-md border border-border bg-app/70 px-2 text-[11px] text-muted transition-colors hover:border-accent/40 hover:text-fg"
        >
          <Search size={12} />
          <span className="flex-1 text-left">Search files, run commands…</span>
          <Kbd>{shortcutLabel('ctrl+shift+p')}</Kbd>
        </button>
      </div>

      <div className="flex items-center gap-1">
        <span className="mr-1 hidden items-center gap-1.5 rounded-md border border-border px-2 py-[3px] text-[10px] text-muted lg:flex">
          <StatusDot status={useApp.getState().settings.inlineCompletions ? 'connected' : 'disconnected'} />
          {providerMap[settings.defaultProvider].name}
          <span className="text-fg/80">{getModel(settings.defaultProvider, settings.defaultModel)?.label ?? settings.defaultModel}</span>
        </span>

        <div className="relative">
          <IconButton
            label="Notifications"
            onClick={(event) => {
              event.stopPropagation()
              setBellOpen((v) => !v)
              markRead()
            }}
          >
            <Bell size={14} />
            {unread > 0 ? (
              <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-accent" />
            ) : null}
          </IconButton>
          <AnimatePresence>
            {bellOpen ? (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                onClick={(e) => e.stopPropagation()}
                className="absolute right-0 top-9 z-50 w-80 overflow-hidden rounded-lg border border-border bg-panel shadow-2xl"
              >
                <div className="border-b border-border px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted">
                  Notification centre
                </div>
                <div className="max-h-72 overflow-y-auto">
                  {notifications.length === 0 ? (
                    <div className="px-3 py-8 text-center text-xs text-muted">Nothing yet. Agent runs and errors appear here.</div>
                  ) : (
                    notifications.map((n) => (
                      <div key={n.id} className="border-b border-border/60 px-3 py-2 last:border-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium">{n.title}</span>
                          <span className="text-[10px] text-muted">{new Date(n.ts).toLocaleTimeString()}</span>
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[11px] leading-4 text-muted">{n.body}</p>
                      </div>
                    ))
                  )}
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>

        <IconButton label="Settings (Ctrl+,)" onClick={() => setSettingsOpen(true)}>
          <Settings size={14} />
        </IconButton>

        {!isMac ? (
          <div className="ml-1 flex items-center">
            <button
              aria-label="Minimize"
              onClick={() => bridge.window.minimize()}
              className="grid h-7 w-9 place-items-center text-muted hover:bg-hover hover:text-fg"
            >
              <Minus size={14} />
            </button>
            <button
              aria-label="Maximize"
              onClick={() => bridge.window.maximize()}
              className="grid h-7 w-9 place-items-center text-muted hover:bg-hover hover:text-fg"
            >
              <Square size={12} />
            </button>
            <button
              aria-label="Close"
              onClick={() => bridge.window.close()}
              className="grid h-7 w-9 place-items-center text-muted hover:bg-danger hover:text-white"
            >
              <X size={15} />
            </button>
          </div>
        ) : null}
      </div>
    </header>
  )
}

const NAV: { view: View; icon: typeof MessageSquare; label: string; key: string }[] = [
  { view: 'chat', icon: MessageSquare, label: 'Chat', key: 'Ctrl+1' },
  { view: 'explorer', icon: Files, label: 'Explorer', key: 'Ctrl+2' },
  { view: 'mcp', icon: Plug, label: 'MCP Tools', key: 'Ctrl+3' },
  { view: 'agents', icon: Bot, label: 'Agents', key: 'Ctrl+4' },
  { view: 'extensions', icon: Blocks, label: 'Extensions', key: 'Ctrl+5' },
]

export function ActivityBar() {
  const view = useApp((s) => s.view)
  const setView = useApp((s) => s.setView)
  const mcp = useApp((s) => s.mcp)
  const setSettingsOpen = useApp((s) => s.setSettingsOpen)
  const connected = Object.values(mcp).filter((m) => m.status === 'connected').length
  const errored = Object.values(mcp).some((m) => m.status === 'error')

  return (
    <nav className="z-20 flex w-12 shrink-0 flex-col items-center gap-1 border-r border-border bg-panel/70 py-2">
      {NAV.map((item, index) => {
        const Icon = item.icon
        const active = view === item.view
        return (
          <Tooltip key={item.view} content={`${item.label} · ${item.key}`}>
            <button
              onClick={() => setView(item.view)}
              className={cn(
                'relative grid h-9 w-9 place-items-center rounded-lg text-muted transition-all hover:bg-hover hover:text-fg',
                active && 'bg-accent/15 text-accent',
              )}
              aria-label={item.label}
            >
              {active ? (
                <motion.span
                  layoutId="activity-active"
                  className="absolute -left-1.5 h-5 w-[2px] rounded-full bg-accent"
                />
              ) : null}
              <Icon size={17} strokeWidth={1.8} />
              {item.view === 'mcp' ? (
                <span className="absolute -right-0.5 top-1 flex items-center gap-0.5">
                  {connected > 0 ? (
                    <span className="grid h-3 min-w-3 place-items-center rounded-full bg-success px-0.5 text-[8px] font-bold text-black">
                      {connected}
                    </span>
                  ) : null}
                  {errored ? <span className="h-1.5 w-1.5 rounded-full bg-danger" /> : null}
                </span>
              ) : null}
            </button>
          </Tooltip>
        )
      })}
      <div className="my-auto" />
      <Tooltip content="Settings">
        <button
          onClick={() => setSettingsOpen(true)}
          className="grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-hover hover:text-fg"
          aria-label="Settings"
        >
          <Settings size={17} strokeWidth={1.8} />
        </button>
      </Tooltip>
    </nav>
  )
}

export function StatusBar() {
  const settings = useApp((s) => s.settings)
  const git = useApp((s) => s.git)
  const mcp = useApp((s) => s.mcp)
  const usage = useApp((s) => s.usage)
  const runs = useApp((s) => s.runs)
  const info = useApp((s) => s.info)
  const setSettingsOpen = useApp((s) => s.setSettingsOpen)
  const setBottomTab = useApp((s) => s.setBottomTab)
  const [online, setOnline] = useState(navigator.onLine)
  const streams = useApp((s) => s.streams)

  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])

  const today = new Date().setHours(0, 0, 0, 0)
  const todayUsage = usage.filter((u) => u.ts >= today)
  const tokens = todayUsage.reduce((sum, u) => sum + u.tokensIn + u.tokensOut, 0)
  const cost = todayUsage.reduce((sum, u) => sum + u.cost, 0)
  const running = runs.filter((r) => r.status === 'running' || r.status === 'waiting-approval').length
  const mcpConnected = Object.values(mcp).filter((m) => m.status === 'connected').length
  const streaming = Object.keys(streams).length > 0

  return (
    <footer className="z-20 flex h-6 shrink-0 items-center gap-3 border-t border-border bg-panel/85 px-2 text-[10px] text-muted">
      <button onClick={() => useApp.getState().refreshGit()} className="flex items-center gap-1 hover:text-fg">
        <GitBranch size={11} />
        {git?.branch || 'no repo'}
        {git && (git.ahead > 0 || git.behind > 0) ? (
          <span className="text-[9px]">
            {git.ahead > 0 ? `↑${git.ahead}` : ''}
            {git.behind > 0 ? `↓${git.behind}` : ''}
          </span>
        ) : null}
      </button>

      <button onClick={() => setBottomTab('problems')} className="flex items-center gap-1 hover:text-fg">
        <span className={cn(git && git.entries.length > 0 ? 'text-warn' : '')}>
          {git?.entries.length ?? 0} changes
        </span>
      </button>

      {running > 0 ? (
        <button onClick={() => setBottomTab('agents')} className="flex items-center gap-1 text-accent hover:brightness-110">
          <Activity size={11} className="animate-pulse" />
          {running} agent{running > 1 ? 's' : ''} running
        </button>
      ) : null}
      {streaming ? (
        <span className="flex items-center gap-1 text-accent">
          <Zap size={10} className="animate-pulse" />
          generating
        </span>
      ) : null}

      <div className="flex-1" />

      {!online ? (
        <span className="flex items-center gap-1 text-warn">
          <WifiOff size={10} /> offline
        </span>
      ) : null}
      <span className="hidden items-center gap-1 sm:flex">
        <span className={cn('h-1.5 w-1.5 rounded-full', mcpConnected ? 'bg-success' : 'bg-muted/50')} />
        MCP {mcpConnected}/{Object.keys(mcp).length}
      </span>
      <span className="hidden md:inline">{formatTokens(tokens)} tok</span>
      <span>{formatCost(cost)} today</span>
      <button
        onClick={() => setSettingsOpen(true, 'ai')}
        className="flex items-center gap-1 rounded px-1 hover:bg-hover hover:text-fg"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-accent" />
        {providerMap[settings.defaultProvider].name}
        <span className="text-fg/70">{settings.defaultModel}</span>
      </button>
      <span className="hidden lg:inline text-muted/60">
        {info?.runtime ?? 'Tauri'} · {info?.vaultBackend ?? 'vault'}
      </span>
    </footer>
  )
}

export function Resizer({
  orientation,
  onDelta,
  className,
}: {
  orientation: 'vertical' | 'horizontal'
  onDelta: (delta: number) => void
  className?: string
}) {
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    if (!dragging) return
    let last = orientation === 'vertical' ? 0 : 0
    const move = (event: MouseEvent) => {
      const pos = orientation === 'vertical' ? event.clientX : event.clientY
      if (last !== 0) onDelta(pos - last)
      last = pos
      event.preventDefault()
    }
    const up = () => {
      setDragging(false)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }
    const down = (event: MouseEvent) => {
      last = orientation === 'vertical' ? event.clientX : event.clientY
      document.body.style.cursor = orientation === 'vertical' ? 'col-resize' : 'row-resize'
      document.body.style.userSelect = 'none'
      event.preventDefault()
    }
    window.addEventListener('mousedown', down)
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
    return () => {
      window.removeEventListener('mousedown', down)
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }
  }, [dragging, orientation, onDelta])

  return (
    <div
      onMouseDown={() => setDragging(true)}
      className={cn(
        'group relative z-10 shrink-0',
        orientation === 'vertical' ? 'w-1 cursor-col-resize' : 'h-1 cursor-row-resize',
        className,
      )}
    >
      <div
        className={cn(
          'absolute bg-transparent transition-colors group-hover:bg-accent/60',
          orientation === 'vertical' ? 'inset-y-0 left-0 w-[2px]' : 'inset-x-0 top-0 h-[2px]',
          dragging && 'bg-accent',
        )}
      />
    </div>
  )
}

export function Toasts() {
  const toasts = useApp((s) => s.toasts)
  const dismiss = useApp((s) => s.dismissToast)
  return (
    <div className="pointer-events-none fixed bottom-8 right-3 z-[80] flex w-[320px] flex-col gap-2">
      <AnimatePresence>
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, x: 24, scale: 0.97 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 24, scale: 0.97 }}
            className="pointer-events-auto overflow-hidden rounded-lg border border-border bg-panel/95 shadow-2xl backdrop-blur"
          >
            <div className="flex items-start gap-2.5 p-3">
              <span
                className={cn(
                  'mt-1 h-2 w-2 shrink-0 rounded-full',
                  toast.tone === 'success' && 'bg-success',
                  toast.tone === 'error' && 'bg-danger',
                  toast.tone === 'warn' && 'bg-warn',
                  toast.tone === 'info' && 'bg-accent',
                )}
              />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-fg">{toast.title}</div>
                {toast.body ? <div className="mt-0.5 break-words text-[11px] leading-4 text-muted">{toast.body}</div> : null}
              </div>
              <button onClick={() => dismiss(toast.id)} className="rounded p-0.5 text-muted hover:text-fg">
                <X size={12} />
              </button>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}

export function WindowResizeHandles() {
  if (!isTauri) return null
  const handles: { dir: string; className: string }[] = [
    { dir: 'North', className: 'inset-x-3 top-0 h-1 cursor-n-resize' },
    { dir: 'South', className: 'inset-x-3 bottom-0 h-1 cursor-s-resize' },
    { dir: 'West', className: 'inset-y-3 left-0 w-1 cursor-w-resize' },
    { dir: 'East', className: 'inset-y-3 right-0 w-1 cursor-e-resize' },
    { dir: 'NorthWest', className: 'left-0 top-0 h-3 w-3 cursor-nw-resize' },
    { dir: 'NorthEast', className: 'right-0 top-0 h-3 w-3 cursor-ne-resize' },
    { dir: 'SouthWest', className: 'bottom-0 left-0 h-3 w-3 cursor-sw-resize' },
    { dir: 'SouthEast', className: 'bottom-0 right-0 h-3 w-3 cursor-se-resize' },
  ]
  return (
    <>
      {handles.map((handle) => (
        <div
          key={handle.dir}
          className={cn('fixed z-[90]', handle.className)}
          onMouseDown={async (event) => {
            event.preventDefault()
            try {
              const { getCurrentWindow } = await import('@tauri-apps/api/window')
              await getCurrentWindow().startResizeDragging(handle.dir as never)
            } catch {
              /* resizing is best effort */
            }
          }}
        />
      ))}
    </>
  )
}
