import * as monaco from 'monaco-editor'
import { loader } from '@monaco-editor/react'
import editorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker'
import tsWorker from 'monaco-editor/esm/vs/language/typescript/ts.worker?worker'
import jsonWorker from 'monaco-editor/esm/vs/language/json/json.worker?worker'
import cssWorker from 'monaco-editor/esm/vs/language/css/css.worker?worker'
import htmlWorker from 'monaco-editor/esm/vs/language/html/html.worker?worker'

// Bundle Monaco locally so the desktop app works fully offline (no CDN).
self.MonacoEnvironment = {
  getWorker(_moduleId: string, label: string) {
    if (label === 'typescript' || label === 'javascript') return new tsWorker()
    if (label === 'json') return new jsonWorker()
    if (label === 'css' || label === 'scss' || label === 'less') return new cssWorker()
    if (label === 'html' || label === 'handlebars' || label === 'razor') return new htmlWorker()
    return new editorWorker()
  },
}

loader.config({ monaco })

function colors() {
  const styles = getComputedStyle(document.documentElement)
  return {
    bg: styles.getPropertyValue('--nx-bg').trim() || '#0b0e14',
    panel: styles.getPropertyValue('--nx-panel').trim() || '#11151f',
    elevated: styles.getPropertyValue('--nx-elevated').trim() || '#171c29',
    fg: styles.getPropertyValue('--nx-fg').trim() || '#e6edf7',
    muted: styles.getPropertyValue('--nx-muted').trim() || '#8b97ab',
    accent: styles.getPropertyValue('--nx-accent').trim() || '#7c6cff',
    border: styles.getPropertyValue('--nx-border').trim() || '#232b3d',
  }
}

export function defineMonacoThemes() {
  const c = colors()
  monaco.editor.defineTheme('nexus', {
    base: document.documentElement.classList.contains('dark') ? 'vs-dark' : 'vs',
    inherit: true,
    rules: [
      { token: 'comment', foreground: c.muted.replace('#', ''), fontStyle: 'italic' },
      { token: 'keyword', foreground: 'c792ea' },
      { token: 'string', foreground: 'a5e075' },
      { token: 'number', foreground: 'f78c6c' },
      { token: 'type', foreground: 'ffcb6b' },
      { token: 'function', foreground: '82aaff' },
    ],
    colors: {
      'editor.background': c.bg,
      'editor.foreground': c.fg,
      'editor.lineHighlightBackground': c.panel,
      'editor.selectionBackground': '#7c6cff44',
      'editorCursor.foreground': c.accent,
      'editorLineNumber.foreground': c.muted,
      'editorLineNumber.activeForeground': c.fg,
      'editorIndentGuide.background1': c.border,
      'editorWidget.background': c.elevated,
      'editorSuggestWidget.background': c.elevated,
      'editorSuggestWidget.border': c.border,
      'editorHoverWidget.background': c.elevated,
      'minimap.background': c.bg,
      'scrollbarSlider.background': '#8b97ab22',
      'scrollbarSlider.hoverBackground': '#8b97ab44',
    },
  })
}

export { monaco }
