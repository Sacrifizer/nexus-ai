import { useEffect, useMemo, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import rehypeHighlight from 'rehype-highlight'
import {
  ArrowRightLeft,
  Check,
  Copy,
  Download,
  GitFork,
  Mic,
  Paperclip,
  Pencil,
  Plus,
  Send,
  Sparkles,
  Square,
  MicOff,
  Volume2,
  X,
} from 'lucide-react'
import 'katex/dist/katex.min.css'
import 'highlight.js/styles/github-dark.css'
import { useApp } from '@/state/store'
import { bridge } from '@/lib/bridge'
import { ROLE_PRESETS } from '@shared/presets'
import { PROVIDERS, providerMap } from '@shared/providers'
import type { ChatMessage, Conversation } from '@shared/types'
import { cn, formatCost, formatTokens, relativeTime } from '@/lib/utils'
import { Badge, Button, IconButton, Input, Modal, Select, Tooltip } from './ui'

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false)
  const activeTab = useApp((s) => s.tabs.find((t) => t.id === s.activeTabId))
  return (
    <div className="group my-2 overflow-hidden rounded-lg border border-border bg-app/70">
      <div className="flex items-center justify-between border-b border-border/70 px-2.5 py-1">
        <span className="text-[10px] uppercase tracking-wide text-muted">{language}</span>
        <div className="flex items-center gap-1">
          <button
            onClick={() => {
              void navigator.clipboard.writeText(code)
              setCopied(true)
              setTimeout(() => setCopied(false), 1200)
            }}
            className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-muted hover:bg-hover hover:text-fg"
          >
            {copied ? <Check size={10} /> : <Copy size={10} />} {copied ? 'Copied' : 'Copy'}
          </button>
          <Tooltip content={activeTab ? `Apply to ${activeTab.name} with diff review` : 'Open a file first'}>
            <button
              disabled={!activeTab}
              onClick={() => {
                window.dispatchEvent(
                  new CustomEvent('nexus:apply-code', { detail: { code, language } }),
                )
              }}
              className="rounded px-1.5 py-0.5 text-[10px] text-muted hover:bg-hover hover:text-fg disabled:opacity-40"
            >
              Apply
            </button>
          </Tooltip>
        </div>
      </div>
      <pre className="max-h-[380px] overflow-auto p-3 text-[11.5px] leading-[1.65]">
        <code className={`language-${language} hljs`}>{code}</code>
      </pre>
    </div>
  )
}

