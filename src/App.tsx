import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { useApp } from '@/state/store'
import { bridge } from '@/lib/bridge'
import { applyTheme, resolveTheme } from '@shared/themes'
import { TitleBar, ActivityBar, StatusBar, Resizer, Toasts, WindowResizeHandles } from './components/Chrome'
import { PrimarySidebar } from './components/Sidebar'
import { EditorArea } from './components/EditorArea'
import { ChatPanel } from './components/ChatPanel'
import { BottomPanel } from './components/BottomPanel'
import { CommandPalette, SettingsPanel, Onboarding, McpManager } from './components/Dialogs'

function matches(event: KeyboardEvent, combo: string): boolean {
  if (!combo) return false
  const parts = combo.toLowerCase().split('+').map((p) => p.trim())
  const key = parts[parts.length - 1]
  const needsCtrl = parts.includes('ctrl') || parts.includes('cmd') || parts.includes('meta')
  const needsShift = parts.includes('shift')
  const needsAlt = parts.includes('alt')
  if (needsCtrl !== (event.ctrlKey || event.metaKey)) return false
  if (needsShift !== event.shiftKey) return false
  if (needsAlt !== event.altKey) return false
  const eventKey = event.key.toLowerCase()
  if (key === '`') return eventKey === '`' || event.code === 'Backquote'
  if (key === ',') return eventKey === ','
  return eventKey === key || event.code.toLowerCase() === `key${key}`
}

function useGlobalShortcuts() {
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const state = useApp.getState()
      const bindings = state.settings.keybindings
      if (matches(event, bindings.commandPalette)) {
        event.preventDefault()
        state.setPaletteOpen(true)
        return
      }
      if (matches(event, bindings.save)) {
        event.preventDefault()
        void state.saveActiveTab()
        return
      }
      if (matches(event, bindings.toggleSidebar)) {
        event.preventDefault()
        state.toggleSidebar()
        return
      }
      if (matches(event, bindings.toggleChat)) {
        event.preventDefault()
        state.toggleChat()
        return
      }
      if (matches(event, bindings.terminal)) {
        event.preventDefault()
        state.toggleBottom('terminal')
        return
      }
      if (matches(event, bindings.settings)) {
        event.preventDefault()
        state.setSettingsOpen(true)
        return
      }
      if (matches(event, bindings.newChat)) {
        event.preventDefault()
        state.newConversation()
        return
      }
      if (matches(event, bindings.agents)) {
        event.preventDefault()
        state.setView('agents')
        state.setBottomTab('agents')
        return
      }
      if (event.key === 'Escape') {
        if (state.paletteOpen) state.setPaletteOpen(false)
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'w') {
        const active = state.activeTabId
        if (active) {
          event.preventDefault()
          state.closeTab(active)
        }
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])
}

function useBridgeEvents() {
  useEffect(() => {
    const unsubscribers = [
      bridge.ai.onEvent((event) => useApp.getState().onStreamEvent(event)),
      bridge.mcp.onEvent((event) => {
        if (event.type === 'state') useApp.getState().setMcpState(event.state)
      }),
      bridge.fs.onTreeChange(() => {
        void useApp.getState().refreshTree()
        void useApp.getState().refreshGit()
      }),
      bridge.app.onMenu((action) => {
        const state = useApp.getState()
        if (action === 'new-chat') {
          state.newConversation()
          state.setView('chat')
        }
        if (action === 'settings') state.setSettingsOpen(true)
      }),
      bridge.app.onShortcut(() => {
        const state = useApp.getState()
        state.toggleChat()
        if (!state.chatOpen) state.toggleChat()
      }),
    ]
    return () => unsubscribers.forEach((fn) => fn())
  }, [])
}

export function App() {
  const ready = useApp((s) => s.ready)
  const settings = useApp((s) => s.settings)
  const onboarded = useApp((s) => s.onboarded)
  const sidebarOpen = useApp((s) => s.sidebarOpen)
  const chatOpen = useApp((s) => s.chatOpen)
  const sidebarWidth = useApp((s) => s.sidebarWidth)
  const chatWidth = useApp((s) => s.chatWidth)
  const bottomOpen = useApp((s) => s.bottomOpen)
  const bottomHeight = useApp((s) => s.bottomHeight)
  const [online, setOnline] = useState(navigator.onLine)
  useGlobalShortcuts()
  useBridgeEvents()

  useEffect(() => {
    applyTheme(resolveTheme(settings))
  }, [settings.theme, settings.customTheme])

  useEffect(() => {
    if (!onboarded && ready) useApp.getState().setOnboardingOpen(true)
  }, [onboarded, ready])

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

  useEffect(() => {
    const interval = setInterval(() => {
      void useApp.getState().refreshGit()
    }, 8000)
    return () => clearInterval(interval)
  }, [])

  if (!ready) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-4 bg-app">
        <div className="grid h-14 w-14 animate-pulse place-items-center rounded-2xl bg-gradient-to-br from-accent to-[#4dd4ff] text-xl font-black text-accent-fg shadow-2xl shadow-accent/30">
          N
        </div>
        <div className="text-xs text-muted">Starting Nexus AI…</div>
      </div>
    )
  }

  return (
    <div className={online ? 'flex h-screen w-screen flex-col overflow-hidden bg-app text-fg' : 'flex h-screen w-screen flex-col overflow-hidden bg-app text-fg'}>
      <TitleBar />
      <div className="flex min-h-0 flex-1">
        <ActivityBar />
        {sidebarOpen ? (
          <motion.div
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: sidebarWidth, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="shrink-0 overflow-hidden"
          >
            <PrimarySidebar />
          </motion.div>
        ) : null}
        {sidebarOpen ? (
          <Resizer orientation="vertical" onDelta={(delta) => useApp.getState().setSidebarWidth(useApp.getState().sidebarWidth + delta)} />
        ) : null}

        <main className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="min-h-0 flex-1">
            <EditorArea />
          </div>
          {bottomOpen ? (
            <>
              <Resizer orientation="horizontal" onDelta={(delta) => useApp.getState().setBottomHeight(useApp.getState().bottomHeight - delta)} />
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: bottomHeight, opacity: 1 }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
                className="shrink-0 overflow-hidden"
              >
                <BottomPanel />
              </motion.div>
            </>
          ) : null}
        </main>

        {chatOpen ? (
          <Resizer orientation="vertical" onDelta={(delta) => useApp.getState().setChatWidth(useApp.getState().chatWidth - delta)} />
        ) : null}
        {chatOpen ? (
          <motion.div
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: chatWidth, opacity: 1 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="shrink-0 overflow-hidden"
          >
            <ChatPanel />
          </motion.div>
        ) : null}
      </div>
      <StatusBar />
      <CommandPalette />
      <SettingsPanel />
      <Onboarding />
      <McpManager />
      <Toasts />
      <WindowResizeHandles />
    </div>
  )
}
