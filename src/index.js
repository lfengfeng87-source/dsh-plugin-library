'use strict'

/**
 * dsh-plugin-library — host half.
 *
 * Registers a host-plane HTTP API under /plugin-library/api (auth required)
 * backed by the real-time sync library in ./sync.js. The client half renders
 * the settings section and talks to this API.
 */

const { createLibrary } = require('./sync')

const name = 'plugin-library'
const inject = ['webServer', 'connection']

function sendJson(res, status, body) {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(payload)
}

async function readJsonBody(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return {}
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 1024 * 1024) throw new Error('request body too large')
    chunks.push(chunk)
  }
  if (chunks.length === 0) return {}
  const text = Buffer.concat(chunks).toString('utf8').trim()
  if (text === '') return {}
  try {
    const parsed = JSON.parse(text)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function apply(ctx, config = {}) {
  const library = createLibrary({ ...config, logger: ctx.logger })

  ctx.effect(() => {
    library.startAutoRefresh()
    return () => library.dispose()
  }, 'plugin-library: sync lifecycle')

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: '/plugin-library/api',
    auth: 'required',
    handler: async (req, res) => {
      try {
        const url = new URL(req.url || '/', 'http://dsh.local')
        const pathname = url.pathname.replace(/\/+$/, '')
        const query = url.searchParams

        if (req.method === 'GET' && pathname.endsWith('/plugin-library/api/health')) {
          sendJson(res, 200, { ok: true, name: 'dsh-plugin-library', version: '0.2.0' })
          return
        }

        if (req.method === 'GET' && pathname.endsWith('/plugin-library/api/status')) {
          await library.ensureFresh()
          sendJson(res, 200, await library.status())
          return
        }

        if (req.method === 'POST' && pathname.endsWith('/plugin-library/api/refresh')) {
          const body = await readJsonBody(req)
          const sources = Array.isArray(body.sources) ? body.sources.map(String) : undefined
          const state = await library.refresh({ force: true, sources })
          sendJson(res, 200, {
            ok: true,
            generatedAt: state.generatedAt,
            count: state.items.length,
            sources: state.sources,
          })
          return
        }

        if (req.method === 'GET' && pathname.endsWith('/plugin-library/api/categories')) {
          await library.ensureFresh()
          sendJson(res, 200, { categories: await library.categories() })
          return
        }

        if (req.method === 'GET' && pathname.endsWith('/plugin-library/api/plugins')) {
          const force = query.get('refresh') === '1' || query.get('refresh') === 'true'
          await library.ensureFresh({ force })
          const result = await library.query({
            q: query.get('q') || '',
            category: query.get('category') || '',
            source: query.get('source') || '',
            sort: query.get('sort') || '',
            page: query.get('page') || 1,
            pageSize: query.get('pageSize') || 20,
          })
          const status = await library.status()
          sendJson(res, 200, {
            ...result,
            sources: status.sources,
            stale: status.stale,
            refreshing: status.refreshing,
          })
          return
        }

        const detailMatch = pathname.match(/\/plugin-library\/api\/plugins\/(.+)$/)
        if (req.method === 'GET' && detailMatch) {
          await library.ensureFresh()
          const id = decodeURIComponent(detailMatch[1])
          const item = await library.get(id)
          if (!item) {
            sendJson(res, 404, { error: `plugin '${id}' not found` })
            return
          }
          sendJson(res, 200, { item })
          return
        }

        sendJson(res, 404, { error: 'not found' })
      } catch (error) {
        sendJson(res, 400, { error: String(error && error.message || error) })
      }
    },
  }), 'plugin-library: api route')
}

module.exports = { name, inject, apply }
