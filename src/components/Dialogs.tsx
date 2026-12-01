import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  Blocks,
  Bot,
  Check,
  ChevronRight,
  Command,
  Cpu,
  Download,
  FileCode,
  FolderOpen,
  Info,
  Keyboard,
  KeyRound,
  Monitor,
  Palette,
  Plug,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings2,
  Shield,
  Sparkles,
  Store,
  Terminal,
  Trash2,
  Wand2,
  X,
  Zap,
} from 'lucide-react'
import { useApp } from '@/state/store'
import { bridge } from '@/lib/bridge'
import { PROVIDERS, providerMap } from '@shared/providers'
import { THEMES, applyTheme, resolveTheme } from '@shared/themes'
import { MCP_MARKETPLACE, marketplaceToConfig } from '@shared/mcp-catalog'
import { ROLE_PRESETS } from '@shared/presets'
import type { McpServerConfig, ProviderId, Settings } from '@shared/types'
import { AGENTS } from '@shared/presets'
import { cn, fuzzyMatch, shortcutLabel } from '@/lib/utils'
import { Badge, Button, Field, IconButton, Input, Kbd, Modal, SectionTitle, Segmented, Select, Switch, Textarea, Tooltip } from './ui'

/* ---------------------------------- palette --------------------------------- */

interface CommandItem {
  id: string
  label: string
  hint?: string
  icon: typeof Command
  run: () => void
}

function useCommands(): CommandItem[] {
  return useMemo(() => {
    const state = useApp.getState()
    return [
      { id: 'new-chat', label: 'New chat', hint: 'Ctrl+N', icon: Sparkles, run: () => state.newConversation() },
      { id: 'open-folder', label: 'Open project folder…', icon: FolderOpen, run: () => void state.openWorkspace() },
      { id: 'save', label: 'Save active file', hint: 'Ctrl+S', icon: Save, run: () => void state.saveActiveTab() },
      { id: 'toggle-sidebar', label: 'Toggle primary sidebar', hint: 'Ctrl+B', icon: Blocks, run: () => state.toggleSidebar() },
      { id: 'toggle-chat', label: 'Toggle AI chat panel', hint: 'Ctrl+Alt+B', icon: Bot, run: () => state.toggleChat() },
      { id: 'terminal', label: 'Show terminal', hint: 'Ctrl+`', icon: Terminal, run: () => state.toggleBottom('terminal') },
      { id: 'agents', label: 'Show agent timeline', icon: Bot, run: () => state.toggleBottom('agents') },
      { id: 'mcp-manager', label: 'Manage MCP servers', icon: Plug, run: () => state.setMcpManagerOpen(true) },
      { id: 'settings', label: 'Open settings', hint: 'Ctrl+,', icon: Settings2, run: () => state.setSettingsOpen(true) },
      { id: 'theme-light', label: 'Switch to Light+ theme', icon: Palette, run: () => state.setSettings({ theme: 'light-plus' }) },
      { id: 'theme-midnight', label: 'Switch to Midnight theme', icon: Palette, run: () => state.setSettings({ theme: 'midnight' }) },
      { id: 'capture', label: 'Capture screen (PC Use)', icon: Monitor, run: () => { state.setBottomTab('pcuse'); void state.captureScreen() } },
      { id: 'roblox', label: 'Open Roblox Studio panel', icon: Blocks, run: () => state.setBottomTab('roblox') },
      { id: 'compare', label: 'Compare providers on a prompt', icon: Cpu, run: () => state.setCompareOpen(true) },
      { id: 'export', label: 'Export current conversation as Markdown', icon: Download, run: () => state.activeId && void state.exportConversation(state.activeId) },
    ]
  }, [])
}

