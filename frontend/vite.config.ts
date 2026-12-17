import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { validateVercelSplitHosting } from './src/lib/deploymentConfig'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  if (process.env.VERCEL) validateVercelSplitHosting(env.VITE_WS_ORIGIN, env.VITE_API_BASE_URL)
  const target = env.VITE_BACKEND_URL || 'http://127.0.0.1:8000'
  return {
    plugins: [react()],
    server: {
      // Never silently move to an origin the backend has not explicitly trusted.
      port: 5173,
      strictPort: true,
      proxy: {
        // changeOrigin rewrites Host for FastAPI; the browser's Origin remains available for validation.
        '/api': { target, changeOrigin: true },
        '/ws': { target, changeOrigin: true, ws: true },
      },
    },
    test: { environment: 'jsdom', setupFiles: './src/test/setup.ts', globals: true },
  }
})
