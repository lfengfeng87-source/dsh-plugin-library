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

test('normalizeYuyu maps git/npm sources, pinned commit and 鱼鱼 collections', () => {
  const gitItem = sync.normalizeYuyu({
    name: '@yuyu/plugin-market',
    title: '鱼鱼插件市场',
    description: '鱼鱼市场：独立自有的 DSH 插件市场入口',
    homepage: 'https://fan-geo.com',
    repository: { url: 'https://fan-geo.com/plugins-git/yuyu-plugin-market.git' },
    metadata: { keywords: ['plugin-market'], category: 'self' },
    versions: [{
      version: '0.2.2',
      publishTimestamp: 1795269230,
      source: { type: 'git', url: 'https://fan-geo.com/plugins-git/yuyu-plugin-market.git', commit: 'cb9734aad1bd67a3ba3a39556600107a43b9a764' },
    }],
  })
  assert.equal(gitItem.id, 'git:fan-geo.com/plugins-git/yuyu-plugin-market')
  assert.equal(gitItem.repo, undefined)
  assert.equal(gitItem.npm, undefined)
  assert.equal(gitItem.git.commit, 'cb9734aad1bd67a3ba3a39556600107a43b9a764')
  assert.equal(gitItem.description.zh, '鱼鱼市场：独立自有的 DSH 插件市场入口')
  assert.equal(gitItem.collection.key, 'self')
  assert.equal(gitItem.category, 'market')
  const [fin] = sync.mergeItems([[gitItem]])
  assert.equal(fin.install.command, 'dsh plugin --profile web add "https://fan-geo.com/plugins-git/yuyu-plugin-market.git#cb9734aad1bd67a3ba3a39556600107a43b9a764"')

  const npmItem = sync.normalizeYuyu({
    name: 'dsh-context',
    title: '长上下文增强',
    description: '上下文增强',
    repository: { url: 'https://www.npmjs.com/package/dsh-context' },
    metadata: { keywords: ['context'], category: 'curated' },
    versions: [{ version: '0.87.0', source: { type: 'npm', registry: 'https://registry.npmmirror.com' }, engines: { dsh: '<0.3.0-0' } }],
  })
  assert.equal(npmItem.id, 'npm:dsh-context')
  assert.equal(npmItem.npm, 'dsh-context')
  assert.equal(npmItem.git, undefined)
  assert.deepEqual(npmItem.engines, { dsh: '<0.3.0-0' })
  assert.equal(npmItem.collection.key, 'curated')
  const [finNpm] = sync.mergeItems([[npmItem]])
  assert.equal(finNpm.install.command, 'dsh plugin --profile web add dsh-context')
})

test('mergeItems dedupes across sources by id, repo, npm name and git url', () => {
  const a = { id: 'x/dsh-context', name: 'dsh-context', repo: 'x/dsh-context', npm: 'dsh-context', description: { en: 'ctx', zh: '' }, category: 'memory', keywords: [], sources: ['awesome'] }
  const b = { id: 'npm:dsh-context', name: 'dsh-context', npm: 'dsh-context', description: { en: '', zh: '上下文' }, category: 'memory', keywords: [], sources: ['yuyu'], git: undefined }
  const c = { id: 'git:fan-geo.com/plugins-git/yuyu-bot', name: 'yuyu-bot', git: { url: 'https://fan-geo.com/plugins-git/yuyu-bot.git', commit: 'abc123' }, description: { en: '', zh: '鱼鱼 Bot' }, category: 'other', keywords: [], sources: ['yuyu'] }
  const d = { id: 'github:yuyu-bot', name: 'yuyu-bot', git: { url: 'https://fan-geo.com/plugins-git/yuyu-bot', commit: 'abc123' }, description: { en: '', zh: '' }, category: 'other', keywords: [], sources: ['awesome'] }
  const merged = sync.mergeItems([[a], [b], [c], [d]])
  assert.equal(merged.length, 2)
  const ctx = merged.find((i) => i.name === 'dsh-context')
  assert.deepEqual(ctx.sources.sort(), ['awesome', 'yuyu'])
  assert.equal(ctx.description.zh, '上下文')
  const bot = merged.find((i) => i.name === 'yuyu-bot')
  assert.deepEqual(bot.sources.sort(), ['awesome', 'yuyu'])
  assert.equal(bot.install.command, 'dsh plugin --profile web add "https://fan-geo.com/plugins-git/yuyu-bot.git#abc123"')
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
