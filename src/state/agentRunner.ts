import { nanoid } from 'nanoid'
import { bridge } from '@/lib/bridge'
import { useApp } from './store'
import { agentSystem } from '@shared/presets'
import { extractJson, relativePath } from '@/lib/utils'
import { estimateCost, providerMap } from '@shared/providers'
import type { AgentRun, AgentStep, ChatMessage, JsonSchema, McpTool } from '@shared/types'

const cancelled = new Set<string>()
const approvals = new Map<string, (approved: boolean) => void>()

export function cancelAgent(runId: string) {
  cancelled.add(runId)
  for (const [key, resolve] of approvals) {
    if (key.startsWith(runId + ':')) {
      resolve(false)
      approvals.delete(key)
    }
  }
}

export function resolveApproval(runId: string, stepId: string, approved: boolean) {
  const key = `${runId}:${stepId}`
  approvals.get(key)?.(approved)
  approvals.delete(key)
}

function waitForApproval(runId: string, stepId: string): Promise<boolean> {
  return new Promise((resolve) => {
    approvals.set(`${runId}:${stepId}`, resolve)
    setTimeout(() => {
      if (approvals.delete(`${runId}:${stepId}`)) resolve(false)
    }, 300_000)
  })
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

interface BuiltinTool {
  name: string
  description: string
  inputSchema: JsonSchema
  destructive?: boolean
}

const BUILTIN_TOOLS: BuiltinTool[] = [
  {
    name: 'fs_list',
    description: 'List files and folders in the workspace (recursive, depth limited).',
    inputSchema: { type: 'object', properties: { path: { type: 'string', description: 'Optional subfolder' } } },
  },
  {
    name: 'fs_read',
    description: 'Read a UTF-8 text file. Path may be relative to the workspace.',
    inputSchema: {
      type: 'object',
      properties: { path: { type: 'string' } },
      required: ['path'],
    },
  },
  {
    name: 'fs_search',
    description: 'Search file contents for a literal string.',
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string' }, path: { type: 'string' } },
      required: ['query'],
    },
  },
  {
    name: 'fs_write',
    description: 'Create or overwrite a text file with full content.',
    inputSchema: {
      type: 'object',
      properties: { path: { type: 'string' }, content: { type: 'string' } },
      required: ['path', 'content'],
    },
    destructive: true,
  },
  {
    name: 'exec_command',
    description: 'Run a shell command in the workspace and return stdout, stderr and exit code.',
    inputSchema: {
      type: 'object',
      properties: {
        command: { type: 'string' },
        cwd: { type: 'string', description: 'Optional working directory' },
      },
      required: ['command'],
    },
    destructive: true,
  },
  {
    name: 'pc_screenshot',
    description: 'Capture the primary display and return its size (the image is shown in the PC Use panel).',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'pc_click',
    description: 'Move the mouse and click at absolute screen coordinates.',
    inputSchema: {
      type: 'object',
      properties: { x: { type: 'number' }, y: { type: 'number' }, button: { type: 'string', enum: ['left', 'right', 'middle'] } },
      required: ['x', 'y'],
    },
    destructive: true,
  },
  {
    name: 'pc_type',
    description: 'Type text into the focused desktop window.',
    inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
    destructive: true,
  },
  {
    name: 'pc_key',
    description: 'Press a key combination such as ctrl+s or enter in the focused window.',
    inputSchema: { type: 'object', properties: { key: { type: 'string' } }, required: ['key'] },
    destructive: true,
  },
]

function absolute(workspace: string | undefined, path: string | undefined): string {
  if (!path) return workspace ?? ''
  if (/^([a-zA-Z]:[\\/]|\/)/.test(path)) return path
  return `${workspace ?? ''}/${path}`.replace(/\\/g, '/')
}