function MessageView({ message, conversation }: { message: ChatMessage; conversation: Conversation }) {
  const regenerate = useApp((s) => s.regenerate)
  const fork = useApp((s) => s.forkConversation)
  const editMessage = useApp((s) => s.editMessage)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(message.content)
  const isUser = message.role === 'user'

  return (
    <div className={cn('group mb-4 flex gap-2', isUser && 'flex-row-reverse')}>
      <div
        className={cn(
          'mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md text-[10px] font-bold',
          isUser ? 'bg-elevated text-fg' : 'bg-gradient-to-br from-accent to-[#4dd4ff] text-accent-fg',
        )}
      >
        {isUser ? 'You' : 'N'}
      </div>
      <div className={cn('min-w-0 max-w-[calc(100%-2rem)] flex-1', isUser && 'flex flex-col items-end')}>
        <div className={cn('mb-1 flex items-center gap-2 text-[10px] text-muted', isUser && 'justify-end')}>
          <span>{isUser ? 'You' : providerMap[message.provider ?? conversation.provider ?? 'anthropic']?.name ?? 'Nexus AI'}</span>
          <span>{relativeTime(message.createdAt)}</span>
          {message.model ? <span className="truncate">{message.model}</span> : null}
        </div>

        {message.attachments?.length ? (
          <div className={cn('mb-1.5 flex flex-wrap gap-1.5', isUser && 'justify-end')}>
            {message.attachments.map((att) =>
              att.kind === 'image' ? (
                <img key={att.id} src={att.data} alt={att.name} className="max-h-40 rounded-lg border border-border object-contain" />
              ) : (
                <span key={att.id} className="flex items-center gap-1 rounded border border-border bg-elevated px-2 py-1 text-[10px] text-muted">
                  <Paperclip size={10} /> {att.name}
                </span>
              ),
            )}
          </div>
        ) : null}

        {editing ? (
          <div className="w-full">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              className="h-28 w-full resize-none rounded-lg border border-accent/40 bg-app/80 p-2 text-[12px] outline-none"
            />
            <div className="mt-1 flex justify-end gap-1">
              <Button size="xs" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
              <Button
                size="xs"
                variant="primary"
                onClick={() => {
                  editMessage(message.id, draft)
                  setEditing(false)
                }}
              >
                Save
              </Button>
            </div>
          </div>
        ) : (
          <div
            className={cn(
              'selectable rounded-xl px-3 py-2 text-[12.5px] leading-[1.65]',
              isUser ? 'bg-accent/15 text-fg' : 'bg-panel/70 border border-border/70',
            )}
          >
            {message.error ? (
              <div className="mb-1 rounded-md border border-danger/30 bg-danger/10 px-2 py-1 text-[11px] text-danger">
                {message.error}
              </div>
            ) : null}
            {isUser ? (
              <div className="whitespace-pre-wrap">{message.content}</div>
            ) : (
              <div className="nx-markdown selectable">
                <ReactMarkdown
                  remarkPlugins={[remarkGfm, remarkMath]}
                  rehypePlugins={[rehypeKatex, rehypeHighlight]}
                  components={{
                    code({ className, children, ...props }) {
                      const match = /language-(\w+)/.exec(className ?? '')
                      const text = String(children).replace(/\n$/, '')
                      if (!match) {
                        return (
                          <code className={className} {...props}>
                            {children}
                          </code>
                        )
                      }
                      return <CodeBlock language={match[1]} code={text} />
                    },
                  }}
                >
                  {message.content || (message.streaming ? '' : '(empty response)')}
                </ReactMarkdown>
                {message.streaming ? <span className="nx-caret" /> : null}
              </div>
            )}
          </div>
        )}

        <div className={cn('mt-1 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100', isUser && 'justify-end')}>
          <button
            onClick={() => void navigator.clipboard.writeText(message.content)}
            className="rounded p-1 text-muted hover:bg-hover hover:text-fg"
            title="Copy"
          >
            <Copy size={11} />
          </button>
          {isUser ? (
            <button onClick={() => setEditing(true)} className="rounded p-1 text-muted hover:bg-hover hover:text-fg" title="Edit">
              <Pencil size={11} />
            </button>
          ) : (
            <>
              <button onClick={() => regenerate(message.id)} className="rounded p-1 text-muted hover:bg-hover hover:text-fg" title="Regenerate">
                <Sparkles size={11} />
              </button>
              <button
                onClick={() => {
                  if (useApp.getState().settings.tts && 'speechSynthesis' in window) {
                    const utter = new SpeechSynthesisUtterance(message.content.slice(0, 600))
                    speechSynthesis.speak(utter)
                  } else {
                    useApp.getState().setSettings({ tts: true })
                    useApp.getState().toast('Text-to-speech enabled', 'Assistant replies will be spoken aloud.', 'info')
                  }
                }}
                className="rounded p-1 text-muted hover:bg-hover hover:text-fg"
                title="Read aloud"
              >
                <Volume2 size={11} />
              </button>
            </>
          )}
          <button onClick={() => fork(message.id)} className="rounded p-1 text-muted hover:bg-hover hover:text-fg" title="Fork conversation here">
            <GitFork size={11} />
          </button>
          {!isUser ? (
            <span className="ml-1 text-[9px] text-muted">
              {formatTokens((message.tokensIn ?? 0) + (message.tokensOut ?? 0))} tok · {formatCost(message.cost)}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  )
}

function Composer() {
  const settings = useApp((s) => s.settings)
  const attachments = useApp((s) => s.attachments)
  const streams = useApp((s) => s.streams)
  const conversations = useApp((s) => s.conversations)
  const activeId = useApp((s) => s.activeId)
  const [text, setText] = useState('')
  const [listening, setListening] = useState(false)
  const [compare, setCompare] = useState(false)
  const ref = useRef<HTMLTextAreaElement>(null)
  const recognition = useRef<{ stop: () => void } | null>(null)
  const conversation = conversations.find((c) => c.id === activeId)
  const streaming = Object.values(streams).some((s) => s.conversationId === activeId)

  const submit = async () => {
    const value = text.trim()
    if (!value || streaming) return
    setText('')
    if (compare) {
      await useApp.getState().comparePrompt(value)
      setCompare(false)
      return
    }
    await useApp.getState().sendMessage(value, attachments.length ? attachments : undefined)
  }

  const toggleVoice = () => {
    const SR = (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike; SpeechRecognition?: new () => SpeechRecognitionLike })
    const Ctor = SR.SpeechRecognition ?? SR.webkitSpeechRecognition
    if (!Ctor) {
      useApp.getState().toast('Voice input unavailable', 'This build of the webview has no speech recognition.', 'error')
      return
    }
    if (listening) {
      recognition.current?.stop()
      setListening(false)
      return
    }
    const rec = new Ctor()
    rec.lang = settings.language === 'en' ? 'en-US' : settings.language
    rec.continuous = false
    rec.interimResults = true
    rec.onresult = (event) => {
      const transcript = Array.from(event.results).map((r) => r[0].transcript).join('')
      setText(transcript)
    }
    rec.onend = () => setListening(false)
    rec.start()
    recognition.current = rec
    setListening(true)
  }

  useEffect(() => {
    if (ref.current) {
      ref.current.style.height = 'auto'
      ref.current.style.height = `${Math.min(180, ref.current.scrollHeight)}px`
    }
  }, [text])

  return (
    <div className="border-t border-border bg-panel/60 p-2">
      {attachments.length ? (
        <div className="mb-1.5 flex flex-wrap gap-1">
          {attachments.map((att) => (
            <span key={att.id} className="flex items-center gap-1 rounded border border-border bg-elevated px-1.5 py-0.5 text-[10px]">
              <Paperclip size={9} /> {att.name}
              <button onClick={() => useApp.getState().removeAttachment(att.id)} className="text-muted hover:text-danger">
                <X size={9} />
              </button>
            </span>
          ))}
        </div>
      ) : null}

      <div className="rounded-lg border border-border bg-app/70 focus-within:border-accent/50">
        <textarea
          ref={ref}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              void submit()
            }
          }}
          rows={1}
          placeholder={conversation ? 'Ask Nexus AI anything…' : 'Start a conversation'}
          className="max-h-[180px] w-full resize-none bg-transparent px-3 pt-2.5 text-[12.5px] leading-5 outline-none placeholder:text-muted/70"
        />
        <div className="flex items-center gap-1 px-1.5 pb-1.5">
          <Tooltip content="Attach files or images">
            <button onClick={() => useApp.getState().addAttachments()} className="rounded p-1 text-muted hover:bg-hover hover:text-fg">
              <Plus size={13} />
            </button>
          </Tooltip>
          <Tooltip content={listening ? 'Stop dictation' : 'Voice input'}>
            <button
              onClick={toggleVoice}
              className={cn('rounded p-1 hover:bg-hover', listening ? 'text-danger' : 'text-muted hover:text-fg')}
            >
              {listening ? <MicOff size={13} /> : <Mic size={13} />}
            </button>
          </Tooltip>
          <button
            onClick={() => setCompare((v) => !v)}
            className={cn('flex items-center gap-1 rounded px-1.5 py-1 text-[10px]', compare ? 'bg-accent/20 text-accent' : 'text-muted hover:bg-hover hover:text-fg')}
            title="Compare providers side by side"
          >
            <ArrowRightLeft size={11} /> Compare
          </button>
          <div className="flex-1" />
          <span className="mr-1 text-[9px] text-muted">
            {providerMap[settings.defaultProvider].name} · {settings.defaultModel}
          </span>
          {streaming ? (
            <Button size="sm" variant="danger" onClick={() => useApp.getState().stopStreams()}>
              <Square size={11} /> Stop
            </Button>
          ) : (
            <Button size="sm" variant="primary" onClick={() => void submit()} disabled={!text.trim()}>
              <Send size={12} /> Send
            </Button>
          )}
        </div>
      </div>
      <div className="mt-1 px-1 text-[9px] text-muted">
        Enter to send · Shift+Enter for a new line · provider errors fall back through your chain
      </div>
    </div>
  )
}

