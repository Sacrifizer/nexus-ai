import { invoke } from '@tauri-apps/api/core'
import { listen, type UnlistenFn } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { open, save } from '@tauri-apps/plugin-dialog'
import { openUrl } from '@tauri-apps/plugin-opener'
import { isPermissionGranted, requestPermission, sendNotification } from '@tauri-apps/plugin-notification'
import { check } from '@tauri-apps/plugin-updater'
import { relaunch } from '@tauri-apps/plugin-process'
import type { NexusApi, PickedFile, UpdaterStatus } from '@shared/api'
import type { AppInfo, StreamEvent } from '@shared/types'
import { createBrowserBridge } from './mockBridge'

export const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window

function subscribe<T>(name: string, cb: (payload: T) => void): () => void {
  let unlisten: UnlistenFn | null = null
  let disposed = false
  void listen<T>(name, (event) => cb(event.payload)).then((fn) => {
    if (disposed) fn()
    else unlisten = fn
  })
  return () => {
    disposed = true
    unlisten?.()
  }
}

function createTauriBridge(): NexusApi {
  return {
    app: {
      platform: 'tauri',
      info: () => invoke<AppInfo>('app_info'),
      windowAction: async (action) => {
        const win = getCurrentWindow()
        if (action === 'minimize') await win.minimize()
        else if (action === 'maximize') await win.toggleMaximize()
        else if (action === 'close') await win.close()
        else if (action === 'toggle-fullscreen') await win.setFullscreen(!(await win.isFullscreen()))
      },
      openExternal: async (url) => {
        await openUrl(url)
      },
      setThemeSource: async (source) => {
        const win = getCurrentWindow()
        await win.setTheme(source === 'system' ? null : source)
      },
      onMenu: (cb) => subscribe<string>('app://menu', cb),
      onShortcut: (cb) => subscribe<void>('shortcut://toggle', () => cb()),
    },
    fs: {
      openFolder: async () => {
        const result = await open({ directory: true, multiple: false, title: 'Open project folder' })
        return typeof result === 'string' ? result : null
      },
      readTree: (root) => invoke('fs_read_tree', { root }),
      readFile: (path) => invoke('fs_read_file', { path }),
      writeFile: (path, content) => invoke('fs_write_file', { path, content }),
      createFile: (path) => invoke('fs_create_file', { path }),
      createDir: (path) => invoke('fs_create_dir', { path }),
      rename: (from, to) => invoke('fs_rename', { from, to }),
      remove: (path) => invoke('fs_remove', { path }),
      search: (root, query) => invoke('fs_search', { root, query }),
      watch: (root) => invoke('fs_watch', { root }),
      onTreeChange: (cb) => subscribe<{ root: string }>('fs://tree-changed', (payload) => cb(payload.root)),
    },
    terminal: {
      create: (id, cwd, cols, rows) => invoke('terminal_create', { id, cwd, cols, rows }),
      write: (id, data) => invoke('terminal_write', { id, data }),
      resize: (id, cols, rows) => invoke('terminal_resize', { id, cols, rows }),
      kill: (id) => invoke('terminal_kill', { id }),
      onData: (cb) => subscribe<{ id: string; data: string }>('terminal://data', cb),
      onExit: (cb) => subscribe<{ id: string; code: number }>('terminal://exit', cb),
    },
    store: {
      get: <T,>(key: string) => invoke<T | null>('store_get', { key }),
      set: (key, value) => invoke('store_set', { key, value }),
    },
    vault: {
      set: (provider, key) => invoke('vault_set', { provider, key }),
      remove: (provider) => invoke('vault_remove', { provider }),
      status: () => invoke('vault_status'),
      test: (provider) => invoke('vault_test', { provider }),
    },
    ai: {
      stream: (req) => invoke('ai_stream', { req }),
      abort: (streamId) => invoke('ai_abort', { streamId }),
      complete: (req) => invoke('ai_complete', { req }),
      onEvent: (cb) => subscribe<StreamEvent>('ai://event', cb),
    },
    mcp: {
      states: () => invoke('mcp_states'),
      connect: (config) => invoke('mcp_connect', { config }),
      disconnect: (serverId) => invoke('mcp_disconnect', { serverId }),
      callTool: (serverId, tool, args) => invoke('mcp_call_tool', { serverId, tool, args }),
      readResource: (serverId, uri) => invoke('mcp_read_resource', { serverId, uri }),
      getPrompt: (serverId, name, args) => invoke('mcp_get_prompt', { serverId, name, args }),
      onEvent: (cb) => subscribe('mcp://event', cb),
    },
    agent: {
      start: async () => ({ runId: `local-${Date.now()}` }),
      stop: async () => undefined,
      pause: async () => undefined,
      resume: async () => undefined,
      approve: async () => undefined,
      onEvent: () => () => undefined,
    },
    exec: {
      run: (cwd, command, timeoutSecs) => invoke('exec_command', { cwd, command, timeoutSecs }),
    },
    pc: {
      screenshot: () => invoke('pc_screenshot'),
      action: (action) => invoke('pc_action', { action }),
      windows: () => invoke('pc_windows'),
      capabilities: () => invoke('pc_capabilities'),
    },
    git: {
      status: (cwd) => invoke('git_status', { cwd }),
      diff: (cwd, file) => invoke('git_diff', { cwd, file }),
      log: (cwd) => invoke('git_log', { cwd }),
      commit: (cwd, message) => invoke('git_commit', { cwd, message }),
      branches: (cwd) => invoke('git_branches', { cwd }),
      checkout: (cwd, branch) => invoke('git_checkout', { cwd, branch }),
    },
    usage: {
      add: (entry) => invoke('usage_add', { entry }),
      list: () => invoke('usage_list'),
    },
    updater: {
      check: async (): Promise<UpdaterStatus> => {
        try {
          const update = await check()
          if (!update) return { status: 'not-available' }
          return { status: 'available', version: update.version, notes: update.body ?? '' }
        } catch (err) {
          return { status: 'dev', error: (err as Error).message }
        }
      },
      install: async () => {
        const update = await check()
        if (!update) return
        await update.downloadAndInstall()
        await relaunch()
      },
      onStatus: () => () => undefined,
    },
    ui: {
      pickFiles: async (): Promise<PickedFile[]> => {
        const result = await open({ multiple: true, title: 'Attach files', filters: [
          { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp'] },
          { name: 'Text', extensions: ['txt', 'md', 'ts', 'tsx', 'js', 'jsx', 'json', 'py', 'rs', 'lua', 'css', 'html'] },
        ] })
        if (!result) return []
        const paths = Array.isArray(result) ? result : [result]
        const files: PickedFile[] = []
        for (const path of paths) {
          try {
            const file = await invoke<PickedFile>('fs_read_attachment', { path })
            files.push(file)
          } catch (err) {
            console.warn('attachment failed', path, err)
          }
        }
        return files
      },
      saveFile: async (suggestedName, content) => {
        const path = await save({ defaultPath: suggestedName })
        if (!path) return null
        await invoke('fs_write_file', { path, content })
        return path
      },
      notify: async (title, body) => {
        let granted = await isPermissionGranted()
        if (!granted) granted = (await requestPermission()) === 'granted'
        if (granted) sendNotification({ title, body })
      },
    },
    window: {
      minimize: async () => {
        await getCurrentWindow().minimize()
      },
      maximize: async () => {
        await getCurrentWindow().toggleMaximize()
      },
      close: async () => {
        await getCurrentWindow().close()
      },
    },
  }
}

export const bridge: NexusApi = isTauri ? createTauriBridge() : createBrowserBridge()