export function CommandPalette() {
  const open = useApp((s) => s.paletteOpen)
  const setOpen = useApp((s) => s.setPaletteOpen)
  const tree = useApp((s) => s.tree)
  const commands = useCommands()
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  const files = useMemo(() => {
    const flat: { path: string; name: string }[] = []
    const walk = (nodes: typeof tree) => {
      for (const node of nodes) {
        if (node.type === 'file') flat.push({ path: node.path, name: node.name })
        else if (node.children) walk(node.children)
      }
    }
    walk(tree)
    return flat
  }, [tree])

  const results = useMemo(() => {
    const scored: { key: string; label: string; hint?: string; icon: typeof Command; run: () => void; score: number }[] = []
    for (const command of commands) {
      const score = fuzzyMatch(query, command.label)
      if (score > 0) scored.push({ key: command.id, label: command.label, hint: command.hint, icon: command.icon, run: command.run, score: score + 20 })
    }
    for (const file of files) {
      const score = fuzzyMatch(query, file.name)
      if (score > 0)
        scored.push({
          key: file.path,
          label: file.name,
          hint: file.path,
          icon: FileCode,
          run: () => void useApp.getState().openFile(file.path),
          score,
        })
    }
    return scored.sort((a, b) => b.score - a.score).slice(0, 40)
  }, [commands, files, query])

  useEffect(() => {
    if (open) {
      setQuery('')
      setIndex(0)
      setTimeout(() => inputRef.current?.focus(), 40)
    }
  }, [open])

  const execute = (item: (typeof results)[number] | undefined) => {
    if (!item) return
    setOpen(false)
    item.run()
  }

  return (
    <Modal open={open} onOpenChange={setOpen} title="Command palette" hideClose width="max-w-2xl">
      <div className="-mx-4 -mt-4">
        <div className="flex items-center gap-2 border-b border-border px-4 py-2.5">
          <Command size={14} className="text-accent" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setIndex(0)
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setIndex((i) => Math.min(results.length - 1, i + 1))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setIndex((i) => Math.max(0, i - 1))
              } else if (e.key === 'Enter') {
                e.preventDefault()
                execute(results[index])
              }
            }}
            placeholder="Type a command or file name…"
            className="flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted"
          />
          <Kbd>Esc</Kbd>
        </div>
        <div className="max-h-[50vh] overflow-y-auto py-1">
          {results.length === 0 ? <div className="px-4 py-8 text-center text-xs text-muted">No matching commands or files.</div> : null}
          {results.map((item, i) => (
            <button
              key={item.key}
              onMouseEnter={() => setIndex(i)}
              onClick={() => execute(item)}
              className={cn(
                'flex w-full items-center gap-2.5 px-4 py-1.5 text-left',
                i === index ? 'bg-accent/15 text-accent' : 'text-fg/85 hover:bg-hover',
              )}
            >
              <item.icon size={13} />
              <span className="flex-1 truncate text-[12px]">{item.label}</span>
              {item.hint ? <span className="max-w-[46%] truncate text-[10px] text-muted">{item.hint}</span> : null}
            </button>
          ))}
        </div>
      </div>
    </Modal>
  )
}

/* --------------------------------- settings -------------------------------- */

const SECTIONS = [
  { id: 'general', label: 'General', icon: Settings2 },
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'editor', label: 'Editor', icon: FileCode },
  { id: 'ai', label: 'AI Providers', icon: Cpu },
  { id: 'mcp', label: 'MCP Servers', icon: Plug },
  { id: 'agent', label: 'Agent', icon: Bot },
  { id: 'pcuse', label: 'PC Use', icon: Monitor },
  { id: 'keybindings', label: 'Keybindings', icon: Keyboard },
  { id: 'privacy', label: 'Privacy', icon: Shield },
  { id: 'about', label: 'About', icon: Info },
]

