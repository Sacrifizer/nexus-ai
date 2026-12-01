import type { McpServerConfig } from './types'

export interface McpMarketplaceEntry {
  key: string
  name: string
  description: string
  category: 'Roblox' | 'Files' | 'Git' | 'Browser' | 'Data' | 'Cloud' | 'Comms' | 'Design' | 'Terminal'
  icon: string
  transport: 'stdio' | 'sse'
  command?: string
  args?: string[]
  url?: string
  env?: Record<string, string>
  homepage?: string
  requires?: string
}

/**
 * Curated MCP marketplace. Entries use the reference server packages (npx/uvx/docker)
 * so a one-click install produces a working stdio server.
 */
export const MCP_MARKETPLACE: McpMarketplaceEntry[] = [
  {
    key: 'roblox-studio',
    name: 'Roblox Studio',
    description: 'Read/write the Studio scene, execute Luau, spawn objects, start playtests and mirror the Studio console.',
    category: 'Roblox',
    icon: 'blocks',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', 'robloxstudio-mcp'],
    env: { ROBLOX_STUDIO_PORT: '44755' },
    homepage: 'https://create.roblox.com/docs',
  },
  {
    key: 'filesystem',
    name: 'Filesystem',
    description: 'Scoped read/write access to local folders with directory allow-listing.',
    category: 'Files',
    icon: 'folder',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-filesystem', '.'],
    homepage: 'https://github.com/modelcontextprotocol/servers',
  },
  {
    key: 'git',
    name: 'Git',
    description: 'Status, diffs, commits, branches and history for a local repository.',
    category: 'Git',
    icon: 'git-branch',
    transport: 'stdio',
    command: 'uvx',
    args: ['mcp-server-git', '--repository', '.'],
    homepage: 'https://github.com/modelcontextprotocol/servers',
  },
  {
    key: 'puppeteer',
    name: 'Browser (Puppeteer)',
    description: 'Drive headless Chromium: screenshots, clicks, scraping and navigation.',
    category: 'Browser',
    icon: 'globe',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-puppeteer'],
    homepage: 'https://github.com/modelcontextprotocol/servers',
  },
  {
    key: 'postgres',
    name: 'Postgres',
    description: 'Read-only SQL queries against a Postgres database.',
    category: 'Data',
    icon: 'database',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-postgres', 'postgresql://localhost/postgres'],
    env: { DATABASE_URL: '' },
    homepage: 'https://github.com/modelcontextprotocol/servers',
  },
  {
    key: 'sqlite',
    name: 'SQLite',
    description: 'Query and inspect local SQLite databases.',
    category: 'Data',
    icon: 'database',
    transport: 'stdio',
    command: 'uvx',
    args: ['mcp-server-sqlite', '--db-path', './data.db'],
    homepage: 'https://github.com/modelcontextprotocol/servers',
  },
  {
    key: 'docker',
    name: 'Docker',
    description: 'List, start, stop and inspect containers and images.',
    category: 'Cloud',
    icon: 'container',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', 'docker-mcp'],
    homepage: 'https://docs.docker.com',
  },
  {
    key: 'slack',
    name: 'Slack',
    description: 'Send messages and read channels in your workspace.',
    category: 'Comms',
    icon: 'message-square',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-slack'],
    env: { SLACK_BOT_TOKEN: '', SLACK_TEAM_ID: '' },
    homepage: 'https://api.slack.com/apps',
  },
  {
    key: 'discord',
    name: 'Discord',
    description: 'Read channels and post messages via a bot token.',
    category: 'Comms',
    icon: 'message-circle',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', 'mcp-discord'],
    env: { DISCORD_TOKEN: '' },
  },
  {
    key: 'github',
    name: 'GitHub',
    description: 'Issues, pull requests, code review and repository search.',
    category: 'Cloud',
    icon: 'github',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-github'],
    env: { GITHUB_PERSONAL_ACCESS_TOKEN: '' },
    homepage: 'https://github.com/settings/tokens',
  },
  {
    key: 'figma',
    name: 'Figma',
    description: 'Read design tokens, frames and export assets from a Figma file.',
    category: 'Design',
    icon: 'figma',
    transport: 'sse',
    url: 'http://127.0.0.1:3845/sse',
    homepage: 'https://www.figma.com/developers',
  },
  {
    key: 'terminal',
    name: 'Terminal',
    description: 'Execute shell commands with an allow-list and timeouts.',
    category: 'Terminal',
    icon: 'terminal',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', 'mcp-server-commands'],
    homepage: 'https://github.com/modelcontextprotocol/servers',
  },
]

export function marketplaceToConfig(entry: McpMarketplaceEntry, id: string): McpServerConfig {
  return {
    id,
    name: entry.name,
    description: entry.description,
    transport: entry.transport,
    command: entry.command,
    args: entry.args,
    url: entry.url,
    env: entry.env,
    enabled: true,
    autoConnect: true,
    icon: entry.icon,
    category: entry.category,
    source: 'marketplace',
    permissions: [],
  }
}

export function defaultServers(): McpServerConfig[] {
  return [
    {
      id: 'roblox-studio',
      name: 'Roblox Studio',
      description: 'Live scene bridge to a local Roblox Studio session.',
      transport: 'stdio',
      command: 'npx',
      args: ['-y', 'robloxstudio-mcp'],
      env: { ROBLOX_STUDIO_PORT: '44755' },
      enabled: false,
      autoConnect: false,
      icon: 'blocks',
      category: 'Roblox',
      source: 'builtin',
      permissions: ['get_scene', 'list_scripts', 'get_script'],
    },
    {
      id: 'filesystem',
      name: 'Filesystem',
      description: 'Scoped local file access.',
      transport: 'stdio',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-filesystem', '.'],
      enabled: false,
      autoConnect: false,
      icon: 'folder',
      category: 'Files',
      source: 'builtin',
      permissions: [],
    },
  ]
}
