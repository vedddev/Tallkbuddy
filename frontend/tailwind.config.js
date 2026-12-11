/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: 'var(--color-bg)',
        sidebar: 'var(--color-sidebar)',
        surface: 'var(--color-surface)',
        raised: 'var(--color-surface-raised)',
        line: 'var(--color-border)',
        accent: 'var(--color-accent)',
        primary: 'var(--color-primary)',
        secondary: 'var(--color-secondary)',
        foreground: 'var(--color-text)',
        heading: 'var(--color-heading)',
        muted: 'var(--color-muted)',
        ink: 'var(--color-heading)',
        cream: 'var(--color-bg)',
        // Legacy utility names used by the text translator; values come from theme tokens.
        mint: 'rgb(var(--brand-deep-rgb) / <alpha-value>)',
        lime: 'rgb(var(--brand-highlight-rgb) / <alpha-value>)',
      },
      fontFamily: { sans: ['var(--font-ui)'], mono: ['var(--font-mono)'] },
      boxShadow: { soft: 'var(--shadow-popover)' },
    },
  },
  plugins: [],
}