interface SpeechRecognitionLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void
  onend: () => void
  start: () => void
  stop: () => void
}

export function ChatPanel() {
  const conversations = useApp((s) => s.conversations)
  const activeId = useApp((s) => s.activeId)
  const settings = useApp((s) => s.settings)
  const setConversationModel = useApp((s) => s.setConversationModel)
  const setConversationPreset = useApp((s) => s.setConversationPreset)
  const renameConversation = useApp((s) => s.renameConversation)
  const scrollRef = useRef<HTMLDivElement>(null)
  const [renaming, setRenaming] = useState(false)
  const [title, setTitle] = useState('')
  const conversation = conversations.find((c) => c.id === activeId)

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [conversation?.messages.length, conversation?.messages.at(-1)?.content])

  const provider = conversation?.provider ?? settings.defaultProvider
  const model = conversation?.model ?? settings.defaultModel

  if (!conversation) {
    return (
      <aside className="flex h-full flex-col border-l border-border bg-panel/40">
        <div className="grid flex-1 place-items-center p-6 text-center text-xs text-muted">
          Start a conversation to see streaming replies here.
        </div>
      </aside>
    )
  }

  return (
    <aside className="flex h-full min-w-0 flex-col border-l border-border bg-panel/40">
      <div className="shrink-0 border-b border-border px-2.5 py-2">
        <div className="flex items-center gap-1.5">
          {renaming ? (
            <Input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={() => {
                renameConversation(conversation.id, title.trim() || conversation.title)
                setRenaming(false)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  renameConversation(conversation.id, title.trim() || conversation.title)
                  setRenaming(false)
                }
              }}
              className="h-6 text-[12px]"
            />
          ) : (
            <button
              onDoubleClick={() => {
                setTitle(conversation.title)
                setRenaming(true)
              }}
              className="min-w-0 flex-1 truncate text-left text-[12px] font-medium"
              title="Double-click to rename"
            >
              {conversation.title}
            </button>
          )}
          <IconButton label="Export markdown" onClick={() => useApp.getState().exportConversation(conversation.id)}>
            <Download size={12} />
          </IconButton>
          <IconButton label="New chat" onClick={() => useApp.getState().newConversation()}>
            <Plus size={13} />
          </IconButton>
        </div>
        <div className="mt-1.5 flex items-center gap-1">
          <select
            value={provider}
            onChange={(e) => {
              const next = e.target.value as typeof provider
              setConversationModel(next, providerMap[next].models[0]?.id ?? '')
            }}
            className="h-6 min-w-0 flex-1 rounded border border-border bg-app/60 px-1 text-[10px] text-muted outline-none"
          >
            {PROVIDERS.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          <select
            value={model}
            onChange={(e) => setConversationModel(provider, e.target.value)}
            className="h-6 min-w-0 flex-[1.4] rounded border border-border bg-app/60 px-1 text-[10px] text-muted outline-none"
          >
            {providerMap[provider].models.map((m) => (
              <option key={m.id} value={m.id}>{m.label}</option>
            ))}
          </select>
          <select
            value={conversation.preset ?? 'general'}
            onChange={(e) => setConversationPreset(e.target.value)}
            className="h-6 w-[86px] shrink-0 rounded border border-border bg-app/60 px-1 text-[10px] text-muted outline-none"
            title="System prompt preset"
          >
            {ROLE_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>
      </div>

      <div ref={scrollRef} className="nx-scroll flex-1 px-3 py-3">
        {conversation.messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 px-2 text-center">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-accent to-[#4dd4ff] text-sm font-black text-accent-fg">
              N
            </div>
            <div className="text-[13px] font-medium">How can I help?</div>
            <p className="max-w-[260px] text-[11px] leading-5 text-muted">
              Ask about your codebase, generate a feature, or hand the task to an agent.
            </p>
            <div className="mt-1 flex flex-wrap justify-center gap-1.5">
              {[
                'Explain this codebase',
                'Generate tests for the active file',
                'Connect Roblox Studio and list scripts',
                'Refactor this file for readability',
              ].map((prompt) => (
                <button
                  key={prompt}
                  onClick={() => void useApp.getState().sendMessage(prompt)}
                  className="rounded-full border border-border px-2 py-1 text-[10px] text-muted hover:border-accent/40 hover:text-fg"
                >
                  {prompt}
                </button>
              ))}
            </div>
            {!useApp.getState().vault[provider]?.has && providerMap[provider].requiresKey ? (
              <button
                onClick={() => useApp.getState().setSettingsOpen(true, 'ai')}
                className="mt-2 rounded-md border border-warn/40 bg-warn/10 px-2.5 py-1.5 text-[10px] text-warn"
              >
                Add a {providerMap[provider].name} API key to start
              </button>
            ) : null}
          </div>
        ) : (
          conversation.messages.map((message) => (
            <MessageView key={message.id} message={message} conversation={conversation} />
          ))
        )}
      </div>

      <Composer />
      <CompareDialog />
    </aside>
  )
}

