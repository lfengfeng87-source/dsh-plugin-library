#!/usr/bin/env node
/**
 * Standalone CLI for the sync library (no DSH host required).
 *
 *   node scripts/sync-cli.mjs --refresh
 *   node scripts/sync-cli.mjs --q memory --limit 10
 *   node scripts/sync-cli.mjs --status --json
 */
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { createLibrary } = require('../src/sync.js')

const args = process.argv.slice(2)
const flag = (name) => args.includes(`--${name}`)
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback
}

const library = createLibrary({})

if (flag('refresh')) {
  const state = await library.refresh({ force: true })
  if (flag('json')) {
    console.log(JSON.stringify(state.sources, null, 2))
  } else {
    console.log(`refreshed at ${state.generatedAt}, ${state.items.length} plugins`)
    for (const [key, s] of Object.entries(state.sources)) {
      console.log(`  ${key}: ${s.ok ? `ok ${s.count}` : `FAILED ${s.error}`}`)
    }
  }
}

if (flag('status')) {
  const st = await library.status()
  console.log(JSON.stringify(st, null, 2))
  process.exit(0)
}

const q = opt('q', '')
if (q !== '' || flag('list')) {
  await library.ensureFresh()
  const result = await library.query({
    q,
    category: opt('category', ''),
    source: opt('source', ''),
    sort: opt('sort', ''),
    page: Number(opt('page', '1')),
    pageSize: Number(opt('limit', '15')),
  })
  if (flag('json')) {
    console.log(JSON.stringify(result, null, 2))
  } else {
    console.log(`total ${result.total} (page ${result.page}/${result.pages})`)
    for (const item of result.items) {
      const desc = (item.description.zh || item.description.en || '').slice(0, 70)
      console.log(`- ${item.name} [${item.category}] ★${item.stars} ↓${item.downloads} ${item.repo || item.npm || ''}`)
      if (desc) console.log(`    ${desc}`)
      if (item.install.command) console.log(`    $ ${item.install.command}`)
    }
  }
}
