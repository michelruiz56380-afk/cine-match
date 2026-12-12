import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { defaultClient, handle } from './server/api.ts'
import { memoryStore } from './server/store.ts'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  for (const key of ['TMDB_ACCESS_TOKEN', 'ANTHROPIC_API_KEY', 'ANTHROPIC_MODEL', 'CINEMATCH_MONTHLY_BUDGET']) {
    if (env[key]) process.env[key] ??= env[key]
  }
  const store = memoryStore()
  return {
    plugins: [react(), tailwind(), {
      name: 'cinematch-catalog',
      configureServer(server) {
        server.middlewares.use('/api', async (req, res) => {
          if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) {
            res.writeHead(403).end()
            return
          }
          const chunks: Buffer[] = []
          let size = 0
          for await (const chunk of req) {
            size += chunk.length
            if (size <= 12000) chunks.push(chunk)
          }
          if (size > 12000) {
            res.writeHead(413).end()
            return
          }
          const request = new Request('http://' + (req.headers.host ?? 'localhost') + '/api' + req.url, {
            method: req.method,
            headers: { 'Content-Type': req.headers['content-type'] ?? '', Origin: req.headers.origin ?? '' },
            body: req.method === 'POST' ? Buffer.concat(chunks).toString('utf8') : undefined,
          })
          const response = await handle(request, { store, client: defaultClient() })
          res.writeHead(response.status, Object.fromEntries(response.headers))
          res.end(await response.text())
        })
      },
    }],
  }
})
