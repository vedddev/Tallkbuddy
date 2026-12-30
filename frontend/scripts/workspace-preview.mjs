// Serves the app on http://127.0.0.1:5174 with made-up data, so signed-in pages can be viewed without a backend.
import { createServer } from 'vite'
import { mockApi } from './workspace-mock.mjs'

// Open /api/preview/sleep to see how the app looks while the server wakes up for 20 seconds.
let awakeAt = 0

const server = await createServer({
  cacheDir: 'node_modules/.vite-preview',
  server: { host: '127.0.0.1', port: 5174, strictPort: true },
  plugins: [{
    name: 'workspace-preview',
    configureServer({ middlewares }) {
      middlewares.use((request, response, next) => {
        if (!request.url.startsWith('/api/')) return next()
        if (request.url === '/api/preview/sleep') {
          awakeAt = Date.now() + 20_000
          return response.writeHead(302, { Location: '/dashboard' }).end()
        }
        let postData = ''
        request.on('data', chunk => { postData += chunk }).on('end', () => {
          const { status, body } = mockApi({ url: request.url, method: request.method, postData })
          setTimeout(() => response.writeHead(status, { 'Content-Type': 'application/json', 'Set-Cookie': 'talkbuddy_csrf=preview; Path=/' }).end(JSON.stringify(body)), Math.max(0, awakeAt - Date.now()))
        })
      })
    },
  }],
})
await server.listen()
server.printUrls()