function CompareDialog() {
  const open = useApp((s) => s.compareOpen)
  const results = useApp((s) => s.compareResults)
  const loading = useApp((s) => s.compareLoading)
  return (
    <Modal
      open={open}
      onOpenChange={(v) => useApp.getState().setCompareOpen(v)}
      title="Compare providers"
      description="The same prompt sent to each provider in your comparison set."
      width="max-w-6xl"
    >
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {results.map((result) => (
          <div key={result.provider} className="flex max-h-[58vh] flex-col overflow-hidden rounded-lg border border-border">
            <div className="flex items-center justify-between border-b border-border bg-elevated/60 px-2 py-1.5">
              <span className="text-[11px] font-medium">{providerMap[result.provider].name}</span>
              <span className="text-[9px] text-muted">{result.model}</span>
            </div>
            <div className="nx-scroll flex-1 p-2 text-[11px] leading-5">
              {result.loading ? (
                <div className="animate-pulse text-muted">Thinking…</div>
              ) : result.error ? (
                <div className="text-danger">{result.error}</div>
              ) : (
                <div className="nx-markdown selectable">
                  <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]}>
                    {result.text}
                  </ReactMarkdown>
                </div>
              )}
            </div>
            <div className="border-t border-border px-2 py-1 text-[9px] text-muted">
              {formatTokens(result.tokensIn + result.tokensOut)} tok · {formatCost(result.cost)}
            </div>
          </div>
        ))}
      </div>
      {loading ? <div className="mt-2 text-[10px] text-muted">Waiting for providers to finish…</div> : null}
    </Modal>
  )
}
