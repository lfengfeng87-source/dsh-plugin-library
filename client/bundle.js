/* Generated from client/index.js by scripts/build-client.mjs — do not edit by hand. */
window.__ModuleLoader__.load({
  id: "dsh-plugin-library",
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
/**
 * dsh-plugin-library — browser half.
 *
 * A settings-section page that lists plugins from the host's real-time index
 * (awesome index + npm registry + GitHub topic), with search, category filter,
 * sort, manual refresh and copyable install commands.
 *
 * Uses only React.createElement from the loader's platform module; all styles
 * are inline with theme-token fallbacks so light/dark follow the host.
 */

const React = require('react')
const { createElement: h, useState, useEffect, useRef } = React

const NS = 'dsh-plugin-library'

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

const SORT_OPTIONS = [
  ['stars', '按 Star'],
  ['downloads', '按周下载'],
  ['updated', '按最近更新'],
  ['name', '按名称'],
]

const SOURCE_LABELS = { awesome: 'Awesome 索引', yuyu: '鱼鱼市场', npm: 'npm', github: 'GitHub' }

const SOURCE_OPTIONS = [
  ['', '全部来源'],
  ['yuyu', '鱼鱼市场'],
  ['awesome', 'Awesome 索引'],
  ['npm', 'npm'],
  ['github', 'GitHub'],
]

function apiBase() {
  try {
    const base = typeof document !== 'undefined' && document.baseURI ? document.baseURI : 'http://dsh.local/'
    return new URL('plugin-library/api', new URL('.', base)).pathname.replace(/\/+$/, '')
  } catch {
    return '/plugin-library/api'
  }
}

async function getJson(url, options) {
  const res = await fetch(url, { credentials: 'same-origin', ...(options || {}) })
  const text = await res.text()
  let body
  try { body = text ? JSON.parse(text) : {} } catch { body = { error: text.slice(0, 300) } }
  if (!res.ok) throw new Error((body && body.error) || `HTTP ${res.status}`)
  return body
}

function formatNumber(n) {
  const v = Number(n) || 0
  if (v >= 100000000) return `${(v / 100000000).toFixed(1)}亿`
  if (v >= 10000) return `${(v / 10000).toFixed(1)}万`
  if (v >= 1000) return `${(v / 1000).toFixed(1)}k`
  return String(v)
}

function formatTime(iso) {
  if (!iso) return ''
  const t = Date.parse(iso)
  if (!Number.isFinite(t)) return ''
  const diff = Date.now() - t
  if (diff < 60000) return '刚刚'
  if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`
  if (diff < 30 * 86400000) return `${Math.floor(diff / 86400000)} 天前`
  return new Date(t).toLocaleDateString()
}

const STYLE = `
.plib-root{font-family:var(--dsw-font-family,system-ui,-apple-system,"Segoe UI",sans-serif);color:var(--dsw-text-1,#1f2328);padding:16px 20px 40px;max-width:1120px;margin:0 auto;font-size:13px;line-height:1.55}
.plib-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:10px}
.plib-title{font-size:18px;font-weight:650;margin:0}
.plib-sub{color:var(--dsw-text-3,#6b7280);font-size:12px;margin-top:2px}
.plib-btn{border:1px solid var(--dsw-border-1,#d0d7de);background:var(--dsw-bg-1,#fff);color:inherit;border-radius:6px;padding:5px 12px;font-size:12px;cursor:pointer;line-height:1.4}
.plib-btn:hover:not(:disabled){background:var(--dsw-bg-2,#f3f4f6)}
.plib-btn:disabled{opacity:.55;cursor:default}
.plib-btn-primary{background:var(--dsw-accent,#2563eb);border-color:var(--dsw-accent,#2563eb);color:#fff}
.plib-btn-primary:hover:not(:disabled){filter:brightness(1.05);background:var(--dsw-accent,#2563eb)}
.plib-status{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:8px 0 12px;color:var(--dsw-text-3,#6b7280);font-size:12px}
.plib-chip{display:inline-flex;align-items:center;gap:4px;border:1px solid var(--dsw-border-1,#d0d7de);border-radius:999px;padding:1px 8px;font-size:11px;white-space:nowrap}
.plib-chip-ok{color:var(--dsw-text-2,#374151)}
.plib-chip-err{color:#b42318;border-color:#f3b4ae}
.plib-chip-cat{background:var(--dsw-bg-2,#f3f4f6);border-color:transparent}
.plib-controls{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px}
.plib-input,.plib-select{border:1px solid var(--dsw-border-1,#d0d7de);background:var(--dsw-bg-1,#fff);color:inherit;border-radius:6px;padding:6px 10px;font-size:13px;outline:none;min-height:32px}
.plib-input{flex:1 1 260px;min-width:200px}
.plib-input:focus,.plib-select:focus{border-color:var(--dsw-accent,#2563eb)}
.plib-error{border:1px solid #f3b4ae;background:#fff5f4;color:#b42318;border-radius:8px;padding:8px 12px;margin-bottom:12px;font-size:12px}
.plib-card{border:1px solid var(--dsw-border-1,#d0d7de);border-radius:10px;padding:12px 14px;margin-bottom:10px;background:var(--dsw-bg-1,#fff)}
.plib-card-head{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}
.plib-name{font-weight:650;font-size:14px;color:var(--dsw-text-1,#1f2328);text-decoration:none}
.plib-name:hover{text-decoration:underline}
.plib-repo{color:var(--dsw-text-3,#6b7280);font-size:12px;text-decoration:none}
.plib-repo:hover{text-decoration:underline}
.plib-desc{margin:6px 0 8px;color:var(--dsw-text-2,#374151)}
.plib-meta{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:8px;color:var(--dsw-text-3,#6b7280);font-size:11px}
.plib-install{display:flex;align-items:center;gap:8px;background:var(--dsw-bg-2,#f6f8fa);border:1px solid var(--dsw-border-1,#d0d7de);border-radius:6px;padding:5px 8px}
.plib-code{flex:1;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:12px;word-break:break-all;color:var(--dsw-text-1,#1f2328)}
.plib-copy{border:none;background:transparent;color:var(--dsw-accent,#2563eb);cursor:pointer;font-size:12px;padding:2px 6px;border-radius:4px;white-space:nowrap}
.plib-copy:hover{background:var(--dsw-bg-3,#eaeef2)}
.plib-empty{text-align:center;color:var(--dsw-text-3,#6b7280);padding:36px 0}
.plib-pager{display:flex;align-items:center;justify-content:center;gap:12px;margin-top:14px;color:var(--dsw-text-3,#6b7280);font-size:12px}
.plib-loading{opacity:.6;pointer-events:none}
`

function ensureStyles() {
  if (typeof document === 'undefined' || document.getElementById('plib-styles')) return
  const el = document.createElement('style')
  el.id = 'plib-styles'
  el.textContent = STYLE
  document.head.appendChild(el)
}

function PluginCard({ item, labels }) {
  const [copied, setCopied] = useState(false)
  const command = item.install && item.install.command
  const copy = async () => {
    if (!command) return
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(command)
      else {
        const ta = document.createElement('textarea')
        ta.value = command
        document.body.appendChild(ta)
        ta.select()
        document.execCommand('copy')
        document.body.removeChild(ta)
      }
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {}
  }
  const desc = (item.description && (item.description.zh || item.description.en)) || '（暂无描述）'
  const repoUrl = item.repo ? `https://github.com/${item.repo}` : (item.url || '')
  const title = item.name || item.title || item.id
  return h('div', { className: 'plib-card' },
    h('div', { className: 'plib-card-head' },
      item.url
        ? h('a', { className: 'plib-name', href: item.url, target: '_blank', rel: 'noreferrer' }, title)
        : h('span', { className: 'plib-name' }, title),
      item.repo && repoUrl ? h('a', { className: 'plib-repo', href: repoUrl, target: '_blank', rel: 'noreferrer' }, item.repo) : null,
      item.version ? h('span', { className: 'plib-chip' }, `v${item.version}`) : null
    ),
    h('div', { className: 'plib-desc' }, desc),
    h('div', { className: 'plib-meta' },
      h('span', { className: 'plib-chip plib-chip-cat' }, (labels && labels[item.category]) || CATEGORY_LABELS[item.category] || item.category || '其他'),
      item.collection && item.collection.label ? h('span', { className: 'plib-chip' }, item.collection.label) : null,
      item.git && item.git.commit ? h('span', { className: 'plib-chip', title: item.git.path ? `子目录：${item.git.path}` : '' }, `锁定 ${String(item.git.commit).slice(0, 7)}`) : null,
      item.stars ? h('span', null, `★ ${formatNumber(item.stars)}`) : null,
      item.downloads ? h('span', null, `周下载 ${formatNumber(item.downloads)}`) : null,
      item.license ? h('span', null, item.license) : null,
      item.author ? h('span', null, `@${item.author}`) : null,
      item.updatedAt ? h('span', null, `更新于 ${formatTime(item.updatedAt)}`) : null,
      ...(item.sources || []).map((s) => h('span', { key: s, className: 'plib-chip' }, SOURCE_LABELS[s] || s))
    ),
    command
      ? h('div', { className: 'plib-install' },
          h('code', { className: 'plib-code' }, command),
          h('button', { type: 'button', className: 'plib-copy', onClick: copy }, copied ? '已复制' : '复制')
        )
      : null
  )
}

function PluginLibraryPage() {
  const baseRef = useRef(apiBase())
  const [qInput, setQInput] = useState('')
  const [q, setQ] = useState('')
  const [category, setCategory] = useState('')
  const [source, setSource] = useState('')
  const [sort, setSort] = useState('stars')
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [categories, setCategories] = useState([])
  const [status, setStatus] = useState(null)
  const [loading, setLoading] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const reqSeq = useRef(0)

  useEffect(ensureStyles, [])

  const load = async (opts) => {
    const seq = ++reqSeq.current
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams()
      if (opts.q) params.set('q', opts.q)
      if (opts.category) params.set('category', opts.category)
      if (opts.source) params.set('source', opts.source)
      if (opts.sort) params.set('sort', opts.sort)
      params.set('page', String(opts.page))
      params.set('pageSize', '20')
      if (opts.force) params.set('refresh', '1')
      const body = await getJson(`${baseRef.current}/plugins?${params.toString()}`)
      if (seq !== reqSeq.current) return
      setData(body)
      const st = await getJson(`${baseRef.current}/status`)
      if (seq !== reqSeq.current) return
      setStatus(st)
      if (Array.isArray(st.categories)) setCategories(st.categories)
    } catch (e) {
      if (seq === reqSeq.current) setError(String((e && e.message) || e))
    } finally {
      if (seq === reqSeq.current) setLoading(false)
    }
  }

  useEffect(() => {
    load({ q, category, source, sort, page })
  }, [q, category, source, sort, page])

  const submitSearch = (e) => {
    if (e) e.preventDefault()
    setPage(1)
    setQ(qInput.trim())
  }

  const manualRefresh = async () => {
    if (refreshing) return
    setRefreshing(true)
    setError('')
    try {
      await getJson(`${baseRef.current}/refresh`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
      await load({ q, category, source, sort, page, force: false })
    } catch (e) {
      setError(String((e && e.message) || e))
    } finally {
      setRefreshing(false)
    }
  }

  const items = (data && data.items) || []
  const labelMap = {}
  for (const c of categories) labelMap[c.key] = c.label
  const total = (data && data.total) || 0
  const pages = (data && data.pages) || 1
  const sources = (data && data.sources) || (status && status.sources) || {}
  const generatedAt = (data && data.generatedAt) || (status && status.generatedAt)

  return h('div', { className: 'plib-root' },
    h('div', { className: 'plib-head' },
      h('div', null,
        h('h2', { className: 'plib-title' }, '插件库'),
        h('div', { className: 'plib-sub' }, '实时拉取社区插件索引：鱼鱼市场 · Awesome DSH Plugin · npm registry · GitHub dsh-plugin topic')
      ),
      h('button', { type: 'button', className: 'plib-btn plib-btn-primary', disabled: refreshing, onClick: manualRefresh }, refreshing ? '正在拉取…' : '刷新索引')
    ),
    h('div', { className: 'plib-status' },
      h('span', null, `共 ${total} 条${q ? `（关键词「${q}」）` : ''}`),
      generatedAt ? h('span', null, `· 索引时间 ${formatTime(generatedAt)}`) : null,
      ...Object.keys(sources).map((key) => {
        const s = sources[key] || {}
        const ok = s.ok !== false
        return h('span', { key, className: `plib-chip ${ok ? 'plib-chip-ok' : 'plib-chip-err'}`, title: s.error || '' },
          `${SOURCE_LABELS[key] || key} ${ok ? formatNumber(s.count || 0) : `失败${s.stale ? '（用缓存）' : ''}`}`)
      })
    ),
    error ? h('div', { className: 'plib-error' }, error) : null,
    h('form', { className: 'plib-controls', onSubmit: submitSearch },
      h('input', {
        className: 'plib-input',
        type: 'search',
        placeholder: '搜索插件名、仓库、描述、关键词…',
        value: qInput,
        onChange: (e) => setQInput(e.target.value),
      }),
      h('select', { className: 'plib-select', value: category, onChange: (e) => { setCategory(e.target.value); setPage(1) } },
        h('option', { value: '' }, '全部分类'),
        ...categories.map((c) => h('option', { key: c.key, value: c.key }, `${c.label} (${c.count})`))
      ),
      h('select', { className: 'plib-select', value: source, onChange: (e) => { setSource(e.target.value); setPage(1) } },
        ...SOURCE_OPTIONS.map(([value, label]) => h('option', { key: value || 'all', value }, label))
      ),
      h('select', { className: 'plib-select', value: sort, onChange: (e) => { setSort(e.target.value); setPage(1) } },
        ...SORT_OPTIONS.map(([value, label]) => h('option', { key: value, value }, label))
      ),
      h('button', { type: 'submit', className: 'plib-btn' }, '搜索')
    ),
    h('div', { className: loading ? 'plib-loading' : '' },
      items.length === 0
        ? h('div', { className: 'plib-empty' }, loading ? '加载中…' : '没有匹配的插件')
        : items.map((item) => h(PluginCard, { key: item.id, item, labels: labelMap }))
    ),
    pages > 1
      ? h('div', { className: 'plib-pager' },
          h('button', { type: 'button', className: 'plib-btn', disabled: page <= 1 || loading, onClick: () => setPage(page - 1) }, '上一页'),
          h('span', null, `第 ${page} / ${pages} 页`),
          h('button', { type: 'button', className: 'plib-btn', disabled: page >= pages || loading, onClick: () => setPage(page + 1) }, '下一页')
        )
      : null
  )
}

module.exports = {
  name: NS,
  inject: ['slots'],
  apply(ctx) {
    ctx.effect(() => {
      ctx.slots.inject('settings.section', () => ctx.slots.register({
        name: 'settings.section',
        id: NS,
        order: 91,
        label: () => '插件库',
        inject: () => ({}),
      }, function PluginLibrarySection() {
        return h(PluginLibraryPage)
      }))
    }, 'plugin-library: settings section')
  },
}

    return module.exports
  }
})
