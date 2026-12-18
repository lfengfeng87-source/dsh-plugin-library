'use strict'

/**
 * dsh-plugin-library — core sync/query library.
 *
 * Real-time sources (all optional, failures are isolated per source):
 *   - awesome: dshmarket.com/index.json (Awesome DSH Plugin curated index)
 *   - yuyu:    fan-geo.com 鱼鱼市场 index (format=1, git 源带固定 commit / npm 源)
 *   - npm:     registry.npmjs.org search keywords:dsh-plugin
 *   - github:  api.github.com search topic:dsh-plugin (optional GITHUB_TOKEN)
 *
 * Everything is merged into one normalized list and cached under
 * `$DSH_HOME/plugin-library/cache.json` with a TTL (default 10 minutes).
 */

const fs = require('node:fs/promises')
const path = require('node:path')
const os = require('node:os')

const CACHE_VERSION = 1
const DEFAULT_TTL_MS = 10 * 60 * 1000
const DEFAULT_AUTO_MS = 30 * 60 * 1000
const DEFAULT_TIMEOUT_MS = 30000
const UA = 'dsh-plugin-library/0.1.0 (+https://github.com/lfengfeng87-source)'

const AWESOME_URLS = [
  'https://dshmarket.com/index.json',
  'https://awesome-dsh-plugin.com/index.json',
]
/** 鱼鱼市场预置索引源（与 @yuyu/plugin-market 的 cordis.patch.yml 保持一致）。 */
const YUYU_INDEX_URLS = [
  'https://fan-geo.com/private-idx-c313ab939797161134412515e07558ebd4ae6fc0/index.json',
]
const YUYU_COLLECTION_LABELS = { self: '鱼鱼自研', curated: '鱼鱼精选' }
const NPM_SEARCH_URL = 'https://registry.npmjs.org/-/v1/search'
const GITHUB_SEARCH_URL = 'https://api.github.com/search/repositories'

const CATEGORY_LABELS = {
  market: '插件市场',
  memory: '记忆与上下文',
  session: '会话与消息',
  ui: '界面增强',
  tools: '工具与能力',
  model: '模型接入',
  vision: '视觉多模态',
  browser: '浏览器',
  remote: '远程与移动',
  workflow: '工作流',
  security: '安全',
  skill: '技能与知识',
  usage: '用量与计费',
  fun: '娱乐主题',
  dev: '开发辅助',
  other: '其他',
}

/** Ordered rules: first match wins. */
const CATEGORY_RULES = [
  ['market', /\b(market|marketplace|plugin[- ]?manager|directory|store|registry)\b|插件市场|市场|插件管理|插件目录/],
  ['memory', /\b(memory|context|recall|mem0|memos|rag|knowledge)\b|记忆|上下文|知识库/],
  ['usage', /\b(cost|token|usage|billing|balance|budget|meter)\b|费用|用量|计费|余额/],
  ['vision', /\b(vision|image|ocr|screenshot|multimodal|describe[- ]?image|modlens)\b|视觉|识图|图片|多模态/],
  ['model', /\b(model|provider|llm|openai|gateway|router|api[- ]?key)\b|模型|提供方|网关/],
  ['browser', /\b(browser|cdp|playwright|puppeteer|chrome|web[- ]?automation)\b|浏览器/],
  ['remote', /\b(remote|ssh|mobile|tunnel|relay|sftp|lan)\b|远程|手机|移动/],
  ['security', /\b(security|safety|sandbox|guard|audit|scanner|purge|firewall)\b|安全|审计/],
  ['skill', /\b(skill|skills|prompt|knowledge[- ]?base)\b|技能/],
  ['session', /\b(session|sessions|history|branch|compact|compress)\b|会话/],
  ['workflow', /\b(workflow|agent[- ]?team|agent[- ]?compare|task|plan|ppt|slide|diagram|archify|automation|cron)\b|工作流|任务/],
  ['fun', /\b(pet|meme|theme|skin|whale|pua|fun|game|widget|emoji)\b|桌宠|主题|皮肤|表情/],
  ['ui', /\b(ui|sidebar|layout|dashboard|console|panel|theme|terminal)\b|界面|侧栏|控制台/],
  ['tools', /\b(tool|mcp|exec|shell|file|search|fetch|api)\b|工具/],
  ['dev', /\b(dev|debug|git|code|review|lint|test|build)\b|开发/],
]

const TRACKING_QUERY_KEYS = new Set(['q', 'category', 'source', 'sort', 'page', 'pageSize', 'refresh'])

function envInt(name, fallback) {
  const raw = process.env[name]
  if (raw === undefined || raw === '') return fallback
  const n = Number(raw)
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback
}