function ProviderRow({ provider }: { provider: ProviderId }) {
  const info = providerMap[provider]
  const vault = useApp((s) => s.vault)
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<string | null>(null)
  const stored = vault[provider]

  return (
    <div className="rounded-lg border border-border p-3">
      <div className="flex items-center gap-2">
        <div className="grid h-7 w-7 place-items-center rounded bg-elevated text-[10px] font-bold uppercase text-accent">
          {info.name.slice(0, 2)}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[12px] font-medium">
            {info.name}
            {stored?.has ? <Badge tone="success">key saved {stored.last4 ? `••${stored.last4}` : ''}</Badge> : null}
            {info.local ? <Badge>local</Badge> : null}
          </div>
          <div className="truncate text-[10px] text-muted">{info.models.length} models · {info.models[0]?.label}</div>
        </div>
        <Button
          size="xs"
          variant="ghost"
          loading={busy}
          onClick={async () => {
            setBusy(true)
            try {
              const res = await bridge.vault.test(provider)
              setResult(`${res.ok ? '✓' : '✗'} ${res.message}`)
            } catch (err) {
              setResult(`✗ ${(err as Error).message}`)
            } finally {
              setBusy(false)
            }
          }}
        >
          <Zap size={10} /> Test
        </Button>
      </div>
      {!info.local ? (
        <div className="mt-2 flex gap-1">
          <Input
            type="password"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder={stored?.has ? 'Replace API key…' : `Paste ${info.keyHint}`}
            className="h-7 flex-1 font-mono text-[11px]"
          />
          <Button
            size="xs"
            variant="primary"
            disabled={!key.trim()}
            onClick={async () => {
              await bridge.vault.set(provider, key)
              useApp.getState().setVault(await bridge.vault.status())
              setKey('')
              useApp.getState().toast(`${info.name} key saved`, 'Encrypted with AES-256 in the OS keychain', 'success')
            }}
          >
            Save
          </Button>
          {stored?.has ? (
            <Button
              size="xs"
              variant="danger"
              onClick={async () => {
                await bridge.vault.remove(provider)
                useApp.getState().setVault(await bridge.vault.status())
              }}
            >
              <Trash2 size={10} />
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="mt-2 text-[10px] text-muted">Runs locally — no API key required. Base URL: {info.baseUrl}</div>
      )}
      {result ? <div className="mt-1 text-[10px] text-muted">{result}</div> : null}
    </div>
  )
}

function SettingsDialog() {
  const open = useApp((s) => s.settingsOpen)
  const section = useApp((s) => s.settingsSection)
  const settings = useApp((s) => s.settings)
  const setSettings = useApp((s) => s.setSettings)
  const info = useApp((s) => s.info)
  const servers = useApp((s) => s.servers)
  const setOpen = (v: boolean) => useApp.getState().setSettingsOpen(v)
  const [bindings, setBindings] = useState(JSON.stringify(settings.keybindings, null, 2))
  const [updateStatus, setUpdateStatus] = useState<string | null>(null)
  const [custom, setCustom] = useState(settings.customTheme ?? THEMES[0])

  useEffect(() => {
    setBindings(JSON.stringify(settings.keybindings, null, 2))
  }, [settings.keybindings])

  return (
    <Modal open={open} onOpenChange={setOpen} title="Settings" description="Everything is stored locally on this machine." width="max-w-4xl">
      <div className="grid gap-4 md:grid-cols-[170px_1fr]">
        <nav className="-mx-1 space-y-0.5">
          {SECTIONS.map((item) => (
            <button
              key={item.id}
              onClick={() => useApp.getState().setSettingsOpen(true, item.id)}
              className={cn(
                'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px]',
                section === item.id ? 'bg-accent/15 text-accent' : 'text-muted hover:bg-hover hover:text-fg',
              )}
            >
              <item.icon size={13} /> {item.label}
            </button>
          ))}
        </nav>

        <div className="min-w-0 space-y-3">
          {section === 'general' ? (
            <>
              <SectionTitle>Startup</SectionTitle>
              <Field label="On launch" hint="Restore reopens your last workspace, tabs and chat.">
                <Select value={settings.startupBehavior} onChange={(e) => setSettings({ startupBehavior: e.target.value as Settings['startupBehavior'] })}>
                  <option value="restore">Restore last session</option>
                  <option value="dashboard">Show dashboard</option>
                  <option value="welcome">Show welcome screen</option>
                </Select>
              </Field>
              <Field label="Language">
                <Select value={settings.language} onChange={(e) => setSettings({ language: e.target.value })}>
                  <option value="en">English</option>
                  <option value="es">Español</option>
                  <option value="fr">Français</option>
                  <option value="de">Deutsch</option>
                  <option value="ja">日本語</option>
                </Select>
              </Field>
              <div className="flex items-center justify-between rounded-lg border border-border p-3">
                <div>
                  <div className="text-[12px]">Automatic updates</div>
                  <div className="text-[10px] text-muted">Check GitHub Releases in the background on launch.</div>
                </div>
                <Switch checked={settings.autoUpdate} onCheckedChange={(v) => setSettings({ autoUpdate: v })} />
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={async () => {
                    const status = await bridge.updater.check()
                    setUpdateStatus(
                      status.status === 'available'
                        ? `Update ${status.version} available`
                        : status.status === 'dev'
                          ? `Update server not configured${status.error ? `: ${status.error}` : ''}`
                          : `You are up to date (${info?.version ?? '1.0.0'})`,
                    )
                  }}
                >
                  <RefreshCw size={12} /> Check for updates
                </Button>
                {updateStatus ? <span className="text-[10px] text-muted">{updateStatus}</span> : null}
              </div>
            </>
          ) : null}

          {section === 'appearance' ? (
            <>
              <SectionTitle>Theme</SectionTitle>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {THEMES.map((theme) => (
                  <button
                    key={theme.id}
                    onClick={() => {
                      setSettings({ theme: theme.id })
                      applyTheme(theme)
                      window.dispatchEvent(new Event('nexus:theme-changed'))
                    }}
                    className={cn(
                      'rounded-lg border p-2 text-left transition-colors',
                      settings.theme === theme.id ? 'border-accent' : 'border-border hover:border-accent/40',
                    )}
                  >
                    <div className="mb-1.5 flex gap-1">
                      {[theme.bg, theme.panel, theme.accent, theme.fg].map((color) => (
                        <span key={color} className="h-4 w-4 rounded-sm border border-black/10" style={{ background: color }} />
                      ))}
                    </div>
                    <div className="text-[11px]">{theme.name}</div>
                  </button>
                ))}
              </div>
              <SectionTitle>Custom theme builder</SectionTitle>
              <div className="grid grid-cols-4 gap-2">
                {(['bg', 'panel', 'elevated', 'fg', 'muted', 'accent', 'danger', 'success'] as const).map((key) => (
                  <label key={key} className="flex flex-col gap-1">
                    <span className="text-[9px] uppercase text-muted">{key}</span>
                    <input
                      type="color"
                      value={custom[key] as string}
                      onChange={(e) => {
                        const next = { ...custom, [key]: e.target.value, id: 'custom', name: 'Custom' }
                        setCustom(next)
                        setSettings({ theme: 'custom', customTheme: next })
                        applyTheme(next)
                        window.dispatchEvent(new Event('nexus:theme-changed'))
                      }}
                      className="h-7 w-full rounded border border-border bg-transparent"
                    />
                  </label>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Font family">
                  <Input value={settings.fontFamily} onChange={(e) => setSettings({ fontFamily: e.target.value })} />
                </Field>
                <Field label="Font size">
                  <Input type="number" min={10} max={22} value={settings.fontSize} onChange={(e) => setSettings({ fontSize: Number(e.target.value) })} />
                </Field>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-border p-3">
                <div className="text-[12px]">Glass panels</div>
                <Switch checked={settings.glass} onCheckedChange={(v) => setSettings({ glass: v })} />
              </div>
              <Field label="Density">
                <Segmented
                  value={settings.density}
                  options={[{ value: 'comfortable', label: 'Comfortable' }, { value: 'compact', label: 'Compact' }]}
                  onChange={(v) => setSettings({ density: v })}
                />
              </Field>
            </>
          ) : null}

          {section === 'editor' ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Tab size">
                  <Input type="number" min={1} max={8} value={settings.tabSize} onChange={(e) => setSettings({ tabSize: Number(e.target.value) })} />
                </Field>
                <Field label="Vim mode">
                  <div className="pt-1.5"><Switch checked={settings.vimMode} onCheckedChange={(v) => setSettings({ vimMode: v })} /></div>
                </Field>
              </div>
              {[
                ['wordWrap', 'Word wrap'],
                ['minimap', 'Minimap'],
                ['lineNumbers', 'Line numbers'],
                ['formatOnSave', 'Format on save'],
                ['inlineCompletions', 'AI inline completions (ghost text)'],
              ].map(([key, label]) => (
                <div key={key} className="flex items-center justify-between rounded-lg border border-border p-3">
                  <span className="text-[12px]">{label}</span>
                  <Switch
                    checked={Boolean(settings[key as keyof Settings])}
                    onCheckedChange={(v) => setSettings({ [key]: v } as Partial<Settings>)}
                  />
                </div>
              ))}
            </>
          ) : null}

          {section === 'ai' ? (
            <>
              <SectionTitle>Default provider</SectionTitle>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Provider">
                  <Select
                    value={settings.defaultProvider}
                    onChange={(e) => {
                      const provider = e.target.value as ProviderId
                      setSettings({ defaultProvider: provider, defaultModel: providerMap[provider].models[0]?.id ?? '' })
                    }}
                  >
                    {PROVIDERS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </Select>
                </Field>
                <Field label="Model">
                  <Select value={settings.defaultModel} onChange={(e) => setSettings({ defaultModel: e.target.value })}>
                    {providerMap[settings.defaultProvider].models.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                  </Select>
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Temperature">
                  <Input type="number" step="0.1" min={0} max={2} value={settings.temperature} onChange={(e) => setSettings({ temperature: Number(e.target.value) })} />
                </Field>
                <Field label="Max tokens">
                  <Input type="number" min={256} step={256} value={settings.maxTokens} onChange={(e) => setSettings({ maxTokens: Number(e.target.value) })} />
                </Field>
              </div>
              <Field label="Fallback chain" hint="If a provider fails before emitting text, the next one is tried automatically.">
                <div className="flex flex-wrap gap-1">
                  {PROVIDERS.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => {
                        const chain = settings.fallbackChain.includes(p.id)
                          ? settings.fallbackChain.filter((id) => id !== p.id)
                          : [...settings.fallbackChain, p.id]
                        setSettings({ fallbackChain: chain })
                      }}
                      className={cn(
                        'rounded-full border px-2 py-0.5 text-[10px]',
                        settings.fallbackChain.includes(p.id) ? 'border-accent/50 bg-accent/10 text-accent' : 'border-border text-muted',
                      )}
                    >
                      {p.name}
                    </button>
                  ))}
                </div>
              </Field>
              <Field label="Compare set" hint="Providers used by the side-by-side comparison mode.">
                <div className="flex flex-wrap gap-1">
                  {PROVIDERS.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => {
                        const set = settings.compareProviders.includes(p.id)
                          ? settings.compareProviders.filter((id) => id !== p.id)
                          : [...settings.compareProviders, p.id]
                        setSettings({ compareProviders: set })
                      }}
                      className={cn(
                        'rounded-full border px-2 py-0.5 text-[10px]',
                        settings.compareProviders.includes(p.id) ? 'border-accent/50 bg-accent/10 text-accent' : 'border-border text-muted',
                      )}
                    >
                      {p.name}
                    </button>
                  ))}
                </div>
              </Field>
              <Field label="System prompt">
                <Textarea value={settings.systemPrompt} onChange={(e) => setSettings({ systemPrompt: e.target.value })} className="h-20 text-[11px]" />
              </Field>
              <div className="flex flex-wrap gap-1">
                {ROLE_PRESETS.map((preset) => (
                  <Button key={preset.id} size="xs" variant="outline" onClick={() => setSettings({ systemPrompt: preset.system })}>
                    {preset.name}
                  </Button>
                ))}
              </div>
              <div className="flex items-center gap-2 rounded-lg border border-border p-2 text-[10px] text-muted">
                <KeyRound size={12} /> Keys are encrypted with AES-256 and kept in the operating system keychain.
              </div>
              <SectionTitle>Providers & keys</SectionTitle>
              <div className="space-y-2">
                {PROVIDERS.map((p) => <ProviderRow key={p.id} provider={p.id} />)}
              </div>
            </>
          ) : null}

          {section === 'mcp' ? (
            <>
              <SectionTitle right={<Button size="xs" variant="primary" onClick={() => useApp.getState().setMcpManagerOpen(true)}>Manage</Button>}>
                Connected servers
              </SectionTitle>
              {servers.length === 0 ? <div className="text-[11px] text-muted">No servers yet.</div> : null}
              {servers.map((server) => (
                <div key={server.id} className="flex items-center justify-between rounded-lg border border-border p-2.5">
                  <div className="min-w-0">
                    <div className="truncate text-[12px]">{server.name}</div>
                    <div className="truncate text-[10px] text-muted">{server.transport} · {server.command ?? server.url}</div>
                  </div>
                  <Switch checked={Boolean(server.enabled)} onCheckedChange={(v) => useApp.getState().upsertServer({ ...server, enabled: v })} />
                </div>
              ))}
              <SectionTitle>Global tool permissions</SectionTitle>
              {['fs_write', 'terminal_run', 'pc_control', 'git_commit'].map((tool) => (
                <div key={tool} className="flex items-center justify-between rounded-lg border border-border p-2.5">
                  <span className="font-mono text-[11px]">{tool}</span>
                  <div className="flex gap-1">
                    {(['allow', 'ask', 'deny'] as const).map((mode) => (
                      <button
                        key={mode}
                        onClick={() => setSettings({ globalToolPermissions: { ...settings.globalToolPermissions, [tool]: mode } })}
                        className={cn(
                          'rounded border px-1.5 py-0.5 text-[10px]',
                          (settings.globalToolPermissions[tool] ?? 'ask') === mode
                            ? 'border-accent/50 bg-accent/10 text-accent'
                            : 'border-border text-muted',
                        )}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </>
          ) : null}

          {section === 'agent' ? (
            <>
              <Field label="Autonomy level" hint="Ask stops before destructive tools, suggest pauses for checkpoints, auto runs through.">
                <Segmented
                  value={settings.autonomy}
                  options={[{ value: 'ask', label: 'Ask' }, { value: 'suggest', label: 'Suggest' }, { value: 'auto', label: 'Auto' }]}
                  onChange={(v) => setSettings({ autonomy: v })}
                />
              </Field>
              <div className="flex items-center justify-between rounded-lg border border-border p-3">
                <div>
                  <div className="text-[12px]">Approval checkpoints</div>
                  <div className="text-[10px] text-muted">Require approval before writes, commands and desktop input.</div>
                </div>
                <Switch checked={settings.approvalCheckpoints} onCheckedChange={(v) => setSettings({ approvalCheckpoints: v })} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Budget cap (USD)">
                  <Input type="number" step="0.5" min={0.5} value={settings.budgetCapUsd} onChange={(e) => setSettings({ budgetCapUsd: Number(e.target.value) })} />
                </Field>
                <Field label="Max steps">
                  <Input type="number" min={1} max={50} value={settings.maxSteps} onChange={(e) => setSettings({ maxSteps: Number(e.target.value) })} />
                </Field>
              </div>
              <SectionTitle>Agents</SectionTitle>
              {AGENTS.map((agent) => (
                <div key={agent.id} className="flex items-center gap-2 rounded-lg border border-border p-2.5">
                  <Bot size={14} className="text-accent" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-medium">{agent.name}</div>
                    <div className="truncate text-[10px] text-muted">{agent.description}</div>
                  </div>
                  <Badge>{agent.id}</Badge>
                </div>
              ))}
            </>
          ) : null}

          {section === 'pcuse' ? (
            <>
              <div className="flex items-center justify-between rounded-lg border border-border p-3">
                <div>
                  <div className="text-[12px]">Safe mode</div>
                  <div className="text-[10px] text-muted">Ask before every mouse, keyboard and macro action.</div>
                </div>
                <Switch checked={settings.pcSafeMode} onCheckedChange={(v) => setSettings({ pcSafeMode: v })} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Capture interval (ms)">
                  <Input type="number" min={500} step={250} value={settings.screenIntervalMs} onChange={(e) => setSettings({ screenIntervalMs: Number(e.target.value) })} />
                </Field>
                <Field label="Mouse speed multiplier">
                  <Input type="number" min={0.2} step="0.1" value={settings.mouseSpeed} onChange={(e) => setSettings({ mouseSpeed: Number(e.target.value) })} />
                </Field>
              </div>
              <div className="rounded-lg border border-warn/30 bg-warn/5 p-3 text-[11px] leading-5 text-warn">
                Desktop control uses OS-level input injection. On Windows a signed PowerShell helper performs the actions; on
                macOS you must grant Screen Recording and Accessibility; on Linux install xdotool and imagemagick.
              </div>
            </>
          ) : null}

          {section === 'keybindings' ? (
            <>
              <SectionTitle>Keybindings (JSON)</SectionTitle>
              <Textarea
                value={bindings}
                onChange={(e) => setBindings(e.target.value)}
                spellCheck={false}
                className="h-52 font-mono text-[11px]"
              />
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    try {
                      const parsed = JSON.parse(bindings) as Record<string, string>
                      setSettings({ keybindings: parsed })
                      useApp.getState().toast('Keybindings saved', 'Applies immediately to global shortcuts.', 'success')
                    } catch (err) {
                      useApp.getState().toast('Invalid JSON', (err as Error).message, 'error')
                    }
                  }}
                >
                  <Save size={12} /> Save bindings
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setBindings(JSON.stringify(settings.keybindings, null, 2))}>
                  Reset
                </Button>
              </div>
              <div className="text-[10px] text-muted">
                Supported actions: commandPalette, save, toggleSidebar, toggleChat, terminal, settings, newChat, agents.
              </div>
            </>
          ) : null}

          {section === 'privacy' ? (
            <>
              <div className="flex items-center justify-between rounded-lg border border-border p-3">
                <div>
                  <div className="text-[12px]">Telemetry</div>
                  <div className="text-[10px] text-muted">Off by default. Nexus AI never sends usage data anywhere.</div>
                </div>
                <Switch checked={settings.telemetry} onCheckedChange={(v) => setSettings({ telemetry: v })} />
              </div>
              <div className="flex items-center justify-between rounded-lg border border-border p-3">
                <div>
                  <div className="text-[12px]">Local-only mode</div>
                  <div className="text-[10px] text-muted">Disables remote providers; only Ollama / LM Studio remain usable.</div>
                </div>
                <Switch checked={settings.localOnly} onCheckedChange={(v) => setSettings({ localOnly: v })} />
              </div>
              <div className="rounded-lg border border-border p-3 text-[11px] leading-5 text-muted">
                Conversations, settings and API keys live in {info?.userData ?? 'the app data folder'}. Keys are AES-256-GCM
                encrypted with a master key held in {info?.vaultBackend ?? 'the OS keychain'}. The renderer has no direct
                filesystem or shell access — every privileged action goes through an audited Tauri command.
              </div>
              <Button size="sm" variant="secondary" onClick={() => useApp.getState().setOnboardingOpen(true)}>
                <Wand2 size={12} /> Re-run onboarding
              </Button>
            </>
          ) : null}

          {section === 'about' ? (
            <div className="space-y-2 text-[11px] text-muted">
              <div className="flex items-center gap-2 text-fg">
                <div className="grid h-9 w-9 place-items-center rounded-lg bg-gradient-to-br from-accent to-[#4dd4ff] text-sm font-black text-accent-fg">N</div>
                <div>
                  <div className="text-[13px] font-semibold">Nexus AI {info?.version}</div>
                  <div className="text-[10px]">{info?.runtime} · {info?.platform}/{info?.arch}</div>
                </div>
              </div>
              <div>Storage: {info?.hasSqlite ? 'SQLite (rusqlite)' : 'unavailable'} · Terminal: {info?.hasPty ? 'portable-pty' : 'unavailable'}</div>
              <div>Vault backend: {info?.vaultBackend}</div>
              <div>Data folder: <span className="selectable text-fg/80">{info?.userData}</span></div>
              <div>Updater: {info?.updater}</div>
              <div className="pt-2">Built with Tauri 2, React 18, Monaco, xterm.js and Tailwind CSS.</div>
            </div>
          ) : null}
        </div>
      </div>
    </Modal>
  )
}

export function SettingsPanel() {
  return <SettingsDialog />
}

/* --------------------------------- onboarding ------------------------------- */

export function Onboarding() {
  const open = useApp((s) => s.onboardingOpen)
  const info = useApp((s) => s.info)
  const [step, setStep] = useState(0)
  const [provider, setProvider] = useState<ProviderId>('anthropic')
  const [key, setKey] = useState('')

  const finish = () => {
    useApp.getState().completeOnboarding()
  }

  return (
    <Modal open={open} onOpenChange={(v) => (v ? useApp.getState().setOnboardingOpen(true) : finish())} title="Welcome to Nexus AI" hideClose width="max-w-2xl">
      <div className="-mx-4 -mt-4">
        <div className="flex items-center gap-2 border-b border-border px-4 py-2">
          {['Providers', 'Workspace', 'MCP tools'].map((label, index) => (
            <div key={label} className="flex items-center gap-2">
              <span className={cn('grid h-5 w-5 place-items-center rounded-full text-[10px]', index <= step ? 'bg-accent text-accent-fg' : 'bg-elevated text-muted')}>
                {index + 1}
              </span>
              <span className={cn('text-[11px]', index <= step ? 'text-fg' : 'text-muted')}>{label}</span>
              {index < 2 ? <ChevronRight size={12} className="text-muted" /> : null}
            </div>
          ))}
        </div>

        <div className="p-5">
          {step === 0 ? (
            <div className="space-y-3">
              <h2 className="text-base font-semibold">Connect an AI provider</h2>
              <p className="text-[12px] leading-5 text-muted">
                Pick a provider and paste a key. Keys are encrypted with AES-256 and stored in {info?.vaultBackend ?? 'your OS keychain'}.
                Ollama and LM Studio work without a key.
              </p>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {PROVIDERS.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => setProvider(p.id)}
                    className={cn(
                      'rounded-lg border p-2 text-left text-[11px]',
                      provider === p.id ? 'border-accent bg-accent/10 text-accent' : 'border-border text-muted hover:border-accent/40',
                    )}
                  >
                    <div className="font-medium">{p.name}</div>
                    <div className="truncate text-[9px]">{p.local ? 'local, no key' : p.keyHint}</div>
                  </button>
                ))}
              </div>
              {providerMap[provider].requiresKey ? (
                <div className="flex gap-1">
                  <Input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder={`Paste ${providerMap[provider].keyHint}`} className="font-mono text-[11px]" />
                  <Button
                    variant="secondary"
                    disabled={!key.trim()}
                    onClick={async () => {
                      await bridge.vault.set(provider, key)
                      useApp.getState().setVault(await bridge.vault.status())
                      setKey('')
                      useApp.getState().toast('Key saved', `${providerMap[provider].name} is ready`, 'success')
                    }}
                  >
                    Save
                  </Button>
                </div>
              ) : (
                <div className="rounded-lg border border-border p-2 text-[11px] text-muted">
                  {providerMap[provider].name} runs on this machine at {providerMap[provider].baseUrl}.
                </div>
              )}
            </div>
          ) : null}

          {step === 1 ? (
            <div className="space-y-3">
              <h2 className="text-base font-semibold">Open a project</h2>
              <p className="text-[12px] leading-5 text-muted">
                Nexus AI edits files through the Tauri backend, watches for external changes and shows git status inline.
              </p>
              <Button variant="primary" onClick={() => void useApp.getState().openWorkspace()}>
                <FolderOpen size={13} /> Choose a folder
              </Button>
              <div className="text-[11px] text-muted">
                Current workspace: {useApp.getState().workspace ?? 'none yet — you can do this later'}
              </div>
            </div>
          ) : null}

          {step === 2 ? (
            <div className="space-y-3">
              <h2 className="text-base font-semibold">Add MCP tools</h2>
              <p className="text-[12px] leading-5 text-muted">
                Roblox Studio, filesystem, Git, GitHub, Docker, Postgres and more. Servers are launched locally and every tool
                call is logged in the inspector.
              </p>
              <div className="flex flex-wrap gap-1.5">
                {MCP_MARKETPLACE.slice(0, 8).map((entry) => (
                  <Badge key={entry.key}>{entry.name}</Badge>
                ))}
              </div>
              <Button variant="secondary" onClick={() => useApp.getState().setMcpManagerOpen(true)}>
                <Plug size={13} /> Open MCP marketplace
              </Button>
            </div>
          ) : null}
        </div>

        <div className="flex items-center justify-between border-t border-border px-4 py-3">
          <Button variant="ghost" onClick={finish}>Skip</Button>
          <div className="flex gap-2">
            {step > 0 ? <Button variant="ghost" onClick={() => setStep((s) => s - 1)}>Back</Button> : null}
            {step < 2 ? (
              <Button variant="primary" onClick={() => setStep((s) => s + 1)}>
                Continue <ArrowRight size={13} />
              </Button>
            ) : (
              <Button variant="primary" onClick={finish}>
                <Check size={13} /> Start using Nexus AI
              </Button>
            )}
          </div>
        </div>
      </div>
    </Modal>
  )
}

