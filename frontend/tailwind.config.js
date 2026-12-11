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
        foreground: 'var(--color-text)',
        muted: 'var(--color-muted)',
        ink: '#161f22',
        cream: '#f7f7f2',
        // Legacy utility names used by the text translator; values come from theme tokens.
        mint: 'rgb(var(--brand-deep-rgb) / <alpha-value>)',
        lime: 'rgb(var(--brand-highlight-rgb) / <alpha-value>)',
      },
      fontFamily: { sans: ['Inter', 'ui-sans-serif', 'system-ui'] },
      boxShadow: { soft: '0 18px 60px -28px rgba(15, 35, 31, .26)' },
    },
  },
  plugins: [],
}