function defaultHome() {
  return process.env.DSH_HOME && process.env.DSH_HOME !== ''
    ? process.env.DSH_HOME
    : path.join(os.homedir(), '.dsh')
}

function cleanText(value) {
  if (typeof value !== 'string') return ''
  return value.replace(/\s+/g, ' ').trim()
}

function parseRepo(input) {
  if (typeof input !== 'string' || input.trim() === '') return undefined
  let s = input.trim()
  s = s.replace(/^git\+/, '').replace(/\.git(#.*)?$/i, '').replace(/\/+$/, '')
  const m = s.match(/github\.com[/:]([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/i)
  if (m) return `${m[1]}/${m[2]}`
  const plain = s.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/)
  if (plain) return `${plain[1]}/${plain[2]}`
  return undefined
}

/** Normalize a git URL to `host/path` (lowercase, no protocol, no .git suffix). */
function normalizeGitUrl(input) {
  if (typeof input !== 'string') return ''
  let s = input.trim().replace(/^git\+/, '').replace(/^ssh:\/\//i, '').replace(/^git@([^:]+):/, '$1/')
  s = s.replace(/^https?:\/\//i, '').replace(/\.git(#.*)?$/i, '').replace(/\/+$/, '')
  return s.toLowerCase()
}

function parseGitSource(src) {
  if (!src || typeof src !== 'object') return undefined
  if (src.type !== 'git' || typeof src.url !== 'string' || src.url.trim() === '') return undefined
  const url = cleanText(src.url)
  const commit = cleanText(src.commit || src.sha || src.ref || '') || undefined
  const path = cleanText(src.path || '') || undefined
  return { url, ...(commit ? { commit } : {}), ...(path ? { path } : {}) }
}

/** Build the git spec passed to `dsh plugin add`: `<url>#<commit>`. */
function gitSpec(git) {
  if (!git || !git.url) return ''
  return git.commit ? `${git.url}#${git.commit}` : git.url
}

function inferCategory({ name, description, keywords, topics }) {
  const hay = [
    name || '',
    typeof description === 'string' ? description : '',
    description && typeof description === 'object' ? `${description.en || ''} ${description.zh || ''}` : '',
    Array.isArray(keywords) ? keywords.join(' ') : '',
    Array.isArray(topics) ? topics.join(' ') : '',
  ].join(' ').toLowerCase()
  for (const [category, re] of CATEGORY_RULES) {
    if (re.test(hay)) return category
  }
  return 'other'
}

function pickDesc(desc) {
  if (typeof desc === 'string') return { en: cleanText(desc), zh: '' }
  if (desc && typeof desc === 'object') {
    return { en: cleanText(desc.en || ''), zh: cleanText(desc.zh || '') }
  }
  return { en: '', zh: '' }
}

function normalizeAwesome(raw) {
  if (!raw || typeof raw !== 'object') return undefined
  const name = cleanText(raw.name)
  const repo = parseRepo(raw.repository && raw.repository.url) || parseRepo(raw.title)
  if (!name && !repo) return undefined
  const desc = pickDesc(raw.description)
  const meta = raw.metadata && typeof raw.metadata === 'object' ? raw.metadata : {}
  const versions = Array.isArray(raw.versions) ? raw.versions.filter((v) => v && typeof v === 'object') : []
  const latest = versions[versions.length - 1] || {}
  const engines = latest.engines && typeof latest.engines === 'object' ? latest.engines : {}
  const sourceType = latest.source && latest.source.type
  const npm = sourceType === 'npm' && name && !name.includes('/') ? name : (sourceType === 'npm' ? name : undefined)
  const git = parseGitSource(latest.source)
  const keywords = Array.isArray(meta.keywords) ? meta.keywords.map(String) : []
  const category = (typeof meta.category === 'string' && meta.category.trim() !== '')
    ? meta.category.trim()
    : inferCategory({ name, description: desc, keywords, topics: [] })
  const id = repo ? repo.toLowerCase() : `npm:${name.toLowerCase()}`
  const ts = Number(latest.publishTimestamp)
  return {
    id,
    name,
    title: cleanText(raw.title) || (repo ? `${repo}#${name}` : name),
    repo,
    npm: npm || undefined,
    git,
    author: repo ? repo.split('/')[0] : (npm ? npm.split('/')[0].replace(/^@/, '') : ''),
    description: desc,
    category,
    keywords,
    version: cleanText(latest.version) || undefined,
    engines: Object.keys(engines).length > 0 ? engines : undefined,
    license: undefined,
    stars: 0,
    forks: 0,
    downloads: 0,
    homepage: cleanText(raw.homepage) || (repo ? `https://github.com/${repo}` : undefined),
    url: repo ? `https://github.com/${repo}` : (raw.homepage || (git && git.url) || undefined),
    updatedAt: Number.isFinite(ts) && ts > 0 ? new Date(ts * 1000).toISOString() : undefined,
    versions: versions.slice(-5).map((v) => ({
      version: cleanText(v.version) || undefined,
      source: v.source && v.source.type ? String(v.source.type) : undefined,
      engines: v.engines && typeof v.engines === 'object' ? v.engines : undefined,
      publishTimestamp: Number(v.publishTimestamp) || undefined,
    })),
    sources: ['awesome'],
  }
}

function normalizeYuyu(raw) {
  if (!raw || typeof raw !== 'object') return undefined
  const name = cleanText(raw.name)
  if (!name) return undefined
  const meta = raw.metadata && typeof raw.metadata === 'object' ? raw.metadata : {}
  const versions = Array.isArray(raw.versions) ? raw.versions.filter((v) => v && typeof v === 'object') : []
  const latest = versions[versions.length - 1] || {}
  const src = latest.source && typeof latest.source === 'object' ? latest.source : {}
  const git = parseGitSource(src)
  const repo = parseRepo(raw.repository && raw.repository.url)
    || parseRepo(raw.homepage)
    || (git ? parseRepo(git.url) : undefined)
  const npmName = src.type === 'npm' ? name : undefined
  const desc = pickDesc(raw.description)
  if (desc.en && !desc.zh && /[\u4e00-\u9fff]/.test(desc.en)) {
    desc.zh = desc.en
    desc.en = ''
  }
  const keywords = Array.isArray(meta.keywords) ? meta.keywords.map(String) : []
  const rawCategory = cleanText(meta.category)
  const collection = rawCategory && !CATEGORY_LABELS[rawCategory] ? rawCategory : undefined
  const category = rawCategory && CATEGORY_LABELS[rawCategory]
    ? rawCategory
    : inferCategory({ name, description: desc, keywords, topics: [] })
  const engines = latest.engines && typeof latest.engines === 'object' ? latest.engines : {}
  const ts = Number(latest.publishTimestamp)
  const authorRaw = cleanText(meta.author) || cleanText(raw.author)
  const author = repo
    ? repo.split('/')[0]
    : (authorRaw ? authorRaw.split(/[（(·]/)[0].trim() : (npmName ? npmName.split('/')[0].replace(/^@/, '') : ''))
  let id
  if (repo) id = repo.toLowerCase()
  else if (git) id = `git:${normalizeGitUrl(git.url)}`
  else if (npmName) id = `npm:${npmName.toLowerCase()}`
  else id = `yuyu:${name.toLowerCase()}`
  return {
    id,
    name,
    title: cleanText(raw.title) || name,
    repo,
    npm: npmName,
    git,
    author,
    description: desc,
    category,
    ...(collection ? { collection: { key: collection, label: YUYU_COLLECTION_LABELS[collection] || collection } } : {}),
    keywords,
    version: cleanText(latest.version) || undefined,
    engines: Object.keys(engines).length > 0 ? engines : undefined,
    license: cleanText(meta.license) || undefined,
    stars: 0,
    forks: 0,
    downloads: 0,
    homepage: cleanText(raw.homepage) || undefined,
    url: cleanText(raw.homepage) || (repo ? `https://github.com/${repo}` : (git ? git.url : undefined)),
    updatedAt: Number.isFinite(ts) && ts > 0 ? new Date(ts * 1000).toISOString() : undefined,
    versions: versions.slice(-5).map((v) => ({
      version: cleanText(v.version) || undefined,
      source: v.source && v.source.type ? String(v.source.type) : undefined,
      commit: cleanText(v.source && v.source.commit) || undefined,
      engines: v.engines && typeof v.engines === 'object' ? v.engines : undefined,
      publishTimestamp: Number(v.publishTimestamp) || undefined,
    })),
    sources: ['yuyu'],
  }
}

function normalizeNpm(obj) {
  if (!obj || typeof obj !== 'object' || !obj.package) return undefined
  const p = obj.package
  const name = cleanText(p.name)
  if (!name) return undefined
  const repo = parseRepo(p.links && p.links.repository) || parseRepo(p.links && p.links.homepage)
  const desc = pickDesc(p.description)
  const keywords = Array.isArray(p.keywords) ? p.keywords.map(String) : []
  const publisher = (p.publisher && p.publisher.username) || (Array.isArray(p.maintainers) && p.maintainers[0] && p.maintainers[0].username) || ''
  const weekly = obj.downloads && Number(obj.downloads.weekly)
  const category = inferCategory({ name, description: desc, keywords, topics: [] })
  return {
    id: repo ? repo.toLowerCase() : `npm:${name.toLowerCase()}`,
    name,
    title: repo ? `${repo}#${name}` : name,
    repo,
    npm: name,
    author: publisher || (repo ? repo.split('/')[0] : ''),
    description: desc,
    category,
    keywords,
    version: cleanText(p.version) || undefined,
    engines: undefined,
    license: cleanText(p.license) || undefined,
    stars: 0,
    forks: 0,
    downloads: Number.isFinite(weekly) ? weekly : 0,
    homepage: cleanText((p.links && p.links.homepage) || '') || undefined,
    url: cleanText((p.links && p.links.npm) || `https://www.npmjs.com/package/${name}`),
    updatedAt: cleanText(p.date || obj.updated) || undefined,
    sources: ['npm'],
  }
}

function normalizeGithub(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.full_name !== 'string') return undefined
  const repo = raw.full_name
  const desc = pickDesc(raw.description)
  const topics = Array.isArray(raw.topics) ? raw.topics.map(String) : []
  const category = inferCategory({ name: raw.name || repo, description: desc, keywords: topics, topics })
  return {
    id: repo.toLowerCase(),
    name: raw.name || repo.split('/')[1],
    title: repo,
    repo,
    npm: undefined,
    author: (raw.owner && raw.owner.login) || repo.split('/')[0],
    description: desc,
    category,
    keywords: topics,
    version: undefined,
    engines: undefined,
    license: raw.license && raw.license.spdx_id ? String(raw.license.spdx_id) : undefined,
    stars: Number(raw.stargazers_count) || 0,
    forks: Number(raw.forks_count) || 0,
    downloads: 0,
    homepage: cleanText(raw.homepage) || undefined,
    url: raw.html_url || `https://github.com/${repo}`,
    updatedAt: raw.pushed_at || raw.updated_at || undefined,
    sources: ['github'],
  }
}

function mergePair(a, b) {
  if (!a) return { ...b, sources: [...b.sources] }
  if (!b) return a
  const sources = Array.from(new Set([...(a.sources || []), ...(b.sources || [])]))
  const desc = {
    en: a.description.en || b.description.en || '',
    zh: a.description.zh || b.description.zh || '',
  }
  const keywords = Array.from(new Set([...(a.keywords || []), ...(b.keywords || [])]))
  const pickCat = (a.category && a.category !== 'other') ? a.category : (b.category && b.category !== 'other' ? b.category : 'other')
  const newer = (x, y) => {
    const tx = x.updatedAt ? Date.parse(x.updatedAt) : 0
    const ty = y.updatedAt ? Date.parse(y.updatedAt) : 0
    return ty > tx ? y : x
  }
  const base = { ...a, ...b }
  const n = newer(a, b)
  return {
    ...base,
    id: a.id || b.id,
    name: a.name || b.name,
    title: a.title || b.title,
    repo: a.repo || b.repo,
    npm: a.npm || b.npm,
    git: a.git || b.git,
    author: a.author || b.author,
    description: desc,
    category: pickCat,
    collection: a.collection || b.collection,
    keywords,
    version: (b.version || a.version),
    engines: (b.engines && Object.keys(b.engines).length > 0 ? b.engines : a.engines),
    license: a.license || b.license,
    stars: Math.max(a.stars || 0, b.stars || 0),
    forks: Math.max(a.forks || 0, b.forks || 0),
    downloads: Math.max(a.downloads || 0, b.downloads || 0),
    homepage: a.homepage || b.homepage,
    url: a.url || b.url,
    updatedAt: n.updatedAt || a.updatedAt || b.updatedAt,
    versions: (a.versions && a.versions.length > 0) ? a.versions : b.versions,
    sources,
  }
}

function finalizeItem(item) {
  const npmCmd = item.npm ? `dsh plugin --profile web add ${item.npm}` : undefined
  const gitCmd = item.git && item.git.url ? `dsh plugin --profile web add "${gitSpec(item.git)}"` : undefined
  const githubCmd = item.repo ? `dsh plugin --profile web add github:${item.repo}` : undefined
  // Pinned git sources (鱼鱼市场等)优先于未锁定 commit 的 github: 简写
  const command = npmCmd || gitCmd || githubCmd || ''
  return {
    ...item,
    install: {
      command,
      npm: npmCmd,
      git: gitCmd,
      github: githubCmd,
    },
  }
}

/** Keys used to dedupe entries across sources (repo / npm name / git url / id). */
function itemKeys(item) {
  const keys = []
  if (item.id) keys.push(`id:${String(item.id).toLowerCase()}`)
  if (item.repo) keys.push(`repo:${String(item.repo).toLowerCase()}`)
  if (item.npm) keys.push(`npm:${String(item.npm).toLowerCase()}`)
  if (item.git && item.git.url) keys.push(`git:${normalizeGitUrl(item.git.url)}`)
  return keys
}

function mergeItems(lists) {
  const entries = [] // { item, keys: Set<string>, idx }
  const keyIndex = new Map()
  for (const list of lists) {
    for (const raw of list || []) {
      if (!raw || !raw.id) continue
      // finalize a copy so repeated merges stay idempotent
      const { install: _old, ...rest } = raw
      const keys = itemKeys(rest)
      const hits = []
      for (const k of keys) {
        if (keyIndex.has(k)) {
          const idx = keyIndex.get(k)
          if (idx !== undefined && !hits.includes(idx)) hits.push(idx)
        }
      }
      let target
      if (hits.length === 0) {
        target = { item: rest, keys: new Set(keys), idx: entries.length }
        entries.push(target)
      } else {
        hits.sort((x, y) => x - y)
        target = entries[hits[0]]
        for (const otherIdx of hits.slice(1)) {
          const other = entries[otherIdx]
          if (!other) continue
          target.item = mergePair(target.item, other.item)
          for (const k of other.keys) {
            target.keys.add(k)
            keyIndex.set(k, target.idx)
          }
          entries[otherIdx] = null
        }
        target.item = mergePair(target.item, rest)
        for (const k of keys) target.keys.add(k)
      }
      for (const k of target.keys) keyIndex.set(k, target.idx)
    }
  }
  const out = []
  for (const entry of entries) {
    if (!entry) continue
    const { install: _old, ...rest } = entry.item
    out.push(finalizeItem(rest))
  }
  out.sort((a, b) => (b.stars || 0) - (a.stars || 0) || String(a.name).localeCompare(String(b.name)))
  return out
}

async function fetchJson(url, { timeoutMs = DEFAULT_TIMEOUT_MS, headers = {} } = {}) {
  const res = await fetch(url, {
    headers: {
      accept: 'application/json',
      'user-agent': UA,
      ...headers,
    },
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    const err = new Error(`HTTP ${res.status} ${res.statusText}${text ? `: ${text.slice(0, 200)}` : ''}`)
    err.status = res.status
    throw err
  }
  return await res.json()
}

async function fetchAwesome({ timeoutMs }) {
  let lastError
  for (const url of AWESOME_URLS) {
    try {
      const json = await fetchJson(url, { timeoutMs })
      const raw = Array.isArray(json && json.plugins) ? json.plugins : []
      const items = []
      for (const entry of raw) {
        const item = normalizeAwesome(entry)
        if (item) items.push(item)
      }
      const categoryLabels = {}
      const cats = json && json.metadata && json.metadata.categories
      if (cats && typeof cats === 'object') {
        for (const [key, val] of Object.entries(cats)) {
          const title = val && val.title
          const zh = title && typeof title === 'object' ? title.zh : undefined
          const en = title && typeof title === 'object' ? title.en : undefined
          if (zh || en) categoryLabels[key] = zh || en
        }
      }
      return { items, meta: { url, total: raw.length, categoryLabels } }
    } catch (error) {
      lastError = error
    }
  }
  throw lastError || new Error('awesome index unavailable')
}

async function fetchYuyu({ timeoutMs, yuyuUrls } = {}) {
  const urls = Array.isArray(yuyuUrls) && yuyuUrls.length > 0 ? yuyuUrls : YUYU_INDEX_URLS
  let lastError
  for (const url of urls) {
    try {
      const json = await fetchJson(url, { timeoutMs })
      const raw = Array.isArray(json && json.plugins) ? json.plugins : []
      const items = []
      for (const entry of raw) {
        const item = normalizeYuyu(entry)
        if (item) items.push(item)
      }
      return {
        items,
        meta: {
          url,
          total: raw.length,
          title: cleanText(json && json.title) || '鱼鱼市场',
        },
      }
    } catch (error) {
      lastError = error
    }
  }
  throw lastError || new Error('yuyu index unavailable')
}

async function fetchNpm({ timeoutMs, npmPages = 2, pageSize = 250 }) {
  const items = []
  let total
  const pages = Math.max(1, Math.min(10, npmPages))
  for (let page = 0; page < pages; page += 1) {
    const url = `${NPM_SEARCH_URL}?text=${encodeURIComponent('keywords:dsh-plugin')}&size=${pageSize}&from=${page * pageSize}`
    const json = await fetchJson(url, { timeoutMs })
    if (typeof json.total === 'number') total = json.total
    const objs = Array.isArray(json.objects) ? json.objects : []
    for (const obj of objs) {
      const item = normalizeNpm(obj)
      if (item) items.push(item)
    }
    if (objs.length < pageSize) break
  }
  return { items, meta: { total: total ?? items.length, fetched: items.length } }
}

async function fetchGithub({ timeoutMs, githubPages = 2, githubToken }) {
  const headers = { accept: 'application/vnd.github+json' }
  if (githubToken) headers.authorization = `Bearer ${githubToken}`
  const items = []
  let total
  const pages = Math.max(1, Math.min(10, githubPages))
  for (let page = 1; page <= pages; page += 1) {
    const url = `${GITHUB_SEARCH_URL}?q=${encodeURIComponent('topic:dsh-plugin')}&sort=updated&order=desc&per_page=100&page=${page}`
    const json = await fetchJson(url, { timeoutMs, headers })
    if (typeof json.total_count === 'number') total = json.total_count
    const arr = Array.isArray(json.items) ? json.items : []
    for (const raw of arr) {
      const item = normalizeGithub(raw)
      if (item) items.push(item)
    }
    if (arr.length < 100) break
  }
  return { items, meta: { total: total ?? items.length, fetched: items.length } }
}

function createLibrary(options = {}) {
  const home = options.home || defaultHome()
  const dataDir = options.dataDir || path.join(home, 'plugin-library')
  const cacheFile = path.join(dataDir, 'cache.json')
  const config = {
    ttlMs: options.ttlMs ?? envInt('DSH_PLUGIN_LIBRARY_TTL_MS', DEFAULT_TTL_MS),
    autoRefreshMs: options.autoRefreshMs ?? envInt('DSH_PLUGIN_LIBRARY_AUTO_MS', DEFAULT_AUTO_MS),
    timeoutMs: options.timeoutMs ?? envInt('DSH_PLUGIN_LIBRARY_TIMEOUT_MS', DEFAULT_TIMEOUT_MS),
    npmPages: options.npmPages ?? envInt('DSH_PLUGIN_LIBRARY_NPM_PAGES', 2),
    githubPages: options.githubPages ?? envInt('DSH_PLUGIN_LIBRARY_GITHUB_PAGES', 2),
    githubToken: options.githubToken ?? process.env.GITHUB_TOKEN ?? process.env.DSH_PLUGIN_LIBRARY_GITHUB_TOKEN,
    yuyuUrls: options.yuyuUrls
      ?? (process.env.DSH_PLUGIN_LIBRARY_YUYU_URLS ? process.env.DSH_PLUGIN_LIBRARY_YUYU_URLS.split(',').map((s) => s.trim()).filter(Boolean) : undefined)
      ?? YUYU_INDEX_URLS,
    logger: options.logger,
  }

  let state = null // { generatedAt, sources, items }
  let loaded = false
  let refreshing = null
  let timer = null
  let disposed = false

  const logWarn = (msg) => {
    try {
      if (config.logger && typeof config.logger.warn === 'function') config.logger.warn(msg)
    } catch {}
  }

  async function loadCache() {
    if (loaded) return state
    loaded = true
    try {
      const raw = await fs.readFile(cacheFile, 'utf8')
      const parsed = JSON.parse(raw)
      if (parsed && parsed.version === CACHE_VERSION && Array.isArray(parsed.items)) {
        state = { generatedAt: parsed.generatedAt, sources: parsed.sources || {}, items: parsed.items, categoryLabels: parsed.categoryLabels || {} }
      }
    } catch {
      state = null
    }
    return state
  }

  async function saveCache() {
    if (!state) return
    try {
      await fs.mkdir(dataDir, { recursive: true })
      const payload = JSON.stringify({ version: CACHE_VERSION, ...state }, null, 2)
      const tmp = `${cacheFile}.${process.pid}.tmp`
      await fs.writeFile(tmp, payload, 'utf8')
      await fs.rename(tmp, cacheFile)
    } catch (error) {
      logWarn(`plugin-library: cache write failed: ${error && error.message}`)
    }
  }

  function groupBySource(items) {
    const out = { awesome: [], yuyu: [], npm: [], github: [] }
    for (const item of items || []) {
      for (const s of item.sources || []) {
        if (out[s]) out[s].push(item)
      }
    }
    return out
  }

  async function refresh({ force = true, sources: only } = {}) {
    if (refreshing) return refreshing
    refreshing = (async () => {
      await loadCache()
      const previous = state
      const prevBySource = groupBySource(previous && previous.items)
      const wanted = Array.isArray(only) && only.length > 0 ? new Set(only.map(String)) : undefined
      const allJobs = [
        ['awesome', () => fetchAwesome({ timeoutMs: config.timeoutMs })],
        ['yuyu', () => fetchYuyu({ timeoutMs: config.timeoutMs, yuyuUrls: config.yuyuUrls })],
        ['npm', () => fetchNpm({ timeoutMs: config.timeoutMs, npmPages: config.npmPages })],
        ['github', () => fetchGithub({ timeoutMs: config.timeoutMs, githubPages: config.githubPages, githubToken: config.githubToken })],
      ]
      const jobs = allJobs.filter(([key]) => wanted === undefined || wanted.has(key))
      const results = await Promise.all(jobs.map(async ([key, fn]) => {
        const started = Date.now()
        try {
          const { items, meta } = await fn()
          return { key, ok: true, items, meta, ms: Date.now() - started }
        } catch (error) {
          return { key, ok: false, error: String(error && error.message || error), ms: Date.now() - started }
        }
      }))
      const sources = {}
      const lists = []
      let categoryLabels = (previous && previous.categoryLabels) || {}
      const resultByKey = new Map(results.map((r) => [r.key, r]))
      for (const [key] of allJobs) {
        const r = resultByKey.get(key)
        if (r === undefined) {
          // source not requested this round: keep previous state as-is
          if (previous && previous.sources && previous.sources[key]) sources[key] = previous.sources[key]
          if ((prevBySource[key] || []).length > 0) lists.push(prevBySource[key])
          continue
        }
        if (r.ok) {
          sources[key] = {
            ok: true,
            count: r.items.length,
            fetched: r.items.length,
            total: r.meta && r.meta.total,
            at: new Date().toISOString(),
            ms: r.ms,
            ...(r.meta && r.meta.url ? { url: r.meta.url } : {}),
          }
          if (r.meta && r.meta.categoryLabels) categoryLabels = { ...categoryLabels, ...r.meta.categoryLabels }
          lists.push(r.items)
        } else {
          const fallback = prevBySource[key] || []
          sources[key] = {
            ok: false,
            error: r.error,
            count: fallback.length,
            stale: fallback.length > 0,
            at: previous && previous.sources && previous.sources[key] ? previous.sources[key].at : undefined,
            ms: r.ms,
          }
          if (fallback.length > 0) lists.push(fallback.map((item) => ({ ...item, sources: [...new Set([...(item.sources || []), key])] })))
          logWarn(`plugin-library: source ${key} failed: ${r.error}`)
        }
      }
      const items = mergeItems(lists)
      state = { generatedAt: new Date().toISOString(), sources, items, categoryLabels }
      await saveCache()
      return state
    })().finally(() => { refreshing = null })
    return refreshing
  }

  async function ensureFresh({ force = false } = {}) {
    await loadCache()
    const age = state && state.generatedAt ? Date.now() - Date.parse(state.generatedAt) : Infinity
    if (force || !state || !Number.isFinite(age) || age > config.ttlMs) {
      try {
        return await refresh({ force: true })
      } catch (error) {
        logWarn(`plugin-library: refresh failed: ${error && error.message}`)
        if (state) return state
        state = { generatedAt: new Date().toISOString(), sources: {}, items: [] }
      }
    }
    return state
  }

  async function query(params = {}) {
    await loadCache()
    const items = (state && state.items) || []
    const q = cleanText(params.q || '').toLowerCase()
    const category = cleanText(params.category || '').toLowerCase()
    const source = cleanText(params.source || '').toLowerCase()
    const sort = cleanText(params.sort || '').toLowerCase() || (q ? 'relevance' : 'stars')
    const pageSizeRaw = Number(params.pageSize)
    const pageSize = Number.isFinite(pageSizeRaw) ? Math.max(1, Math.min(100, Math.floor(pageSizeRaw))) : 20
    const pageRaw = Number(params.page)
    const page = Number.isFinite(pageRaw) ? Math.max(1, Math.floor(pageRaw)) : 1

    const tokens = q.split(/\s+/).filter(Boolean)
    let filtered = items.filter((item) => {
      if (category && category !== 'all' && item.category !== category) return false
      if (source && source !== 'all' && !(item.sources || []).includes(source)) return false
      if (tokens.length === 0) return true
      const hay = [
        item.name,
        item.title,
        item.repo,
        item.npm,
        item.author,
        item.category,
        item.description && item.description.en,
        item.description && item.description.zh,
        (item.keywords || []).join(' '),
      ].filter(Boolean).join(' ').toLowerCase()
      return tokens.every((t) => hay.includes(t))
    })

    const cmp = {
      stars: (a, b) => (b.stars || 0) - (a.stars || 0) || (b.downloads || 0) - (a.downloads || 0) || String(a.name).localeCompare(String(b.name)),
      downloads: (a, b) => (b.downloads || 0) - (a.downloads || 0) || (b.stars || 0) - (a.stars || 0),
      updated: (a, b) => (Date.parse(b.updatedAt || 0) || 0) - (Date.parse(a.updatedAt || 0) || 0),
      name: (a, b) => String(a.name).localeCompare(String(b.name)),
      relevance: (a, b) => {
        const score = (item) => {
          const n = String(item.name || '').toLowerCase()
          let s = 0
          if (n === q) s += 100
          else if (n.startsWith(q)) s += 50
          else if (n.includes(q)) s += 30
          if ((item.keywords || []).some((k) => String(k).toLowerCase() === q)) s += 20
          return s
        }
        return score(b) - score(a) || (b.stars || 0) - (a.stars || 0)
      },
    }[sort] || ((a, b) => (b.stars || 0) - (a.stars || 0))

    filtered = filtered.slice().sort(cmp)
    const total = filtered.length
    const start = (page - 1) * pageSize
    const slice = filtered.slice(start, start + pageSize)
    return {
      total,
      page,
      pageSize,
      pages: Math.max(1, Math.ceil(total / pageSize)),
      generatedAt: state && state.generatedAt,
      items: slice,
    }
  }

  async function get(idOrName) {
    await loadCache()
    const key = cleanText(idOrName).toLowerCase()
    if (!key) return undefined
    const items = (state && state.items) || []
    return items.find((item) =>
      item.id === key ||
      String(item.name || '').toLowerCase() === key ||
      String(item.repo || '').toLowerCase() === key ||
      String(item.npm || '').toLowerCase() === key
    )
  }

  async function categories() {
    await loadCache()
    const counts = new Map()
    for (const item of (state && state.items) || []) {
      counts.set(item.category || 'other', (counts.get(item.category || 'other') || 0) + 1)
    }
    const labels = (state && state.categoryLabels) || {}
    return Array.from(counts.entries())
      .map(([key, count]) => ({ key, label: labels[key] || CATEGORY_LABELS[key] || key, count }))
      .sort((a, b) => b.count - a.count)
  }

  async function status() {
    await loadCache()
    const now = Date.now()
    const generatedAt = state && state.generatedAt
    const ageMs = generatedAt ? Math.max(0, now - Date.parse(generatedAt)) : undefined
    return {
      ok: true,
      name: 'dsh-plugin-library',
      version: '0.2.0',
      generatedAt,
      ageMs,
      stale: ageMs === undefined || ageMs > config.ttlMs,
      ttlMs: config.ttlMs,
      autoRefreshMs: config.autoRefreshMs,
      refreshing: refreshing !== null,
      count: state ? state.items.length : 0,
      sources: (state && state.sources) || {},
      categories: await categories(),
      cacheFile,
      config: {
        npmPages: config.npmPages,
        githubPages: config.githubPages,
        hasGithubToken: Boolean(config.githubToken),
        yuyuUrls: config.yuyuUrls,
      },
    }
  }

  function startAutoRefresh() {
    if (timer || disposed) return
    ensureFresh().catch((error) => logWarn(`plugin-library: initial refresh failed: ${error && error.message}`))
    timer = setInterval(() => {
      if (disposed) return
      ensureFresh().catch((error) => logWarn(`plugin-library: auto refresh failed: ${error && error.message}`))
    }, Math.max(30000, config.autoRefreshMs))
    if (typeof timer.unref === 'function') timer.unref()
  }

  function dispose() {
    disposed = true
    if (timer) {
      clearInterval(timer)
      timer = null
    }
  }

  return {
    config,
    dataDir,
    cacheFile,
    loadCache,
    refresh,
    ensureFresh,
    query,
    get,
    categories,
    status,
    startAutoRefresh,
    dispose,
    _setStateForTest(next) {
      loaded = true
      state = next
    },
  }
}

module.exports = {
  CATEGORY_LABELS,
  DEFAULT_TTL_MS,
  DEFAULT_AUTO_MS,
  AWESOME_URLS,
  YUYU_INDEX_URLS,
  parseRepo,
  normalizeGitUrl,
  parseGitSource,
  gitSpec,
  inferCategory,
  normalizeAwesome,
  normalizeYuyu,
  normalizeNpm,
  normalizeGithub,
  mergePair,
  mergeItems,
  finalizeItem,
  fetchAwesome,
  fetchYuyu,
  fetchNpm,
  fetchGithub,
  createLibrary,
  _internal: { TRACKING_QUERY_KEYS, cleanText, pickDesc },
}
