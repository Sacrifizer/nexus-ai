# Nexus AI

A desktop AI coding assistant built with **Tauri 2 + Rust + React 18 + TypeScript**. Everything runs locally: a Monaco editor, a multi-provider AI chat, an MCP client, autonomous agents, a real PTY terminal and desktop control — in one installable app.

![stack](https://img.shields.io/badge/Tauri-2-24C8DB) ![stack](https://img.shields.io/badge/React-18-61DAFB) ![stack](https://img.shields.io/badge/Rust-stable-000000) ![stack](https://img.shields.io/badge/Monaco-0.52-007ACC)

## Features

**IDE shell**
- VS Code-style activity bar, resizable primary/secondary sidebars, multi-tab Monaco editor, horizontal split view, breadcrumbs, minimap, sticky scroll, inline diff review before AI edits are applied.
- Seven built-in themes (Midnight, Dracula, Catppuccin Mocha, Nord, Solarized, One Dark Pro, Light+) plus a live custom theme builder.
- Command palette (`Ctrl+Shift+P`), fully configurable keybindings, notification centre, tray icon and a global `Ctrl+Space` summon shortcut.
- Real PTY terminal (portable-pty), output log, MCP traffic inspector, problem list and agent timeline.

**AI providers**
- Anthropic, OpenAI, Gemini, Groq, Ollama, OpenRouter, DeepSeek, Mistral, LM Studio and Cohere.
- Streaming (SSE and NDJSON), vision attachments, automatic fallback chain, per-message token/cost estimates, side-by-side comparison mode and local usage analytics.
- API keys are **AES-256-GCM encrypted** with a master key kept in the OS credential store (Windows Credential Manager / macOS Keychain / Secret Service). The renderer only ever sees `has key` and the last four characters.

**MCP (Model Context Protocol 1.0)**
- stdio and SSE transports, `initialize` handshake, tool/resource/prompt discovery, JSON-RPC request tracing with timings.
- Curated marketplace with one-click installs: Roblox Studio, Filesystem, Git, Browser (Puppeteer), Postgres, SQLite, Docker, Slack, Discord, GitHub, Figma, Terminal.
- Manual tool caller with schema JSON, environment editor, server logs and a per-tool permission model.
- Deep Roblox Studio panel: scene inspection, script listing, Luau execution, playtest start/stop and Studio console mirroring (requires a Roblox Studio MCP server).

**Agents**
- Code, Roblox, Research, DevOps, PC-Use and General agents.
- Visible plan → tool → observation loop, live JSON tool feed, pause/resume/stop, approval checkpoints for destructive actions, per-run cost tracking and a hard budget cap.

**PC use**
- Screen capture, click-at-coordinate, typing, key combinations, scrolling, window listing/activation and an action history.
- Safe mode asks before every input action. Windows uses a local PowerShell + `SendInput` helper; macOS uses `screencapture`/System Events (requires Accessibility); Linux uses `xdotool` + ImageMagick.

**Security**
- `contextIsolation` by design: the webview talks only to explicitly registered Tauri commands. No Node integration, no `eval`, strict CSP.
- SQLite (rusqlite) storage for settings, chats and usage; no telemetry, no cloud sync.
- Path handling stays inside commands; keys never cross into the renderer.

## Requirements

- Node.js 20+
- Rust stable with the **MSVC** toolchain on Windows (`rustup default stable-x86_64-pc-windows-msvc`) and Visual Studio Build Tools + Windows SDK.
- WebView2 runtime (preinstalled on Windows 11; installed by the NSIS installer on older Windows).

## Development

```bash
npm install
npm run tauri:dev
```

## Build

```bash
npm run tauri:build
```

Artifacts:

- `src-tauri/target/release/nexus-ai.exe` — portable build
- `src-tauri/target/release/bundle/nsis/Nexus AI_1.0.0_x64-setup.exe` — Windows installer
- macOS: `.dmg`; Linux: `.AppImage`, `.deb`, `.rpm` (configured in `src-tauri/tauri.conf.json`)

### Auto-updates

`tauri.conf.json` contains a generated updater public key and a placeholder endpoint (`https://releases.nexus.ai/latest.json`). To ship real updates, host a `latest.json` from your release pipeline and sign artifacts with the matching private key:

```bash
export TAURI_SIGNING_PRIVATE_KEY="<path or key>"
export TAURI_SIGNING_PRIVATE_KEY_PASSWORD="<password>"
npm run tauri:build
```

Set `bundle.createUpdaterArtifacts` to `true` to emit signed update bundles.

## Project layout

```
src/                  React renderer (Monaco, chat, MCP UI, agents, settings)
  lib/bridge.ts       Typed Tauri IPC client (browser mock for UI preview)
  state/store.ts      App state, chat streaming and persistence
  state/agentRunner.ts Autonomous agent loop
  components/         Shell, editor, chat, panels, dialogs
shared/               Types, provider catalogue, themes, prompts, MCP marketplace
src-tauri/src/
  lib.rs              Plugin setup, tray, shortcuts, command registry
  ai.rs               Streaming adapters for all provider protocols
  mcp.rs              MCP client (stdio + SSE)
  terminal.rs         PTY sessions
  fsops.rs / gitops.rs
  pcuse.rs            Screen capture and desktop input
  store.rs / vault.rs SQLite + encrypted key vault
```

## Known limitations

- The updater needs a published release feed and a signing key; until then “Check for updates” reports that no update server is configured.
- Inline completions and agent runs consume provider tokens; the local cost estimate uses list prices and is approximate.
- Vim mode is a lightweight normal/insert keymap, not full Vim.
- PC control needs OS permissions (Accessibility on macOS, `xdotool` on Linux) and is disabled in the browser preview.
- Roblox integration requires a Roblox Studio MCP server that is running locally; tool names are resolved dynamically.

## License

MIT
