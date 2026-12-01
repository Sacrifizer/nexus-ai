/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        app: 'var(--nx-bg)',
        panel: 'var(--nx-panel)',
        elevated: 'var(--nx-elevated)',
        hover: 'var(--nx-hover)',
        border: 'var(--nx-border)',
        fg: 'var(--nx-fg)',
        muted: 'var(--nx-muted)',
        accent: 'var(--nx-accent)',
        'accent-fg': 'var(--nx-accent-fg)',
        danger: 'var(--nx-danger)',
        success: 'var(--nx-success)',
        warn: 'var(--nx-warn)',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      backdropBlur: {
        xs: '2px',
      },
      keyframes: {
        'fade-up': {
          from: { opacity: '0', transform: 'translateY(6px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-1000px 0' },
          '100%': { backgroundPosition: '1000px 0' },
        },
        pulseRing: {
          '0%': { boxShadow: '0 0 0 0 rgba(99,102,241,0.45)' },
          '70%': { boxShadow: '0 0 0 8px rgba(99,102,241,0)' },
          '100%': { boxShadow: '0 0 0 0 rgba(99,102,241,0)' },
        },
      },
      animation: {
        'fade-up': 'fade-up 180ms ease-out',
        shimmer: 'shimmer 1.6s linear infinite',
        'pulse-ring': 'pulseRing 2s infinite',
      },
    },
  },
  plugins: [],
}
