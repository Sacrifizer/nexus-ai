import type { ProviderInfo, ProviderId } from './types'

/**
 * Provider catalogue. Costs are USD per 1M tokens (approximate list prices)
 * used only by the local cost estimator.
 */
export const PROVIDERS: ProviderInfo[] = [
  {
    id: 'anthropic',
    name: 'Anthropic',
    protocol: 'anthropic',
    baseUrl: 'https://api.anthropic.com',
    requiresKey: true,
    docs: 'https://console.anthropic.com/settings/keys',
    keyHint: 'sk-ant-…',
    models: [
      { id: 'claude-sonnet-4-5', label: 'Claude Sonnet 4.5', context: 200000, input: 3, output: 15, caps: ['streaming', 'vision', 'tools', 'long-context', 'reasoning'] },
      { id: 'claude-opus-4-1', label: 'Claude Opus 4.1', context: 200000, input: 15, output: 75, caps: ['streaming', 'vision', 'tools', 'long-context', 'reasoning'] },
      { id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5', context: 200000, input: 1, output: 5, caps: ['streaming', 'vision', 'tools', 'long-context'] },
      { id: 'claude-3-5-sonnet-20241022', label: 'Claude 3.5 Sonnet', context: 200000, input: 3, output: 15, caps: ['streaming', 'vision', 'tools', 'long-context'] },
    ],
  },
  {
    id: 'openai',
    name: 'OpenAI',
    protocol: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    requiresKey: true,
    docs: 'https://platform.openai.com/api-keys',
    keyHint: 'sk-…',
    models: [
      { id: 'gpt-4o', label: 'GPT-4o', context: 128000, input: 2.5, output: 10, caps: ['streaming', 'vision', 'tools'] },
      { id: 'gpt-4o-mini', label: 'GPT-4o mini', context: 128000, input: 0.15, output: 0.6, caps: ['streaming', 'vision', 'tools'] },
      { id: 'gpt-4.1', label: 'GPT-4.1', context: 1000000, input: 2, output: 8, caps: ['streaming', 'vision', 'tools', 'long-context'] },
      { id: 'o1', label: 'o1', context: 200000, input: 15, output: 60, caps: ['streaming', 'reasoning', 'tools'] },
      { id: 'o3-mini', label: 'o3-mini', context: 200000, input: 1.1, output: 4.4, caps: ['streaming', 'reasoning', 'tools'] },
    ],
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    protocol: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    requiresKey: true,
    docs: 'https://aistudio.google.com/app/apikey',
    keyHint: 'AIza…',
    models: [
      { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash', context: 1000000, input: 0.1, output: 0.4, caps: ['streaming', 'vision', 'tools', 'long-context'] },
      { id: 'gemini-1.5-pro', label: 'Gemini 1.5 Pro', context: 2000000, input: 1.25, output: 5, caps: ['streaming', 'vision', 'tools', 'long-context'] },
      { id: 'gemini-1.5-flash', label: 'Gemini 1.5 Flash', context: 1000000, input: 0.075, output: 0.3, caps: ['streaming', 'vision', 'tools', 'long-context'] },
    ],
  },
  {
    id: 'groq',
    name: 'Groq',
    protocol: 'openai',
    baseUrl: 'https://api.groq.com/openai/v1',
    requiresKey: true,
    docs: 'https://console.groq.com/keys',
    keyHint: 'gsk_…',
    models: [
      { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B', context: 128000, input: 0.59, output: 0.79, caps: ['streaming', 'tools', 'long-context'] },
      { id: 'llama-3.1-8b-instant', label: 'Llama 3.1 8B', context: 128000, input: 0.05, output: 0.08, caps: ['streaming'] },
      { id: 'mixtral-8x7b-32768', label: 'Mixtral 8x7B', context: 32768, input: 0.24, output: 0.24, caps: ['streaming'] },
      { id: 'gemma2-9b-it', label: 'Gemma 2 9B', context: 8192, input: 0.2, output: 0.2, caps: ['streaming'] },
    ],
  },
  {
    id: 'ollama',
    name: 'Ollama (local)',
    protocol: 'ollama',
    baseUrl: 'http://127.0.0.1:11434',
    requiresKey: false,
    local: true,
    docs: 'https://ollama.com/download',
    keyHint: 'No API key — fully offline',
    models: [
      { id: 'llama3.2', label: 'Llama 3.2 3B', context: 131072, input: 0, output: 0, caps: ['streaming', 'tools', 'long-context'] },
      { id: 'qwen2.5-coder:7b', label: 'Qwen2.5 Coder 7B', context: 32768, input: 0, output: 0, caps: ['streaming', 'tools'] },
      { id: 'deepseek-r1:8b', label: 'DeepSeek R1 8B', context: 131072, input: 0, output: 0, caps: ['streaming', 'reasoning'] },
      { id: 'codellama:13b', label: 'CodeLlama 13B', context: 16384, input: 0, output: 0, caps: ['streaming'] },
    ],
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    protocol: 'openai',
    baseUrl: 'https://openrouter.ai/api/v1',
    requiresKey: true,
    docs: 'https://openrouter.ai/keys',
    keyHint: 'sk-or-…',
    models: [
      { id: 'anthropic/claude-sonnet-4.5', label: 'Claude Sonnet 4.5', context: 200000, input: 3, output: 15, caps: ['streaming', 'vision', 'tools', 'long-context', 'reasoning'] },
      { id: 'openai/gpt-4o', label: 'GPT-4o', context: 128000, input: 2.5, output: 10, caps: ['streaming', 'vision', 'tools'] },
      { id: 'meta-llama/llama-3.3-70b-instruct', label: 'Llama 3.3 70B', context: 131072, input: 0.12, output: 0.3, caps: ['streaming', 'long-context'] },
      { id: 'google/gemini-2.0-flash', label: 'Gemini 2.0 Flash', context: 1000000, input: 0.1, output: 0.4, caps: ['streaming', 'vision', 'long-context'] },
    ],
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    protocol: 'openai',
    baseUrl: 'https://api.deepseek.com/v1',
    requiresKey: true,
    docs: 'https://platform.deepseek.com/api_keys',
    keyHint: 'sk-…',
    models: [
      { id: 'deepseek-chat', label: 'DeepSeek V3', context: 128000, input: 0.27, output: 1.1, caps: ['streaming', 'tools', 'long-context'] },
      { id: 'deepseek-reasoner', label: 'DeepSeek R1', context: 128000, input: 0.55, output: 2.19, caps: ['streaming', 'reasoning', 'long-context'] },
    ],
  },
  {
    id: 'mistral',
    name: 'Mistral',
    protocol: 'openai',
    baseUrl: 'https://api.mistral.ai/v1',
    requiresKey: true,
    docs: 'https://console.mistral.ai/api-keys',
    keyHint: '…',
    models: [
      { id: 'mistral-large-latest', label: 'Mistral Large', context: 128000, input: 2, output: 6, caps: ['streaming', 'tools', 'long-context'] },
      { id: 'codestral-latest', label: 'Codestral', context: 256000, input: 0.3, output: 0.9, caps: ['streaming', 'tools', 'long-context'] },
      { id: 'mistral-small-latest', label: 'Mistral Small', context: 128000, input: 0.2, output: 0.6, caps: ['streaming', 'tools'] },
    ],
  },
  {
    id: 'lmstudio',
    name: 'LM Studio (local)',
    protocol: 'openai',
    baseUrl: 'http://127.0.0.1:1234/v1',
    requiresKey: false,
    local: true,
    docs: 'https://lmstudio.ai',
    keyHint: 'No API key — local server',
    models: [
      { id: 'local-model', label: 'Loaded local model', context: 32768, input: 0, output: 0, caps: ['streaming'] },
    ],
  },
  {
    id: 'cohere',
    name: 'Cohere',
    protocol: 'cohere',
    baseUrl: 'https://api.cohere.com',
    requiresKey: true,
    docs: 'https://dashboard.cohere.com/api-keys',
    keyHint: '…',
    models: [
      { id: 'command-r-plus', label: 'Command R+', context: 128000, input: 2.5, output: 10, caps: ['streaming', 'tools', 'long-context'] },
      { id: 'command-r', label: 'Command R', context: 128000, input: 0.15, output: 0.6, caps: ['streaming', 'tools', 'long-context'] },
      { id: 'command-r7b', label: 'Command R7B', context: 128000, input: 0.0375, output: 0.15, caps: ['streaming', 'tools'] },
    ],
  },
]

export const providerMap: Record<ProviderId, ProviderInfo> = PROVIDERS.reduce(
  (acc, p) => ({ ...acc, [p.id]: p }),
  {} as Record<ProviderId, ProviderInfo>,
)

export function getModel(provider: ProviderId, modelId: string) {
  return providerMap[provider]?.models.find((m) => m.id === modelId)
}

export function estimateCost(provider: ProviderId, modelId: string, tokensIn: number, tokensOut: number): number {
  const model = getModel(provider, modelId)
  if (!model) return 0
  return (tokensIn / 1_000_000) * model.input + (tokensOut / 1_000_000) * model.output
}

/** Rough token estimate (~4 chars/token) used when a provider returns no usage. */
export function roughTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4))
}