/* -------------------------------- mcp manager ------------------------------- */

export function McpManager() {
  const open = useApp((s) => s.mcpManagerOpen)
  const servers = useApp((s) => s.servers)
  const mcp = useApp((s) => s.mcp)
  const [tab, setTab] = useState<'market' | 'installed' | 'custom'>('market')
  const [form, setForm] = useState({ name: '', transport: 'stdio' as 'stdio' | 'sse', command: 'npx', args: '', url: '', env: '{}' })

  const add = (entry: (typeof MCP_MARKETPLACE)[number]) => {
    const config = marketplaceToConfig(entry, entry.key)
    useApp.getState().upsertServer(config)
    void useApp.getState().connectServer(config.id)
    useApp.getState().toast(`${config.name} added`, 'Starting server…', 'info')
  }

  return (
    <Modal
      open={open}
      onOpenChange={(v) => useApp.getState().setMcpManagerOpen(v)}
      title="MCP servers"
      description="Model Context Protocol 1.0 — stdio and SSE transports"
      width="max-w-3xl"
    >
      <div className="mb-3 flex gap-1">
        {(['market', 'installed', 'custom'] as const).map((item) => (
          <Button key={item} size="xs" variant={tab === item ? 'primary' : 'ghost'} onClick={() => setTab(item)}>
            {item === 'market' ? 'Marketplace' : item === 'installed' ? `Installed (${servers.length})` : 'Add custom'}
          </Button>
        ))}
      </div>

      {tab === 'market' ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {MCP_MARKETPLACE.map((entry) => {
            const installed = servers.some((s) => s.id === entry.key)
            return (
              <div key={entry.key} className="flex flex-col rounded-lg border border-border p-2.5">
                <div className="flex items-center gap-2">
                  <div className="grid h-7 w-7 place-items-center rounded bg-elevated text-accent"><Plug size={13} /></div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12px] font-medium">{entry.name}</div>
                    <div className="text-[9px] uppercase tracking-wide text-muted">{entry.category}</div>
                  </div>
                </div>
                <p className="mt-1.5 line-clamp-2 flex-1 text-[10.5px] leading-4 text-muted">{entry.description}</p>
                <div className="mt-2 flex items-center justify-between">
                  <code className="truncate text-[9px] text-muted">{entry.command ?? entry.url}</code>
                  <Button size="xs" variant={installed ? 'outline' : 'primary'} disabled={installed} onClick={() => add(entry)}>
                    {installed ? <><Check size={10} /> Added</> : <><Plus size={10} /> Install</>}
                  </Button>
                </div>
              </div>
            )
          })}
        </div>
      ) : null}

      {tab === 'installed' ? (
        <div className="space-y-2">
          {servers.length === 0 ? <div className="text-[11px] text-muted">No servers installed.</div> : null}
          {servers.map((server: McpServerConfig) => {
            const state = mcp[server.id]
            return (
              <div key={server.id} className="rounded-lg border border-border p-2.5">
                <div className="flex items-center gap-2">
                  <span className={cn('h-1.5 w-1.5 rounded-full', state?.status === 'connected' ? 'bg-success' : state?.status === 'error' ? 'bg-danger' : 'bg-muted/50')} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12px]">{server.name}</div>
                    <div className="truncate text-[10px] text-muted">{server.transport} · {server.command ?? server.url}</div>
                  </div>
                  <Button size="xs" variant="secondary" onClick={() => state?.status === 'connected' ? void useApp.getState().disconnectServer(server.id) : void useApp.getState().connectServer(server.id)}>
                    {state?.status === 'connected' ? 'Stop' : 'Connect'}
                  </Button>
                  <IconButton label="Remove" onClick={() => useApp.getState().removeServer(server.id)}><Trash2 size={11} /></IconButton>
                </div>
                {server.env && Object.keys(server.env).length ? (
                  <div className="mt-2 grid grid-cols-2 gap-1">
                    {Object.entries(server.env).map(([key, value]) => (
                      <Input
                        key={key}
                        value={value}
                        placeholder={key}
                        onChange={(e) => useApp.getState().upsertServer({ ...server, env: { ...server.env, [key]: e.target.value } })}
                        className="h-6 text-[10px]"
                      />
                    ))}
                  </div>
                ) : null}
                {state?.tools.length ? (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {state.tools.map((tool) => <Badge key={tool.name}>{tool.name}</Badge>)}
                  </div>
                ) : null}
                {state?.error ? <div className="mt-1 text-[10px] text-danger">{state.error}</div> : null}
              </div>
            )
          })}
        </div>
      ) : null}

      {tab === 'custom' ? (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <Field label="Name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="My server" /></Field>
            <Field label="Transport">
              <Select value={form.transport} onChange={(e) => setForm({ ...form, transport: e.target.value as 'stdio' | 'sse' })}>
                <option value="stdio">stdio</option>
                <option value="sse">SSE</option>
              </Select>
            </Field>
          </div>
          {form.transport === 'stdio' ? (
            <>
              <Field label="Command"><Input value={form.command} onChange={(e) => setForm({ ...form, command: e.target.value })} placeholder="npx" /></Field>
              <Field label="Arguments" hint="One per line"><Textarea value={form.args} onChange={(e) => setForm({ ...form, args: e.target.value })} className="h-16 font-mono text-[11px]" /></Field>
            </>
          ) : (
            <Field label="SSE URL"><Input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="http://127.0.0.1:3845/sse" /></Field>
          )}
          <Field label="Environment (JSON)"><Textarea value={form.env} onChange={(e) => setForm({ ...form, env: e.target.value })} className="h-20 font-mono text-[11px]" /></Field>
          <Button
            variant="primary"
            disabled={!form.name.trim()}
            onClick={() => {
              let env: Record<string, string> = {}
              try {
                env = JSON.parse(form.env || '{}')
              } catch {
                useApp.getState().toast('Invalid environment JSON', 'Fix the env object first', 'error')
                return
              }
              const config: McpServerConfig = {
                id: `custom-${Date.now().toString(36)}`,
                name: form.name,
                transport: form.transport,
                command: form.transport === 'stdio' ? form.command : undefined,
                args: form.args.split('\n').map((a) => a.trim()).filter(Boolean),
                url: form.transport === 'sse' ? form.url : undefined,
                env,
                enabled: true,
                source: 'manual',
              }
              useApp.getState().upsertServer(config)
              void useApp.getState().connectServer(config.id)
              setForm({ name: '', transport: 'stdio', command: 'npx', args: '', url: '', env: '{}' })
              setTab('installed')
            }}
          >
            <Plus size={12} /> Add & connect
          </Button>
        </div>
      ) : null}
    </Modal>
  )
}

export { shortcutLabel }