function flattenTree(nodes: { name: string; type: string; path: string; children?: unknown[] }[], depth = 0): string[] {
  const out: string[] = []
  for (const node of nodes) {
    out.push(`${'  '.repeat(depth)}${node.type === 'dir' ? '📁' : '📄'} ${node.name}`)
    if (Array.isArray(node.children) && depth < 3) {
      out.push(...flattenTree(node.children as never, depth + 1))
    }
  }
  return out
}

function mcpToolList(): McpTool[] {
  return Object.values(useApp.getState().mcp)
    .filter((s) => s.status === 'connected')
    .flatMap((s) => s.tools)
}

function toolsPrompt(): string {
  const builtins = BUILTIN_TOOLS.map(
    (t) => `- ${t.name}: ${t.description} (schema: ${JSON.stringify(t.inputSchema)})`,
  )
  const mcp = mcpToolList().map(
    (t) =>
      `- ${t.serverId}::${t.name}: ${t.description ?? 'MCP tool'} (schema: ${JSON.stringify(t.inputSchema ?? {})})`,
  )
  return [...builtins, ...mcp].join('\n')
}

async function executeTool(name: string, args: Record<string, unknown>): Promise<unknown> {
  const workspace = useApp.getState().workspace ?? undefined
  switch (name) {
    case 'fs_list': {
      if (!workspace) return 'No workspace is open.'
      const tree = await bridge.fs.readTree(workspace)
      return flattenTree(tree as never).slice(0, 400).join('\n')
    }
    case 'fs_read': {
      const { content } = await bridge.fs.readFile(absolute(workspace, String(args.path ?? '')))
      return content.slice(0, 40_000)
    }
    case 'fs_search': {
      if (!workspace) return 'No workspace is open.'
      const results = await bridge.fs.search(workspace, String(args.query ?? ''))
      return results
        .slice(0, 80)
        .map((r) => `${relativePath(workspace, r.path)}:${r.line}: ${r.text}`)
        .join('\n') || 'No matches'
    }
    case 'fs_write': {
      const target = absolute(workspace, String(args.path ?? ''))
      await bridge.fs.writeFile(target, String(args.content ?? ''))
      void useApp.getState().refreshTree()
      void useApp.getState().refreshGit()
      return `Wrote ${String(args.content ?? '').length} bytes to ${target}`
    }
    case 'exec_command': {
      const cwd = absolute(workspace, args.cwd as string | undefined)
      const result = await bridge.exec.run(cwd, String(args.command ?? ''), 120)
      useApp.getState().pushLog('info', `$ ${args.command}`)
      return `exit=${result.code}\nstdout:\n${result.stdout.slice(0, 6000)}\nstderr:\n${result.stderr.slice(0, 3000)}`
    }
    case 'pc_screenshot': {
      await useApp.getState().captureScreen()
      const shot = useApp.getState().pcShot
      return `Screenshot captured: ${shot?.width ?? 0}x${shot?.height ?? 0}. Use the PC Use panel to inspect it.`
    }
    case 'pc_click': {
      await bridge.pc.action({
        kind: 'click',
        x: Number(args.x),
        y: Number(args.y),
        button: (args.button as 'left' | 'right' | 'middle') ?? 'left',
      })
      return `Clicked at ${args.x},${args.y}`
    }
    case 'pc_type': {
      await bridge.pc.action({ kind: 'type', text: String(args.text ?? '') })
      return `Typed ${String(args.text ?? '').length} characters`
    }
    case 'pc_key': {
      await bridge.pc.action({ kind: 'key', key: String(args.key ?? 'enter') })
      return `Pressed ${args.key}`
    }
    default: {
      const [serverId, toolName] = name.includes('::') ? name.split('::') : ['', name]
      const tool = mcpToolList().find(
        (t) => (serverId ? t.serverId === serverId : true) && t.name === toolName,
      )
      if (!tool) throw new Error(`Unknown tool: ${name}`)
      const result = await bridge.mcp.callTool(tool.serverId, tool.name, args)
      const text = (result.content ?? [])
        .map((c) => c.text ?? (c.data ? `[${c.type} ${c.data.length} bytes]` : `[${c.type}]`))
        .join('\n')
      return text.slice(0, 50_000) || JSON.stringify(result)
    }
  }
}

