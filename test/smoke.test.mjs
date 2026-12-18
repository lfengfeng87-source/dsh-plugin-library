import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const sync = require('../src/sync.js')
const { createLibrary } = sync

test('parseRepo handles urls, git+ and plain owner/repo', () => {
  assert.equal(sync.parseRepo('https://github.com/Owner/Repo.git'), 'Owner/Repo')
  assert.equal(sync.parseRepo('git+https://github.com/Owner/Repo.git'), 'Owner/Repo')
  assert.equal(sync.parseRepo('Owner/Repo'), 'Owner/Repo')
  assert.equal(sync.parseRepo('not a repo'), undefined)
})

test('normalizeAwesome maps i18n description, category, engines and npm install', () => {
  const item = sync.normalizeAwesome({
    name: 'dsh-plan-note',
    title: '0-0-user/dsh-plan-note',
    description: { en: 'Inline annotations', zh: '选区批注' },
    homepage: 'https://awesome-dsh-plugin.com/p/0-0-user/dsh-plan-note/',
    repository: { url: 'https://github.com/0-0-user/dsh-plan-note' },
    metadata: { category: 'workflow', keywords: ['plan'] },
    versions: [
      { version: '0.1.1', publishTimestamp: 1794238000, source: { type: 'npm' }, engines: { dsh: '>=0.2.0' } },
      { version: '0.1.2', publishTimestamp: 1794238659, source: { type: 'npm' }, engines: { dsh: '>=0.2.0' } },
    ],
  })
  assert.equal(item.id, '0-0-user/dsh-plan-note')
  assert.equal(item.repo, '0-0-user/dsh-plan-note')
  assert.equal(item.npm, 'dsh-plan-note')
  assert.equal(item.category, 'workflow')
  assert.equal(item.description.zh, '选区批注')
  assert.equal(item.version, '0.1.2')
  assert.deepEqual(item.engines, { dsh: '>=0.2.0' })
  assert.deepEqual(item.sources, ['awesome'])
})

test('normalizeNpm and normalizeGithub produce mergeable entries', () => {
  const npmItem = sync.normalizeNpm({
    downloads: { weekly: 433462 },
    package: {
      name: 'dsh-mobile-plugin',
      version: '0.5.200',
      description: 'Mobile API for DSH',
      keywords: ['dsh-plugin', 'mobile'],
      publisher: { username: 'wnluo' },
      license: 'MIT',
      date: '2026-12-18T02:55:28.921Z',
      links: { repository: 'git+https://github.com/WNLUO/dsh-mobile-plugin.git', npm: 'https://www.npmjs.com/package/dsh-mobile-plugin' },
    },
  })
  const ghItem = sync.normalizeGithub({
    full_name: 'WNLUO/dsh-mobile-plugin',
    name: 'dsh-mobile-plugin',
    description: 'The DeepSeek Harness app on your phone',
    owner: { login: 'WNLUO' },
    html_url: 'https://github.com/WNLUO/dsh-mobile-plugin',
    stargazers_count: 1234,
    forks_count: 56,
    pushed_at: '2026-12-17T00:00:00Z',
    license: { spdx_id: 'MIT' },
    topics: ['dsh-plugin', 'mobile'],
  })
  assert.equal(npmItem.id, ghItem.id)
  const merged = sync.mergeItems([[npmItem], [ghItem]])
  assert.equal(merged.length, 1)
  assert.deepEqual(merged[0].sources.sort(), ['github', 'npm'])
  assert.equal(merged[0].stars, 1234)
  assert.equal(merged[0].downloads, 433462)
  assert.equal(merged[0].install.npm, 'dsh plugin --profile web add dsh-mobile-plugin')
  assert.equal(merged[0].install.github, 'dsh plugin --profile web add github:WNLUO/dsh-mobile-plugin')
  assert.equal(merged[0].category, 'remote')
})

test('query filters, sorts and paginates cached state', async () => {
  const library = createLibrary({ home: process.cwd() + '/.cache-test' })
  library._setStateForTest({
    generatedAt: new Date().toISOString(),
    sources: { awesome: { ok: true, count: 3 } },
    items: [
      { id: 'a/one', name: 'alpha-memory', repo: 'a/one', author: 'a', description: { en: 'memory tool', zh: '记忆' }, category: 'memory', keywords: [], stars: 10, downloads: 100, sources: ['awesome'], updatedAt: '2026-12-01T00:00:00Z', install: { command: 'c1' } },
      { id: 'b/two', name: 'beta-ui', repo: 'b/two', author: 'b', description: { en: 'sidebar ui', zh: '侧栏' }, category: 'ui', keywords: [], stars: 50, downloads: 10, sources: ['awesome', 'npm'], updatedAt: '2026-12-10T00:00:00Z', install: { command: 'c2' } },
      { id: 'c/three', name: 'gamma-memory', repo: 'c/three', author: 'c', description: { en: 'memory graph', zh: '' }, category: 'memory', keywords: ['graph'], stars: 5, downloads: 500, sources: ['github'], updatedAt: '2026-12-05T00:00:00Z', install: { command: 'c3' } },
    ],
  })
  const all = await library.query({ q: 'memory', sort: 'stars', page: 1, pageSize: 1 })
  assert.equal(all.total, 2)
  assert.equal(all.pages, 2)
  assert.equal(all.items[0].name, 'alpha-memory')
  const page2 = await library.query({ q: 'memory', sort: 'stars', page: 2, pageSize: 1 })
  assert.equal(page2.items[0].name, 'gamma-memory')
  const byDownloads = await library.query({ sort: 'downloads' })
  assert.equal(byDownloads.items[0].name, 'gamma-memory')
  const bySource = await library.query({ source: 'npm' })
  assert.equal(bySource.total, 1)
  const byCategory = await library.query({ category: 'ui' })
  assert.equal(byCategory.items[0].name, 'beta-ui')
  const got = await library.get('b/two')
  assert.equal(got.name, 'beta-ui')
  const cats = await library.categories()
  assert.equal(cats.find((c) => c.key === 'memory').count, 2)
  library.dispose()
})
