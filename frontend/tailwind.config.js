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
        mint: '#0f8c75',
        lime: '#c8f271',
      },
      fontFamily: { sans: ['inherit'] },
      fontSize: { xs: ['0.8125rem', '1.2rem'], sm: ['0.9375rem', '1.4rem'], base: ['1.0625rem', '1.55rem'] },
      borderRadius: { md: '0.75rem', lg: '1rem', xl: '1.25rem', '2xl': '1.5rem' },
      boxShadow: { soft: '0 18px 60px -28px rgba(15, 35, 31, .26)' },
    },
  },
  plugins: [],
}