function step(runId: string, patch: Partial<AgentStep> & { type: AgentStep['type']; title: string }): AgentStep {
  const created: AgentStep = {
    id: nanoid(),
    status: 'running',
    startedAt: Date.now(),
    ...patch,
  }
  useApp.getState().addStep(runId, created)
  return created
}

export async function executeAgent(runId: string) {
  const initial = useApp.getState().runs.find((r) => r.id === runId)
  if (!initial) return
  const settings = useApp.getState().settings
  const provider = initial.provider
  const model = initial.model
  const system = `${agentSystem(initial.agentType)}

You are executing an autonomous task inside Nexus AI. At every turn reply with exactly one JSON object and no markdown fence:
{"thought": "short reasoning", "action": {"tool": "tool_name", "args": {...}} , "final": null}
When the goal is complete, set "action" to null and put the completion summary in "final".

Available tools:
${toolsPrompt()}

Rules:
- Only use tools from the list above.
- Paths may be relative to the workspace: ${initial.workspace ?? 'no workspace open'}.
- Read before writing. Keep edits minimal and verify with a command when possible.
- Never invent tool output. If a tool fails, adapt.
- Keep thoughts under 40 words.`

  const transcript: { role: 'user' | 'assistant'; content: string }[] = [
    { role: 'user', content: `Goal: ${initial.goal}\nWorkspace: ${initial.workspace ?? 'none'}\nStart by planning the smallest set of steps.` },
  ]

  let run = initial
  const mutate = (fn: (r: AgentRun) => AgentRun) => {
    const latest = useApp.getState().runs.find((r) => r.id === runId)
    if (latest) {
      run = fn(latest)
      useApp.getState().setRun(run)
    }
  }

  try {
    for (let i = 0; i < settings.maxSteps; i++) {
      if (cancelled.has(runId)) return
      while (useApp.getState().runs.find((r) => r.id === runId)?.status === 'paused') {
        if (cancelled.has(runId)) return
        await sleep(400)
      }

      const result = await bridge.ai.complete({
        provider,
        model,
        system,
        messages: transcript.slice(-14),
        temperature: 0.3,
        maxTokens: 1200,
      })
      const cost = estimateCost(provider, model, result.tokensIn, result.tokensOut)
      mutate((r) => ({
        ...r,
        updatedAt: Date.now(),
        tokensIn: r.tokensIn + result.tokensIn,
        tokensOut: r.tokensOut + result.tokensOut,
        cost: r.cost + cost,
      }))
      useApp.getState().recordUsage({
        ts: Date.now(),
        provider,
        model,
        tokensIn: result.tokensIn,
        tokensOut: result.tokensOut,
        cost,
        kind: 'agent',
      })

      if (run.cost > settings.budgetCapUsd) {
        step(runId, {
          type: 'error',
          title: 'Budget cap reached',
          detail: `Stopped after $${run.cost.toFixed(3)} (limit $${settings.budgetCapUsd.toFixed(2)}).`,
          status: 'error',
        })
        mutate((r) => ({ ...r, status: 'error', error: 'Budget cap reached' }))
        return
      }

      const parsed = extractJson(result.text) as
        | { thought?: string; action?: { tool?: string; args?: Record<string, unknown> } | null; final?: string | null }
        | null

      if (!parsed) {
        transcript.push({ role: 'assistant', content: result.text })
        transcript.push({
          role: 'user',
          content: 'That was not valid JSON. Reply with exactly one JSON object as specified.',
        })
        step(runId, {
          type: 'error',
          title: 'Invalid model response',
          detail: result.text.slice(0, 240),
          status: 'error',
          endedAt: Date.now(),
        })
        continue
      }

      if (parsed.thought) {
        step(runId, {
          type: 'thought',
          title: parsed.thought,
          status: 'done',
          endedAt: Date.now(),
        })
      }

      if (!parsed.action?.tool) {
        const finalText = parsed.final ?? parsed.thought ?? 'Task complete.'
        step(runId, {
          type: 'message',
          title: 'Completed',
          detail: finalText,
          status: 'done',
          endedAt: Date.now(),
        })
        mutate((r) => ({ ...r, status: 'done', updatedAt: Date.now() }))
        void useApp.getState().notify('Nexus AI agent finished', run.goal)
        return
      }

      const toolName = parsed.action.tool
      const args = (parsed.action.args ?? {}) as Record<string, unknown>
      const builtin = BUILTIN_TOOLS.find((t) => t.name === toolName)
      const needsApproval =
        settings.approvalCheckpoints &&
        settings.autonomy !== 'auto' &&
        (builtin?.destructive || /write|delete|execute|run|click|type|key/i.test(toolName))

      const toolStep = step(runId, {
        type: 'tool',
        title: `${toolName}`,
        detail: JSON.stringify(args).slice(0, 400),
        status: needsApproval ? 'waiting-approval' : 'running',
        tool: toolName,
        serverId: toolName.includes('::') ? toolName.split('::')[0] : undefined,
        args,
      })

      if (needsApproval) {
        mutate((r) => ({ ...r, status: 'waiting-approval' }))
        const approved = await waitForApproval(runId, toolStep.id)
        if (cancelled.has(runId)) return
        mutate((r) => ({ ...r, status: 'running' }))
        if (!approved) {
          useApp.getState().patchStep(runId, toolStep.id, {
            status: 'skipped',
            result: 'Rejected by user',
            endedAt: Date.now(),
          })
          transcript.push({ role: 'assistant', content: JSON.stringify(parsed) })
          transcript.push({ role: 'user', content: `The user rejected ${toolName}. Choose a different, safer approach.` })
          continue
        }
      }

      try {
        const toolResult = await executeTool(toolName, args)
        useApp.getState().patchStep(runId, toolStep.id, {
          status: 'done',
          result: toolResult,
          endedAt: Date.now(),
        })
        transcript.push({ role: 'assistant', content: JSON.stringify(parsed) })
        transcript.push({
          role: 'user',
          content: `Result of ${toolName}:\n${String(toolResult).slice(0, 12_000)}`,
        })
      } catch (err) {
        const message = (err as Error).message
        useApp.getState().patchStep(runId, toolStep.id, {
          status: 'error',
          result: message,
          endedAt: Date.now(),
        })
        transcript.push({ role: 'assistant', content: JSON.stringify(parsed) })
        transcript.push({ role: 'user', content: `Tool ${toolName} failed: ${message}. Fix the arguments or choose another tool.` })
      }
    }
    mutate((r) => ({ ...r, status: 'error', error: 'Step limit reached' }))
    step(runId, {
      type: 'error',
      title: 'Step limit reached',
      detail: `Stopped after ${settings.maxSteps} steps. Increase the limit in Settings → Agent.`,
      status: 'error',
    })
    void useApp.getState().notify('Nexus AI agent stopped', 'Step limit reached')
  } catch (err) {
    const message = (err as Error).message
    mutate((r) => ({ ...r, status: 'error', error: message }))
    step(runId, { type: 'error', title: 'Agent failed', detail: message, status: 'error', endedAt: Date.now() })
    void useApp.getState().notify('Nexus AI agent failed', message)
  }
}

export function agentTools(): { builtins: BuiltinTool[]; mcp: McpTool[] } {
  return { builtins: BUILTIN_TOOLS, mcp: mcpToolList() }
}

export function isKnownProvider(p: string): boolean {
  return Boolean(providerMap[p as keyof typeof providerMap])
}

export type { ChatMessage }
