// Serves the app on http://127.0.0.1:5174 with made-up data, so signed-in pages can be viewed without a backend.
import { createServer } from 'vite'
import { mockApi } from './workspace-mock.mjs'

const server = await createServer({
  cacheDir: 'node_modules/.vite-preview',
  server: { host: '127.0.0.1', port: 5174, strictPort: true },
  plugins: [{
    name: 'workspace-preview',
    configureServer({ middlewares }) {
      middlewares.use((request, response, next) => {
        if (!request.url.startsWith('/api/')) return next()
        let postData = ''
        request.on('data', chunk => { postData += chunk }).on('end', () => {
          const { status, body } = mockApi({ url: request.url, method: request.method, postData })
          response.writeHead(status, { 'Content-Type': 'application/json', 'Set-Cookie': 'talkbuddy_csrf=preview; Path=/' }).end(JSON.stringify(body))
        })
      })
    },
  }],
})
await server.listen()
server.printUrls()
