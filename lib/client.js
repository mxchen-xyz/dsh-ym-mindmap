window.__ModuleLoader__.load({
  id: "dsh-ym-mindmap-dev",
  factory: function (require) {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

var __CODE__ = {};
var __MODS = {};
__CODE__["src/client/components/DrawioCanvasModal.jsx"] = function (module, exports, require) {
/**
 * dsh-ym-mindmap — drawio 画布（本地离线 draw.io 运行时，来自 vendor/drawio，约 31.4.5）。
 *
 * iframe = 本插件 host 的静态路由（/dsh-ym-mindmap/runtime/index.html?embed=1&proto=json&spin=1&offline=1&local=1&ui=min&libraries=1&configure=1&noExitBtn=1&saveAndExit=0）
 *   - 官方 JSON protocol：editor 发 {event:'configure'} → 回 {action:'configure', config:{compressXml:false,…}}
 *   - editor 发 {event:'init'} → 回 {action:'load', xml, autosave:1, title, fit:1, border:56, noExitBtn:1, saveAndExit:0}
 *   - editor 发 {event:'autosave'|'save', xml} → 350ms 防抖 → 带 baseVersion POST /drawio/save 写回工作区 .drawio
 *   - 只信同源 + event.source === iframe.contentWindow 的消息（参考 dsh-drawio）
 *   - 本地加载失败（runtime 缺失/404）→ 提示「draw.io 画布资源加载失败」，不做别的兜底
 *
 * 读：GET /dsh-ym-mindmap/drawio/read?workspaceId=&path= → { text, version }；存：POST /dsh-ym-mindmap/drawio/save（带 baseVersion 乐观锁）
 */
const { BASE } = require("../../shared/constants.js")
// ui=kennedy：完整编辑器（菜单栏、形状面板、格式面板都在）；ui=min 是极简模式。
const RUNTIME_URL = (dark) =>
  `${BASE}/runtime/index.html?embed=1&proto=json&spin=1&offline=1&local=1&ui=kennedy&lang=zh&libraries=1&configure=1&noExitBtn=1&saveAndExit=0&dark=${dark ? '1' : '0'}`

const LOAD_TIMEOUT_MS = 20000

/**
 * React 组件：DrawioCanvasModal({ React, modal:{path,text,version}, onClose, onSaved, saveText, saveWithVersion })
 * saveWithVersion(text, baseVersion) → Promise<{ok, version?, conflict?, error?}>
 */
function DrawioCanvasModal({ React, modal, onClose, onSaved, saveText, saveWithVersion }) {
  const h = React.createElement
  const [text, setText] = React.useState(modal.text || '')
  const [version, setVersion] = React.useState(modal.version || '')
  const [status, setStatus] = React.useState('正在加载 draw.io 画布…')
  const [ready, setReady] = React.useState(false)
  const [failed, setFailed] = React.useState('')
  const [conflict, setConflict] = React.useState(false)
  const frameRef = React.useRef(null)
  const timerRef = React.useRef(null)
  const liveTextRef = React.useRef(modal.text || '')
  const versionRef = React.useRef(modal.version || '')
  const timeoutRef = React.useRef(null)
  const readyRef = React.useRef(false)
  const srcRef = React.useRef(RUNTIME_URL(false))
  readyRef.current = ready
  versionRef.current = version

  // Esc 关闭
  React.useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose?.() }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  const persist = (nextText) => {
    setStatus('保存中…')
    const save = saveWithVersion
      ? saveWithVersion(nextText, versionRef.current)
      : Promise.resolve(saveText?.(nextText))
    Promise.resolve(save).then((r) => {
      if (!r || r.ok === false) {
        if (r && r.conflict) {
          setConflict(true)
          setStatus('文件已被外部修改（版本冲突）')
          return
        }
        setStatus('保存失败：' + ((r && r.error) || '')); return
      }
      if (r.version) { setVersion(r.version); versionRef.current = r.version }
      setStatus('已保存'); onSaved?.()
    }).catch((e) => setStatus('保存失败：' + String(e && e.message || e)))
  }
  const scheduleSave = (nextText) => {
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => persist(nextText), 350)
  }

  // 与 iframe 的 JSON protocol 通信（同源）
  React.useEffect(() => {
    const origin = window.location.origin
    const onMsg = (e) => {
      // 只信同源 + 同一个 iframe（参考 dsh-drawio 的校验）
      if (e.origin !== origin) return
      const win = frameRef.current && frameRef.current.contentWindow
      if (!win || e.source !== win) return
      let d = e.data
      if (typeof d === 'string') { try { d = JSON.parse(d) } catch { return } }
      if (!d || typeof d !== 'object') return
      if (d.event === 'configure') {
        // draw.io 在 configure=1 时先要一份配置（保持未压缩 XML 等）
        win.postMessage({ action: 'configure', config: { compressXml: false, enableCssDarkMode: true, defaultLibraries: 'general;uml;er;bpmn;flowchart;basic;arrows2', enabledLibraries: null } }, origin)
      } else if (d.event === 'init') {
        clearTimeout(timeoutRef.current)
        setReady(true); setFailed(''); setConflict(false); setStatus('draw.io 画布已就绪')
        win.postMessage({
          action: 'load', xml: liveTextRef.current, autosave: 1,
          title: String(modal.path || '').split('/').pop(),
          fit: 1, border: 56, maxFitScale: 1, noExitBtn: 1, saveAndExit: 0,
        }, origin)
      } else if ((d.event === 'autosave' || d.event === 'save') && typeof d.xml === 'string' && d.xml.trim()) {
        liveTextRef.current = d.xml
        setText(d.xml)
        setStatus('未保存')
        scheduleSave(d.xml)
        if (d.exit === true) onClose?.()
      } else if (d.event === 'exit' && d.modified === false) {
        onClose?.()
      }
    }
    window.addEventListener('message', onMsg)
    return () => window.removeEventListener('message', onMsg)
  }, [])

  // 超时没收到 init → 提示本地资源没加载起来（不换别的编辑器）
  React.useEffect(() => {
    timeoutRef.current = setTimeout(() => {
      if (!readyRef.current) { setFailed('draw.io 画布加载超时（本地运行时没有响应）'); setStatus('') }
    }, LOAD_TIMEOUT_MS)
    return () => clearTimeout(timeoutRef.current)
  }, [])

  // 冲突：重新载入磁盘版本
  const reloadFromDisk = async () => {
    try {
      setStatus('读取中…')
      const r = await fetch(`${BASE}/drawio/read?workspaceId=${encodeURIComponent(modal.workspaceId || '')}&path=${encodeURIComponent(modal.path || '')}`).then((x) => x.json())
      if (!r || r.ok === false) { setStatus('读取失败：' + ((r && r.error) || '')); return }
      liveTextRef.current = r.text; setText(r.text)
      setVersion(r.version || ''); versionRef.current = r.version || ''
      setConflict(false); setStatus('已载入最新版本')
      const win = frameRef.current && frameRef.current.contentWindow
      if (win) win.postMessage({ action: 'load', xml: r.text, autosave: 1, title: String(modal.path || '').split('/').pop(), fit: 1, border: 56, maxFitScale: 1, noExitBtn: 1, saveAndExit: 0 }, window.location.origin)
    } catch (e) { setStatus('读取失败：' + String(e && e.message || e)) }
  }

  const pageEl = h('div', { className: 'mmd-docpage mmd-drawio', role: 'dialog', 'aria-modal': 'true' },
    h('div', { className: 'mmd-docpage-hdr' },
      h('div', { className: 'mmd-docpage-title' }, '🧭 ', String(modal.path || '').split('/').pop()),
      h('span', { className: 'mmd-docpage-path' }, modal.path),
      h('span', { className: 'grow' }),
      conflict ? h('button', { className: 'primary', onClick: reloadFromDisk, title: '重新载入磁盘上的最新版本' }, '载入最新版本') : null,
      h('button', { className: 'mmd-docpage-close', title: '关闭 (Esc)', onClick: onClose }, '✕'),
    ),
    h('div', { className: 'mmd-drawio-embedbody', style: { position: 'relative', flex: 1, overflow: 'hidden', background: '#fff' } },
      failed
        ? h('div', { className: 'mmd-drawio-fail' },
            h('div', null, '⚠️ ' + failed),
            h('div', { className: 'mmd-drawio-fail-hint' }, '本地 draw.io 运行时资源没加载出来；请刷新页面重试，或检查插件 vendor/drawio 是否完整。'),
          )
        : h('iframe', { ref: frameRef, src: srcRef.current, title: 'draw.io editor', allow: 'clipboard-write; clipboard-read',
            style: { position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 } }),
    ),
    h('div', { className: 'mmd-docpage-foot' },
      h('span', { className: 'mmd-docpage-path' }, 'draw.io 本地画布（vendor/drawio 31.4.5，离线）· 编辑会自动保存回工作区 .drawio'),
      h('span', null, status || ''),
    ),
  )
  try { return typeof document !== 'undefined' && createPortal ? createPortal(pageEl, document.body) : pageEl } catch { return pageEl }
}

exports.RUNTIME_URL = RUNTIME_URL
exports.DrawioCanvasModal = DrawioCanvasModal;

};
__CODE__["src/client/components/DrawioFileViewer.jsx"] = function (module, exports, require) {
/**
 * dsh-ym-mindmap — draw.io 右侧栏文件查看器（对齐 dsh-drawio 的接入形态）。
 *
 * 通过 ctx.betterSidebar.registerFileViewer 把它注册为 `.drawio` 的查看器：
 * 在右侧文件树里点 `.drawio` 文件（或侧栏地址/聊天文件链接）→ better-sidebar 的 editor tab
 * 调用本查看器，而不是代码预览器。它不需要图钉/弹窗，就是右侧栏的标签页内容。
 *
 * iframe 走本插件 host 的本地离线运行时（vendor/drawio），不再访问 diagrams.net。
 */
const { BASE } = require("../../shared/constants.js")
const DRAWIO_VIEWER_ID = 'dsh-ym-mindmap:drawio'

const RUNTIME_URL = (dark) =>
  // ui=kennedy：完整编辑器（菜单栏 文件/编辑/查看/排列/…、左侧形状面板、右侧格式面板都在）。
  // ui=min 是极简模式，没有这些。侧栏太窄时 draw.io 会自己收起左右面板，把标签页拖出去即可全宽。
  `${BASE}/runtime/index.html?embed=1&proto=json&spin=1&offline=1&local=1&ui=kennedy&lang=zh&libraries=1&configure=1&noExitBtn=1&saveAndExit=0&dark=${dark ? '1' : '0'}`

const LOAD_TIMEOUT_MS = 20000

function readThemeDark() {
  try { return document.body && document.body.hasAttribute('data-ds-dark-theme') } catch { return false }
}

/** 通过 betterSidebar 的 load() 拿文件：拿到 text + version。 */
async function loadDiagram(React, scope, path, signal) {
  const q = new URLSearchParams({ path: String(path) })
  if (scope && scope.sessionId) q.set('sessionId', String(scope.sessionId))
  if (scope && scope.cwd) q.set('cwd', String(scope.cwd))
  if (scope && scope._workspaceId) q.set('workspaceId', String(scope._workspaceId))
  const url = `${BASE}/drawio/read?${q.toString()}`
  const res = await fetch(url, { signal }).then((x) => x.json())
  if (!res || res.ok === false) {
    // 让 better-sidebar 的 error UI 显示原因（例如文件不存在/工作区未知）。
    throw new Error((res && res.error) || '读取 .drawio 失败')
  }
  return { kind: 'ready', text: res.text ?? '', version: res.version || '', path, scope: { sessionId: scope && scope.sessionId, cwd: scope && scope.cwd } }
}

/**
 * 生成 better-sidebar 的 FileViewerDescriptor。
 * @param {object} React 插件运行时注入的 react 模块（createElement）
 */
function createDiagramViewerDescriptor(React) {
  return {
    id: DRAWIO_VIEWER_ID,
    title: '图表编辑器',
    exts: ['drawio'],
    priority: 10,
    fetchStrategy: 'custom',
    load: (path, scope, signal) => loadDiagram(React, scope, path, signal),
    component: (props) => React.createElement(DiagramViewer, Object.assign({ React }, props)),
  }
}

/**
 * 查看器组件：是在 better-sidebar tab body 内渲染的。
 * props 来自 FileViewerProps（ctx/scope/path/title/customData）。也兼容直接传 modal。
 */
function DiagramViewer(props) {
  const React = props.React
  const h = React.createElement
  const scope = props.scope || {}
  const data = props.customData || {}
  const path = props.path || data.path || ''
  const scopeQuery = new URLSearchParams({ path: String(path) })
  if (scope.sessionId) scopeQuery.set('sessionId', String(scope.sessionId))
  if (scope.cwd) scopeQuery.set('cwd', String(scope.cwd))
  const initialText = data.text ?? ''
  const initialVersion = data.version || ''
  const frameRef = React.useRef(null)
  const readyRef = React.useRef(false)
  const liveTextRef = React.useRef(initialText)
  const liveVersionRef = React.useRef(initialVersion)
  const timerRef = React.useRef(null)
  const saveRef = React.useRef({ running: false, pending: null })
  const conflictRef = React.useRef(false)

  const [status, setStatus] = React.useState('正在加载 draw.io 画布…')
  const [failed, setFailed] = React.useState('')
  const [conflict, setConflict] = React.useState(false)
  const [saved, setSaved] = React.useState(false)
  const [reloadKey, setReloadKey] = React.useState(0)
  const [saveAsOpen, setSaveAsOpen] = React.useState(false)
  const [saveAsName, setSaveAsName] = React.useState('')
  const [toolbarMsg, setToolbarMsg] = React.useState('')
  const [webapp, setWebapp] = React.useState(null)   // 编辑器资源状态 {phase,ready,received,total,message} | null=查询中
  const [webappAttempt, setWebappAttempt] = React.useState(0)

  // 顶部工具条上的相对路径（相对会话 cwd），路径本身作为 title 提示。
  const relPath = (() => {
    if (!path) return ''
    let p = String(path).replace(/\\/g, '/')
    const root = String(scope.cwd || '').replace(/\\/g, '/').replace(/\/+$/, '')
    if (root) {
      const fold = /^[A-Za-z]:/.test(root) ? (s) => s.toLowerCase() : (s) => s
      if (fold(p).startsWith(fold(root) + '/')) return p.slice(root.length + 1)
    }
    return p
  })()
  const baseDir = (() => {
    const i = relPath.lastIndexOf('/')
    return i > 0 ? relPath.slice(0, i) : 'docs/diagrams'
  })()

  /** 与 host 持久化（baseVersion 乐观锁）。 */
  const persist = React.useCallback((nextText) => {
    if (!path) { setFailed('缺少文件路径，无法保存'); return Promise.resolve(false) }
    if (conflictRef.current) return Promise.resolve(false)
    const sv = saveRef.current
    if (sv.running) { sv.pending = nextText; return Promise.resolve(false) }
    sv.running = true
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null }
    setStatus('保存中…'); setSaved(false); setToolbarMsg('')
    return fetch(`${BASE}/drawio/save`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId: scope.sessionId || '', cwd: scope.cwd || '', path, content: nextText, baseVersion: liveVersionRef.current || undefined }),
    }).then((x) => x.json()).then((r) => {
      if (!r || r.ok === false) {
        if (r && r.conflict) {
          conflictRef.current = true
          setConflict(true); setStatus('文件已被外部修改（有冲突）')
          return false
        }
        setStatus('保存失败：' + ((r && r.error) || ''))
        return false
      }
      if (r.version) liveVersionRef.current = r.version
      liveTextRef.current = nextText
      setStatus('已保存'); setSaved(true)
      return true
    }).catch((e) => { setStatus('保存失败：' + String(e && e.message || e)); return false })
      .finally(() => {
        sv.running = false
        const again = sv.pending
        sv.pending = null
        if (again !== null && !conflictRef.current) persist(again)
      })
  }, [scope.sessionId, scope.cwd, path])

  const scheduleSave = React.useCallback((nextText) => {
    if (conflictRef.current) return
    setStatus('未保存')
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => { timerRef.current = null; persist(nextText) }, 350)
  }, [persist])

  // 与 iframe 的 draw.io JSON 协议通信（同源）——结构沿用刚才的弹窗，但该组件不限位置。
  const onMsgRef = React.useRef(null)
  onMsgRef.current = (e) => {
    const origin = window.location.origin
    if (e.origin !== origin) return
    const win = frameRef.current && frameRef.current.contentWindow
    if (!win || e.source !== win) return
    let d = e.data
    if (typeof d === 'string') { try { d = JSON.parse(d) } catch { return } }
    if (!d || typeof d !== 'object') return

    if (d.event === 'configure') {
      // 注意：drawio 先发 configure，再等配置才 init；保持未压缩、暗色跟随 CSS
      win.postMessage(JSON.stringify({ action: 'configure', config: {
        lockdown: true, plugins: [], compressXml: false, autosaveDelay: 350,
        enableCssDarkMode: true, defaultLibraries: 'general;uml;er;bpmn;flowchart;basic;arrows2',
        enabledLibraries: null, preserveViewState: true, noAutoFocus: true,
        hideMenuItems: ['plugins', 'print'],
      } }), origin)
    } else if (d.event === 'init') {
      readyRef.current = true
      setFailed('')
      win.postMessage(JSON.stringify({ action: 'load', xml: liveTextRef.current, autosave: 1,
        title: String(path || '').split('/').pop(), dark: readThemeDark(), fit: 1, border: 24,
        maxFitScale: 1, noExitBtn: 1, saveAndExit: 0 }), origin)
      setStatus('已同步')
    } else if ((d.event === 'autosave' || d.event === 'save') && typeof d.xml === 'string' && d.xml.trim()) {
      liveTextRef.current = d.xml
      scheduleSave(d.xml)
      if (d.event === 'save') { if (timerRef.current) clearTimeout(timerRef.current); persist(d.xml) }
    }
  }

  React.useEffect(() => {
    const handler = (e) => onMsgRef.current && onMsgRef.current(e)
    window.addEventListener('message', handler)
    return () => window.removeEventListener('message', handler)
  }, [])

  // 超时提示
  React.useEffect(() => {
    const t = setTimeout(() => { if (!readyRef.current) setFailed('draw.io 画布加载超时（本地运行时没有响应）') }, LOAD_TIMEOUT_MS)
    return () => clearTimeout(t)
  }, [])

  // 离开时 flush 未保存的内容（非强制）
  React.useEffect(() => () => {
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null }
  }, [])

  // 编辑器资源（webapp）状态机：查询 → 未装则 POST 启动下载 → 轮询到 ready / error。
  React.useEffect(() => {
    let cancelled = false
    let timer
    let started = false
    const tick = async () => {
      try {
        const snap = await fetch(`${BASE}/drawio/webapp-status`, { method: started ? 'GET' : 'POST' }).then((x) => x.json())
        if (cancelled) return
        started = true
        if (!snap || snap.ok === false) { setWebapp({ phase: 'error', ready: false, received: 0, total: 0, message: (snap && snap.error) || '状态接口不可用' }); return }
        setWebapp(snap)
        if (snap.ready) return
        if (snap.phase === 'error') return
        timer = setTimeout(tick, 700)
      } catch (e) {
        if (!cancelled) setWebapp({ phase: 'error', ready: false, received: 0, total: 0, message: String(e && e.message || e) })
      }
    }
    setWebapp(null)
    tick()
    return () => { cancelled = true; if (timer) clearTimeout(timer) }
  }, [webappAttempt])

  // 冲突后从磁盘载入最新版本
  const reloadFromDisk = async () => {
    setStatus('读取中…')
    try {
      const r = await fetch(`${BASE}/drawio/read?${scopeQuery.toString()}`).then((x) => x.json())
      if (!r || r.ok === false) { setStatus('读取失败：' + ((r && r.error) || '')); return }
      liveTextRef.current = r.text ?? ''
      liveVersionRef.current = r.version || ''
      conflictRef.current = false
      setConflict(false)
      setStatus('已同步')
      setReloadKey((k) => k + 1)
    } catch (e) { setStatus('读取失败：' + String(e && e.message || e)) }
  }

  // 「新建」：在工作区 docs/diagrams/<name>.drawio 建一个空白图，建好后打开。
  const createDiagram = async () => {
    try {
      setToolbarMsg('')
      const q = new URLSearchParams({ sessionId: scope.sessionId || '', cwd: scope.cwd || '', path })
      const r = await fetch(`${BASE}/drawio/new`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId: scope.sessionId || '', cwd: scope.cwd || '', dir: 'docs/diagrams' }),
      }).then((x) => x.json())
      if (!r || r.ok === false) { setToolbarMsg('新建失败：' + ((r && r.error) || '')); return }
      const target = r.path
      if (props.ctx && props.ctx.betterSidebar && typeof props.ctx.betterSidebar.openFile === 'function') {
        props.ctx.betterSidebar.openFile({ sessionId: scope.sessionId || '', ...(scope.cwd ? { cwd: scope.cwd } : {}) }, target)
      } else {
        setToolbarMsg('已新建：' + target)
      }
    } catch (e) { setToolbarMsg('新建失败：' + String(e && e.message || e)) }
  }

  // 「另存为」：把当前画布 XML 写到 docs/diagrams/<name>.drawio。
  const saveAs = async () => {
    const name = saveAsName.trim().replace(/\.drawio$/iu, '')
    if (!name) return
    const target = `${baseDir}/${name}.drawio`
    try {
      setToolbarMsg('')
      const r = await fetch(`${BASE}/drawio/save`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId: scope.sessionId || '', cwd: scope.cwd || '', path: target, content: liveTextRef.current }),
      }).then((x) => x.json())
      if (!r || r.ok === false) { setToolbarMsg('另存为失败：' + ((r && r.error) || '')); return }
      setSaveAsOpen(false); setSaveAsName('')
      if (props.ctx && props.ctx.betterSidebar && typeof props.ctx.betterSidebar.openFile === 'function') {
        props.ctx.betterSidebar.openFile({ sessionId: scope.sessionId || '', ...(scope.cwd ? { cwd: scope.cwd } : {}) }, target)
      } else {
        setStatus('已保存到 ' + target)
      }
    } catch (e) { setToolbarMsg('另存为失败：' + String(e && e.message || e)) }
  }

  const saveLabel = conflict ? '有冲突'
    : status === '保存中…' ? '保存中…'
    : status === '已保存' ? '已保存'
    : status.indexOf('保存失败') === 0 ? '保存失败'
    : status === '未保存' ? '未保存'
    : (saved || readyRef.current) ? '已同步' : '已同步'
  const btnStyle = { font: 'inherit', padding: '2px 8px', cursor: 'pointer', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 6, background: 'var(--dsw-alias-bg-overlay)', color: 'var(--dsw-alias-label-primary)' }

  // 编辑器资源未就绪：下载进度面板（首次使用一次性下载，之后完全离线）。
  const fmtMB = (n) => (Number.isFinite(n) && n > 0 ? (n / 1048576).toFixed(1) + ' MB' : '—')
  const webappPanel = () => {
    if (webapp === null) {
      return h('div', { className: 'mmd-drawio-fail', style: { padding: 24 } },
        h('div', null, '正在检查图表编辑器资源…'),
      )
    }
    if (webapp.phase === 'error') {
      return h('div', { className: 'mmd-drawio-fail', style: { padding: 24 } },
        h('div', null, '⚠️ 编辑器资源不可用'),
        h('div', { className: 'mmd-drawio-fail-hint', style: { wordBreak: 'break-all' } }, webapp.message || '未知错误'),
        h('div', { className: 'mmd-drawio-fail-hint' }, '首次使用需要联网下载一次 draw.io 资源包（约 52MB）；下载后完全离线。请检查网络后重试。'),
        h('button', { type: 'button', style: btnStyle, onClick: () => setWebappAttempt((n) => n + 1) }, '重试'),
      )
    }
    const ratio = webapp.total > 0 ? Math.min(1, webapp.received / webapp.total) : 0
    const text = webapp.phase === 'downloading'
      ? `正在下载 draw.io 编辑器（${fmtMB(webapp.received)} / ${fmtMB(webapp.total)}）`
      : webapp.phase === 'verifying' ? '正在校验资源包完整性…'
      : webapp.phase === 'extracting' ? '正在解压编辑器资源…'
      : '正在准备图表编辑器…'
    return h('div', { className: 'mmd-drawio-fail', style: { padding: 24, alignItems: 'flex-start', textAlign: 'left' } },
      h('div', { style: { fontWeight: 600 } }, webapp.phase === 'downloading' ? '首次使用：正在下载图表编辑器' : '正在准备图表编辑器'),
      h('div', { style: { opacity: 0.85 } }, text),
      h('div', { style: { height: 6, borderRadius: 3, background: 'rgba(127,127,127,0.25)', overflow: 'hidden', width: '100%', maxWidth: 420 } },
        h('div', { style: { height: '100%', width: Math.round(ratio * 100) + '%', background: 'var(--dsw-alias-brand-primary, #3b6fe0)', transition: 'width 200ms linear' } }),
      ),
      h('div', { className: 'mmd-drawio-fail-hint' }, '资源包只下载一次，之后完全离线。图纸始终以 .drawio 文件保存在当前工作区。'),
    )
  }

  if (failed) {
    return h('div', { className: 'mmd-drawio-fail', style: { padding: 16, height: '100%', boxSizing: 'border-box' } },
      h('div', null, '⚠️ ' + failed),
      h('div', { className: 'mmd-drawio-fail-hint' }, '本地 draw.io 运行时资源没加载出来；请刷新页面重试，或检查插件 vendor/drawio 是否完整。'),
    )
  }

  // webapp 未就绪 → 渲染进度面板（不渲染 iframe）
  if (!webapp || !webapp.ready) {
    return h('div', { className: 'mmd-drawio-viewer', style: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, width: '100%' } },
      h('div', { className: 'mmd-drawio-toolbar', style: { display: 'flex', alignItems: 'center', gap: 8, padding: '4px 8px', fontSize: 12, borderBottom: '1px solid rgba(127,127,127,0.25)' } },
        h('span', { style: { fontWeight: 600, whiteSpace: 'nowrap' } }, '图表编辑器'),
        h('span', { style: { flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, title: path }, relPath || path),
      ),
      h('div', { style: { flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' } }, webappPanel()),
    )
  }

  const title = String(path || '').split('/').pop() || '图表编辑器'
  const headerButtons = [
    h('button', { key: 'new', type: 'button', style: btnStyle, onClick: createDiagram, title: '在工作区新建一张空白 draw.io 图' }, '新建'),
    h('button', { key: 'save', type: 'button', style: btnStyle, disabled: conflict, onClick: () => persist(liveTextRef.current), title: '立即保存 (Ctrl+S)' }, '保存'),
    h('button', { key: 'saveas', type: 'button', style: btnStyle, onClick: () => setSaveAsOpen((v) => !v), title: '另存为到工作区 docs/diagrams/ 下的新文件' }, '另存为'),
    h('button', { key: 'reload', type: 'button', style: btnStyle, onClick: reloadFromDisk, title: '放弃本地未保存的改动，重新载入磁盘版本' }, '重新加载'),
  ]

  return h('div', { className: 'mmd-drawio-viewer', style: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, width: '100%' } },
    h('div', { className: 'mmd-drawio-toolbar', style: { display: 'flex', alignItems: 'center', gap: 8, padding: '4px 8px', fontSize: 12, borderBottom: '1px solid rgba(127,127,127,0.25)' } },
      h('span', { style: { fontWeight: 600, whiteSpace: 'nowrap' } }, '图表编辑器'),
      h('span', { style: { flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, title: path }, relPath || path),
      h('span', { style: { opacity: 0.7, whiteSpace: 'nowrap' } }, saveLabel),
      ...headerButtons,
    ),
    conflict ? h('div', { className: 'mmd-drawio-conflict', style: { display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px', fontSize: 12, background: 'rgba(229,83,75,0.14)' } },
      h('span', { style: { flex: 1 } }, '⚠ 文件被外部修改过，本地改动尚未写入磁盘。'),
      h('button', { type: 'button', style: btnStyle, onClick: reloadFromDisk }, '放弃本地改动，读磁盘'),
      h('button', { type: 'button', style: btnStyle, onClick: () => { conflictRef.current = false; setConflict(false); persist(liveTextRef.current) } }, '用我的版本覆盖'),
    ) : null,
    saveAsOpen ? h('div', { className: 'mmd-drawio-saveas', style: { display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px', fontSize: 12, background: 'rgba(127,127,127,0.12)' } },
      h('span', null, '另存到 ' + baseDir + '/'),
      h('input', { value: saveAsName, onChange: (e) => setSaveAsName(e.target.value), placeholder: '文件名', style: { font: 'inherit', padding: '2px 6px', flex: 1, minWidth: 80 } }),
      h('span', null, '.drawio'),
      h('button', { type: 'button', style: btnStyle, onClick: saveAs, disabled: saveAsName.trim() === '' }, '确定'),
      h('button', { type: 'button', style: btnStyle, onClick: () => setSaveAsOpen(false) }, '取消'),
    ) : null,
    toolbarMsg ? h('div', { className: 'mmd-drawio-msg', style: { padding: '6px 8px', fontSize: 12, background: 'rgba(127,127,127,0.12)' } }, toolbarMsg) : null,
    h('div', { style: { position: 'relative', flex: 1, minHeight: 0, overflow: 'hidden', background: 'var(--dsw-alias-bg-base, #fff)' } },
      h('iframe', {
        key: reloadKey, ref: frameRef, src: RUNTIME_URL(readThemeDark()), title: 'draw.io editor: ' + title,
        allow: 'clipboard-write; clipboard-read', style: { position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 },
      }),
    ),
  )
}

module.exports.default = createDiagramViewerDescriptor;
exports.DRAWIO_VIEWER_ID = DRAWIO_VIEWER_ID;
exports.RUNTIME_URL = RUNTIME_URL;
exports.createDiagramViewerDescriptor = createDiagramViewerDescriptor;
exports.DiagramViewer = DiagramViewer;

};
__CODE__["src/client/components/DrawioNativeTab.jsx"] = function (module, exports, require) {
/**
 * dsh-ym-mindmap — 原生右侧栏降级通道（不依赖 dsh-better-sidebar）。
 *
 * 当 better-sidebar 不在时：
 *   - `ctx.sidebarRightTabs.register({ id, kind: 'drawio', patterns: [...], priority: 'extension', title })`
 *     让 DSH 原生右侧栏把 `dsh-resource://file/**` 里的 `.drawio` 地址交给我们的原生 tab 视图；
 *   - 再用 slots 注册 `sidebar.right.pane.tab` 和 `.tab.title`（key = tab id）渲染画布。
 *
 * 正文复用 DrawioFileViewer 的 DiagramViewer（同一个离线 iframe），这里只做地址/会话适配。
 */
const { DiagramViewer, RUNTIME_URL } = require("./DrawioFileViewer.jsx")
const { parseDrawioAddress, relativeToWorkspace, fileNameOfAddress } = require("../lib/drawioAddress.js")
const NATIVE_TAB_ID = 'dsh-ym-mindmap:drawio'
const NATIVE_TAB_KIND = 'drawio'

function h(React, type, props, ...children) {
  return React.createElement(type, props, ...children)
}

/** 从 sidebarRightTabs 注册参数。 */
function nativeTabDefinition() {
  return {
    id: NATIVE_TAB_ID,
    kind: NATIVE_TAB_KIND,
    // 整地址 glob 更长，能赢过 better-sidebar 的 `dsh-resource://file/**`（同 extension 带内按 pattern 长度排）。
    patterns: ['dsh-resource://file/**/*.drawio', '*.drawio'],
    priority: 'extension',
    title: (address) => fileNameOfAddress(address),
  }
}

/** tab 标题槽：只显示文件名。 */
function NativeDrawioTabTitle({ React, useTabInfo }) {
  let title = 'Draw.io'
  try {
    const info = typeof useTabInfo === 'function' ? useTabInfo() : undefined
    const tab = info && info.tab
    title = (tab && tab.title) || fileNameOfAddress((tab && tab.navigation && tab.navigation.address) || '') || 'Draw.io'
  } catch { /* ignore */ }
  return h(React, 'span', { style: { display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 'inherit' } }, '🧭 ', title)
}

/**
 * 原生右侧栏 tab 正文。
 * props 由 DSH 注入：{ React?, sessionId, useTabInfo, useSessions, ... }
 * 在 slot 注册的 inject 钩子里我们塞了 React；这里用 props.React 兜底。
 */
function NativeDrawioTabBody(props) {
  const React = props.React
  const info = typeof props.useTabInfo === 'function' ? props.useTabInfo() : undefined
  const tab = info && info.tab
  const rawAddress = tab && tab.navigation && tab.navigation.address
  const object = props.object
  const sessionId = props.sessionId || (object && object.sessionId) || ''
  const resource = React.useMemo(() => parseDrawioAddress(rawAddress, sessionId), [rawAddress, sessionId])

  // 取会话 cwd：优先 useSessions（DSH 根 hook），否则用 props 里可能给的 cwd，或 null。
  let cwd = props.cwd || ''
  if (!cwd && typeof props.useSessions === 'function') {
    try {
      // DSH 原生 tab 的 injected props 里可能带 useSessions（根 hook）；按 sessionId 取工作目录。
      const sel = (s) => {
        const id = (resource && resource.sessionId) || sessionId
        const p = s && s.projectionsBySession && s.projectionsBySession[id] && s.projectionsBySession[id].values
        const b = s && s.byId && s.byId[id]
        return (p && p.workingDirectory) || (b && ((b.projectionValues && b.projectionValues.workingDirectory) || b.cwd)) || ''
      }
      if (typeof props.useSessions.useSessions === 'function') cwd = props.useSessions.useSessions(sel) || ''
      else cwd = props.useSessions(sel) || ''
    } catch { /* ignore */ }
  }

  const effectiveSessionId = sessionId || (resource && resource.sessionId) || ''
  const titleText = (tab && tab.title) || fileNameOfAddress(rawAddress || '')
  let openPath = resource ? resource.path : ''
  let outside = false
  if (resource && resource.scope === 'absolute') {
    const rel = cwd ? relativeToWorkspace(resource.path, cwd) : null
    if (rel === null) outside = true
    else openPath = rel
  }

  if (!resource || !openPath) {
    return h(React, 'div', { className: 'mmd-drawio-fail', style: { padding: 16 } },
      h(React, 'div', null, '无法打开画板'),
      h(React, 'div', { style: { opacity: 0.7, marginTop: 6, fontSize: 12 } }, rawAddress ? ('无法解析 draw.io 文件地址：' + rawAddress) : '无法获取文件导航地址。'),
    )
  }
  if (outside) {
    return h(React, 'div', { className: 'mmd-drawio-fail', style: { padding: 16 } },
      h(React, 'div', null, '无法打开画板'),
      h(React, 'div', { style: { opacity: 0.7, marginTop: 6, fontSize: 12 } }, '该文件不在当前工作区内，画板只能打开工作区中的 .drawio 文件。'),
    )
  }

  return h(DiagramViewer, {
    React,
    scope: { sessionId: effectiveSessionId, cwd },
    path: openPath,
    title: titleText,
    customData: { kind: 'ready', text: '', version: '', path: openPath },
  })
}

/**
 * 注册原生右侧栏降级通道。ctx 需要是插件的 client context（有 slots / sidebarRightTabs）。
 * 返回一个整体 disposer。
 */
function registerNativeDrawioTab(ctx, React) {
  if (!ctx || typeof ctx.sidebarRightTabs?.register !== 'function') return () => {}
  const disposers = []
  try {
    disposers.push(ctx.sidebarRightTabs.register(nativeTabDefinition()))
  } catch (e) { /* 已存在同名 kind 等 → 跳过 */ }
  try {
    const slots = ctx.slots
    if (slots && typeof slots.inject === 'function') {
      disposers.push(slots.inject('sidebar.right.pane.tab', () => slots.register({
        name: 'sidebar.right.pane.tab',
        key: NATIVE_TAB_ID,
        inject: (sessionId) => ({ React, sessionId }),
      }, NativeDrawioTabBody)))
      disposers.push(slots.inject('sidebar.right.pane.tab.title', () => slots.register({
        name: 'sidebar.right.pane.tab.title',
        key: NATIVE_TAB_ID,
        inject: (sessionId) => ({ React, sessionId }),
      }, NativeDrawioTabTitle)))
    }
  } catch (e) { /* ignore */ }
  return () => { for (const d of disposers) { try { if (typeof d === 'function') d() } catch { /* ignore */ } } }
}

exports.DiagramViewer = DiagramViewer; exports.RUNTIME_URL = RUNTIME_URL; exports.nativeTabDefinition = nativeTabDefinition; exports.NativeDrawioTabBody = NativeDrawioTabBody; exports.NativeDrawioTabTitle = NativeDrawioTabTitle; exports.registerNativeDrawioTab = registerNativeDrawioTab; exports.NATIVE_TAB_ID = NATIVE_TAB_ID; exports.NATIVE_TAB_KIND = NATIVE_TAB_KIND
exports.NATIVE_TAB_ID = NATIVE_TAB_ID;
exports.NATIVE_TAB_KIND = NATIVE_TAB_KIND;
exports.nativeTabDefinition = nativeTabDefinition;
exports.NativeDrawioTabTitle = NativeDrawioTabTitle;
exports.NativeDrawioTabBody = NativeDrawioTabBody;
exports.registerNativeDrawioTab = registerNativeDrawioTab;

};
__CODE__["src/client/components/MindMapView.jsx"] = function (module, exports, require) {
/**
 * dsh-ym-mindmap — MindMapView（conversation.view 的主体）。
 *
 * 自绘 XMind 逻辑图画布（preview 移植）：
 *   - 布局：computeLayout / edgeSegments / segStyle（量 DOM 后摆绝对坐标）
 *   - 编辑：treeOps 纯函数 + history 撤销重做 + 键盘快捷键 + 拖拽换父级 → 防抖 POST /save
 *   - 导航：子导图点击前往（GET /map）+ 多级面包屑（pathStack）可点回退
 *   - 会话：点卡片 uiWorkspace.openSession；状态 4 态 + 「正在做什么」+ 5s 轮询
 *   - 绑定：右键挂文档（/list 或 URL）/ 绑会话 / 解绑 / 拖 .md 进节点
 */
const { BASE, TOOL_PREFIX } = require("../../shared/constants.js")
const { fileKindOf, FILE_KIND_LABEL, FILE_KIND_ICON } = require("../../shared/filekinds.js")
const { createPortal } = require("react-dom")
const { nodeHtml, nodeClassOf, flatten, bareRenameText, nodeColor } = require("../lib/mindmapModel.js")
const { computeLayout, edgeSegments, segStyle } = require("../lib/layout.js")
const { mdRender } = require("../lib/mdRender.js")
const { addChild, addSibling, addParent, renameNode, removeNode, toggleFold, reparent, findNode, cloneTree, isFolded } = require("../lib/treeOps.js")
const { createHistory } = require("../lib/history.js")
const { shortcutOf } = require("../lib/shortcuts.js")
const { stateOf: sessionStateOf } = require("../lib/sessionState.js")
const { sessionFileAddress } = require("../lib/fileAddress.js")
const { buildBranchPrompt, countSubtree } = require("../lib/branchPrompt.js")
const { mergeChildMapIntoParent } = require("../lib/mapMerge.js")
function isHttpUrl(url) { return /^https?:\/\//i.test(String(url ?? '')) }

async function loadWorkspaceMap(workspaceId) {
  const res = await fetch(`${BASE}/workspace?workspaceId=${encodeURIComponent(workspaceId)}`)
  return res.json()
}
async function createNewMap(workspaceId) {
  const res = await fetch(`${BASE}/new`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ workspaceId }) })
  return res.json()
}
async function saveMap(workspaceId, tree, mapId) {
  const payload = mapId ? { workspaceId, tree, mapId } : { workspaceId, tree }
  const res = await fetch(`${BASE}/save`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) })
  return res.json()
}
async function loadDocRaw(workspaceId, path) {
  const res = await fetch(`${BASE}/docraw?workspaceId=${encodeURIComponent(workspaceId)}&path=${encodeURIComponent(path)}`)
  return res.json()
}
async function saveDocRaw(workspaceId, path, content) {
  const res = await fetch(`${BASE}/docraw/save`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ workspaceId, path, content }) })
  return res.json()
}
async function loadChildMap(workspaceId, mapId) {
  const res = await fetch(`${BASE}/map?workspaceId=${encodeURIComponent(workspaceId)}&mapId=${encodeURIComponent(mapId)}`)
  return res.json()
}
async function createChildMap(workspaceId, title, mapId) {
  const body = mapId ? { workspaceId, title, mapId } : { workspaceId, title }
  const res = await fetch(`${BASE}/map/new`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  return res.json()
}
async function loadSessionActivity(sessionId) {
  const res = await fetch(`${BASE}/session-activity?sessionId=${encodeURIComponent(sessionId)}`)
  return res.json()
}
async function loadSessionMessages(sessionId, limit = 120) {
  const res = await fetch(`${BASE}/session-messages?sessionId=${encodeURIComponent(sessionId)}&limit=${limit}`)
  return res.json()
}
async function loadFilePreview(workspaceId, path) {
  const res = await fetch(`${BASE}/file-preview?workspaceId=${encodeURIComponent(workspaceId)}&path=${encodeURIComponent(path)}`)
  return res.json()
}
/** 新建本地 .md（POST /docraw/new）。path 相对工作区根；父目录自动建；已存在 → 400。 */
async function newDocFile(workspaceId, path, content) {
  const res = await fetch(`${BASE}/docraw/new`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ workspaceId, path, content }) })
  return res.json()
}
/** 新建文件夹（POST /folder/new）。 */
async function newFolder(workspaceId, path) {
  const res = await fetch(`${BASE}/folder/new`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ workspaceId, path }) })
  return res.json()
}

function viewStateOf(map) { return map && map.exists ? 'canvas' : 'empty' }

/** 从 useWorkspaces 快照（{items:[{workspaceId,title,sessionIds}]}）按 sessionId 找 workspaceId。 */
function workspaceIdFromSnapshot(snapshot, sessionId) {
  for (const w of (snapshot?.items ?? [])) if ((w.sessionIds ?? []).includes(sessionId)) return w.workspaceId ?? w.id ?? ''
  return ''
}
function workspaceIdFromSession(session, workspaces) {
  const cwd = session?.cwd ?? session?.workspacePath ?? ''
  const hit = (workspaces ?? []).find((w) => w.path === cwd)
  return hit ? hit.id : ''
}

/** 折叠：把 folded 节点的 children 临时藏掉（不动原树）。 */
function pruneFolded(node) {
  if (!node) return node
  const kids = isFolded(node) ? [] : (node.children ?? []).map(pruneFolded)
  return { ...node, children: kids }
}

// ─────────────────────────────────────────────────────────────
// React 组件
// ─────────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────
// 「从对话生成」发给新会话的那句提示词（带上 workspaceId + 结构约束）
// ─────────────────────────────────────────────────────────────

function genPrompt(workspaceId) {
  // dev 包的工具名带 TOOL_PREFIX（如 mindmap_dev_read），命名空间与正式包隔离。
  const T = TOOL_PREFIX || 'mindmap_'
  const wid = workspaceId ? `\nworkspaceId = ${workspaceId}（${T}* 工具直接传这个，不用再猜；也可以省略，工具会按本会话 cwd 自动解析）` : ''
  return [
    '请帮我用 mindmap 工具给当前工作区画一张思维导图。',
    wid,
    '步骤：',
    `1) 先 ${T}read 看现在的导图。exists=false（tree=null）就是还没有导图 → 从头建。`,
    `2) 用 ${T}doc_list 看工作区里的 .md 文档（很多时可传 dir 缩到某个子目录），靠它们归纳主题。`,
    '3) 结构：1 个主题 = 根节点；**一级分支 3–8 个**（按项目/主题分，不要按目录结构照抄）；每个分支 2–5 条要点。',
    '4) 关键文档可以挂到节点上：行尾写 %%doc:file:<相对工作区的路径>%%；别给每个文件都挂。',
    `5) 会话节点只列**未归档**的：先 ${T}session_list，取 archived=false 的；行尾写 %%session:<sessionId>%%。`,
    `6) 最后 ${T}save 写回 .dsh/mindmap.md（传 markdown 或 tree）。`,
    `写完可再 ${T}read 回读确认。`,
  ].join('\n')
}

function createMindMapView(React, extras = {}) {
  const h = React.createElement

  return function MindMapView(props) {
    const { sessionId, t } = props
    const [workspaceId, setWorkspaceId] = React.useState('')
    const [map, setMap] = React.useState(null)
    const [phase, setPhase] = React.useState('loading')
    const [tick, setTick] = React.useState(0)
    const [genNote, setGenNote] = React.useState('')
    const rootRef = React.useRef(null)

    // 遮住 DSH 的对话输入框：挂上 data-mindmap-active（同 workflow-lite 的做法）
    React.useLayoutEffect(() => {
      const host = rootRef.current && rootRef.current.closest && rootRef.current.closest('[data-conversation-content]')
      if (!host) return undefined
      host.setAttribute('data-mindmap-active', '')
      return () => { try { host.removeAttribute('data-mindmap-active') } catch { /* ignore */ } }
    }, [phase])

    const snapshot = typeof props.useWorkspaces === 'function' ? props.useWorkspaces((s) => s) : undefined
    // 实时会话状态（running / pendingInteraction / completionFailed）：DSH 的 useSessionStatus 根 hook
    const sessionStatus = typeof props.useSessionStatus === 'function' ? props.useSessionStatus((s) => s) : undefined
    React.useEffect(() => {
      const id = props.workspaceId || workspaceIdFromSnapshot(snapshot, sessionId || '')
      if (id) setWorkspaceId(id)
    }, [snapshot, sessionId])

    React.useEffect(() => {
      if (!workspaceId) return
      let alive = true
      setPhase('loading')
      ;(props.load ?? loadWorkspaceMap)(workspaceId).then((m) => {
        if (!alive) return
        setMap(m); setPhase(viewStateOf(m))
      }).catch(() => { if (alive) setPhase('error') })
      return () => { alive = false }
    }, [workspaceId, tick])

    const onCreate = () => {
      ;(props.createNew ?? createNewMap)(workspaceId).then(() => setTick((n) => n + 1))
    }
  const GEN_PROMPT = genPrompt(workspaceId)
  const onGenerate = async () => {
    try {
      if (!uiWorkspace || typeof uiWorkspace.connectWorkspace !== 'function') { setGenNote('当前没有 uiWorkspace 服务'); return }
      setGenNote('正在新建会话…')
      const sid = await uiWorkspace.connectWorkspace(workspaceId)
      if (typeof uiWorkspace.openSession === 'function') uiWorkspace.openSession(sid)
      const scoped = sessions && typeof sessions.scope === 'function' ? sessions.scope(sid) : undefined
      const conv = scoped && typeof scoped.get === 'function' ? scoped.get('conversation') : undefined
      if (!conv || typeof conv.send !== 'function') { setGenNote('会话已新建，但发送提示词失败：没有 conversation 服务'); return }
      await conv.send(GEN_PROMPT)
      setGenNote('已新建会话并发送提示词')
    } catch (e) { setGenNote('从对话生成失败：' + (e && e.message ? e.message : e)) }
  }

    const uiWorkspace = props.uiWorkspace || extras.uiWorkspace
    const sidebarRight = props.sidebarRight || extras.sidebarRight
    const betterSidebar = props.betterSidebar || extras.betterSidebar
    const uiConversation = props.uiConversation || extras.uiConversation
    const sessions = props.sessions || extras.sessions

    if (phase === 'loading') return h('div', { className: 'dsh-ym-mindmap-root', ref: rootRef }, h('div', { className: 'mmd-loading' }, '…'))
    if (phase === 'error') return h('div', { className: 'dsh-ym-mindmap-root', ref: rootRef }, '读取导图失败')
    if (phase === 'empty') {
      return h('div', { className: 'dsh-ym-mindmap-root', ref: rootRef },
        h(EmptyStateView, { React, onCreate, onGenerate, t }),
        genNote ? h('div', { className: 'mmd-toast' }, genNote) : null)
    }
    return h('div', { className: 'dsh-ym-mindmap-root', ref: rootRef },
      h(MindMapCanvas, { React, map, workspaceId, t, uiWorkspace, sidebarRight, betterSidebar, uiConversation, sessions, sessionStatus, sessionId, onReload: () => setTick((n) => n + 1) }))
  }
}

// ── 空状态（preview 的 #emptyState）─────────────────────────────
function EmptyStateView({ React, onCreate, onGenerate, t }) {
  const h = React.createElement
  return h('div', { className: 'mmd-empty', style: { position: 'absolute', inset: 0, zIndex: 6, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 14, textAlign: 'center' } },
    h('div', { style: { fontSize: 44 } }, '🧭'),
    h('div', { style: { fontSize: 16, fontWeight: 700, color: 'var(--dsw-alias-label-primary)' } }, '这个工作区还没有思维导图'),
    h('div', { style: { fontSize: 12.5, color: 'var(--dsw-alias-label-secondary)', lineHeight: 1.8 }, dangerouslySetInnerHTML: { __html: '一个工作区一张图 · 存在 <code>.dsh/mindmap.md</code><br>新建后会得到一张只有中心节点「新主题」的空导图' } }),
    h('div', { style: { display: 'flex', gap: 8, marginTop: 4 } },
      h('button', { style: { background: 'var(--dsw-alias-brand-primary)', color: '#fff', border: 'none', borderRadius: 8, padding: '8px 16px', fontSize: 13, cursor: 'pointer' }, onClick: onCreate }, '＋ 新建思维导图'),
      h('button', { style: { background: 'var(--dsw-alias-bg-overlay)', border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 8, padding: '8px 16px', fontSize: 13, cursor: 'pointer', color: 'var(--dsw-alias-label-primary)' }, onClick: onGenerate }, '从对话生成'),
    ),
    h('div', { style: { fontSize: 11.5, color: 'var(--dsw-alias-label-secondary)', opacity: 0.7 } }, '也可以直接问 AI：「帮我画一张思维导图」'),
  )
}

// ── 画布（preview 的 .canvas + .canvastop）──────────────────────
function MindMapCanvas({ React, map, workspaceId, t, uiWorkspace, sidebarRight, betterSidebar, uiConversation, sessions, sessionStatus, sessionId, onReload }) {
  const h = React.createElement
  const canvasRef = React.useRef(null)
  const worldRef = React.useRef(null)

  const [tree, setTree] = React.useState(map?.tree ?? null)
  const [pos, setPos] = React.useState({})
  const [edges, setEdges] = React.useState([])
  const [selected, setSelected] = React.useState(null)
  const [ctx, setCtx] = React.useState(null)   // {id,x,y}
  const [zoom, setZoom] = React.useState({ scale: 1, tx: 0, ty: 0 })
  const [docModal, setDocModal] = React.useState(null)  // {path, content, mode}
  const [fileModal, setFileModal] = React.useState(null) // {path, loading, data|error}（图片/Excel/PDF/Word 预览）
  const [sessModal, setSessModal] = React.useState(null) // {sessionId, loading, data|error}
  const [renaming, setRenaming] = React.useState(null)  // {id, value}
  const [panel, setPanel] = React.useState(null)       // {type:'doc'|'sess', nodeId}
  const [aiBusy, setAiBusy] = React.useState(false)
  const [aiError, setAiError] = React.useState('')
  const [mergeDialog, setMergeDialog] = React.useState(null)   // { mapId } | null（子导图重新拼接确认）
  const [mergeBusy, setMergeBusy] = React.useState(false)
  const [mergeError, setMergeError] = React.useState('')
  const [missing, setMissing] = React.useState(null)   // {nodeId, path}
  const [notice, setNotice] = React.useState('')
  const [exportState, setExportState] = React.useState(null) // {pct, text, error}
  const [pathStack, setPathStack] = React.useState([]) // [{mapId, title}]
  const [liveSessions, setLiveSessions] = React.useState(map?.sessions ?? [])
  const [activity, setActivity] = React.useState({})
  const dragRef = React.useRef(null)
  const saveTimer = React.useRef(null)
  const renameInputRef = React.useRef(null)
  const zoomRef = React.useRef(zoom)
  zoomRef.current = zoom
  // U3：布局模式「逻辑图（右展开）| 思维导图（左右两翼）」——按工作区记在 localStorage
  const layoutKey = `dsh-ym-mindmap:layout:${workspaceId || ''}`
  const [layoutMode, setLayoutMode] = React.useState(() => { try { return localStorage.getItem(layoutKey) === 'mind' ? 'mind' : 'logic' } catch { return 'logic' } })
  const changeLayoutMode = (m) => { try { localStorage.setItem(layoutKey, m) } catch { /* ignore */ } ; setLayoutMode(m) }

  const histRef = React.useRef(null)
  if (histRef.current === null) histRef.current = createHistory(map?.tree ?? null, 50)

  React.useEffect(() => {
    histRef.current = createHistory(map?.tree ?? null, 50)
    setTree(map?.tree ?? null)
    setSelected(null); setCtx(null); setPathStack([]); setNotice('')
    setSessModal(null)
    setLiveSessions(map?.sessions ?? [])
  }, [map])

  // D-02：改名框一弹出就全选一次（只在 renaming.id 变化时做，不能在每次重渲染都 select，否则连续打字每个字都被替换）
  React.useEffect(() => {
    const el = renameInputRef.current
    if (!el || !renaming) return
    try { el.focus(); el.select() } catch { /* ignore */ }
  }, [renaming?.id])

  // ── 编辑：commit / undo / redo / 防抖 save ──────────────────
  const scheduleSave = (nextTree) => {
    clearTimeout(saveTimer.current)
    // D-06：在子导图里就带 mapId 写回 <ws>/.dsh/mindmaps/<mapId>.md；在主图里照旧写 .dsh/mindmap.md
    const mapId = pathStack.length ? pathStack[pathStack.length - 1].mapId : undefined
    saveTimer.current = setTimeout(() => { saveMap(workspaceId, nextTree, mapId).catch(() => {}) }, 300)
  }
  const commit = (next) => {
    if (!next) return
    histRef.current.push(next)
    setTree(next)
    scheduleSave(next)
  }
  const doUndo = () => { if (!histRef.current.canUndo) return; const prev = histRef.current.undo(); setTree(prev); scheduleSave(prev) }
  const doRedo = () => { if (!histRef.current.canRedo) return; const next = histRef.current.redo(); setTree(next); scheduleSave(next) }

  const pickNewNode = (before, after) => {
    const ids = new Set(flatten(before).map((x) => x.node.id))
    const hit = flatten(after).find((x) => !ids.has(x.node.id))
    return hit ? hit.node : null
  }
  const doAddChild = (id) => {
    const next = addChild(tree, id)
    commit(next)
    const created = pickNewNode(tree, next)
    if (created) { setSelected(created.id); setRenaming({ id: created.id, value: created.text }) }
  }
  const doAddSibling = (id) => {
    const next = addSibling(tree, id)
    commit(next)
    const created = pickNewNode(tree, next)
    if (created) { setSelected(created.id); setRenaming({ id: created.id, value: created.text }) }
  }
  const doAddParent = (id) => {
    const next = addParent(tree, id)
    commit(next)
    const created = pickNewNode(tree, next)
    if (created) { setSelected(created.id); setRenaming({ id: created.id, value: created.text }) }
  }
  const doRename = (id) => { const n = findNode(tree, id); if (n) setRenaming({ id, value: bareRenameText(n.text) }) }
  const applyRename = () => {
    if (!renaming) return
    const text = String(renaming.value ?? '').trim() || '未命名'
    if (text !== findNode(tree, renaming.id)?.text) commit(renameNode(tree, renaming.id, text))
    setRenaming(null)
  }
  const doRemove = (id) => { commit(removeNode(tree, id)); setSelected(null) }
  const doToggleFold = (id) => commit(toggleFold(tree, id))
  const doUnbindDoc = (id) => {
    const next = cloneTree(tree); const n = findNode(next, id); if (!n) return
    n.docRef = null; n.markers = (n.markers ?? []).filter((m) => !/^doc:/.test(m))
    commit(next)
  }
  const doUnbindSess = (id) => {
    const next = cloneTree(tree); const n = findNode(next, id); if (!n) return
    n.sessionRef = null; n.markers = (n.markers ?? []).filter((m) => !/^session:/.test(m))
    commit(next)
  }
  const doUnbindMap = (id) => {
    const next = cloneTree(tree); const n = findNode(next, id); if (!n) return
    n.mapRef = null; n.markers = (n.markers ?? []).filter((m) => !/^(map:|map-summary:)/.test(m))
    commit(next)
  }
  const bindDocLocal = (nodeId, path, meta) => {
    const next = cloneTree(tree); const n = findNode(next, nodeId); if (!n) return
    n.docRef = { kind: 'local', path, ...(meta && meta.title ? { title: meta.title } : {}), ...(meta && meta.preview ? { preview: meta.preview } : {}) }; n.sessionRef = null; n.mapRef = null
    n.markers = (n.markers ?? []).filter((m) => !/^(doc:|session:|map:|map-summary:)/.test(m))
    commit(next)
  }
  const bindDocUrl = (nodeId, url, meta) => {
    if (!isHttpUrl(url)) { setNotice('只允许 http(s) 链接'); return }
    const next = cloneTree(tree); const n = findNode(next, nodeId); if (!n) return
    n.docRef = { kind: 'url', url, ...(meta && meta.title ? { title: meta.title } : {}), ...(meta && meta.preview ? { preview: meta.preview } : {}) }; n.sessionRef = null; n.mapRef = null
    n.markers = (n.markers ?? []).filter((m) => !/^(doc:|session:|map:|map-summary:)/.test(m))
    commit(next)
  }
  const bindSession = (nodeId, sessionId) => {
    const next = cloneTree(tree); const n = findNode(next, nodeId); if (!n) return
    n.sessionRef = { sessionId }; n.docRef = null; n.mapRef = null
    n.markers = (n.markers ?? []).filter((m) => !/^(doc:|session:|map:|map-summary:)/.test(m))
    commit(next)
  }
  // 新建子导图：POST /map/new → 拿到 mapId → 把节点挂上 mapRef（互斥，清 docRef/sessionRef）
  const doCreateChildMap = async (nodeId) => {
    const node = findNode(tree, nodeId)
    if (!node) return
    const title = bareRenameText(node.text) || '子主题'
    try {
      const r = await createChildMap(workspaceId, title)
      if (!r || r.ok === false || !r.mapId) { setNotice('创建子导图失败：' + ((r && r.error) || '未知错误')); return }
      const next = cloneTree(tree); const n = findNode(next, nodeId); if (!n) return
      n.mapRef = { mapId: r.mapId }
      n.docRef = null; n.sessionRef = null
      n.markers = (n.markers ?? []).filter((m) => !/^(doc:|session:|map:|map-summary:)/.test(m))
      commit(next)
      setNotice(`已创建子导图「${title}」（.dsh/mindmaps/${r.mapId}.md）→ 点卡片前往`)
    } catch (e) { setNotice('创建子导图失败：' + (e && e.message ? e.message : e)) }
  }

  // ── 会话状态 / 正在做什么 ─────────────────────────────────
  const sessionSnapOf = (sessionId) => {
    const hit = (liveSessions ?? []).find((s) => s.sessionId === sessionId)
    if (!hit) return 'archived'
    // 优先用 useSessionStatus 的实时状态（/workspace 的 sessionHeader 没有 running 字段，永远是旧快照）
    let st
    try { st = sessionStatus && typeof sessionStatus.get === 'function' ? sessionStatus.get(sessionId) : undefined } catch { /* ignore */ }
    if (st) {
      if (st.running === true) return 'running'
      if (st.pendingInteraction) return 'pending'
      if (st.completionFailed) return 'error'
      if (st.running === false) return 'idle'
    }
    return sessionStateOf(hit)
  }
  const sessionTitleOf = (sessionId) => (liveSessions ?? []).find((s) => s.sessionId === sessionId)?.title ?? ''
  const openSessionById = (sessionId) => {
    if (uiWorkspace && typeof uiWorkspace.openSession === 'function') { uiWorkspace.openSession(sessionId); return }
    try { window.dispatchEvent(new CustomEvent('mmd-open-session', { detail: sessionId })) } catch { /* ignore */ }
    setNotice('没有 uiWorkspace 服务，已派发 mmd-open-session 事件')
  }
  // 点会话节点 → 弹窗看这个会话的消息
  const openSessionModal = async (sessionId) => {
    setSessModal({ sessionId, loading: true })
    try {
      const j = await loadSessionMessages(sessionId)
      if (!j || j.ok === false) setSessModal({ sessionId, error: (j && j.error) || '读取会话失败' })
      else setSessModal({ sessionId, data: j })
    } catch (e) { setSessModal({ sessionId, error: String(e) }) }
  }
  // 点会话节点 → 用 DSH 自己的会话浮窗（官方的会话界面，同一套 Chat 视图）
  // 地址是 dsh-client-ui-subagent 的 sidebar chat：dsh-resource://subagentchat/session/<sessionId>
  const openSessionFloat = (sessionId) => {
    if (sidebarRight && typeof sidebarRight.openResource === 'function') {
      try {
        const wasExpanded = typeof sidebarRight.isExpanded === 'function' ? sidebarRight.isExpanded() : undefined
        sidebarRight.openResource(`dsh-resource://subagentchat/session/${encodeURIComponent(sessionId)}`)
        // 默认浮窗很小（380×300）：找到刚开的 tab，按窗口大小把它浮出来（float(tabId, rect)）。
        let tab
        try {
          const act = typeof sidebarRight.active === 'function' ? sidebarRight.active() : undefined
          if (act && act.kind === 'subagentchat') tab = act
          if (!tab) {
            const sid = sidebarRight.mounted && typeof sidebarRight.mounted.getSnapshot === 'function' ? sidebarRight.mounted.getSnapshot() : undefined
            const tabs = sid && typeof sidebarRight.tabsIn === 'function' ? (sidebarRight.tabsIn(sid) || []) : []
            tab = tabs.filter((t) => t && t.kind === 'subagentchat').slice(-1)[0]
          }
        } catch { /* ignore */ }
        if (tab && typeof sidebarRight.float === 'function') {
          const vw = window.innerWidth || 1280
          const vh = window.innerHeight || 800
          const width = Math.min(960, Math.max(560, Math.round(vw * 0.7)))
          const height = Math.min(760, Math.max(420, Math.round(vh * 0.78)))
          sidebarRight.float(tab.id, { x: Math.round((vw - width) / 2), y: Math.round((vh - height) / 2), width, height })
        }
        // openResource 的默认宿主是停靠侧栏（会展开右栏）；浮出来之后把自动展开的那一下收回去。
        if (wasExpanded === false && typeof sidebarRight.isExpanded === 'function' && sidebarRight.isExpanded() && typeof sidebarRight.toggleExpanded === 'function') sidebarRight.toggleExpanded()
        return true
      } catch (e) { setNotice('打不开会话浮窗：' + (e && e.message ? e.message : e)) }
    }
    return false
  }

  // 点 Word / Excel / txt 节点 → DSH 文档浮窗（已定方案 B）：
  //   openResource(file 地址) 先按停靠 tab 开 → 找刚开的 tab → float(tab.id, rect) 放大到 860×640 居中。
  // 注意：`float()` 只对停靠（host==='dock'）的 tab 生效（host!=='dock' 直接 return），
  // 所以不能一开始就 destination:'float'（那样是默认 380×300 的浮窗，再 float() 是空操作）。
  // TabRecord = { id, kind, contentId, title }，没有 address —— 资源 tab 的 contentId 就是地址本身。
  // openResource 抛错 / 不可用 → 返回 false，由调用方回落自家 FilePreviewModal（兜底）。
  const openFileFloat = (path) => {
    if (!sidebarRight || typeof sidebarRight.openResource !== 'function' || !sessionId) return false
    try {
      // dsh-resource://file/session/<sessionId>/<绝对路径>（DSH 0.4 要求绝对路径）
      const workspaceRoot = String(map?.path || '').replace(/[\\/]\.dsh[\\/].*$/, '')
      const addr = sessionFileAddress(sessionId, workspaceRoot, path)
      const wasExpanded = typeof sidebarRight.isExpanded === 'function' ? sidebarRight.isExpanded() : undefined
      sidebarRight.openResource(addr)   // 停靠开（会展开右栏），随后 float 出来
      let tab
      try {
        const act = typeof sidebarRight.active === 'function' ? sidebarRight.active() : undefined
        if (act && act.contentId === addr) tab = act
        if (!tab && typeof sidebarRight.tabsIn === 'function') {
          const tabs = sidebarRight.tabsIn(sessionId) || []
          tab = tabs.filter((x) => x && x.contentId === addr).slice(-1)[0]
        }
      } catch { /* ignore */ }
      if (tab && typeof sidebarRight.float === 'function') {
        const vw = window.innerWidth || 1280
        const vh = window.innerHeight || 800
        const w = Math.min(860, Math.round(vw * 0.92))
        const h = Math.min(640, Math.round(vh * 0.88))
        sidebarRight.float(tab.id, { x: Math.round((vw - w) / 2), y: Math.round((vh - h) / 2), width: w, height: h })
      }
      // 跟会话浮窗一样：openResource 默认会展开右栏，浮出来之后收回去
      if (wasExpanded === false && typeof sidebarRight.isExpanded === 'function' && sidebarRight.isExpanded() && typeof sidebarRight.toggleExpanded === 'function') sidebarRight.toggleExpanded()
      return true
    } catch (e) { return false }
  }

  // 点「在线 URL」文档节点 → 右侧 Sidebar 的 DSH 内置浏览器 tab（openTab('browser', { params: { url } })）。
  // 不开新窗口；内置浏览器不可用时退回 window.open。
  const openDocUrl = (url) => {
    if (!isHttpUrl(url)) { setNotice('只允许 http(s) 链接'); return }
    if (sidebarRight && typeof sidebarRight.openTab === 'function') {
      try { sidebarRight.openTab('browser', { params: { url } }); return } catch { /* fall through */ }
    }
    window.open?.(url, '_blank', 'noopener')
  }

  // 5s 轮询：会话状态 + 正在做什么（无订阅 API → 定时器）
  React.useEffect(() => {
    let alive = true
    const load = async () => {
      try {
        const m = await loadWorkspaceMap(workspaceId)
        if (!alive || !m || m.ok === false) return
        const ss = m.sessions ?? []
        setLiveSessions(ss)
        const next = {}
        await Promise.all(ss.map(async (s) => {
          try { const r = await loadSessionActivity(s.sessionId); if (r?.ok) next[s.sessionId] = r.activity || '' } catch { /* ignore */ }
        }))
        if (alive) setActivity(next)
      } catch { /* ignore */ }
    }
    load()
    const timer = setInterval(load, 5000)
    return () => { alive = false; clearInterval(timer) }
  }, [workspaceId])

  // ── 本地文档缩略（GET /thumb）→ docRef 的 title/preview ────
  const [thumbs, setThumbs] = React.useState({})
  React.useEffect(() => {
    if (!tree) return
    const paths = [...new Set(flatten(tree).filter((x) => x.node.docRef && x.node.docRef.kind !== 'url' && fileKindOf(x.node.docRef.path) === 'md').map((x) => x.node.docRef.path))]
    if (!paths.length) return
    let alive = true
    Promise.all(paths.map((p) => fetch(`${BASE}/thumb?workspaceId=${encodeURIComponent(workspaceId)}&path=${encodeURIComponent(p)}`).then((r) => r.json()).catch(() => null)))
      .then((list) => { if (!alive) return; const m = {}; list.forEach((t, i) => { if (t && t.ok !== false) m[paths[i]] = t }); setThumbs(m) })
    return () => { alive = false }
  }, [tree, workspaceId])

  // 折叠视图（隐藏 folded 节点的 children）+ 布局
  const visibleTree = React.useMemo(() => pruneFolded(tree), [tree])
  const flat = React.useMemo(() => flatten(visibleTree), [visibleTree])

  React.useLayoutEffect(() => {
    if (!tree || !worldRef.current) return
    // U3：world 上有 zoom 缩放（transform: scale），getBoundingClientRect 量出来是「缩放后」的尺寸 →
    // 要先除回 scale 才是真实节点尺寸，否则加节点后（zoom≠1 时）重排会把布局量歪（布局乱）。
    const zs = zoomRef.current?.scale || 1
    const m = (id) => {
      const el = worldRef.current.querySelector(`[data-id="${cssEsc(id)}"]`)
      const r = el ? el.getBoundingClientRect() : { width: 0, height: 0 }
      return { w: (r.width || 10) / zs, h: (r.height || 24) / zs }
    }
    const out = computeLayout({ root: visibleTree, flat, measure: m, mode: layoutMode })
    setPos(out.pos); setEdges(out.edges)
    if (out.issues && out.issues.length) setNotice(`布局检测：${out.issues.length} 处节点间距偏小`)
  }, [tree, layoutMode])

  // 初始 fit：用 useLayoutEffect（和上面的量尺寸同一个 commit，在浏览器绘制前把 zoom 设好，避免先以 scale=1 闪一帧再缩回）
  React.useLayoutEffect(() => { if (!canvasRef.current || Object.keys(pos).length === 0) return; fitView() }, [pos])

  // 缩放常量：下限 0.1（大图 fit 后可到 0.1+）、上限 3、每次 ×1.15 或 /1.15，避免加性步长在小子处相对步长过大。
  const ZOOM_MIN = 0.1
  const ZOOM_MAX = 3
  const clampZoom = (s) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, s))

  const fitView = () => {
    const cw = canvasRef.current?.clientWidth || 1200
    const ch = canvasRef.current?.clientHeight || 700
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9
    for (const { node } of flat) {
      const p = pos[node.id]; if (!p) continue
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y)
    }
    const bw = Math.max(300, maxX - minX + 400), bh = Math.max(200, maxY - minY + 300)
    const scale = Math.min(1, clampZoom(Math.min(cw / bw, ch / bh) * 0.9))
    setZoom({ scale, tx: 0, ty: 0 })
  }

  // ── 缩放/平移 ───────────────────────────────────────────────
  const onWheel = (e) => {
    e.preventDefault()
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15
    const s = clampZoom((zoomRef.current?.scale ?? zoom.scale) * factor)
    setZoom((z) => ({ ...z, scale: s }))
  }
  const onMouseDown = (e) => {
    if (e.target.closest('.md-node') || e.target.closest('.canvastop')) return
    dragRef.current = { x: e.clientX, y: e.clientY, tx: zoom.tx, ty: zoom.ty }
  }
  React.useEffect(() => {
    const move = (e) => { if (!dragRef.current) return; setZoom({ ...zoom, tx: dragRef.current.tx + (e.clientX - dragRef.current.x), ty: dragRef.current.ty + (e.clientY - dragRef.current.y) }) }
    const up = () => { dragRef.current = null }
    window.addEventListener('mousemove', move); window.addEventListener('mouseup', up)
    return () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up) }
  })

  // ── 点击分流 ────────────────────────────────────────────────
  const onCanvasClick = (e) => {
    const foldEl = e.target.closest && e.target.closest('[data-fold]')
    if (foldEl) { e.stopPropagation(); doToggleFold(foldEl.getAttribute('data-fold')); return }
    const plusEl = e.target.closest && e.target.closest('[data-plus]')
    if (plusEl) { e.stopPropagation(); doAddChild(plusEl.getAttribute('data-plus')); return }
    const nodeEl = e.target.closest('.md-node')
    if (!nodeEl) { setSelected(null); return }
    const id = nodeEl.getAttribute('data-id')
    const hit = e.target.closest('[data-mmd-node]')
    const n = findNode(tree, id)
    if (!n) return
    const k = kindOfNode(n)
    if (k === 'doc' && hit) {
      if (n.docRef.kind !== 'url') {
        const fk = fileKindOf(n.docRef.path)
        if (fk === 'drawio') openDrawio(n.docRef.path)
        else if (fk && fk !== 'md') openNonMdPreview(n.docRef.path)
        else openDoc(n.docRef.path, id)
      }
      else openDocUrl(n.docRef.url)
      return
    }
    if (k === 'sess' && hit) { if (!openSessionFloat(n.sessionRef.sessionId)) openSessionModal(n.sessionRef.sessionId); return }
    if (k === 'map' && hit) { gotoMap(n.mapRef.mapId); return }
    setSelected(id)
  }

  // 双击文本节点 → 出编辑框（改名弹窗）；doc/sess/map 卡片单击已分流，不接管
  const onCanvasDoubleClick = (e) => {
    if (e.target.closest && e.target.closest('[data-fold],[data-plus]')) return
    const nodeEl = e.target.closest && e.target.closest('.md-node')
    if (!nodeEl) return
    const id = nodeEl.getAttribute('data-id')
    const n = findNode(tree, id)
    if (!n) return
    const k = kindOfNode(n)
    if (k === 'doc' || k === 'sess' || k === 'map') return
    e.preventDefault(); e.stopPropagation()
    doRename(id)
  }

  const openDoc = async (path, nodeId) => {
    try {
      const r = await loadDocRaw(workspaceId, path)
      if (!r || r.ok === false || r.error) { setMissing({ nodeId: nodeId ?? null, path }); return }
      setDocModal({ path, content: r.text ?? '', mode: 'preview' })
    } catch { setMissing({ nodeId: nodeId ?? null, path }) }
  }
  // 图片 / Excel / PDF / Word → 文件预览弹窗
  const openFilePreview = async (path) => {
    setFileModal({ path, loading: true })
    try {
      const j = await loadFilePreview(workspaceId, path)
      if (!j || j.ok === false || j.error) setFileModal({ path, error: (j && j.error) || '读取失败' })
      else setFileModal({ path, data: j })
    } catch (e) { setFileModal({ path, error: String(e) }) }
  }
  // drawio 节点 → 右侧栏的 draw.io 编辑器（同 dsh-drawio：better-sidebar 的 .drawio 文件查看器）。
  // 首选 betterSidebar.openFile（会按 extension 找到我们的 viewer）；没装 better-sidebar 时退到 DSH 原生 sidebarRight.openResource。
  const openDrawio = (path) => {
    const workspaceRoot = String(map?.path || '').replace(/[\\/]\.dsh[\\/].*$/, '')
    // betterSidebar 可能是个 ref 包装（服务晚到/卸载时会被更新），解包取最新值。
    let bs = betterSidebar
    if (bs && typeof bs === 'object' && 'current' in bs) bs = bs.current
    if (!bs && typeof window !== 'undefined') bs = window.__betterSidebar
    if (bs && typeof bs.openFile === 'function') {
      try {
        bs.openFile({ sessionId: sessionId || '', ...(workspaceRoot ? { cwd: workspaceRoot } : {}) }, String(path))
        return
      } catch (e) { /* fall through */ }
    }
    // 没有 better-sidebar：走 DSH 原生右侧栏（sidebarRightTabs 会认领 *.drawio）。
    if (sidebarRight && typeof sidebarRight.openResource === 'function' && sessionId) {
      try {
        sidebarRight.openResource(sessionFileAddress(sessionId, workspaceRoot, path))
        return
      } catch (e) { /* fall through */ }
    }
    setNotice('打不开 draw.io 编辑器：请在右侧栏文件树点开 ' + String(path).split('/').pop())
  }
  // Word / Excel / txt：先走 DSH 文档浮窗（已定 B），openResource 不可用/抛错 → 回落自家 FilePreviewModal
  const openNonMdPreview = (path) => { if (openFileFloat(path)) return; openFilePreview(path) }
  // 丢失的文件 → 「＋ 新建此文件」：走 POST /docraw/new（同一个接口），成功后打开编辑页。
  // 若其实又存在了（400 文件已存在）→ 直接打开它。
  const createMissingDoc = async (m) => {
    if (!m || !m.path) return
    try {
      const fk = fileKindOf(m.path)
      const r = await newDocFile(workspaceId, m.path)
      if (r && r.ok === true) {
        setMissing(null)
        setNotice('已新建：' + (r.path || m.path))
        if (fk === 'drawio') openDrawio(r.path || m.path)
        else if (fk && fk !== 'md') openNonMdPreview(r.path || m.path)   // .xlsx→Excel 空表、.txt→文本（按后缀）
        else setDocModal({ path: r.path || m.path, content: `# ${String(m.path).split('/').pop().replace(/\.(md|markdown)$/i, '')}\n`, mode: 'edit' })
      } else if (r && /已存在/.test(String(r.error ?? ''))) {
        setMissing(null)
        if (fk === 'drawio') openDrawio(m.path)
        else if (fk && fk !== 'md') openNonMdPreview(m.path); else openDoc(m.path, m.nodeId)
      } else setNotice('新建失败：' + ((r && r.error) || '未知错误'))
    } catch (e) { setNotice('新建失败：' + (e && e.message ? e.message : e)) }
  }

  const onContextMenu = (e) => {
    const nodeEl = e.target.closest('.md-node'); if (!nodeEl) return
    e.preventDefault()
    const id = nodeEl.getAttribute('data-id')
    setSelected(id); setCtx({ id, x: e.clientX, y: e.clientY })
  }

  // ── 子导图导航 + 面包屑 ─────────────────────────────────────
  const gotoMap = async (mapId) => {
    if (!mapId) return
    if (pathStack.some((p) => p.mapId === mapId)) { setNotice('已在当前路径里，跳过（防循环）'); return }
    try {
      const r = await loadChildMap(workspaceId, mapId)
      if (!r || r.exists === false) { setNotice(`子导图不存在：${mapId}`); return }
      setPathStack([...pathStack, { mapId, title: r.tree?.text || mapId }])
      setTree(r.tree)
      histRef.current = createHistory(r.tree, 50)
      setSelected(null); setCtx(null)
    } catch { setNotice(`子导图读取失败：${mapId}`) }
  }
  const goCrumb = async (idx) => {
    if (idx < 0) { // 回根图：重新读，避免用最初 load 的旧 map.tree
      try {
        const m = await loadWorkspaceMap(workspaceId)
        const t = m?.tree ?? map?.tree ?? tree
        setPathStack([]); setTree(t); histRef.current = createHistory(t, 50); setSelected(null)
      } catch { setNotice('根图读取失败') }
      return
    }
    const target = pathStack[idx]
    if (!target) return
    try {
      const r = await loadChildMap(workspaceId, target.mapId)
      if (!r || r.exists === false) { setNotice(`子导图不存在：${target.mapId}`); return }
      setPathStack(pathStack.slice(0, idx + 1)); setTree(r.tree); histRef.current = createHistory(r.tree, 50); setSelected(null)
    } catch { setNotice('子导图读取失败') }
  }

  // U2：⟳ 重读「当前这张图」：主图和子导图走同一套就地重读（不整屏 loading、不动面包屑、不弹提示）。
  const reloadCurrent = async () => {
    try {
      if (!pathStack.length) {
        const m = await loadWorkspaceMap(workspaceId)
        if (!m || m.ok === false) { setNotice('重读失败'); return }
        setTree(m.tree ?? null); histRef.current = createHistory(m.tree ?? null, 50); setLiveSessions(m.sessions ?? [])
        setSelected(null); setCtx(null)
        return
      }
      const cur = pathStack[pathStack.length - 1]
      const r = await loadChildMap(workspaceId, cur.mapId)
      if (!r || r.exists === false) { setNotice(`子导图不存在：${cur.mapId}`); return }
      setTree(r.tree)
      histRef.current = createHistory(r.tree, 50)
      setSelected(null); setCtx(null)
    } catch { setNotice('重读失败') }
  }

  // ── 拖拽：节点换父级 / 拖 .md 文件 ─────────────────────────
  // 导出只读 HTML 工程（zip）：显示进度，成功后浏览器下载到「下载」文件夹
  // 从 uiConversation 取 ChatSnapshot（DSH ChatView 用的数据）→ 可 JSON 序列化
  const collectChatSnapshots = () => {
    const out = {}
    if (!uiConversation || typeof uiConversation.binding !== 'function') return out
    const ids = new Set()
    // 工作区的全部成员会话（含子导图里引用的）都试一遍，不只扫当前这张 tree
    for (const s of (liveSessions ?? [])) if (s && s.sessionId) ids.add(s.sessionId)
    for (const { node } of flatten(tree)) if (node.sessionRef && node.sessionRef.sessionId) ids.add(node.sessionRef.sessionId)
    for (const sid of ids) {
      try {
        const b = uiConversation.binding(sid)
        if (!b) continue
        try { if (typeof b.activate === 'function') b.activate('chat') } catch { /* ignore */ }
        const s = b.target('chat').getSnapshot()
        if (!s || !s.order) continue
        const nodes = []
        for (const k of s.order) {
          const n = s.nodes.get(k)
          if (!n || n.visibility === 'hidden') continue
          let data = null
          try { data = JSON.parse(JSON.stringify(n.data)) } catch { data = null }
          nodes.push({ key: n.key, kind: n.kind, data })
        }
        out[sid] = { order: nodes.map((n) => n.key), nodes }
      } catch { /* ignore */ }
    }
    return out
  }
  const startExport = () => {
    if (exportState && exportState.pct != null && exportState.pct < 100 && !exportState.error) return
    let p = 5
    setExportState({ pct: p, text: '打包中…' })
    const timer = setInterval(() => { p = Math.min(92, p + Math.max(1, Math.round((100 - p) * 0.06))); setExportState({ pct: p, text: '打包中…' }) }, 350)
    try {
      const xhr = new XMLHttpRequest()
      xhr.open('POST', `${BASE}/export-zip?workspaceId=${encodeURIComponent(workspaceId)}`)
      xhr.setRequestHeader('content-type', 'application/json')
      xhr.responseType = 'blob'
      xhr.onprogress = (e) => { if (e.lengthComputable && e.total) { clearInterval(timer); setExportState({ pct: Math.min(95, Math.round((e.loaded / e.total) * 100)), text: '下载中…' }) } }
      xhr.onload = () => {
        clearInterval(timer)
        if (xhr.status !== 200) { setExportState({ pct: 0, error: '导出失败' }); return }
        setExportState({ pct: 98, text: '保存中…' })
        const blob = xhr.response
        const cd = xhr.getResponseHeader('content-disposition') || ''
        const m = /filename="?([^\";]+)/i.exec(cd)
        const fname = m ? decodeURIComponent(m[1]) : 'dsh-ym-mindmap-export.zip'
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a'); a.href = url; a.download = fname
        document.body.appendChild(a); a.click(); a.remove()
        setTimeout(() => URL.revokeObjectURL(url), 2000)
        setExportState({ pct: 100, text: '已导出到下载文件夹' })
        setTimeout(() => setExportState(null), 2500)
      }
      xhr.onerror = () => { clearInterval(timer); setExportState({ pct: 0, error: '导出失败' }) }
      xhr.send(JSON.stringify({ chatSnapshots: collectChatSnapshots() }))
    } catch (e) { clearInterval(timer); setExportState({ pct: 0, error: String(e) }) }
  }

  const onDragStartNode = (e, id) => {
    try { e.dataTransfer.setData('application/x-mmd-node', id); e.dataTransfer.effectAllowed = 'move' } catch { /* ignore */ }
  }
  const onDragOverNode = (e) => { e.preventDefault(); try { e.dataTransfer.dropEffect = 'move' } catch { /* ignore */ } }
  const onDropOnNode = (e, targetId) => {
    e.preventDefault(); e.stopPropagation()
    const dt = e.dataTransfer
    let dragId = ''
    try { dragId = dt?.getData?.('application/x-mmd-node') || '' } catch { /* ignore */ }
    if (dragId) { if (dragId !== targetId) commit(reparent(tree, dragId, targetId)); return }
    const file = dt?.files?.[0]
    if (file) {
      if (!/\.(md|markdown)$/i.test(file.name)) { setNotice('只支持 .md 文件'); return }
      bindDocLocal(targetId, file.name)
    }
  }

  // ── 键盘快捷键 ─────────────────────────────────────────────
  React.useEffect(() => {
    const onKey = (e) => {
      if (docModal || fileModal || sessModal || ctx || panel || renaming || missing) return
      const act = shortcutOf(e)
      if (!act) return
      if (act === 'undo') { e.preventDefault(); doUndo(); return }
      if (act === 'redo') { e.preventDefault(); doRedo(); return }
      if (!selected) return
      e.preventDefault()
      if (act === 'addChild') doAddChild(selected)
      else if (act === 'addSibling') doAddSibling(selected)
      else if (act === 'addParent') doAddParent(selected)
      else if (act === 'rename') doRename(selected)
      else if (act === 'remove') doRemove(selected)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const doSetColor = (id, color) => {
    const next = cloneTree(tree); const n = findNode(next, id); if (!n) return
    n.markers = (n.markers ?? []).filter((m) => !/^color:/.test(m))
    if (color) n.markers.push('color:' + color)
    commit(next)
  }
  // 「AI 处理此分支」：自动组提示词 → 新建会话 → 把提示词作为第一条消息发出
  const sendAiBranch = async (node, requirement, trail) => {
    if (!node || aiBusy) return
    setAiError('')
    try {
      if (!uiWorkspace || typeof uiWorkspace.connectWorkspace !== 'function') { setAiError('当前没有 uiWorkspace 服务，无法新建会话'); return }
      const prompt = buildBranchPrompt(node, requirement, { path: trail, workspaceId })
      setAiBusy(true)
      const sid = await uiWorkspace.connectWorkspace(workspaceId)
      if (typeof uiWorkspace.openSession === 'function') uiWorkspace.openSession(sid)
      const scoped = sessions && typeof sessions.scope === 'function' ? sessions.scope(sid) : undefined
      const conv = scoped && typeof scoped.get === 'function' ? scoped.get('conversation') : undefined
      if (!conv || typeof conv.send !== 'function') {
        setAiError('会话已新建，但发送提示词失败：没有 conversation 服务')
        return
      }
      await conv.send(prompt)
      setPanel(null)
      setNotice('已新建会话并发送提示词（AI 会先读取该分支）')
    } catch (e) {
      setAiError('发送失败：' + (e && e.message ? e.message : e))
    } finally {
      setAiBusy(false)
    }
  }
  // 右键节点 → 是否能「重新拼接到原导图」，返回要拼的 mapId（没有则 ''）
  //   ① 当前在子图里、右键的是子图根（id === 'root'）→ 当前子图 pathStack 栈顶 mapId
  //   ② 右键的是挂着子导图的节点（node.mapRef）→ 那个 mapId
  const mergeMapIdFor = (nodeId) => {
    const n = findNode(tree, nodeId)
    if (!n) return ''
    if (pathStack.length && n.id === 'root') return String(pathStack[pathStack.length - 1].mapId || '')
    if (n.mapRef && n.mapRef.mapId) return String(n.mapRef.mapId)
    return ''
  }
  // 执行「重新拼接到原导图」：读主图 → 把子图整棵树并到挂载节点下 → 写回主图 → 回主图视图
  const doMergeChildMap = async (mapId, mode) => {
    if (!mapId || mergeBusy) return
    setMergeError('')
    try {
      setMergeBusy(true)
      clearTimeout(saveTimer.current)   // 先停掉挂起的防抖保存，避免与合并写主图打架
      const parent = await loadWorkspaceMap(workspaceId)
      if (!parent || parent.ok === false || !parent.tree) throw new Error('读取原导图失败')
      const child = await loadChildMap(workspaceId, mapId)
      if (!child || child.exists === false || !child.tree) throw new Error('读取子导图失败')
      const merged = mergeChildMapIntoParent(parent.tree, mapId, child.tree, { mode })
      if (!merged.ok) throw new Error(merged.error === 'no-parent-node' ? '原导图里找不到挂这个子导图的节点' : merged.error)
      const saved = await saveMap(workspaceId, merged.tree)
      if (saved && saved.ok === false) throw new Error(saved.error || '写入原导图失败')
      setTree(merged.tree)
      histRef.current = createHistory(merged.tree, 50)
      setPathStack([])
      setSelected(null)
      setCtx(null)
      setMergeDialog(null)
      setNotice(`已拼接 ${merged.added} 个节点 → 原导图`)
    } catch (e) {
      setMergeError('拼接失败：' + (e && e.message ? e.message : e))
    } finally {
      setMergeBusy(false)
    }
  }
  const onMenuAction = (act, arg) => {
    if (!ctx) return
    const id = ctx.id
    const n = findNode(tree, id)
    switch (act) {
      case 'setColor': doSetColor(id, arg); break
      case 'clearColor': doSetColor(id, ''); break
      case 'addChild': doAddChild(id); break
      case 'addSibling': doAddSibling(id); break
      case 'addParent': doAddParent(id); break
      case 'rename': doRename(id); break
      case 'remove': doRemove(id); break
      case 'toggleFold': doToggleFold(id); break
      case 'bindDoc': setPanel({ type: 'doc', nodeId: id }); break
      case 'bindSess': setPanel({ type: 'sess', nodeId: id }); break
      case 'createMap': doCreateChildMap(id); break
      case 'aiBranch': setPanel({ type: 'ai', nodeId: id }); break
      case 'mergeMap': if (arg) setMergeDialog({ mapId: String(arg), mode: 'asChild', title: (pathStack.length ? tree?.text : n?.text) || '' }); break
      case 'unbindDoc': doUnbindDoc(id); break
      case 'unbindSess': doUnbindSess(id); break
      case 'unbindMap': doUnbindMap(id); break
      case 'openDoc': if (n?.docRef) { if (n.docRef.kind === 'url') openDocUrl(n.docRef.url); else { const fk = fileKindOf(n.docRef.path); if (fk === 'drawio') openDrawio(n.docRef.path); else if (fk && fk !== 'md') openNonMdPreview(n.docRef.path); else openDoc(n.docRef.path, id) } } break
      case 'openSess': if (n?.sessionRef) openSessionById(n.sessionRef.sessionId); break
      case 'goMap': if (n?.mapRef) gotoMap(n.mapRef.mapId); break
      default: break
    }
  }

  if (!tree) return null

  const crumbs = [{ title: map?.title || '工作区', idx: -1 }]
  pathStack.forEach((p, i) => crumbs.push({ title: p.title, idx: i }))
  if (!pathStack.length) crumbs.push({ title: tree?.text || '思维导图', idx: null })
  const cwdText = String(map?.path || '').replace(/[\\/]\.dsh[\\/].*$/, '')

  // 改名框定位：贴到节点旁（节点 DOM 的 getBoundingClientRect），
  // 兜底用 pos + zoom 的换算；拿不到坐标时再退回画布中央，绝不压 tab 栏（D-01）。
  const renameBoxStyle = (id) => {
    const base = { position: 'fixed', zIndex: 200 }
    let r = null
    try {
      const el = worldRef.current && worldRef.current.querySelector(`[data-id="${cssEsc(id)}"]`)
      if (el && el.getBoundingClientRect) r = el.getBoundingClientRect()
    } catch { /* ignore */ }
    if (r && (r.width || r.height)) {
      const w = window.innerWidth || 1200
      const h = window.innerHeight || 800
      return { ...base, left: Math.max(12, Math.min(w - 260, r.left + r.width / 2)) + 'px', top: Math.min(h - 56, Math.max(44, r.bottom + 6)) + 'px', transform: 'translateX(-50%)' }
    }
    const p = pos[id]
    const cr = canvasRef.current && canvasRef.current.getBoundingClientRect ? canvasRef.current.getBoundingClientRect() : null
    if (p && cr) {
      const w = window.innerWidth || 1200
      const h = window.innerHeight || 800
      return { ...base, left: Math.max(12, Math.min(w - 260, cr.left + cr.width / 2 + zoom.tx + p.x * zoom.scale)) + 'px', top: Math.min(h - 56, Math.max(44, cr.top + cr.height / 2 + zoom.ty + p.y * zoom.scale + 24)) + 'px', transform: 'translateX(-50%)' }
    }
    return { ...base, left: '50%', top: '45%', transform: 'translate(-50%,-50%)' }
  }

  return h(React.Fragment, null,
    // 顶部：面包屑 + 重读；布局切换图标在面包屑下方竖排
    h('div', { className: 'canvastop' },
      h('div', { className: 'toprow' },
        h('div', { className: 'crumb' },
          crumbs.map((c, i) => (i > 0 ? h('span', { key: `s${i}`, className: 'sep' }, '›') : null)),
          crumbs.map((c, i) => c.idx === null
            ? h('b', { key: `c${i}` }, c.title)
            : h('button', { key: `c${i}`, className: 'crumb-btn', onClick: () => goCrumb(c.idx) }, c.title)),
          h('span', { className: 'file' }, pathStack.length ? `.dsh/mindmaps/${pathStack[pathStack.length - 1].mapId}.md` : '.dsh/mindmap.md')),
        h('button', { title: '重读', onClick: reloadCurrent }, '⟳'),
        // 缩放三按钮：放在 ⟳ 旁边（原来浮在右下角会被底部提示条挡住）
        h('span', { className: 'zoomrow' },
          h('button', { title: '放大', onClick: () => setZoom((z) => ({ ...z, scale: clampZoom(z.scale * 1.15) })) }, '＋'),
          h('button', { title: '适应画布', onClick: fitView }, '⤢'),
          h('button', { title: '缩小', onClick: () => setZoom((z) => ({ ...z, scale: clampZoom(z.scale / 1.15) })) }, '－'),
          h('span', { className: 'zoomval', title: '当前缩放比例', style: { fontSize: 11, opacity: 0.7, minWidth: 36, textAlign: 'right', userSelect: 'none' } }, Math.round(zoom.scale * 100) + '%'),
        ),
      ),
      // 面包屑下方、竖排的布局切换图标：逻辑图 / 思维导图
      h('div', { className: 'layoutdock' },
        h('button', { className: 'layicon' + (layoutMode === 'logic' ? ' on' : ''), title: '逻辑图（向右展开）', onClick: () => changeLayoutMode('logic') },
          h('svg', { width: 18, height: 18, viewBox: '0 0 18 18', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5 },
            h('rect', { x: 1, y: 7, width: 4, height: 4, rx: 1, fill: 'currentColor', stroke: 'none' }),
            h('path', { d: 'M5 9 H9 M9 4 V14 M9 4 H12 M9 9 H12 M9 14 H12', strokeLinecap: 'round' }),
            h('rect', { x: 12, y: 2, width: 4, height: 4, rx: 1 }),
            h('rect', { x: 12, y: 7, width: 4, height: 4, rx: 1 }),
            h('rect', { x: 12, y: 12, width: 4, height: 4, rx: 1 }),
          )),
        h('button', { className: 'layicon' + (layoutMode === 'mind' ? ' on' : ''), title: '思维导图（左右两翼）', onClick: () => changeLayoutMode('mind') },
          h('svg', { width: 18, height: 18, viewBox: '0 0 18 18', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5 },
            h('rect', { x: 7, y: 7, width: 4, height: 4, rx: 1, fill: 'currentColor', stroke: 'none' }),
            h('path', { d: 'M7 9 H5 M2 4 V14 M2 4 H5 M2 9 H5 M2 14 H5', strokeLinecap: 'round' }),
            h('path', { d: 'M11 9 H13 M13 4 H16 M13 9 H16 M13 14 H16 M13 4 V14', strokeLinecap: 'round' }),
          )),
      ),
    ),
    // 右上角：导出只读 HTML 工程
    h('div', { className: 'exportdock' },
      exportState
        ? h('button', { className: 'exportbtn' + (exportState.error ? ' err' : ''), disabled: exportState.pct != null && exportState.pct < 100 && !exportState.error, title: exportState.error || exportState.text },
            exportState.error ? '导出失败' : (exportState.pct >= 100 ? exportState.text : `导出中 ${exportState.pct == null ? '' : exportState.pct + '%'}`))
        : h('button', { className: 'exportbtn', onClick: startExport, title: '导出只读 HTML（zip）' }, '导出 HTML'),
    ),
    // 画布
    h('div', { className: 'canvas', ref: canvasRef, onWheel, onMouseDown, onClick: onCanvasClick, onDoubleClick: onCanvasDoubleClick, onContextMenu, style: { position: 'absolute', inset: 0 } },
      h('div', { className: 'world', ref: worldRef, style: { position: 'absolute', left: '50%', top: '50%', transformOrigin: '0 0', transform: `translate(${zoom.tx}px,${zoom.ty}px) scale(${zoom.scale})` } },
        ...edges.map((e, i) => edgeSegments(e).map((s, j) => { const st = segStyle(s); return st ? h('div', { key: `e${i}-${j}`, style: st }) : null }).flat(Infinity)),
        ...flat.map(({ node, depth }, i) => {
          const sState = node.sessionRef ? sessionSnapOf(node.sessionRef.sessionId) : undefined
          const th = node.docRef && node.docRef.kind !== 'url' && thumbs[node.docRef.path] ? thumbs[node.docRef.path] : undefined
          // U5：AI 缩略图存在 docRef.title / docRef.preview 里，优先于 /thumb 的本地缩略。
          const info = node.docRef && (th || node.docRef.title || node.docRef.preview) ? { ...(th || {}), ...(node.docRef.title ? { title: node.docRef.title } : {}), ...(node.docRef.preview ? { preview: node.docRef.preview } : {}) } : undefined
          const style = pos[node.id] ? { position: 'absolute', left: pos[node.id].x + 'px', top: pos[node.id].y + 'px', transform: 'translate(-50%,-50%)' } : {}
          const ncolor = nodeColor(node)
          if (ncolor && depth === 0) style.background = ncolor
          let html = nodeHtml(node, {
            depth,
            index: depth === 1 ? (visibleTree.children ?? []).indexOf(node) : 0,
            docInfo: info,
            sessionState: sState,
            sessionTitle: node.sessionRef ? sessionTitleOf(node.sessionRef.sessionId) : undefined,
            activity: node.sessionRef ? (activity[node.sessionRef.sessionId] || '') : undefined,
            sessionStatus: node.sessionRef && sessionStatus && typeof sessionStatus.get === 'function' ? sessionStatus.get(node.sessionRef.sessionId) : undefined,
            updatedAt: node.sessionRef ? ((liveSessions ?? []).find((s) => s.sessionId === node.sessionRef.sessionId)?.updatedAt ?? undefined) : undefined,
            cwd: cwdText,
          })
          const hasKids = isFolded(node) || (node.children ?? []).length > 0
          if (hasKids) html += `<span class="mmd-collapse${isFolded(node) ? ' in' : ''}" data-fold="${node.id}">${isFolded(node) ? '＋' : '−'}</span>`
          if (depth > 0) html += `<span class="plus" data-plus="${node.id}">＋</span>`
          return h('div', {
            key: node.id || i,
            'data-id': node.id,
            className: nodeClassOf(node, { depth, sessionState: sState }) + (selected === node.id ? ' sel' : ''),
            style,
            draggable: true,
            onDragStart: (e) => onDragStartNode(e, node.id),
            onDragOver: onDragOverNode,
            onDrop: (e) => onDropOnNode(e, node.id),
            dangerouslySetInnerHTML: { __html: html },
          })
        }),
      ),
      h('div', { className: 'hintbar' }, 'Enter 同级 · Tab 子节点 · Ctrl+Enter 父节点 · F2 改名 · Delete 删除 · 拖拽换父级 · Ctrl+Z 撤销 · 右键节点 → 菜单'),
    ),
    // 右键菜单
    ctx ? h(ContextMenuView, { React, node: findNode(tree, ctx.id), x: ctx.x, y: ctx.y, mergeMapId: mergeMapIdFor(ctx.id), onClose: () => setCtx(null), onAction: onMenuAction }) : null,
    // 文档弹窗
    docModal ? h(DocModalView, { React, workspaceId, modal: docModal, setModal: setDocModal, onSaved: () => reloadCurrent?.() }) : null,
    fileModal ? h(FilePreviewModal, { React, modal: fileModal, setModal: setFileModal }) : null,
    // 会话弹窗（点会话节点）
    sessModal ? h(SessionModalView, { React, modal: sessModal, setModal: setSessModal, sessionTitle: sessionTitleOf(sessModal.sessionId), onOpenSession: openSessionById }) : null,
    // 绑文档 / 绑会话 面板
    panel && panel.type === 'doc' ? h(BindDocPanel, { React, workspaceId, nodeId: panel.nodeId, current: findNode(tree, panel.nodeId)?.docRef ?? null, onPick: (p, meta) => { bindDocLocal(panel.nodeId, p, meta); setPanel(null) }, onPickUrl: (u, meta) => { bindDocUrl(panel.nodeId, u, meta); setPanel(null) }, onClose: () => setPanel(null) }) : null,
    panel && panel.type === 'sess' ? h(BindSessionPanel, { React, sessions: liveSessions, nodeId: panel.nodeId, onPick: (sid) => { bindSession(panel.nodeId, sid); setPanel(null) }, onClose: () => setPanel(null) }) : null,
    panel && panel.type === 'ai' ? (() => {
      const aiNode = findNode(tree, panel.nodeId)
      if (!aiNode) return null
      const trail = (() => { // 根 → 该节点的标题链
        const out = []
        const seek = (n, acc) => {
          const here = [...acc, bareRenameText(n.text) || '未命名']
          if (n.id === aiNode.id) { out.push(...here); return true }
          for (const c of n.children ?? []) if (seek(c, here)) return true
          return false
        }
        seek(tree, [])
        return out
      })()
      return h(AiBranchDialog, {
        React, node: aiNode,
        branchCount: countSubtree(aiNode),
        pathTitles: trail,
        busy: aiBusy,
        error: aiError,
        onClose: () => { if (!aiBusy) { setPanel(null); setAiError('') } },
        onSend: (requirement) => sendAiBranch(aiNode, requirement, trail),
      })
    })() : null,
    // 子导图重新拼接确认弹窗
    mergeDialog ? h(MergeChildMapDialog, {
      React,
      childTitle: mergeDialog.title || '',
      mode: mergeDialog.mode || 'asChild',
      setMode: (mode) => setMergeDialog((d) => (d ? { ...d, mode } : d)),
      busy: mergeBusy,
      error: mergeError,
      onClose: () => { if (!mergeBusy) { setMergeDialog(null); setMergeError('') } },
      onMerge: (mode) => doMergeChildMap(mergeDialog.mapId, mode),
    }) : null,
    // 改名输入
    renaming ? h('div', { className: 'mmd-rename', style: renameBoxStyle(renaming.id) },
      h('input', {
        autoFocus: true,
        value: renaming.value,
        onChange: (e) => setRenaming({ ...renaming, value: e.target.value }),
        onKeyDown: (e) => { if (e.key === 'Enter') { e.preventDefault(); applyRename() } else if (e.key === 'Escape') setRenaming(null) },
        // D-02：一弹出就全选（useEffect 里按 renaming.id 只 select 一次；不要用每次渲染新建的 ref 回调，否则每次打字都会重选）
        ref: renameInputRef,
        onFocus: (e) => { try { e.target.select() } catch { /* ignore */ } },
      }),
      h('button', { onClick: applyRename }, '确定'),
      h('button', { onClick: () => setRenaming(null) }, '取消'),
    ) : null,
    // 本地文档丢失提示
    missing ? h('div', { className: 'mmd-missing', style: { position: 'fixed', left: '50%', top: 40, transform: 'translateX(-50%)', zIndex: 210, display: 'flex', gap: 8, alignItems: 'center', background: 'var(--dsw-alias-bg-overlay)', padding: '8px 12px', borderRadius: 8, border: '1px solid var(--dsw-alias-border-l2)' } },
      h('span', null, `文件丢失：${missing.path}，是否解除绑定？`),
      h('button', { className: 'mmd-missing-new', onClick: () => createMissingDoc(missing) }, '＋ 新建此文件'),
      h('button', { onClick: () => { if (missing.nodeId) doUnbindDoc(missing.nodeId); setMissing(null) } }, '解除绑定'),
      h('button', { onClick: () => setMissing(null) }, '取消'),
    ) : null,
    notice ? h('div', { className: 'mmd-toast', style: { position: 'fixed', left: '50%', bottom: 54, transform: 'translateX(-50%)', zIndex: 210, background: 'var(--dsw-alias-bg-overlay)', padding: '6px 12px', borderRadius: 8, border: '1px solid var(--dsw-alias-border-l2)' }, onClick: () => setNotice('') }, notice) : null,
  )

  function kindOfNode(n) {
    if (n?.docRef) return 'doc'
    if (n?.sessionRef) return 'sess'
    if (n?.mapRef) return 'map'
    return 'plain'
  }
}

function cssEsc(s) { return String(s).replace(/["\\]/g, '\\$&') }

// ── 右键菜单（preview 的 #ctxmenu）────────────────────────────
function ContextMenuView({ React, node, x, y, onClose, onAction, mergeMapId }) {
  const h = React.createElement
  const [sub, setSub] = React.useState('')   // '' | 'palette'（二级菜单：节点主题色）
  const menuRef = React.useRef(null)
  const [pos, setPos] = React.useState({ left: x, top: y })
  const [placed, setPlaced] = React.useState(false)
  // 打开时一次性预判：按「当前菜单高度 + 展开色板的预留高度」算位置（不随内容变化重算）。
  // 底部放不下就往上翻；视口太矮则贴底留 8px。
  const MENU_FULL_BUDGET = 118   // 主题色展开后新增的高度预算（标题+色块两行+清除）
  const measure = () => {
    const el = menuRef.current
    if (!el) return
    const vw = window.innerWidth || 1200
    const vh = window.innerHeight || 800
    const mw = el.offsetWidth || 276
    const mh = (el.offsetHeight || 0) + MENU_FULL_BUDGET
    const left = Math.max(8, Math.min(x, vw - mw - 8))
    let top = y
    if (top + mh > vh - 8) top = Math.max(8, vh - mh - 8)
    setPos((p) => (p.left === left && p.top === top ? p : { left, top }))
    setPlaced(true)
  }
  React.useLayoutEffect(() => { measure() }, [])
  // D-05：菜单要能关掉 —— 点菜单外 / 按 Esc 都关闭（此前只能点菜单项）。
  React.useEffect(() => {
    const onDown = (e) => { if (!(e.target.closest && e.target.closest('.ctxmenu'))) onClose?.() }
    const onKey = (e) => { if (e.key === 'Escape') onClose?.() }
    document.addEventListener('mousedown', onDown, true)
    document.addEventListener('keydown', onKey, true)
    return () => { document.removeEventListener('mousedown', onDown, true); document.removeEventListener('keydown', onKey, true) }
  }, [])
  if (!node) return null
  const k = node?.docRef ? 'doc' : node?.sessionRef ? 'sess' : node?.mapRef ? 'map' : 'plain'
  const folded = isFolded(node)
  const colored = !!nodeColor(node)
  const docIsMd = k === 'doc' && ((fileKindOf(node.docRef.path) || 'md') === 'md') && node.docRef.kind !== 'url'
  const docIsUrl = k === 'doc' && node.docRef.kind === 'url'
  const openLabel = k === 'doc'
    ? (docIsUrl ? '在右侧浏览器打开' : (docIsMd ? '打开（预览 / 编辑）' : '预览文件'))
    : k === 'sess' ? '打开会话' : k === 'map' ? '前往该思维导图' : ''
  const openAct = k === 'doc' ? 'openDoc' : k === 'sess' ? 'openSess' : k === 'map' ? 'goMap' : ''

  // 菜单结构：顶部（特殊节点才有的“打开/前往”）→ 编辑 → 挂载 → 节点（主题色）→ 删除。
  // 每组是一串行：{ act, icon, label, kbd?, sub?, disabled?, danger?, accent? }
  const topRow = openAct ? [{ act: openAct, icon: k === 'doc' ? '👁' : k === 'sess' ? '↪' : '↗', label: openLabel, accent: true }] : null
  const editRows = [
    { act: 'rename', icon: '✎', label: '改名', kbd: 'F2' },
    { act: 'addChild', icon: '＋', label: '子节点', kbd: 'Tab' },
    { act: 'addSibling', icon: '＋', label: '同级', kbd: 'Enter' },
    { act: 'addParent', icon: '↥', label: '父节点', kbd: 'Ctrl+↵' },
    { act: 'toggleFold', icon: folded ? '＋' : '−', label: folded ? '展开' : '折叠' },
  ]
  const mountRows = [
    { act: 'bindDoc', icon: '📄', label: '挂文件…', disabled: k !== 'plain', note: k === 'doc' ? '已绑定' : k !== 'plain' ? '互斥' : '' },
    { act: 'bindSess', icon: '👤', label: '绑会话…', disabled: k !== 'plain', note: k === 'sess' ? '已绑定' : k !== 'plain' ? '互斥' : '' },
    { act: 'createMap', icon: '🧭', label: '新建子导图' },
  ]
  const unbindRow = k === 'doc' ? { act: 'unbindDoc', icon: '🔗', label: '解绑文档', danger: true }
    : k === 'sess' ? { act: 'unbindSess', icon: '🔗', label: '解绑会话', danger: true }
    : k === 'map' ? { act: 'unbindMap', icon: '🔗', label: '解绑子导图', danger: true } : null
  // 已绑定节点专用的一行（替换原来的「挂文件/绑会话」组）：
  //   · 解绑：挂文件/绑会话/子导图三类节点都有（重排菜单时漏渲染，这里补回）
  //   · 更换文档：在线 URL 或本地非 md 文件（图片/Excel/PDF/Word…）可用；
  //     本地 md 笔记请用顶部「打开（预览 / 编辑）」改正文
  const docReplaceRow = k === 'doc' && (docIsUrl || !docIsMd)
    ? [{ act: 'bindDoc', icon: '↻', label: '更换文档…', accent: true }] : []
  const unbindRows = unbindRow ? [unbindRow, ...docReplaceRow] : []
  const nodeRows = [
    { act: '__palette', icon: '🎨', label: '节点主题色' },
  ]
  // 「AI 处理此分支」只对**普通文本节点**且**非根节点**开放：
  //   文档 / 会话 / 子导图节点各有自己的入口（打开 / 前往）；根节点 = 整图，走「从对话生成」。
  const aiAllowed = k === 'plain' && node.id !== 'root'
  const aiRows = aiAllowed ? [{ act: 'aiBranch', icon: '✦', label: 'AI 处理此分支…', ai: true }] : []
  // 「重新拼接到原导图」：① 子图里右键子图根（id 为 root 且当前在子图里）② 主图里右键子导图节点
  const canMerge = !!mergeMapId
  const mergeRow = canMerge ? [{ act: 'mergeMap', icon: '⤵', label: '重新拼接到原导图', accent: true }] : []
  const dangerRow = { act: 'remove', icon: '🗑', label: '删除节点', kbd: 'Del', danger: true }

  const onClick = (e) => {
    const c = e.target.closest && e.target.closest('button[data-color]')
    if (c) { onAction('setColor', c.getAttribute('data-color')); onClose(); return }
    const b = e.target.closest && e.target.closest('button[data-act]')
    if (!b) return
    const act = b.getAttribute('data-act')
    if (act === '__palette') { setSub(sub === 'palette' ? '' : 'palette'); return }
    onAction(b.getAttribute('data-act'))
    onClose()
  }

  const rowEl = (r, i) => {
    const cls = 'mi' + (r.danger ? ' danger' : '') + (r.accent ? ' accent' : '') + (r.ai ? ' ai' : '') + (r.disabled ? ' disabled' : '')
    return h('button', { key: r.act + i, type: 'button', role: 'menuitem', className: cls, 'data-act': r.disabled ? undefined : r.act, disabled: !!r.disabled },
      h('span', { className: 'ic' }, r.icon),
      h('span', { className: 'lb' }, r.label),
      r.note ? h('span', { className: 'kb' }, r.note) : (r.kbd ? h('span', { className: 'kb' }, r.kbd) : null),
      r.sub ? h('span', { className: 'arrow' }, '▸') : null,
    )
  }
  // 横排小按钮（图标在上、文字在下）：编辑 / 挂载 / 交给 AI / 节点 都用它
  const tileEl = (r) => h('button', {
    key: r.act, type: 'button',
    className: 'mtile' + (r.danger ? ' danger' : '') + (r.accent ? ' accent' : '') + (r.ai ? ' ai' : '') + (r.disabled ? ' disabled' : '') + (r.on ? ' on' : ''),
    'data-act': r.disabled ? undefined : r.act,
    disabled: !!r.disabled,
    title: r.note ? `${r.label}（${r.note}）` : (r.kbd ? `${r.label} ${r.kbd}` : r.label),
  },
    h('span', { className: 'ti' }, r.icon),
    h('span', { className: 'tl' }, r.label),
    r.note ? h('span', { className: 'tn' }, r.note) : null,
  )
  // 节点主题色：点击后在菜单内（下方）展开色板，不走右侧浮层子菜单
  const paletteEl = sub === 'palette' ? h('div', { className: 'ctxpalette', key: 'palette' },
    h('div', { className: 'smh' }, '选一个节点主题色'),
    h('div', { key: 'pw', className: 'ctxswatch' },
      ['#e64553', '#fe640b', '#df8e1d', '#40a02b', '#209fb5', '#1e66f5', '#8839ef', '#ea76cb', '#dd7878', '#7287fd'].map((col) =>
        h('button', { key: col, type: 'button', 'data-color': col, title: col, className: 'ctxcolor', 'aria-label': col, style: { background: col } })),
    ),
    colored ? h('button', { key: 'pb', type: 'button', className: 'mi danger', 'data-act': 'clearColor' },
      h('span', { className: 'ic' }, '🚫'), h('span', { className: 'lb' }, '清除主题色')) : null,
  ) : null

  return h('div', { ref: menuRef, className: 'ctxmenu show', role: 'menu', style: { position: 'fixed', left: pos.left + 'px', top: pos.top + 'px', visibility: placed ? 'visible' : 'hidden' }, onClick },
    h('div', { className: 'ctxhead' },
      h('span', { className: 'dot' }),
      h('span', { className: 'nm' }, bareRenameText(node.text) || '未命名'),
    ),
    topRow ? h('div', { className: 'ctxgroup' },
      h('div', { className: 'sep' }),
      ...topRow.map(rowEl),
    ) : null,
    canMerge ? h('div', { className: 'ctxgroup' },
      h('div', { className: 'sep' }),
      ...mergeRow.map(rowEl),
    ) : null,
    h('div', { className: 'ctxgroup' }, h('div', { className: 'sep' }), h('div', { className: 'mh' }, '编辑'), h('div', { className: 'mmenu-row', role: 'group', 'aria-label': '编辑动作' }, ...editRows.map(tileEl))),
    // 挂载组：普通节点 → 挂文件 / 绑会话 / 新建子导图；已绑定节点 → 解绑（+ 在线/非 md 文档的「更换文档…」）
    (unbindRows.length
      ? h('div', { className: 'ctxgroup' }, h('div', { className: 'sep' }), h('div', { className: 'mh' }, '挂载'), h('div', { className: 'mmenu-row', role: 'group', 'aria-label': '挂载' }, ...unbindRows.map(rowEl)))
      : h('div', { className: 'ctxgroup' }, h('div', { className: 'sep' }), h('div', { className: 'mh' }, '挂载'), h('div', { className: 'mmenu-row', role: 'group', 'aria-label': '挂载' }, ...mountRows.map(tileEl)))),
    aiAllowed ? h('div', { className: 'ctxgroup' }, h('div', { className: 'sep' }), h('div', { className: 'mh' }, '交给 AI'), h('div', { className: 'mmenu-row', role: 'group', 'aria-label': '交给 AI' }, ...aiRows.map(tileEl))) : null,
    h('div', { className: 'ctxgroup' }, h('div', { className: 'sep' }), h('div', { className: 'mh' }, '节点'), h('div', { className: 'mmenu-row', role: 'group', 'aria-label': '节点' }, ...nodeRows.map(tileEl))),
    paletteEl,
    h('div', { className: 'ctxgroup' }, h('div', { className: 'sep' }), rowEl(dangerRow, 0)),
  )
}

// ── 挂文件面板（U5：两列 tab「本地文件 / 在线 URL」+ AI 缩略图 + loading）───────
// 本地文件 = 可折叠目录树 + 搜索（命中自动展开祖先）+ 新建 md 文件 / 新建文件夹。
// current（可选）= 该节点当前绑定的 docRef（更换文档时用于「回填」原 URL / 原标题 / 原预览）。
//   · 当前是本地文件 → 默认停在「本地文件」tab，并预选原路径、回填原标题/预览（不自动重读，避免覆盖手工改的内容）
//   · 当前是在线 URL → 默认停在「在线 URL」tab，并回填原 URL、原标题、原预览
// 标题与缩略图预览（summary）都可人工改后再保存；AI 可用 mindmap_doc_update_meta 改同样的字段。
function BindDocPanel({ React, workspaceId, nodeId, current, onPick, onPickUrl, onClose }) {
  const h = React.createElement
  const cur = current && typeof current === 'object' ? current : null
  const curIsUrl = !!cur && cur.kind === 'url'
  const [tab, setTab] = React.useState(curIsUrl ? 'url' : 'local')
  const [entries, setEntries] = React.useState(null)
  const [dirs, setDirs] = React.useState([])
  const [q, setQ] = React.useState('')
  const [collapsed, setCollapsed] = React.useState({})   // { path: true } 折叠着的目录
  const [url, setUrl] = React.useState(curIsUrl ? String(cur.url || '') : '')
  const [picked, setPicked] = React.useState(!curIsUrl && cur?.path ? String(cur.path) : '')
  const [loading, setLoading] = React.useState(false)
  const [summary, setSummary] = React.useState(null)   // {title, summary, via}
  const [title, setTitle] = React.useState(cur && cur.title ? String(cur.title) : '')
  const [pvw, setPvw] = React.useState(cur && cur.preview ? String(cur.preview) : '')
  const [error, setError] = React.useState('')
  const [newOpen, setNewOpen] = React.useState('')      // '' | 'file' | 'folder' | 'menu'
  const [newKind, setNewKind] = React.useState('md')   // 'md' | 'word' | 'excel' | 'text'
  const [newPath, setNewPath] = React.useState('')
  const [newErr, setNewErr] = React.useState('')
  const [busy, setBusy] = React.useState(false)

  // 新建文件 4 种类型（草图 §2 类型选择 popover）
  const NEW_KINDS = [
    { id: 'md', ico: '📄', name: 'Markdown 文档', desc: '默认，弹编辑页', ext: '.md' },
    { id: 'word', ico: '📝', name: 'Word 文档', desc: '建空文档', ext: '.docx' },
    { id: 'excel', ico: '📊', name: 'Excel 表格', desc: '建空工作簿', ext: '.xlsx' },
    { id: 'drawio', ico: '🧭', name: 'Draw.io 图表', desc: '建空图，点开在右侧画布编辑', ext: '.drawio' },
    { id: 'text', ico: '📃', name: '纯文本 txt', desc: '', ext: '.txt' },
  ]
  const kindInfo = NEW_KINDS.find((k) => k.id === newKind) || NEW_KINDS[0]

  const load = () => {
    let alive = true
    fetch(`${BASE}/list?workspaceId=${encodeURIComponent(workspaceId)}`).then((r) => r.json())
      .then((j) => { if (alive) { setEntries(j.entries ?? []); setDirs(j.dirs ?? []) } })
      .catch(() => { if (alive) { setEntries([]); setDirs([]) } })
    return () => { alive = false }
  }
  React.useEffect(load, [workspaceId])

  const read = async (payload) => {
    setLoading(true); setSummary(null); setError('')
    try {
      const r = await fetch(`${BASE}/doc-summary`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ workspaceId, ...payload }) })
      const j = await r.json()
      if (!j || j.ok === false) { setError(j?.error || '读取失败'); return }
      setSummary({ title: j.title || '', summary: j.summary || '', via: j.via || '' })
      // AI / 本地兜底读出来的标题与预览 → 填进输入框，可再人工改
      setTitle(j.title || '')
      setPvw(j.summary || '')
    } catch (e) { setError(String(e)) } finally { setLoading(false) }
  }
  const pickLocal = (p) => { setPicked(p); read({ path: p }) }
  const readUrl = () => { const u = url.trim(); if (!u) return; setPicked(''); read({ url: u }) }
  // 更换文档（回填了原 URL/原路径）时：没重新读也能保存（只改标题/预览的人）；新挂时必须先读取一次。
  const hasTarget = tab === 'local' ? !!picked : isHttpUrl(url.trim())
  // 「目标没变」才能用已保存的标题/预览直接保存；换了文件或 URL → 必须先「读取文档」重新生成缩略图。
  const sameTarget = !!cur && (cur.kind === 'url'
    ? (tab === 'url' && isHttpUrl(url.trim()) && String(cur.url || '').trim() === url.trim())
    : (tab === 'local' && !!picked && String(cur.path || '') === picked))
  const canSave = !!hasTarget && !loading && (!!summary || sameTarget)
  const saveLabel = cur ? '保存更改' : '保存并挂到节点'
  const save = () => {
    if (!canSave) return
    const meta = { title: title.trim(), preview: pvw.trim() }
    if (tab === 'local' && picked) onPick(picked, meta)
    else if (tab === 'url') onPickUrl(url.trim(), meta)
  }
  // 切 tab：清掉上一 tab 的「读取结果」，但标题/预览输入框保留（更换文档时回填的原标题/原预览不丢）
  const switchTab = (id) => { if (id !== tab) { setTab(id); setSummary(null); setError('') } }
  const tabBtn = (id, label) => h('button', { key: id, className: 'bp-tab' + (tab === id ? ' on' : ''), onClick: () => switchTab(id) }, label)
  const toggleDir = (path) => setCollapsed((c) => { const n = { ...c }; if (n[path]) delete n[path]; else n[path] = true; return n })

  // 新建文件（4 类型）/ 新建文件夹：成功后重新拉树，新文件自动读到缩略图（待保存）。
  const createNew = async () => {
    const raw = newPath.trim()
    if (!raw || busy) return
    setBusy(true); setNewErr('')
    try {
      const mode = newOpen  // 'file' | 'folder'
      const body = mode === 'file' ? { workspaceId, path: raw, kind: newKind } : { workspaceId, path: raw }
      const r = await fetch(`${BASE}/${mode === 'folder' ? 'folder/new' : 'docraw/new'}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      const j = await r.json()
      if (!j || j.ok === false) { setNewErr(j?.error || '新建失败'); return }
      setNewOpen(''); setNewPath(''); setNewErr('')
      load()                                   // 重新拉树
      if (mode === 'file') pickLocal(j.path)   // 新文件选中 → 读缩略图 → 「保存并挂到节点」
    } catch (e) { setNewErr(String(e)) } finally { setBusy(false) }
  }
  // 点「＋ 新建文件」→ 开/关类型选择 popover；选一种 → 进入输入行
  const pickNewKind = (id) => { setNewKind(id); setNewOpen('file'); setNewErr(''); setNewPath('') }

  // q 非空：只显示路径命中的文件，祖先目录强制展开（不理会 collapsed）。
  const ql = q.trim().toLowerCase()
  const matches = (path) => !ql || path.toLowerCase().includes(ql)
  const highlight = (name, path) => {
    if (!ql) return name
    const i = path.toLowerCase().indexOf(ql)
    if (i < 0) return name
    const off = path.length - name.length
    const s = Math.max(0, i - off), e = Math.min(name.length, i - off + ql.length)
    if (e <= s) return name
    return [name.slice(0, s), h('b', { key: 'hl', style: { color: 'var(--dsw-alias-brand-primary)' } }, name.slice(s, e)), name.slice(e)]
  }
  // 目录树 → 扁平行 [{type:'dir'|'file', depth, name, path, count, open}]
  const rows = []
  const hasMatchIn = (d) => (d.files ?? []).some((f) => matches(f.path)) || (d.children ?? []).some((c) => hasMatchIn(c))
  const walk = (d, depth) => {
    const hasMatch = ql ? hasMatchIn(d) : true
    if (ql && !hasMatch) return
    const open = ql ? true : !collapsed[d.path]
    rows.push({ type: 'dir', depth, name: d.name, path: d.path, count: d.count ?? 0, open })
    if (!open) return
    for (const c of d.children ?? []) walk(c, depth + 1)
    for (const f of d.files ?? []) { if (matches(f.path)) rows.push({ type: 'file', depth: depth + 1, name: f.name, path: f.path }) }
  }
  for (const d of dirs ?? []) walk(d, 0)
  const rootFiles = (entries ?? []).filter((e) => !String(e.path).includes('/') && matches(e.path))
  const totalFiles = (entries ?? []).filter((e) => matches(e.path)).length
  const totalDirs = (() => { let n = 0; const cnt = (ds) => { for (const d of ds ?? []) { n += 1; cnt(d.children) } }; cnt(dirs); return n })()

  return h('div', { className: 'mmd-bindpanel', 'data-mmd-panel': 'doc' },
    h('div', { className: 'bp-hdr' }, cur ? '更换文档' : '挂文件'),
    h('div', { className: 'bp-tabs' }, tabBtn('local', '本地文件'), tabBtn('url', '在线 URL')),
    // 中段全部装进可滚动容器：内容再长也只滚中段，底部「取消/挂载」始终可见
    h('div', { className: 'bp-scroll' },
    tab === 'local'
      ? h('div', { className: 'bp-zone' },
          h('input', { className: 'bp-input', placeholder: '搜索当前工作区的文件…', value: q, onChange: (e) => setQ(e.target.value) }),
          h('div', { className: 'bp-toolbar' },
            h('button', { className: 'bp-tbtn' + ((newOpen === 'file' || newOpen === 'menu') ? ' on' : ''), onClick: () => { const n = newOpen === 'menu' ? '' : 'menu'; setNewOpen(n); setNewErr(''); setNewPath('') } }, '＋ 新建文件 ▾'),
            h('button', { className: 'bp-tbtn' + (newOpen === 'folder' ? ' on' : ''), onClick: () => { setNewOpen(newOpen === 'folder' ? '' : 'folder'); setNewErr(''); setNewPath('') } }, '＋ 新建文件夹')),
          newOpen === 'menu' ? h('div', { className: 'bp-typemenu' },
            h('div', { className: 'bp-tm-h' }, '新建哪种文件？'),
            NEW_KINDS.map((k) => h('button', { key: k.id, className: 'bp-tm-row', onClick: () => pickNewKind(k.id) },
              h('span', { className: 'bp-tm-ico' }, k.ico),
              h('span', { className: 'bp-tm-t' }, k.name,
                k.desc ? h('span', { className: 'bp-tm-d' }, ' · ' + k.desc) : null),
              h('span', { className: 'bp-tm-ext' }, k.ext))))
            : null,
          newOpen === 'file' || newOpen === 'folder' ? h('div', null,
            newOpen === 'file'
              ? h('div', { className: 'bp-hint' }, '新建' + kindInfo.name + ' · 相对路径（如 notes/周报）')
              : null,
            h('div', { className: 'bp-inline-new' },
              newOpen === 'file' ? h('span', { className: 'bp-tm-ico' }, kindInfo.ico) : null,
              h('input', { className: 'bp-input', autoFocus: true, placeholder: newOpen === 'folder' ? '新文件夹名（可带相对路径），如 notes/2026-12' : '相对路径，如 notes/周报', value: newPath, onChange: (e) => setNewPath(e.target.value), onKeyDown: (e) => { if (e.key === 'Enter') createNew() } }),
              h('button', { className: 'bp-btn primary', onClick: createNew, disabled: busy || !newPath.trim() }, newOpen === 'folder' ? '创建' : '创建并挂上')),
            newOpen === 'file' ? h('div', { className: 'bp-hint' }, '📁 会自动建：' + (newPath.includes('/') ? newPath.slice(0, newPath.lastIndexOf('/')) + '/' : '（当前目录）') + '　｜　后缀省略 → 自动补 ' + kindInfo.ext) : null,
            newErr ? h('div', { className: 'bp-hint err' }, '新建失败：' + newErr) : null) : null,
          h('div', { className: 'bp-tree' },
            entries === null ? h('div', { className: 'bp-empty' }, '加载中…') : null,
            rows.map((r) => r.type === 'dir'
              ? h('div', { key: 'd:' + r.path, className: 'bp-trow bp-tdir', style: { paddingLeft: 6 + r.depth * 16 }, onClick: () => toggleDir(r.path), title: r.path },
                  h('span', { className: 'bp-tw' }, r.open ? '▾' : '▸'),
                  h('span', { className: 'bp-ico' }, '📁'),
                  h('span', { className: 'bp-nm' }, r.name),
                  h('span', { className: 'bp-cnt' }, String(r.count)))
              : h('button', { key: 'f:' + r.path, className: 'bp-trow bp-tfile' + (picked === r.path ? ' on' : ''), style: { paddingLeft: 6 + r.depth * 16 + 14 }, onClick: () => pickLocal(r.path), title: r.path },
                  h('span', { className: 'bp-tw' }), h('span', { className: 'bp-ico' }, '📄'), h('span', { className: 'bp-nm' }, highlight(r.name, r.path)))),
            rows.length === 0 && rootFiles.length === 0 && entries !== null
              ? h('div', { className: 'bp-empty' }, ql ? '没有匹配的文件' : '这个工作区还没有文件，可以点「＋ 新建文件」')
              : null,
            rootFiles.map((e) => h('button', { key: 'f:' + e.path, className: 'bp-trow bp-tfile' + (picked === e.path ? ' on' : ''), style: { paddingLeft: 20 }, onClick: () => pickLocal(e.path), title: e.path },
              h('span', { className: 'bp-tw' }), h('span', { className: 'bp-ico' }, '📄'), h('span', { className: 'bp-nm' }, highlight(e.name, e.path))))),
          h('div', { className: 'bp-treefoot' }, ql ? `命中 ${totalFiles} 个文件` : `共 ${totalFiles} 个文件 · ${totalDirs} 个文件夹`))
      : h('div', { className: 'bp-zone' },
          h('textarea', { className: 'bp-input', placeholder: 'https://…', value: url, onChange: (e) => { setUrl(e.target.value); setSummary(null); setError('') }, rows: 2 }),
          h('div', { className: 'bp-foot', style: { padding: 0 } }, h('button', { className: 'bp-btn', onClick: readUrl, disabled: loading || !url.trim() || !isHttpUrl(url.trim()), title: isHttpUrl(url.trim()) ? '读取该网址并生成缩略图' : '只允许 http(s) 链接' }, '读取文档 →'))),
    loading ? h('div', { className: 'bp-loading' }, '正在读取文档并生成 AI 缩略图…') : null,
    error ? h('div', { className: 'bp-loading', style: { color: 'var(--dsw-alias-state-error-primary)' } }, '读取失败：' + error) : null,
    // 标题 + 缩略图预览：人工可改；读取文档 → AI 生成后自动回填，也可由 AI 工具（mindmap_doc_update_meta）改同样的字段
    h('div', { className: 'bp-card bp-meta-card', 'data-mmd-meta': 'doc' },
      h('div', { className: 'bp-ct' }, '节点卡片' + (summary ? (summary.via === 'local' ? '（本地兜底）' : '（AI 生成）') : (cur ? '（沿用已保存的标题 / 预览）' : ''))),
      h('div', { className: 'bp-meta-row' },
        h('label', { className: 'bp-meta-lbl' }, '标题'),
        h('input', { className: 'bp-input bp-meta-input', 'data-mm-input': 'doc-title', placeholder: summary?.title || '标题（留空则用文件名）', value: title, onChange: (e) => setTitle(e.target.value), spellCheck: false }),
      ),
      h('div', { className: 'bp-meta-row' },
        h('label', { className: 'bp-meta-lbl' }, '缩略图预览'),
        h('textarea', { className: 'bp-input bp-meta-input', 'data-mm-input': 'doc-preview', placeholder: summary?.summary || '给节点卡片的一句预览（留空则用正文前两行）', value: pvw, onChange: (e) => setPvw(e.target.value), rows: 2, spellCheck: false }),
      ),
    )),
    h('div', { className: 'bp-foot' },
      h('button', { className: 'bp-btn', onClick: onClose }, '取消'),
      h('button', { className: 'bp-btn primary', onClick: save, disabled: !canSave }, saveLabel)),
  )
}

// ── 绑会话面板（U6：只列本工作区 + 显示会话标题，不显示 id）────────────
function BindSessionPanel({ React, sessions, nodeId, onPick, onClose }) {
  const h = React.createElement
  const list = sessions ?? []
  const stateText = (s) => (s.running ? '运行中' : s.pending ? '等你确认' : s.lastAgentError ? '出错' : '空闲')
  const stateCls = (s) => (s.running ? 'running' : s.pending ? 'waiting' : s.lastAgentError ? 'error' : '')
  return h('div', { className: 'mmd-bindpanel', 'data-mmd-panel': 'sess' },
    h('div', { className: 'bp-hdr' }, '绑会话 · 当前工作区'),
    h('div', { className: 'bp-list' },
      list.length
        ? list.map((s) => h('button', { key: s.sessionId, className: 'bp-row', onClick: () => onPick(s.sessionId), title: s.sessionId },
            h('span', { className: 'bp-title' }, h('span', { className: 'bp-dot ' + stateCls(s) }), s.title || '未命名会话'),
            h('span', { className: 'bp-sub' }, stateText(s))))
        : h('div', { className: 'bp-empty' }, '当前工作区没有可选会话')),
    h('div', { className: 'bp-foot' }, h('button', { className: 'bp-btn', onClick: onClose }, '取消')),
  )
}

// ── AI 处理此分支（弹窗：节点名 + 「你想让 AI 做什么？」 + 取消 / 发给 AI）────
// 提示词只含节点身份 + 用户要求 + 约束；分支内容由 AI 自己用 mindmap_read 读。
function AiBranchDialog({ React, node, branchCount, pathTitles, busy, error, onSend, onClose }) {
  const h = React.createElement
  const [text, setText] = React.useState('')
  const taRef = React.useRef(null)
  const name = bareRenameText(node?.text) || '未命名节点'
  React.useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose?.() }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [busy])
  React.useEffect(() => { try { taRef.current && taRef.current.focus() } catch { /* ignore */ } }, [])
  const canSend = !!text.trim() && !busy
  const send = () => { if (canSend) onSend(text.trim()) }
  return h('div', { className: 'mmd-bindpanel mmd-aidialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'AI 处理此分支' },
    h('div', { className: 'bp-hdr' }, '✦ AI 处理此分支'),
    h('div', { className: 'bp-ai-node' },
      h('span', { className: 'bp-ai-nm' }, '节点：', h('b', null, name)),
      h('span', { className: 'bp-ai-count' }, `分支 ${branchCount} 个节点`),
    ),
    h('div', { className: 'bp-ai-body' },
      h('label', { className: 'bp-ai-label' }, '你想让 AI 做什么？'),
      h('textarea', {
        ref: taRef,
        className: 'bp-input bp-ai-input',
        rows: 4,
        placeholder: '例：按这些节点补一份实施方案，别改我原来的标题；或：把这几个分支合并成一个更清晰的分类',
        value: text,
        disabled: busy,
        onChange: (e) => setText(e.target.value),
        onKeyDown: (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send() } },
      }),
      h('div', { className: 'bp-hint' }, '必填。AI 会先读取这个节点下面所有节点，再结合你的要求执行。'),
      error ? h('div', { className: 'bp-hint bp-hint-err' }, error) : null,
    ),
    h('div', { className: 'bp-foot' },
      h('button', { className: 'bp-btn', onClick: onClose, disabled: busy }, '取消'),
      h('button', { className: 'bp-btn primary', onClick: send, disabled: !canSend }, busy ? '正在发送…' : '发给 AI'),
    ),
  )
}

// ── 子导图「重新拼接到原导图」确认弹窗 ─────────────────────────
function MergeChildMapDialog({ React, childTitle, mode, setMode, busy, error, onMerge, onClose }) {
  const h = React.createElement
  React.useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose?.() }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [busy])
  const radio = (id, text) => h('label', { key: id, className: 'bp-mg-radio' + (mode === id ? ' on' : '') },
    h('input', { type: 'radio', name: 'merge-mode', checked: mode === id, disabled: busy, onChange: () => setMode(id) }),
    h('span', null, text),
  )
  return h('div', { className: 'mmd-bindpanel mmd-mgdialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': '重新拼接到原导图' },
    h('div', { className: 'bp-hdr' }, '⤵ 重新拼接到原导图'),
    h('div', { className: 'bp-mg-body' },
      h('div', { className: 'bp-mg-note' }, '把子导图 ', h('b', null, `「${childTitle || '子导图'}」`), ' 合并回原导图（挂载它的节点下）。'),
      h('div', { className: 'bp-mg-label' }, '合并方式'),
      radio('asChild', '子图根 → 作为挂载节点的子节点挂上去（保留中心主题层级）'),
      radio('replace', '子图根替换挂载节点（用子图根的标题和子节点）'),
      h('div', { className: 'bp-hint' }, '子图文件 .dsh/mindmaps/ 仍保留（不删）；合并后挂载节点变回普通节点，内容展开在原导图里。'),
      error ? h('div', { className: 'bp-hint bp-hint-err' }, error) : null,
    ),
    h('div', { className: 'bp-foot' },
      h('button', { className: 'bp-btn', onClick: onClose, disabled: busy }, '取消'),
      h('button', { className: 'bp-btn primary', onClick: () => onMerge(mode), disabled: busy }, busy ? '正在拼接…' : '合并到原导图'),
    ),
  )
}

// ── 文档查看 / 编辑（全屏文档页：像 DSH 的文档预览，盖住顶部 tab 栏）──────────
function DocModalView({ React, workspaceId, modal, setModal, onSaved }) {
  const h = React.createElement
  const [content, setContent] = React.useState(modal.content)
  const [dirty, setDirty] = React.useState(false)
  const mode = modal.mode
  // Esc 关闭（此前只能点 ✕）
  React.useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setModal(null) } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
  const name = String(modal.path).split('/').pop()
  const dir = String(modal.path).slice(0, Math.max(0, String(modal.path).length - name.length)).replace(/\/$/, '')
  const page = h('div', { className: 'mmd-docpage', role: 'dialog', 'aria-modal': 'true' },
    h('div', { className: 'mmd-docpage-hdr' },
      h('div', { className: 'mmd-docpage-title' }, name,
        dir ? h('span', { className: 'mmd-docpage-path' }, dir + '/') : null),
      h('span', { className: 'grow' }),
      h('div', { className: 'segtabs' },
        h('button', { className: mode === 'preview' ? 'on' : '', onClick: () => setModal({ ...modal, mode: 'preview' }) }, '预览'),
        h('button', { className: mode === 'edit' ? 'on' : '', onClick: () => setModal({ ...modal, mode: 'edit' }) }, '编辑'),
      ),
      mode === 'edit' ? h('button', { className: 'primary', onClick: async () => { await saveDocRaw(workspaceId, modal.path, content); setModal(null); onSaved?.() } }, '保存') : null,
      h('button', { className: 'mmd-docpage-close', title: '关闭 (Esc)', onClick: () => setModal(null) }, '✕'),
    ),
    h('div', { className: 'mmd-docpage-body' },
      mode === 'preview'
        ? h('div', { className: 'mmd-docpage-prose', dangerouslySetInnerHTML: { __html: mdRender(content) } })
        : h('textarea', { className: 'mmd-docpage-input', value: content, onChange: (e) => { setContent(e.target.value); setDirty(true) }, spellCheck: false })),
    h('div', { className: 'mmd-docpage-foot' }, h('span', { className: 'mmd-docpage-path' }, modal.path), h('span', null, content.length + ' 字')),
  )
  // portal 到 document.body：跳出 .dsh-ym-mindmap-root 的 isolation 栈上下文，才能盖住顶部 tab 栏。
  try { return typeof document !== 'undefined' && createPortal ? createPortal(page, document.body) : page } catch { return page }
}

// ── 会话弹窗：看这个会话的消息（点会话节点打开；「↪ 打开会话」切到会话）────────
function SessionModalView({ React, modal, setModal, sessionTitle, onOpenSession }) {
  const h = React.createElement
  React.useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setModal(null) } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
  const data = modal.data
  const msgs = data && Array.isArray(data.messages) ? data.messages : []
  const roleLabel = (m) => m.role === 'user' ? '你' : m.role === 'assistant' ? 'AI' : m.role === 'tool-call' ? ('🛠 ' + (m.name || 'tool')) : '↳ 工具结果'
  const page = h('div', { className: 'mmd-docpage mmd-sesspage', role: 'dialog', 'aria-modal': 'true' },
    h('div', { className: 'mmd-docpage-hdr' },
      h('div', { className: 'mmd-docpage-title' }, sessionTitle || modal.sessionId || '会话'),
      h('span', { className: 'grow' }),
      h('button', { onClick: () => onOpenSession?.(modal.sessionId) }, '↪ 打开会话'),
      h('button', { className: 'mmd-docpage-close', title: '关闭 (Esc)', onClick: () => setModal(null) }, '✕'),
    ),
    h('div', { className: 'mmd-docpage-body mmd-sessbody' },
      modal.loading ? h('div', { className: 'mmd-loading' }, '读取会话中…') : null,
      modal.error ? h('div', { className: 'mmd-loading' }, '读取会话失败：' + modal.error) : null,
      !modal.loading && !modal.error
        ? (msgs.length
            ? h('div', { className: 'mmd-sesslist' }, msgs.map((m, i) => h('div', { key: i, className: 'mmd-msg mmd-msg-' + m.role },
                h('div', { className: 'mmd-msg-role' }, roleLabel(m)),
                h('div', { className: 'mmd-msg-text' }, m.text && m.text.length ? m.text : '（空）'))))
            : h('div', { className: 'mmd-loading' }, '这个会话没有可显示的消息'))
        : null,
    ),
    h('div', { className: 'mmd-docpage-foot' },
      h('span', { className: 'mmd-docpage-path' }, modal.sessionId || ''),
      h('span', null, data ? `${msgs.length} / ${data.total ?? msgs.length} 条` : '')),
  )
  try { return typeof document !== 'undefined' && createPortal ? createPortal(page, document.body) : page } catch { return page }
}

// ── 文件预览弹窗（图片 / Excel / PDF / Word）──────────────
function FilePreviewModal({ React, modal, setModal }) {
  const h = React.createElement
  React.useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setModal(null) } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
  const d = modal.data || {}
  const kind = d.kind || fileKindOf(modal.path)
  const name = String(modal.path || '').split(/[\\/]/).pop()
  let body = null
  if (modal.loading) body = h('div', { className: 'mmd-loading' }, '读取中…')
  else if (modal.error) body = h('div', { className: 'mmd-loading' }, '预览失败：' + modal.error)
  else if (kind === 'image') body = h('img', { className: 'mmd-file-img', src: d.src, alt: name })
  else if (kind === 'pdf') body = h('iframe', { className: 'mmd-file-pdf', src: d.src, title: name })
  else if (kind === 'excel') body = h('div', { className: 'mmd-file-xls' },
    ...(d.sheets || []).map((sh, si) => h('div', { key: si, className: 'mmd-xls-sheet' },
      h('div', { className: 'mmd-xls-tab' }, sh.name || ('Sheet' + (si + 1))),
      h('table', { className: 'mmd-xtable' }, h('tbody', null,
        (sh.rows || []).map((row, ri) => h('tr', { key: ri }, (row || []).map((c, ci) => h('td', { key: ci }, String(c ?? ''))))))),
    )))
  else if (kind === 'word') body = h('div', { className: 'mmd-file-word' },
    ...(d.blocks || []).map((b, i) => b.type === 'table'
      ? h('table', { key: i, className: 'mmd-xtable' }, h('tbody', null, (b.rows || []).map((row, ri) => h('tr', { key: ri }, (row || []).map((c, ci) => h('td', { key: ci }, String(c ?? '')))))))
      : h('p', { key: i, className: 'mmd-word-p' }, b.text)))
  else if (kind === 'text') body = h('div', null,
    d.truncated ? h('div', { className: 'mmd-file-text notice' }, '文本超过 200KB，已截断显示前 200KB（共 ' + (d.bytes ?? 0) + ' 字节）') : null,
    h('pre', { className: 'mmd-file-text' }, String(d.text ?? '')))
  else body = h('div', { className: 'mmd-loading' }, '不支持预览的格式')
  const page = h('div', { className: 'mmd-docpage mmd-filepage', role: 'dialog', 'aria-modal': 'true' },
    h('div', { className: 'mmd-docpage-hdr' },
      h('div', { className: 'mmd-docpage-title' }, name),
      h('span', { className: 'grow' }),
      h('button', { className: 'mmd-docpage-close', title: '关闭 (Esc)', onClick: () => setModal(null) }, '✕'),
    ),
    h('div', { className: 'mmd-docpage-body mmd-filebody' }, body),
    h('div', { className: 'mmd-docpage-foot' }, h('span', { className: 'mmd-docpage-path' }, modal.path),
      h('span', null, kind === 'text' ? ('共 ' + String(d.text ?? '').length + ' 字') : (FILE_KIND_LABEL[kind] || ''))),
  )
  try { return typeof document !== 'undefined' && createPortal ? createPortal(page, document.body) : page } catch { return page }
}

module.exports.default = createMindMapView;
exports.isHttpUrl = isHttpUrl;
exports.loadWorkspaceMap = loadWorkspaceMap;
exports.createNewMap = createNewMap;
exports.saveMap = saveMap;
exports.loadDocRaw = loadDocRaw;
exports.saveDocRaw = saveDocRaw;
exports.loadChildMap = loadChildMap;
exports.createChildMap = createChildMap;
exports.loadSessionActivity = loadSessionActivity;
exports.loadSessionMessages = loadSessionMessages;
exports.loadFilePreview = loadFilePreview;
exports.newDocFile = newDocFile;
exports.newFolder = newFolder;
exports.viewStateOf = viewStateOf;
exports.workspaceIdFromSnapshot = workspaceIdFromSnapshot;
exports.workspaceIdFromSession = workspaceIdFromSession;
exports.pruneFolded = pruneFolded;
exports.genPrompt = genPrompt;
exports.createMindMapView = createMindMapView;
exports.EmptyStateView = EmptyStateView;
exports.MindMapCanvas = MindMapCanvas;
exports.ContextMenuView = ContextMenuView;
exports.BindDocPanel = BindDocPanel;
exports.BindSessionPanel = BindSessionPanel;
exports.AiBranchDialog = AiBranchDialog;
exports.MergeChildMapDialog = MergeChildMapDialog;
exports.DocModalView = DocModalView;
exports.SessionModalView = SessionModalView;
exports.FilePreviewModal = FilePreviewModal;

};
__CODE__["src/client/index.js"] = function (module, exports, require) {
/**
 * dsh-ym-mindmap — 客户端装配（ctx.slots / ctx.locale / ctx.effect 注入样式）。
 *
 * build.mjs 把本文件 + 内联 mind-elixir 包成
 *   window.__ModuleLoader__.load({ id:'dsh-ym-mindmap', factory(require){ ... } })
 * 这里用 CommonJS 风格（require / module.exports），由 build.mjs 的模块表解析。
 */
const { registerConversationView } = require('./slots/conversationView.js')
const { createMindMapView } = require('./components/MindMapView.jsx')
const { createDiagramViewerDescriptor, DRAWIO_VIEWER_ID } = require('./components/DrawioFileViewer.jsx')
const { registerNativeDrawioTab } = require('./components/DrawioNativeTab.jsx')
const { PLUGIN_ID, NS } = require('../shared/constants.js')
const zh = require('../../locale/zh.json')
const en = require('../../locale/en.json')
const mindmapCss = require('./styles/mindmap.css')
const previewPortCss = require('./styles/preview-port.css')

function lookup(dict, key) {
  return String(key).split('.').reduce((acc, k) => (acc == null ? acc : acc[k]), dict)
}

/** 注入本插件的 <style data-plugin="dsh-ym-mindmap">，返回 cleanup。 */
function injectStyles() {
  if (typeof document === 'undefined') return () => {}
  const id = PLUGIN_ID + '/styles'
  const existing = document.querySelector(`style[data-plugin-css="${id}"]`)
  if (existing) return () => {}
  const tag = document.createElement('style')
  tag.dataset.plugin = PLUGIN_ID
  tag.dataset.pluginCss = id
  tag.textContent = mindmapCss + '\n' + previewPortCss
  document.head.appendChild(tag)
  return () => { try { tag.remove() } catch (e) { /* ignore */ } }
}

function apply(ctx) {
  const t = (key) => lookup(zh, key) ?? lookup(en, key) ?? key
  try { ctx.locale?.register?.(NS, { zh, en }) } catch (e) { /* ignore */ }
  // 样式：ctx.effect 里注册（卸载时清）
  try {
    if (ctx.effect) ctx.effect(() => injectStyles(), PLUGIN_ID + ' styles')
    else injectStyles()
  } catch (e) { /* ignore */ }
  let MindMapView = undefined
  let uiWorkspace = undefined
  let sidebarRight = undefined
  let betterSidebar = undefined
  let uiConversation = undefined
  let sessions = undefined
  try { uiWorkspace = ctx.get ? ctx.get('uiWorkspace') : undefined } catch (e) { /* ignore */ }
  try { sidebarRight = ctx.get ? ctx.get('sidebarRight') : undefined } catch (e) { /* ignore */ }
  try { betterSidebar = ctx.get ? ctx.get('betterSidebar') : undefined } catch (e) { /* ignore */ }
  try { uiConversation = ctx.get ? ctx.get('uiConversation') : undefined } catch (e) { /* ignore */ }
  try { sessions = ctx.get ? ctx.get('sessions') : undefined } catch (e) { /* ignore */ }
  // betterSidebar 可能在 apply 之后才出现 / 消失（晚装、禁用、重载）：用一个可读引用，openDrawio 每次调用时取最新值。
  const betterRef = { current: betterSidebar }
  try {
    const React = require('react')
    if (React && typeof React.createElement === 'function') {
      MindMapView = createMindMapView(React, { uiWorkspace, sidebarRight, betterSidebar: betterRef, uiConversation, sessions })
      // 双通道右侧栏：
      //   1) better-sidebar 存在 → 注册 .drawio 文件查看器（registerFileViewer），节点点击用 betterSidebar.openFile。
      //   2) 否则 → 原生 sidebarRightTabs（注册 drawio tab 类型 + sidebar.right.pane.tab 两个 slot），节点点击用原生 openResource。
      // 用 ctx.inject 等待服务出现/消失，自动切换；两者都不在时静默降级（不报错）。
      const setupChannel = (bs, disposeRef) => {
        if (disposeRef.current) { try { disposeRef.current() } catch { /* ignore */ } disposeRef.current = null }
        betterRef.current = bs || undefined
        try {
          if (bs && typeof bs.registerFileViewer === 'function') {
            disposeRef.current = bs.registerFileViewer(createDiagramViewerDescriptor(React))
            return
          }
        } catch (e) { /* duplicate id / already registered → fall through to native */ }
        if (typeof ctx.slots?.inject === 'function') {
          disposeRef.current = registerNativeDrawioTab(ctx, React)
        }
      }
      const disposeRef = { current: null }
      if (ctx.inject && typeof ctx.inject === 'function') {
        // 监听 betterSidebar 服务（晚到/消失时重新挂载）；上下文销毁时自动清理。
        // 回调收到的注入上下文用 .get() 取服务（与 dsh-drawio-chat 的用法一致）。
        ctx.inject(['betterSidebar'], (injected) => {
          const svc = (injected && typeof injected.get === 'function') ? injected.get('betterSidebar') : (injected && injected.betterSidebar)
          setupChannel(svc, disposeRef)
          return () => { if (disposeRef.current) { try { disposeRef.current() } catch { /* ignore */ } disposeRef.current = null } }
        })
      }
      // 同步先试一次：ctx.inject 回调可能稍后才被触发（或者服务映射方式不同）。
      if (!disposeRef.current) setupChannel(betterSidebar, disposeRef)
      if (ctx.effect) ctx.effect(() => () => { if (disposeRef.current) { try { disposeRef.current() } catch { /* ignore */ } disposeRef.current = null } }, PLUGIN_ID + ' drawio sidebar channel')
    }
  } catch (e) { /* React 由浏览器模块表提供 */ }
  if (!MindMapView) return undefined
  return registerConversationView(ctx, t, MindMapView)
}

const inject = ['slots', 'locale']

module.exports = { apply, inject, NS }

};
__CODE__["src/client/lib/branchPrompt.js"] = function (module, exports, require) {
/**
 * dsh-ym-mindmap — 「AI 处理此分支」提示词（纯函数，可单测）。
 *
 * 依据草图（右键菜单 v2 · 第 3 节）：提示词 = 4 段
 *   ① 开场 / 指令：先读该节点下全部内容作为上下文，再按我的要求执行
 *   ② 目标节点身份：节点名 + nodeId + 路径 + 分支节点数
 *   ③ 我的要求：用户原句
 *   ④ 约束：先读（mindmap_read 读该节点及全部后代）→ 再改（只改这个分支）→ 存回 → 无关先问
 *
 * 注意：**不把分支内容（子树文本）塞进提示词** —— 由 AI 自己用 mindmap_read 去读。
 */

/** 统计一棵子树（含自身）的节点数。 */
function countSubtree(node) {
  if (!node) return 0
  let n = 1
  for (const c of node.children ?? []) n += countSubtree(c)
  return n
}

/**
 * @param {{ text?: string, id?: string }} node 目标节点
 * @param {string} requirement 用户在弹窗里填的「你想让 AI 做什么」
 * @param {{ path?: string[], workspaceId?: string, total?: number }} [opts]
 *        path: 从根到该节点的标题链（不含本节点也行）；workspaceId 用于开头定位
 * @returns {string} 提示词
 */
function buildBranchPrompt(node, requirement, opts = {}) {
  const name = String(node?.text ?? '').replace(/%%[^%]*%%/g, '').trim() || '未命名节点'
  const nodeId = String(node?.id ?? '')
  const req = String(requirement ?? '').trim()
  const total = typeof opts.total === 'number' ? opts.total : countSubtree(node)
  const trail = (opts.path ?? []).map((s) => String(s ?? '').trim()).filter(Boolean)
  const pathLine = trail.length ? trail.join(' › ') + ' › ' + name : name
  const ws = opts.workspaceId ? `【工作区】${opts.workspaceId}\n` : ''
  const idPart = nodeId ? `（nodeId：${nodeId}）` : ''

  return [
    `请先读取我当前思维导图中「${name}」这个节点下的全部内容作为上下文，再按我的要求执行。`,
    '',
    ws + `【目标节点】${name}${idPart}`,
    `【节点路径】${pathLine}`,
    `【分支规模】${total} 个节点（含本节点）`,
    `【我的要求】`,
    req,
    '',
    `【约束】`,
    `- 先读：用 mindmap_read 读取当前导图，定位「${name}」节点，再看它下面所有后代的内容（文本、note、挂载的文档/会话/子导图）；`,
    `- 再改：只改这个分支内的节点，不动无关节点；改完用 mindmap_save / mindmap_node 写回；`,
    `- **不要新增/创建任何节点或分支**（除非我在上面的要求里明确说了要新增/生成分支）；`,
    `- 若我要改某个节点的标题/缩略图预览：用 mindmap_doc_update_meta（title / preview）写回；更换文档用 mindmap_doc_bind（path 或 url，可带 title / preview）；`,
    `- 如我的要求与该分支无关，先说明再问，别硬改。`,
  ].join('\n')
}

exports.countSubtree = countSubtree;
exports.buildBranchPrompt = buildBranchPrompt;

};
__CODE__["src/client/lib/drawioAddress.js"] = function (module, exports, require) {
/**
 * dsh-ym-mindmap — 原生右侧栏的 `dsh-resource://file/...` 地址解析（纯函数，不依赖 npm 包）。
 *
 * 语法（与 DSH 原生 sidebarRightTabs 一致）：
 *   dsh-resource://file/session/<sessionId>/<path>   会话范围：路径可能相对工作区或绝对
 *   dsh-resource://file/absolute/<path>              绝对范围：不带会话，需回退到当前 pane 的 session 才能读
 *   dsh-resource://file/<path>                       兼容直接相对地址
 */

const DRAWIO_SUFFIX = /\.drawio$/i

function safeDecode(s) {
  try { return decodeURIComponent(s) } catch { return s }
}

function isAbsolutePath(p) {
  return p.startsWith('/') || /^[A-Za-z]:\//.test(p) || p.startsWith('//')
}

/**
 * 把右侧栏 tab 的导航地址解析成 .drawio 文件信息。
 * @param {string} rawAddress
 * @param {string} [fallbackSessionId] 当前 pane 的 sessionId（absolute 地址无 session 时用）
 * @returns {{ scope: 'session'|'absolute'|'bare', sessionId: string, path: string } | null}
 */
function parseDrawioAddress(rawAddress, fallbackSessionId) {
  if (typeof rawAddress !== 'string') return null
  const address = rawAddress.trim()
  if (!address) return null
  const m = /^dsh-resource:\/\/file\/(.*)$/.exec(address)
  if (!m) return null
  let rest = m[1]
  const hashIdx = rest.search(/[?#]/)
  if (hashIdx >= 0) rest = rest.slice(0, hashIdx)

  if (rest.startsWith('session/')) {
    const tail = rest.slice('session/'.length)
    const slash = tail.indexOf('/')
    if (slash <= 0) return null
    const sessionId = safeDecode(tail.slice(0, slash))
    const path = tail.slice(slash + 1).split('/').map(safeDecode).join('/')
    if (!path || path.includes('\0')) return null
    if (!DRAWIO_SUFFIX.test(path)) return null
    return { scope: 'session', sessionId, path }
  }
  if (rest.startsWith('absolute/')) {
    const tail = rest.slice('absolute/'.length)
    if (!tail) return null
    // Windows 绝对路径在 absolute 地址里存成 C:/...（带盘符）；POSIX 带前导 /。
    const path = tail.split('/').map(safeDecode).join('/')
    if (!path || path.includes('\0')) return null
    if (!DRAWIO_SUFFIX.test(path)) return null
    return { scope: 'absolute', sessionId: String(fallbackSessionId || ''), path }
  }
  // 兼容旧/非标准：dsh-resource://file/<path>
  const path = rest.split('/').map(safeDecode).join('/')
  if (!path || path.includes('\0')) return null
  if (!DRAWIO_SUFFIX.test(path)) return null
  return { scope: 'bare', sessionId: String(fallbackSessionId || ''), path }
}

/**
 * 把一个绝对路径（若在 cwd 内）换算成工作区相对路径；不在内返回 null。
 * Windows 下大小写不敏感。
 */
function relativeToWorkspace(path, cwd) {
  if (typeof path !== 'string' || typeof cwd !== 'string') return null
  const root = cwd.replace(/\\/g, '/').replace(/\/+$/, '')
  if (!root) return null
  const target = path.replace(/\\/g, '/')
  const foldCase = /^[A-Za-z]:/.test(root) || root.startsWith('//')
  const left = foldCase ? root.toLowerCase() : root
  const right = foldCase ? target.toLowerCase() : target
  if (right === left) return ''
  if (right.startsWith(`${left}/`)) return target.slice(root.length + 1)
  return null
}

/** 取地址路径里的文件名（用于 tab 标题）。 */
function fileNameOfAddress(rawAddress) {
  const segs = String(rawAddress || '').split(/[\\/]/)
  return safeDecode(segs[segs.length - 1] || 'Draw.io') || 'Draw.io'
}

/** 给「节点点击」准备用于 native 的会话文件地址（相对路径版本，交给 host 用 session cwd 解析）。 */
function sessionResourceAddress(sessionId, path) {
  const rel = String(path ?? '').replace(/\\/g, '/').replace(/^\/+/, '')
  return `dsh-resource://file/session/${encodeURIComponent(sessionId)}/${rel.split('/').map((s) => encodeURIComponent(s)).join('/')}`
}

exports.isAbsolutePath = isAbsolutePath
exports.DRAWIO_SUFFIX = DRAWIO_SUFFIX;
exports.parseDrawioAddress = parseDrawioAddress;
exports.relativeToWorkspace = relativeToWorkspace;
exports.fileNameOfAddress = fileNameOfAddress;
exports.sessionResourceAddress = sessionResourceAddress;

};
__CODE__["src/client/lib/drawioModel.js"] = function (module, exports, require) {
/**
 * dsh-ym-mindmap — 内置 drawio 解析/序列化（纯函数，不依赖任何第三方插件）。
 *
 * 只处理 drawio 的标准 mxGraphModel：
 *   <mxfile><diagram name="…"><mxGraphModel pageWidth="…"><root>
 *     <mxCell id vertex="1" value style parent><mxGeometry x y width height/></mxCell>
 *     <mxCell id edge="1" source target value style parent><mxGeometry relative="1"><Array as="points"><mxPoint x y/></Array></mxGeometry></mxCell>
 *   </root></mxGraphModel></diagram></mxfile>
 *
 * 目标：把「一张 .drawio」读成 { page, nodes, edges } 好让画布自己渲染；把画布改过的节点坐标写回原 XML
 * 的 mxGeometry（其余标签/样式/未知单元尽量原样保留）。
 */

const DRAWIO_NS = /\.drawio$/i

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'" }
/** 解 XML 实体（含十进制/十六进制数字实体）。 */
function decodeEnt(s) {
  return String(s ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    const k = e.toLowerCase()
    if (k.startsWith('#x')) return String.fromCodePoint(parseInt(k.slice(2), 16) || 63)
    if (k.startsWith('#')) return String.fromCodePoint(parseInt(k.slice(1), 10) || 63)
    return ENT[k] ?? m
  })
}
function escapeXml(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** 一段 HTML（drawio 的 html=1 标签常带 <br><b>…）→ 纯文本，供卡片渲染。 */
function drawioLabelText(value) {
  return decodeEnt(String(value ?? ''))
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(div|p|center)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/[ \t]+\n/g, '\n').trim()
}

/** style 串 "rounded=1;arcSize=20;fillColor=#dae8fc;" → { rounded:'1', … } */
function parseStyle(style) {
  const out = {}
  for (const part of String(style ?? '').split(';')) {
    const p = part.trim()
    if (!p) continue
    const i = p.indexOf('=')
    if (i < 0) out[p] = '1'
    else out[p.slice(0, i).trim()] = p.slice(i + 1).trim()
  }
  return out
}

function attr(tag, name) {
  const m = new RegExp('\\b' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')').exec(tag)
  return m ? decodeEnt(m[1] ?? m[2] ?? '') : undefined
}

/** 从 drawio 文本解析出页面（支持 .drawio / 裸 mxGraphModel / <diagram> 包裹）。 */
function parseDrawio(text) {
  const src = String(text ?? '')
  const pages = []
  // 每一页：<diagram ...>…</diagram>；没有则整个文本当作一页
  let parts = []
  const dre = /<diagram\b([^>]*)>([\s\S]*?)<\/diagram>/gi
  let m
  while ((m = dre.exec(src))) {
    const inner = m[2]
    // 某些 draw.io 版本把 mxGraphModel deflate+base64 藏在文本里（纯 base64 无 '<'）→ 不解析，标记为 compressed
    if (/</.test(inner)) parts.push({ name: attr('<x ' + m[1] + '>', 'name') || 'Page-1', body: inner })
    else parts.push({ name: attr('<x ' + m[1] + '>', 'name') || 'Page-1', body: inner, compressed: true })
  }
  if (!parts.length) parts = [{ name: 'Page-1', body: src }]

  for (const part of parts) {
    const page = { name: part.name, compressed: !!part.compressed, pageWidth: 0, pageHeight: 0, nodes: [], edges: [] }
    const gm = /<mxGraphModel\b([^>]*)>/.exec(part.body)
    if (gm) {
      page.pageWidth = Number(attr(gm[0], 'pageWidth')) || 0
      page.pageHeight = Number(attr(gm[0], 'pageHeight')) || 0
    }
    // 只扫 mxCell 的开标签（非自闭），再配 <mxGeometry>
    const cre = /<mxCell\b([^>]*?)(\/>|>[\s\S]*?<\/mxCell>)/gi
    let c
    while ((c = cre.exec(part.body))) {
      const head = c[1]
      const body = c[2]
      const id = attr(head, 'id')
      if (id === undefined) continue
      const value = attr(head, 'value') ?? ''
      const style = attr(head, 'style') ?? ''
      const vertex = attr(head, 'vertex') === '1'
      const edge = attr(head, 'edge') === '1'
      const parent = attr(head, 'parent') ?? ''
      if (vertex) {
        const g = /<mxGeometry\b[^>]*?\/?>/i.exec(body)
        const geo = g ? g[0] : ''
        const n = {
          id, value, style, parent,
          x: Number(attr(geo, 'x')) || 0, y: Number(attr(geo, 'y')) || 0,
          w: Number(attr(geo, 'width')) || 0, h: Number(attr(geo, 'height')) || 0,
          geoTag: geo,
        }
        page.nodes.push(n)
      } else if (edge) {
        const source = attr(head, 'source') || ''
        const target = attr(head, 'target') || ''
        const g = /<mxGeometry\b[\s\S]*?<\/mxGeometry>|<mxGeometry\b[^>]*\/>/i.exec(body)
        const pts = []
        if (g) {
          const pre = /<Array\b[^>]*as="points"[\s\S]*?<\/Array>/i.exec(g[0])
          if (pre) {
            const pr = /<mxPoint\b[^>]*\/>/gi
            let p
            while ((p = pr.exec(pre[0]))) pts.push({ x: Number(attr(p[0], 'x')) || 0, y: Number(attr(p[0], 'y')) || 0 })
          }
        }
        page.edges.push({ id, value, style, parent, source, target, points: pts })
      }
    }
    pages.push(page)
  }
  return pages
}

/** 画布改过：把每个节点 {id,x,y,w,h} 的新几何写回原文的 mxGeometry（只动匹配 <mxCell id="…"> 里那一处）。 */
function writeDrawioGeometry(text, updates) {
  let out = String(text ?? '')
  for (const u of updates ?? []) {
    if (!u || !u.id) continue
    // 定位 <mxCell id="X" ...> … </mxCell> 或自闭合
    const re = new RegExp('(<mxCell\\b[^>]*\\bid\\s*=\\s*(?:"' + escRe(u.id) + '"|\'' + escRe(u.id) + '\')[^>]*?(?:/>|>[\\s\\S]*?</mxCell>))')
    out = out.replace(re, (cell) => {
      if (!/<mxGeometry\b/i.test(cell)) return cell
      return cell.replace(/<mxGeometry\b[^>]*?(?:\/>|>)/i, (g) => {
        let tag = g.endsWith('/>') ? g.slice(0, -2) + '/>' : g
        if (u.x !== undefined) tag = setAttr(tag, 'x', String(u.x))
        if (u.y !== undefined) tag = setAttr(tag, 'y', String(u.y))
        if (u.w !== undefined) tag = setAttr(tag, 'width', String(u.w))
        if (u.h !== undefined) tag = setAttr(tag, 'height', String(u.h))
        return tag
      })
    })
  }
  return out
}
function escRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') }
function setAttr(tag, name, val) {
  const re = new RegExp('\\b' + name + '\\s*=\\s*"[^"]*"')
  if (re.test(tag)) return tag.replace(re, name + '="' + escapeXml(val) + '"')
  return tag.replace(/\/>$/, ' ' + name + '="' + escapeXml(val) + '"/>').replace(/(<mxGeometry\b[^>]*?)(>)$/, '$1 ' + name + '="' + escapeXml(val) + '">')
}

/** 新建一张最小空白图。 */
function blankDrawioXml(name = 'diagram') {
  return '<mxfile host="dsh-ym-mindmap"><diagram id="page-1" name="' + escapeXml(name) + '"><mxGraphModel dx="860" dy="560" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="850" pageHeight="1100" math="0" shadow="0"><root><mxCell id="0"/><mxCell id="1" parent="0"/></root></mxGraphModel></diagram></mxfile>\n'
}

/** 给画布渲染用的根：只保留能画的主页节点/边（排除 root 的两个系统 cell）。 */
function drawioPageSummary(page) {
  const nodes = (page?.nodes ?? []).filter((n) => n.id !== '0' && n.id !== '1')
  const edges = (page?.edges ?? []).filter((e) => e.id !== '0' && e.id !== '1')
  return { name: page?.name || 'Page-1', pageWidth: page?.pageWidth || 0, pageHeight: page?.pageHeight || 0, nodes, edges, compressed: !!page?.compressed }
}

exports.DRAWIO_NS = DRAWIO_NS;
exports.decodeEnt = decodeEnt;
exports.escapeXml = escapeXml;
exports.drawioLabelText = drawioLabelText;
exports.parseStyle = parseStyle;
exports.parseDrawio = parseDrawio;
exports.writeDrawioGeometry = writeDrawioGeometry;
exports.blankDrawioXml = blankDrawioXml;
exports.drawioPageSummary = drawioPageSummary;

};
__CODE__["src/client/lib/escapeHtml.js"] = function (module, exports, require) {
/**
 * dsh-ym-mindmap — escapeHtml（防 XSS，纯函数）。
 * 用于 dangerouslySetInnerHTML 的文档缩略卡片与 markdown 渲染。
 */
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

exports.escapeHtml = escapeHtml;

};
__CODE__["src/client/lib/fileAddress.js"] = function (module, exports, require) {
/**
 * dsh-ym-mindmap — DSH 文档浮窗的 file 地址（纯函数，可单测）。
 *
 * DSH 0.4 的 workspaceFiles.read 要求 WorkspaceLocation.path 是绝对路径
 * （assertAbsolutePath → 「path must be an absolute path」）；相对路径会被拒。
 * 所以把工作区相对 path 用 workspace 根拼成绝对路径，再按 dsh-resource://file/session 的语法编出来。
 */

/**
 * dsh-resource://file/session/<sessionId>/<绝对路径>
 * @param {string} sessionId
 * @param {string} workspaceRoot 工作区根的绝对路径（可带尾部斜杠；可为空 → 原样相对 path）
 * @param {string} path 节点上的 docRef.path（相对工作区，或已是绝对路径）
 * @returns {string} 地址
 */
function sessionFileAddress(sessionId, workspaceRoot, path) {
  const rel = String(path ?? '').replace(/\\/g, '/').replace(/^\/+/, '')
  const root = String(workspaceRoot ?? '').replace(/[\\/]+$/, '')
  const isAbs = /^[A-Za-z]:\//.test(rel) || rel.startsWith('/')
  const win = /^[A-Za-z]:/.test(root)
  const abs = isAbs ? rel : (root ? `${root}${win ? '\\' : '/'}${rel}` : rel)
  const encPath = String(abs).split(/[\\/]/).map((s) => encodeURIComponent(s).replace(/%3A/gi, ':')).join('/')
  return `dsh-resource://file/session/${encodeURIComponent(sessionId)}/${encPath}`
}

exports.sessionFileAddress = sessionFileAddress;

};
__CODE__["src/client/lib/history.js"] = function (module, exports, require) {
/**
 * dsh-ym-mindmap — 画布编辑的撤销 / 重做快照栈（纯函数式小对象，可单测）。
 *
 * createHistory(initial, max=50) → { current, canUndo, canRedo, push(next), undo(), redo(), size() }
 * 快照 = 整棵树（不可变树由 treeOps 产出，直接存引用即可）。
 */
function createHistory(initial, max = 50) {
  let stack = [initial]
  let index = 0
  return {
    get current() { return stack[index] },
    get canUndo() { return index > 0 },
    get canRedo() { return index < stack.length - 1 },
    /** 推进一步（新快照）；会把 redo 栈截断。超过 max 丢最老的一步。 */
    push(next) {
      if (next === stack[index]) return
      stack = stack.slice(0, index + 1)
      stack.push(next)
      if (stack.length > max) stack.shift()
      index = stack.length - 1
    },
    undo() { if (index > 0) index -= 1; return stack[index] },
    redo() { if (index < stack.length - 1) index += 1; return stack[index] },
    size() { return stack.length },
  }
}

exports.createHistory = createHistory;

};
__CODE__["src/client/lib/layout.js"] = function (module, exports, require) {
/**
 * dsh-ym-mindmap — 按 preview HTML 移植的布局 + 连线。
 *
 * layoutAll / layoutSide / place / drawEdges 的逻辑原样搬过来（从 preview <script>）。
 * DOM 测量由调用方提供：measure(id) → {w,h}。
 */
const { PALETTE } = require("./mindmapModel.js")
/** 同级节点之间的纵向留白：节点卡片（doc/session/map）自带边框和阴影，要留得比纯文字宽。 */
const GAP_CHILD = 30
const GAP_TOP = 60
const GAP_CARD = 50
function gapOf(n) {
  return n && (n.docRef || n.sessionRef || n.mapRef) ? GAP_CARD : GAP_CHILD
}

/**
 * @param {object} args { root, flatten, measure }  flatten() → [{node, depth}]
 * @returns {{pos:Object, size:Object, edges:Array}}
 */
function computeLayout({ root, flat, measure, mode }) {
  const POS = {}
  const SIZE = {}
  const byId = {}
  for (const { node } of flat) byId[node.id] = node

  // 量尺寸
  for (const { node } of flat) {
    const r = measure(node.id)
    SIZE[node.id] = { w: r.w, h: r.h }
  }
  const R = root
  const rw = SIZE[R.id].w, rh = SIZE[R.id].h

  // XMind「逻辑图」风：所有分支向右展开
  const rightKids = (R.children ?? []).slice()
  POS[R.id] = { x: 0, y: 0 }
  if (mode === 'mind') {
    // 「思维导图」风（U3）：一级分支左右各半边（交替分配），两边各自展开。
    const left = rightKids.filter((_, i) => i % 2 === 1)
    const right = rightKids.filter((_, i) => i % 2 === 0)
    layoutSide(right, +1, rw / 2 + 70)
    layoutSide(left, -1, -(rw / 2 + 70))
  } else {
    layoutSide(rightKids, +1, rw / 2 + 70)
  }

  // 写坐标（含居中偏移）
  for (const { node } of flat) { /* positions filled by layoutSide */ }

  // 居中：bbox 中心平移到 0,0
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9
  for (const { node } of flat) {
    const p = POS[node.id], s = SIZE[node.id]
    if (!p) continue
    minX = Math.min(minX, p.x - s.w / 2); maxX = Math.max(maxX, p.x + s.w / 2)
    minY = Math.min(minY, p.y - s.h / 2); maxY = Math.max(maxY, p.y + s.h / 2)
  }
  const dx = -(minX + maxX) / 2, dy = -(minY + maxY) / 2
  for (const { node } of flat) { if (POS[node.id]) { POS[node.id].x += dx; POS[node.id].y += dy } }

  // 连线（肘形）
  const edges = []
  const rootKids = (R.children ?? [])
  for (const { node: n } of flat) {
    for (const k of n.children ?? []) {
      const a = POS[n.id], b = POS[k.id]
      if (!a || !b) continue
      const aw = SIZE[n.id].w, aw2 = SIZE[k.id].w
      const sign = b.x >= a.x ? 1 : -1
      const x1 = a.x + sign * aw / 2, y1 = a.y
      const x2 = b.x - sign * aw2 / 2, y2 = b.y
      const isL1 = n.id === R.id && rootKids.indexOf(k) >= 0 && (k.children ?? []).length >= 0 && kindOfBranch(k)
      const color = isL1 ? (PALETTE[rootKids.indexOf(k) % PALETTE.length]) : '#c9c2b4'
      const w = isL1 ? 1.8 : 1.3
      const mx = x1 + (sign > 0 ? 16 : -16)
      edges.push({ x1, y1, x2, y2, mx, w, color })
    }
  }
  // 布局检测：同父相邻子节点按实测 SIZE 算 bbox 间隙，小于 gapOf(下一个) 的记一条 issues。
  // 注意：mind（左右两翼）模式下，一级分支被交替分到左右两侧 —— 两侧 y 范围重叠，
  // 跨翼的兄弟在图上根本不相邻（一个 x<0 一个 x>0）。所以先按「相对父节点的左右侧」分组，
  // 只比同侧兄弟（逻辑图模式所有子节点都在同一侧，分组后等同全量比较）。
  const issues = []
  for (const { node } of flat) {
    const kids = (node.children ?? []).filter((k) => POS[k.id])
    if (kids.length < 2) continue
    const sides = new Map()   // side → kids[]  （side = sign(x - 父x)）
    for (const k of kids) {
      const side = Math.sign(POS[k.id].x - POS[node.id].x)
      if (!sides.has(side)) sides.set(side, [])
      sides.get(side).push(k)
    }
    for (const group of sides.values()) {
      if (group.length < 2) continue
      const sorted = group.slice().sort((a, b) => POS[a.id].y - POS[b.id].y)
      for (let i = 1; i < sorted.length; i++) {
        const a = sorted[i - 1], b = sorted[i]
        const gap = (POS[b.id].y - SIZE[b.id].h / 2) - (POS[a.id].y + SIZE[a.id].h / 2)
        const required = gapOf(b)
        if (gap < required - 0.5) issues.push({ parent: node.id, from: a.id, to: b.id, gap: Math.round(gap), required })
      }
    }
  }
  return { pos: POS, size: SIZE, edges, issues }

  function kindOfBranch(k) {
    return !k.docRef && !k.sessionRef && !k.mapRef
  }

  function layoutSide(kids, sign, startX) {
    const span = (n) => {
      const s = SIZE[n.id]; let h = s.h
      const kk = n.children ?? []
      if (kk.length) { let acc = 0; kk.forEach((k) => (acc += span(k) + gapOf(k))); acc -= gapOf(kk[kk.length - 1]); h = Math.max(s.h, acc) }
      return h
    }
    const total = kids.reduce((a, k) => a + span(k) + GAP_TOP, 0) - GAP_TOP
    let y = -total / 2
    for (const k of kids) {
      const h = span(k)
      place(k, sign, startX, y + h / 2)
      y += h + GAP_TOP
    }
  }
  function place(n, sign, x, cy) {
    const s = SIZE[n.id]
    const cx = sign > 0 ? x + s.w / 2 : x - s.w / 2
    POS[n.id] = { x: cx, y: cy }
    const kids = n.children ?? []
    if (!kids.length) return
    const span = (q) => {
      const ss = SIZE[q.id]; let h = ss.h
      const kk = q.children ?? []
      if (kk.length) { let acc = 0; kk.forEach((k) => (acc += span(k) + gapOf(k))); acc -= gapOf(kk[kk.length - 1]); h = Math.max(ss.h, acc) }
      return h
    }
    const total = kids.reduce((a, k) => a + span(k) + gapOf(k), 0) - gapOf(kids[kids.length - 1])
    let y = cy - total / 2
    const childX = sign > 0 ? cx + s.w / 2 + 56 : cx - s.w / 2 - 56
    for (const k of kids) {
      const h = span(k)
      place(k, sign, childX, y + h / 2)
      y += h + gapOf(k)
    }
  }
}

/** 一条边 → 3 段肘线的线段 [{sx,sy,ex,ey,w,color}] */
function edgeSegments(e) {
  return [
    { sx: e.x1, sy: e.y1, ex: e.mx, ey: e.y1, w: e.w, color: e.color },
    { sx: e.mx, sy: e.y1, ex: e.mx, ey: e.y2, w: e.w, color: e.color },
    { sx: e.mx, sy: e.y2, ex: e.x2, ey: e.y2, w: e.w, color: e.color },
  ]
}

/** 段 → 一个可渲染的 div 样式对象（preview 的 addSeg 里那段 cssText）。 */
function segStyle(seg) {
  const ddx = seg.ex - seg.sx, ddy = seg.ey - seg.sy
  const L = Math.sqrt(ddx * ddx + ddy * ddy)
  if (L < 0.5) return null
  return {
    position: 'absolute', left: seg.sx + 'px', top: seg.sy + 'px', width: L + 'px', height: '0',
    borderTop: `${seg.w}px solid ${seg.color}`,
    transformOrigin: '0 0', transform: `rotate(${Math.atan2(ddy, ddx)}rad)`,
    pointerEvents: 'none',
  }
}

exports.computeLayout = computeLayout;
exports.edgeSegments = edgeSegments;
exports.segStyle = segStyle;

};
__CODE__["src/client/lib/mapMerge.js"] = function (module, exports, require) {
/**
 * dsh-ym-mindmap — 「子导图重新拼接到原导图」（纯函数，可单测，不依赖 DOM）。
 *
 * 语义（草图 v2 · 第 2 节）：
 *   子导图整棵树（含中心主题）→ 作为**挂载节点的子节点**拼回到父图里；
 *   拼完后挂载节点不再是「子导图节点」（清 mapRef 与 map:* markers），变成普通节点、内容已展开；
 *   子图文件（.dsh/mindmaps/<mapId>.md）**保留不删**（只是不再作为“另行展开的子图”）。
 *
 * 注意 id：子图与主图都用 parseMarkdown 的 id 体系（root / n1..nN），直接拼会撞 id；
 * 所以拼入前给子图整棵子树重新分配「主图里没用过的 id」（m1、m2… 直到不撞）。
 */
const { cloneTree, findNode, findParent } = require("./treeOps.js")
/** 主图里找「挂载了 mapId 的节点」的 id（找不到 → null）。 */
function findMapNodeId(tree, mapId) {
  if (!tree) return null
  const want = String(mapId ?? '')
  let hit = null
  const walk = (n) => {
    if (!n || hit) return
    if (n.mapRef && String(n.mapRef.mapId) === want) { hit = n.id; return }
    for (const c of n.children ?? []) walk(c)
  }
  walk(tree)
  return hit
}

/** 收集主图所有已用 id（含子孙）。 */
function collectIds(tree, out = new Set()) {
  if (!tree) return out
  if (tree.id != null) out.add(String(tree.id))
  for (const c of tree.children ?? []) collectIds(c, out)
  return out
}

/** 给子图整棵子树重新分配不撞的 id（返回新树，不修改入参）。 */
function reidTree(childTree, usedIds) {
  const used = usedIds instanceof Set ? usedIds : new Set(usedIds ?? [])
  let seq = 0
  const nextId = () => {
    let id
    do { seq += 1; id = 'm' + seq } while (used.has(id))
    used.add(id)
    return id
  }
  const walk = (n) => {
    const copy = { ...n, id: nextId() }
    if (n.markers) copy.markers = [...n.markers]
    if (n.docRef) copy.docRef = { ...n.docRef }
    if (n.sessionRef) copy.sessionRef = { ...n.sessionRef }
    if (n.mapRef) copy.mapRef = { ...n.mapRef }
    copy.children = (n.children ?? []).map(walk)
    return copy
  }
  return walk(childTree)
}

/** 子图里所有节点数量（含根）。 */
function countTree(n) {
  if (!n) return 0
  let c = 1
  for (const k of n.children ?? []) c += countTree(k)
  return c
}

/**
 * 把子导图拼回父图（挂载节点下）。
 *
 * @param {object} parentTree 父图（当前主图的树）
 * @param {string|number} mapId 要拼的子图 id
 * @param {object} childTree 子图（已解析的树，根 = 子图中心主题）
 * @returns {{ok:true, tree:object, nodeId:string, added:number} | {ok:false, error:string}}
 *   tree: 新父图（入参不被修改）
 */
function mergeChildMapIntoParent(parentTree, mapId, childTree, opts = {}) {
  if (!parentTree) return { ok: false, error: 'no-parent-tree' }
  if (!childTree) return { ok: false, error: 'no-child-tree' }
  const nodeId = findMapNodeId(parentTree, mapId)
  if (!nodeId) return { ok: false, error: 'no-parent-node' }
  const tree = cloneTree(parentTree)
  const node = findNode(tree, nodeId)
  if (!node) return { ok: false, error: 'no-parent-node' }

  // 子图整棵子树重新分配 id，避免与父图 id 撞车（root / n1…）
  const used = collectIds(tree)
  const mode = opts.mode === 'replace' ? 'replace' : 'asChild'
  const merged = reidTree(childTree, used)

  if (mode === 'replace') {
    // 子图根内容直接填进挂载节点：标题用子图根的、children 用子图根的子节点
    node.text = childTree.text
    node.children = [...(node.children ?? []), ...merged.children]
  } else {
    // 子图根作为挂载节点的一个子节点挂上去（保留中心主题层级）
    node.children = [...(node.children ?? []), merged]
  }
  // 清掉「子导图」身份（mapRef + map markers）→ 变普通节点、内容展开
  node.mapRef = null
  node.markers = (node.markers ?? []).filter((m) => !/^(map:|map-summary:)/.test(String(m)))

  return { ok: true, tree, nodeId, added: countTree(childTree), mode }
}

/** 当前是否在子导图里（有 pathStack）。 */
function currentChildMapId(pathStack) {
  return Array.isArray(pathStack) && pathStack.length ? String(pathStack[pathStack.length - 1].mapId ?? '') : ''
}

exports.findNode = findNode; exports.findParent = findParent
exports.findMapNodeId = findMapNodeId;
exports.reidTree = reidTree;
exports.countTree = countTree;
exports.mergeChildMapIntoParent = mergeChildMapIntoParent;
exports.currentChildMapId = currentChildMapId;

};
__CODE__["src/client/lib/mdRender.js"] = function (module, exports, require) {
/**
 * dsh-ym-mindmap — 轻量 markdown → html 渲染（弹窗「预览」模式，纯函数）。
 * 支持：h1/h2/h3、列表、粗体、行内代码、代码块、引用、链接。必须 escapeHtml。
 */
const { escapeHtml } = require("./escapeHtml.js")
function inline(text) {
  let s = escapeHtml(text)
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>')
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  s = s.replace(/\[([^\]]+)\]\(((?:[^()\s]|\([^()]*\))+)\)/g, (m, label, href) => {
    const safe = /^https?:\/\//i.test(href) ? href : '#'
    return `<a href="${escapeHtml(safe)}" target="_blank" rel="noopener">${label}</a>`
  })
  return s
}

function mdRender(source) {
  const lines = String(source ?? '').split(/\r?\n/)
  const out = []
  let inCode = false
  let inList = false
  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      if (inCode) { out.push('</code></pre>'); inCode = false } else { out.push('<pre><code>'); inCode = true }
      continue
    }
    if (inCode) { out.push(escapeHtml(line)); continue }
    const h = /^(#{1,3})\s+(.*)$/.exec(line)
    if (h) { if (inList) { out.push('</ul>'); inList = false } out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); continue }
    if (/^\s*[-*+]\s+/.test(line)) {
      if (!inList) { out.push('<ul>'); inList = true }
      out.push(`<li>${inline(line.replace(/^\s*[-*+]\s+/, ''))}</li>`); continue
    }
    if (inList) { out.push('</ul>'); inList = false }
    if (/^\s*>\s?/.test(line)) { out.push(`<blockquote>${inline(line.replace(/^\s*>\s?/, ''))}</blockquote>`); continue }
    out.push(`<p>${inline(line)}</p>`)
  }
  if (inList) out.push('</ul>')
  if (inCode) out.push('</code></pre>')
  return out.join('\n')
}

exports.mdRender = mdRender;

};
__CODE__["src/client/lib/mindmapModel.js"] = function (module, exports, require) {
/**
 * dsh-ym-mindmap — 按 preview HTML 移植的节点模型与 HTML（nodeHTML）。
 *
 * 从 MMNode 推导 kind：root（depth 0）/ branch（depth 1）/ doc / sess / map / leaf。
 * 输出 HTML 与 preview 的 nodeHTML 一致（同 class 名，便于同一份 CSS）。
 */

const PALETTE = ['#dd7878', '#ea76cb', '#8839ef', '#e64553', '#fe640b', '#df8e1d', '#40a02b', '#209fb5', '#1e66f5', '#7287fd']
const { fileKindOf, FILE_KIND_ICON, FILE_KIND_LABEL } = require("../../shared/filekinds.js")
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
}

/** MMNode → kind。kind 优先级：docRef/sessionRef/mapRef 优先（互斥），否则 root/branch/leaf。 */
function kindOf(node, depth = 0) {
  if (node?.docRef) return 'doc'
  if (node?.sessionRef) return 'sess'
  if (node?.mapRef) return 'map'
  if (depth === 0) return 'root'
  if (depth === 1) return 'branch'
  return 'leaf'
}

/** 扁平化 → [{node, depth, parent}] */
function flatten(tree) {
  const out = []
  const walk = (n, d, p) => { out.push({ node: n, depth: d, parent: p }); for (const k of n.children ?? []) walk(k, d + 1, n) }
  if (tree) walk(tree, 0, null)
  return out
}

/** 自定义的文档缩略信息（优先用 docRef.title/preview 缓存）。 */
function docInfo(docRef) {
  if (!docRef) return { title: '', preview: '' }
  const title = docRef.title || String(docRef.path || docRef.url || '').split(/[\\/]/).pop() || '文档'
  const preview = docRef.preview || ''
  return { title, preview }
}

/**
 * 节点 HTML —— 与 preview 的 nodeHTML 同款 class（.hit/.hdr/.badge/.top/.desc/.sid/.mmhdr/…）。
 * @param {object} node MMNode
 * @param {object} ctx  { depth, index (0-based among siblings), session (state), docInfo }
 */
function nodeHtml(node, ctx = {}) {
  const depth = ctx.depth ?? 0
  const k = kindOf(node, depth)
  const ncolor = nodeColor(node)

  if (k === 'doc') {
    const d = node.docRef
    const isLocal = d.kind !== 'url'
    const info = ctx.docInfo ?? docInfo(d)
    const fk = isLocal ? fileKindOf(d.path) : ''
    const isMedia = isLocal && fk && fk !== 'md'
    // 草图 §1：txt 节点的徽标/预览文案写「TXT」（FILE_KIND_LABEL.text 仍是「文本」）
    const kindText = fk === 'text' ? 'TXT' : (FILE_KIND_LABEL[fk] || '文件')
    // 可人工 / 可 AI 改写的节点卡片预览（docRef.preview）优先；没有时按文件类型给默认：
    //   md → 正文前两行；图片/Excel/PDF/Word… → 「Excel · 点击预览」；在线 URL → 去掉协议头的地址
    const customPreview = String(info.preview || '').trim()
    const preview = customPreview
      ? customPreview.split('\n').filter((l) => l.trim()).slice(0, 2).join(' ')
      : isMedia
        ? (`${kindText} · 点击预览`)
        : isLocal
          ? String(info.preview || '').split('\n').filter((l) => l.trim() && !l.startsWith('#')).slice(0, 2).join(' ')
          : String(d.url || '').replace(/^https?:\/\//, '').slice(0, 42)
    const docIcon = isLocal ? (isMedia ? (FILE_KIND_ICON[fk] || '📄') : '📄') : '🔗'
    const badge = isLocal ? `${isMedia ? kindText : 'MD'} · 本地` : '↗ 在线'
    return `<div class="hit" data-mmd-node="${esc(node.id)}">`
      + `<div class="hdr"><span>${docIcon}</span><span class="fn">${esc(info.title)}</span></div>`
      + `<div class="body">${esc(preview)}</div>`
      + `<div class="tagrow"><span class="badge ${isLocal ? 'local' : 'online'}">${badge}</span></div>`
      + `</div>`
  }
  if (k === 'sess') {
    const st = ctx.sessionState ?? node.sessionRef.state ?? 'idle'
    const stText = { running: '在跑', pending: '等你验收', waiting: '等你验收', idle: '空闲', error: '出错' }[st] || ''
    const stDot = { running: 'g', pending: 'y', waiting: 'y', idle: 'i', error: 'r' }[st] || 'i'
    const name = node.sessionRef.title || ctx.sessionTitle || node.text || node.sessionRef.sessionId
    const ps = ctx.sessionStatus || null
    const pi = ps && ps.pendingInteraction
    const pendingLabel = pi ? ({ approval: '等你审批', question: '在问你' }[pi.kind] || '等你确认') : ''
    const pendingDetail = pi ? String(pi.title || pi.summary || pi.reason || pi.text || pi.toolName || (pi.questions && pi.questions[0] && (pi.questions[0].question || pi.questions[0].label)) || (pi.question && (pi.question.question || pi.question)) || '').replace(/\s+/g, ' ').slice(0, 60) : ''
    const activityText = String(ctx.activity || '').replace(/\s+/g, ' ').slice(0, 60)
    const cwd = String(ctx.cwd || '')
    return `<div class="hit" data-mmd-node="${esc(node.id)}">`
      + `<div class="stitle">${esc(name)}</div>`
      + `<div class="srow"><span class="spill s-${st}"><span class="dot ${stDot}"></span>${stText}</span>${ps && ps.completionUnread ? '<span class="sunread">未读</span>' : ''}</div>`
      + (pendingLabel ? `<div class="spend"><b>${esc(pendingLabel)}</b>${pendingDetail ? `<span>${esc(pendingDetail)}</span>` : ''}</div>` : '')
      + (activityText ? `<div class="sdesc">${esc(activityText)}</div>` : '')
      + (cwd ? `<div class="scwd">当前工作目录 ${esc(cwd)}</div>` : '')
      + `</div>`
  }
  if (k === 'map') {
    const m = node.mapRef
    return `<div class="hit" data-mmd-node="${esc(node.id)}">`
      + `<svg class="thumbsvg" viewBox="0 0 232 44" preserveAspectRatio="none">`
      + `<rect x="8" y="16" width="24" height="12" rx="3" fill="#3b6fe0"/>`
      + `<path d="M32 22 H62 M62 10 V34 M62 10 H90 M62 22 H90 M62 34 H90" stroke="#9fb6e8" stroke-width="1.1" fill="none"/>`
      + `<rect x="90" y="4" width="34" height="9" rx="2" fill="#dbe6fb"/><rect x="90" y="18" width="34" height="9" rx="2" fill="#dbe6fb"/><rect x="90" y="32" width="34" height="9" rx="2" fill="#dbe6fb"/>`
      + `<path d="M124 8 H150 M124 22 H150 M124 36 H150" stroke="#c9d6f5" stroke-width="1"/>`
      + `</svg>`
      + `<div class="mmhdr"><span class="micon">🧭</span><span>${esc(m.title || m.mapId || '子导图')}</span></div>`
      + `<div class="mmsum">${esc(m.summary || '')}</div>`
      + `<div class="mmmeta"><span class="mmbadge">子导图</span><span class="mmarr">前往 →</span></div>`
      + `</div>`
  }
  if (k === 'branch') {
    const idx = (ctx.index ?? 0) + 1
    return `<span style="color:${ncolor || PALETTE[(ctx.color ?? ctx.index ?? 0) % PALETTE.length]}">${idx}. ${esc(node.text)}</span>`
  }
  if (k === 'root' && ncolor) return `<span style="color:#fff">${esc(node.text)}</span>`
  if (ncolor) return `<span style="color:${esc(ncolor)}">${esc(node.text)}</span>`
  return esc(node.text)
}

/** 节点主题色：markers 里的 `color:#xxxxxx`（XMind 风「节点主题」）。 */
function nodeColor(node) {
  const m = (node?.markers ?? []).find((x) => /^color:#[0-9a-fA-F]{3,8}$/.test(String(x)))
  return m ? String(m).slice('color:'.length) : ''
}

/**
 * D-03：改名输入框里只放「裸文字」。显示层的 L1 序号（`1. ` / `1、`）不是数据 ——
 * 若旧数据/手工文件把序号写进了 text，这里也剥掉，避免改名后 `nodeHtml` 再加一层「1. 1. 召回」。
 */
function bareRenameText(text) {
  const s = String(text ?? '')
  const stripped = s.replace(/^\s*\d+\s*(?:\.\s+|、\s*)/, '')
  return stripped.trim() && stripped !== s ? stripped.trim() : s.trim()
}

/** 节点 div 的 className（对应 preview renderTree 的拼法）。 */
function nodeClassOf(node, ctx = {}) {
  const k = kindOf(node, ctx.depth)
  const base = k === 'root' ? 'root' : k === 'branch' ? 'lvl1' : ''
  const extra = k === 'doc' ? ' docnode' : k === 'sess' ? ' sessnode' : k === 'map' ? ' mapnode' : ''
  const stName = ctx.sessionState === 'pending' ? 'waiting' : ctx.sessionState
  const st = k === 'sess' ? ' ' + (stName ?? 'idle') : ''
  return `md-node ${base}${extra}${st}`.replace(/\s+/g, ' ').trim()
}

exports.PALETTE = PALETTE;
exports.esc = esc;
exports.kindOf = kindOf;
exports.flatten = flatten;
exports.docInfo = docInfo;
exports.nodeHtml = nodeHtml;
exports.nodeColor = nodeColor;
exports.bareRenameText = bareRenameText;
exports.nodeClassOf = nodeClassOf;

};
__CODE__["src/client/lib/sessionState.js"] = function (module, exports, require) {
/**
 * dsh-ym-mindmap — 会话状态判定（4 态 + 已归档）。
 *
 * 数据源：/workspace 的 sessions（{sessionId,title,running,blank,...}）
 * + 可选 lastAgentError / pending（awaiting 交互）。
 */
const STATE_META = {
  running: { key: 'running', label: '运行中', dot: 'green', mark: '🟢' },
  pending: { key: 'pending', label: '等你确认', dot: 'yellow', mark: '🟡' },
  idle: { key: 'idle', label: '空闲', dot: 'gray', mark: '⚪' },
  error: { key: 'error', label: '出错', dot: 'red', mark: '🔴' },
  archived: { key: 'archived', label: '已归档', dot: 'faded', mark: '◻︎' },
}

/** 会话快照 → 状态名。 */
function stateOf(snap = {}) {
  if (!snap) return 'archived'
  if (snap.inWorkspace === false) return 'archived'
  if (snap.lastAgentError) return 'error'
  if (snap.running === true) return 'running'
  if ((snap.pending ?? snap.pendingInteractions ?? 0) > 0) return 'pending'
  return 'idle'
}

function stateLabel(state) {
  return (STATE_META[state] ?? STATE_META.idle).label
}

/** 状态 → nodeClassOf 用的短点（g/y/i/r）。 */
function stateDot(state) {
  return { running: 'g', pending: 'y', idle: 'i', error: 'r', archived: 'a' }[state] ?? 'i'
}

exports.STATE_META = STATE_META;
exports.stateOf = stateOf;
exports.stateLabel = stateLabel;
exports.stateDot = stateDot;

};
__CODE__["src/client/lib/shortcuts.js"] = function (module, exports, require) {
/**
 * dsh-ym-mindmap — 画布键盘快捷键 → 动作名（纯函数，可单测）。
 *
 * Tab 子节点 / Enter 同级 / Ctrl+Enter 父节点 / F2 改名 / Delete 删除 /
 * Ctrl+Z 撤销 / Ctrl+Shift+Z 或 Ctrl+Y 重做。
 * 输入中（input / textarea / contentEditable）返回 null，不抢键。
 */
function shortcutOf(e) {
  if (!e || e.isComposing) return null
  const t = e.target || {}
  const tag = String(t.tagName || '').toLowerCase()
  if (tag === 'input' || tag === 'textarea' || tag === 'select' || t.isContentEditable === true) return null
  const key = e.key || ''
  const ctrl = !!(e.ctrlKey || e.metaKey)
  if (ctrl && key === 'Enter') return 'addParent'
  if (ctrl && (key === 'z' || key === 'Z')) return e.shiftKey ? 'redo' : 'undo'
  if (ctrl && (key === 'y' || key === 'Y')) return 'redo'
  if (!ctrl && !e.altKey && key === 'Tab') return 'addChild'
  if (!ctrl && !e.altKey && key === 'Enter') return 'addSibling'
  if (key === 'F2') return 'rename'
  if (key === 'Delete') return 'remove'
  return null
}

exports.shortcutOf = shortcutOf;

};
__CODE__["src/client/lib/treeOps.js"] = function (module, exports, require) {
/**
 * dsh-ym-mindmap — 画布编辑的纯函数树操作（不依赖 DOM，可单测）。
 *
 * 约定：所有函数不改入参，返回一棵新树（不可变）；找不到目标 id 时原样返回。
 * 节点结构同 parseMarkdown：{ id, text, note, markers[], children[] , docRef?, sessionRef?, mapRef? }
 */

let idSeq = 0
/** 生成节点 id（本次会话内唯一；默认前缀 new 避开 parseMarkdown 的 n1…nN，防撞号）。 */
function makeId(prefix = 'new') {
  idSeq += 1
  return `${prefix}${idSeq.toString(36)}`
}
function resetIdSeq() { idSeq = 0 }

/** 新建一个空节点。 */
function makeNode(text = '新节点') {
  return { id: makeId(), text, note: '', markers: [], children: [] }
}

/** 深拷贝一棵树（结构 + 基本字段）；不拷贝 docRef 里的额外缓存（只保引用字段本身）。 */
function cloneTree(node) {
  if (!node) return node
  const copy = { ...node, children: (node.children ?? []).map(cloneTree) }
  if (node.markers) copy.markers = [...node.markers]
  if (node.docRef) copy.docRef = { ...node.docRef }
  if (node.sessionRef) copy.sessionRef = { ...node.sessionRef }
  if (node.mapRef) copy.mapRef = { ...node.mapRef }
  return copy
}

/** 按 id 找节点（含根）。 */
function findNode(tree, id) {
  if (!tree) return null
  if (tree.id === id) return tree
  for (const kid of tree.children ?? []) {
    const hit = findNode(kid, id)
    if (hit) return hit
  }
  return null
}

/** 找 id 的父节点（根返回 null）。 */
function findParent(tree, id) {
  if (!tree) return null
  for (const kid of tree.children ?? []) {
    if (kid.id === id) return tree
    const hit = findParent(kid, id)
    if (hit) return hit
  }
  return null
}

/** candidate 是否是 ancestor 的严格后代（防「拖到自己孩子的孩子」）。 */
function isDescendant(tree, ancestorId, candidateId) {
  if (ancestorId === candidateId) return false
  const ancestor = findNode(tree, ancestorId)
  if (!ancestor) return false
  return findNode(ancestor, candidateId) !== null
}

/** 加子节点：返回新树。 */
function addChild(tree, parentId, text = '新节点') {
  const next = cloneTree(tree)
  const parent = findNode(next, parentId)
  if (!parent) return next
  parent.children = parent.children ?? []
  parent.children.push(makeNode(text))
  return next
}

/** 加同级（加在当前节点之后）；根节点没有同级 → 退化成加子节点。 */
function addSibling(tree, id, text = '新节点') {
  const next = cloneTree(tree)
  const parent = findParent(next, id)
  if (!parent) return addChild(next, id, text)
  const idx = (parent.children ?? []).findIndex((c) => c.id === id)
  if (idx < 0) return next
  parent.children.splice(idx + 1, 0, makeNode(text))
  return next
}

/** 加父节点：在 id 与其父之间插一层（新节点包住 id）。根则成为新根。 */
function addParent(tree, id, text = '新节点') {
  const next = cloneTree(tree)
  if (next.id === id) {
    const root = makeNode(text)
    root.children = [next]
    return root
  }
  const parent = findParent(next, id)
  if (!parent) return next
  const idx = parent.children.findIndex((c) => c.id === id)
  const wrapper = makeNode(text)
  wrapper.children = [parent.children[idx]]
  parent.children.splice(idx, 1, wrapper)
  return next
}

/** 改名。 */
function renameNode(tree, id, text) {
  const next = cloneTree(tree)
  const node = findNode(next, id)
  if (node) node.text = text
  return next
}

/** 删除节点（含子树）；根不可删。 */
function removeNode(tree, id) {
  const next = cloneTree(tree)
  if (next.id === id) return next
  const parent = findParent(next, id)
  if (!parent) return next
  parent.children = (parent.children ?? []).filter((c) => c.id !== id)
  return next
}

/** 折叠/展开：在 markers 里切换 'fold' 记号（读写无损）。 */
function isFolded(node) {
  return Array.isArray(node?.markers) && node.markers.includes('fold')
}
function toggleFold(tree, id) {
  const next = cloneTree(tree)
  const node = findNode(next, id)
  if (!node) return next
  const list = Array.isArray(node.markers) ? node.markers : []
  node.markers = list.includes('fold') ? list.filter((m) => m !== 'fold') : [...list, 'fold']
  return next
}

/** 拖拽换父级：dragId 挂到 targetId 下。拒绝拖到自己或自己的后代。 */
function reparent(tree, dragId, targetId) {
  if (!dragId || !targetId || dragId === targetId) return tree
  if (!findNode(tree, dragId) || !findNode(tree, targetId)) return tree
  if (isDescendant(tree, dragId, targetId)) return tree
  if (findParent(tree, targetId)?.id === dragId) return tree
  const next = cloneTree(tree)
  const oldParent = findParent(next, dragId)
  if (!oldParent) return next
  const moved = oldParent.children.find((c) => c.id === dragId)
  oldParent.children = oldParent.children.filter((c) => c.id !== dragId)
  const target = findNode(next, targetId)
  target.children = target.children ?? []
  target.children.push(moved)
  return next
}

/** 统计节点数。 */
function countNodes(tree) {
  if (!tree) return 0
  let total = 1
  for (const kid of tree.children ?? []) total += countNodes(kid)
  return total
}

exports.makeId = makeId;
exports.resetIdSeq = resetIdSeq;
exports.makeNode = makeNode;
exports.cloneTree = cloneTree;
exports.findNode = findNode;
exports.findParent = findParent;
exports.isDescendant = isDescendant;
exports.addChild = addChild;
exports.addSibling = addSibling;
exports.addParent = addParent;
exports.renameNode = renameNode;
exports.removeNode = removeNode;
exports.isFolded = isFolded;
exports.toggleFold = toggleFold;
exports.reparent = reparent;
exports.countNodes = countNodes;

};
__CODE__["src/client/slots/conversationView.js"] = function (module, exports, require) {
/**
 * dsh-ym-mindmap — 主入口（conversation.view slot）。
 *
 *   ctx.slots.inject('conversation.view', () =>
 *     ctx.slots.register({ name:'conversation.view', id:'mindmap', order:5, label: ()=>t('view.tab') }, MindMapView))
 *
 * id 'mindmap' / order 5 → 排在 chat(0) 之后、workflow-lite(20) 之前 → 「对话」右边第一个。
 */
const { VIEW_SLOT } = require("../../shared/constants.js")
const slotId = VIEW_SLOT.id
const slotOrder = VIEW_SLOT.order
const slotName = VIEW_SLOT.name

/** 注册参数（label 是函数 → 跟着 locale 切）。 */
function registration(t) {
  return {
    name: VIEW_SLOT.name,
    id: VIEW_SLOT.id,
    order: VIEW_SLOT.order,
    label: () => (typeof t === 'function' ? t('view.tab') : '思维导图'),
  }
}

function registerConversationView(ctx, t, MindMapView) {
  return ctx.slots.inject(VIEW_SLOT.name, () => ctx.slots.register(registration(t), MindMapView))
}

module.exports.default = registerConversationView;
exports.slotId = slotId;
exports.slotOrder = slotOrder;
exports.slotName = slotName;
exports.registration = registration;
exports.registerConversationView = registerConversationView;

};
__CODE__["src/shared/constants.js"] = function (module, exports, require) {
/**
 * dsh-ym-mindmap — 共享常量（Host 与 Client 都用）。
 */

/** 路由前缀（ctx.webServer.register({ kind: 'prefix' })）。 */
const BASE = '/dsh-ym-mindmap-dev'

/** 插件 id（cordis 行 id、slot 归属）。 */
const PLUGIN_ID = 'dsh-ym-mindmap-dev'

/** 工具名前缀：dev 包与正式包各自注册独立的工具名，避免同名冲突。 */
const TOOL_PREFIX = 'mindmap_dev_'

/** 导图文件相对工作区根的路径（一个工作区只有一张）。 */
const MAP_FILE = '.dsh/mindmap.md'

/** 子导图目录（相对工作区根）。 */
const MAPS_DIR = '.dsh/mindmaps'

/** 上限：保存/写入的字节数。 */
const MAX_SAVE_BYTES = 2 * 1024 * 1024

/** 允许的文档扩展名。 */
const DOC_EXT = /\.(md|markdown)$/i

/** 文档缩略卡片的正文行数。 */
const PREVIEW_LINES = 4

/** 会话状态枚举。 */
const SESSION_STATE = {
  running: 'running',
  pending: 'pending',
  idle: 'idle',
  error: 'error',
  archived: 'archived',
}

/** conversation.view 注册信息。 */
const VIEW_SLOT = {
  name: 'conversation.view',
  id: 'mindmap-dev',
  order: 6,
}

/** i18n 命名空间。 */
const NS = 'mindmap.docs.dev'

/** 新建导图的中心节点文字。 */
const NEW_TOPIC = '新主题'

exports.BASE = BASE;
exports.PLUGIN_ID = PLUGIN_ID;
exports.TOOL_PREFIX = TOOL_PREFIX;
exports.MAP_FILE = MAP_FILE;
exports.MAPS_DIR = MAPS_DIR;
exports.MAX_SAVE_BYTES = MAX_SAVE_BYTES;
exports.DOC_EXT = DOC_EXT;
exports.PREVIEW_LINES = PREVIEW_LINES;
exports.SESSION_STATE = SESSION_STATE;
exports.VIEW_SLOT = VIEW_SLOT;
exports.NS = NS;
exports.NEW_TOPIC = NEW_TOPIC;

};
__CODE__["src/shared/filekinds.js"] = function (module, exports, require) {
/** dsh-ym-mindmap — 节点可挂的文件类型（按扩展名）。 */
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp|svg)$/i
const EXCEL_EXT = /\.(xlsx|xls|csv)$/i
const PDF_EXT = /\.pdf$/i
const WORD_EXT = /\.(docx|doc)$/i
const TEXT_EXT = /\.txt$/i
const DRAWIO_EXT = /\.drawio$/i

/** @returns {'image'|'excel'|'pdf'|'word'|'md'|'text'|'drawio'|''} */
function fileKindOf(path) {
  const s = String(path ?? '')
  if (/\.(md|markdown)$/i.test(s)) return 'md'
  if (TEXT_EXT.test(s)) return 'text'
  if (DRAWIO_EXT.test(s)) return 'drawio'
  if (IMAGE_EXT.test(s)) return 'image'
  if (EXCEL_EXT.test(s)) return 'excel'
  if (PDF_EXT.test(s)) return 'pdf'
  if (WORD_EXT.test(s)) return 'word'
  return ''
}

const FILE_KIND_LABEL = { image: '图片', excel: 'Excel', pdf: 'PDF', word: 'Word', md: 'MD', text: '文本', drawio: 'Drawio' }
const FILE_KIND_ICON = { image: '🖼️', excel: '📊', pdf: '📕', word: '📝', md: '📄', text: '📃', drawio: '🧭' }

exports.IMAGE_EXT = IMAGE_EXT;
exports.EXCEL_EXT = EXCEL_EXT;
exports.PDF_EXT = PDF_EXT;
exports.WORD_EXT = WORD_EXT;
exports.TEXT_EXT = TEXT_EXT;
exports.DRAWIO_EXT = DRAWIO_EXT;
exports.fileKindOf = fileKindOf;
exports.FILE_KIND_LABEL = FILE_KIND_LABEL;
exports.FILE_KIND_ICON = FILE_KIND_ICON;

};
__CODE__["src/shared/types.js"] = function (module, exports, require) {
/**
 * dsh-ym-mindmap — 共享类型（JSDoc 注释形态，纯 JS）。
 *
 * @typedef {{ kind: 'local', path: string, title?: string, preview?: string, mtimeMs?: number, size?: number }} LocalDocRef
 * @typedef {{ kind: 'url', url: string, title?: string, fetchedAt?: number }} UrlDocRef
 * @typedef {LocalDocRef | UrlDocRef} DocRef
 * @typedef {{ sessionId: string, title?: string }} SessionRef
 * @typedef {{ mapId: string, title?: string, summary?: string, nodes?: number }} MapRef
 * @typedef {{ id: string, text: string, note: string, markers: string[], children: MMNode[], docRef?: DocRef|null, sessionRef?: SessionRef|null, mapRef?: MapRef|null }} MMNode
 */

const DOC_KIND = { local: 'local', url: 'url' }
const SESSION_STATE = ['running', 'pending', 'idle', 'error', 'archived']

exports.DOC_KIND = DOC_KIND;
exports.SESSION_STATE = SESSION_STATE;

};
__CODE__["locale/zh.json"] = function (module, exports, require) {
module.exports = {
  "meta": {
    "title": "dsh-ym-mindmap-dev 思维导图 · 开发版",
    "description": "工作区级思维导图（开发版，dsh-ym-mindmap-dev）：一个工作区一张，存在 .dsh/mindmap.md。节点可挂文档、会话（带状态）、子思维导图。",
    "detail": "docs/DETAIL.md"
  },
  "view": {
    "tab": "思维导图 · 开发版"
  },
  "empty": {
    "title": "这个工作区还没有思维导图",
    "create": "＋ 新建思维导图",
    "fromChat": "从对话生成"
  }
}
;
};
__CODE__["locale/en.json"] = function (module, exports, require) {
module.exports = {
  "meta": {
    "title": "dsh-ym-mindmap-dev Mind Map · Dev",
    "description": "Workspace-level mind map (dev build, dsh-ym-mindmap-dev): one map per workspace stored in .dsh/mindmap.md. Nodes can hold local/online documents, sessions with live status, and child mind maps.",
    "detail": "docs/DETAIL.md"
  },
  "view": {
    "tab": "Mind Map · Dev"
  },
  "empty": {
    "title": "This workspace has no mind map yet",
    "create": "+ New mind map",
    "fromChat": "Generate from chat"
  }
}
;
};
__CODE__["src/client/styles/mindmap.css"] = function (module, exports, require) {
module.exports = "/* dsh-ym-mindmap — 根容器与视图框架（配色/画布/卡片等由 preview-port.css 提供，从 preview HTML 原样搬来） */\n.dsh-ym-mindmap-root {\n  position: relative;\n  isolation: isolate;\n  width: 100%;\n  height: 100%;\n  min-height: 480px;\n  overflow: hidden;\n  background: var(--map-bg, #f6f6f6);\n  --map-bg: var(--dsw-alias-bg-layer-1, #f6f6f6);\n  --node-fg: var(--dsw-alias-label-primary, #444446);\n}\n.mmd-loading { padding: 24px; color: var(--dsw-alias-label-secondary, #666); }\n\n/* preview 的 .view 是 position:relative;overflow:hidden；这里 root 承担同一角色，\n   故 .canvastop/.canvas 的 absolute 定位以 root 为参照。 */\n.dsh-ym-mindmap-root .canvas { position: absolute; inset: 0; }\n\n/* 思维导图 tab 是「整屏画布」的 View：挂上期间把 DSH 的对话输入框 / 列宽拖柄藏掉\n   （同 workflow-lite 的 data-workflow-lite-active 做法，见其客户端 CSS）。 */\n[data-conversation-content][data-mindmap-active] [data-conversation-region=\"composer\"],\n[data-conversation-content][data-mindmap-active] [data-width-handle] { display: none !important; }\n";
};
__CODE__["src/client/styles/preview-port.css"] = function (module, exports, require) {
module.exports = "/* dsh-ym-mindmap — 按 preview HTML 移植的画布样式（原样搬）\r\n   局部变量回退：DSH 有 --dsw-alias-* token，--map-bg 是我们自定义的 */\r\n.dsh-ym-mindmap-root{\r\n  --map-bg: var(--dsw-alias-bg-layer-1, #f6f6f6);\r\n  --node-fg: var(--dsw-alias-label-primary, #444446);\r\n}\r\n/* ---------- 画布 ---------- */\r\n.canvas{position:absolute;inset:0;overflow:hidden;background:var(--map-bg);cursor:grab}\r\n.canvas.grabbing{cursor:grabbing}\r\n.world{position:absolute;left:50%;top:50%;transform-origin:0 0}\r\n.branch{position:absolute;pointer-events:none;overflow:visible}\r\n.lbl{position:absolute;transform:translate(-50%,-50%);font-size:11px;letter-spacing:.06em;color:var(--dsw-alias-label-secondary);text-transform:uppercase;pointer-events:none;opacity:.8}\r\n\r\n/* 节点：XMind 逻辑图风 —— 中心主题蓝块、L1 彩色文字（带序号）、子级纯文字无框 */\r\n.md-node{position:absolute;transform:translate(-50%,-50%);display:flex;align-items:center;justify-content:center;\r\n  padding:2px 4px;border-radius:4px;font-size:13px;line-height:1.4;white-space:nowrap;\r\n  background:transparent;color:var(--node-fg);border:none;\r\n  transition:background .12s ease}\r\n.md-node:hover{background:rgba(120,140,170,.08)}\r\n.md-node.root{background:#3b6fe0;color:#fff;border:none;border-radius:8px;font-size:14px;font-weight:600;padding:6px 12px;box-shadow:0 2px 6px rgba(59,111,224,.28)}\r\n.md-node.lvl1{font-size:13.5px;font-weight:600}\r\n.md-node.leaf{font-size:13px}\r\n.md-node.sel{outline:2px solid #4dc4ff;outline-offset:1px;border-radius:4px}\r\n.md-node .plus,.md-node .mmd-collapse{position:absolute;width:16px;height:16px;border-radius:50%;background:var(--dsw-alias-bg-overlay);border:1.2px solid var(--dsw-alias-border-l2);display:flex;align-items:center;justify-content:center;font-size:11px;line-height:1;cursor:pointer;color:#8a94a6;z-index:2}\r\n.md-node .plus{right:-20px;top:50%;transform:translateY(-50%);opacity:0}\r\n.md-node:hover .plus{opacity:1}\r\n.md-node .mmd-collapse{left:-20px;top:50%;transform:translateY(-50%)}\r\n\r\n/* 文档缩略卡片（挂在 docRef 的节点上，用 dangerouslySetInnerHTML） */\r\n.md-node.docnode{display:block;padding:0;border-radius:14px;white-space:normal;width:212px;overflow:visible;border:1.5px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-overlay)}\r\n.md-node.docnode .hit{cursor:pointer;display:block;border-radius:12px;overflow:hidden}\r\n.md-node.docnode .hdr{display:flex;align-items:center;gap:6px;padding:8px 11px 5px;font-size:12.5px;font-weight:700;color:var(--dsw-alias-label-primary)}\r\n.md-node.docnode .hdr .fn{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\r\n.md-node.docnode .body{padding:0 11px 7px;font-size:11.5px;line-height:1.55;color:#8a93a2;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}\r\n.md-node.docnode .tagrow{display:flex;align-items:center;gap:6px;padding:0 11px 9px}\r\n.badge{font-size:10px;border-radius:5px;padding:1px 6px;line-height:16px}\r\n.badge.local{color:#1d9a62;background:rgba(34,160,107,.1)}\r\n.badge.online{color:#3b6fe0;background:rgba(59,111,224,.1)}\r\n.docnode .stripe{position:absolute;left:0;top:0;bottom:0;width:4px;border-radius:14px 0 0 14px;background:currentColor}\r\n\r\n/* 会话卡片：状态点 + 「正在做什么」 */\r\n.md-node.sessnode{display:block;padding:0;border-radius:14px;white-space:normal;width:228px;border:1.5px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-overlay)}\r\n.md-node.sessnode .hit{cursor:pointer;display:block;padding:8px 11px 7px;border-radius:12px}\r\n.sessnode .top{display:flex;align-items:center;gap:7px;font-size:12.5px;font-weight:700;color:var(--dsw-alias-label-primary)}\r\n.sessnode .top .st{margin-left:auto;font-size:11px;font-weight:600;display:flex;align-items:center;gap:5px}\r\n.sessnode .desc{padding:3px 0 0;font-size:11.5px;color:#8a93a2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\r\n.sessnode .pend{margin:4px 0 0;padding:2px 6px;border-radius:5px;font-size:11.5px;font-weight:600;color:#8a5a00;background:rgba(223,142,29,.14);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\r\n.sessnode .sid{font-size:10.5px;color:#9aa3b2;font-family:ui-monospace,Consolas,monospace;margin-top:3px}\r\n.sessnode.running{box-shadow:inset 3px 0 0 var(--dsw-alias-state-success-primary)}\r\n.sessnode.waiting{box-shadow:inset 3px 0 0 var(--dsw-alias-state-warn-primary)}\r\n.sessnode.idle{box-shadow:inset 3px 0 0 var(--dsw-alias-state-idle-primary)}\r\n.sessnode.error{box-shadow:inset 3px 0 0 var(--dsw-alias-state-error-primary)}\r\n.sessnode.archived{opacity:.45}\r\n\r\n/* 子思维导图节点：缩略图 + AI 摘要 + 点击前往 */\r\n.md-node.mapnode{display:block;padding:0;border-radius:14px;white-space:normal;width:232px;border:1.5px solid #c9d6f5;background:var(--dsw-alias-bg-overlay)}\r\n.md-node.mapnode .hit{cursor:pointer;display:block;border-radius:12px;overflow:hidden}\r\n.mapnode .mmhdr{display:flex;align-items:center;gap:6px;padding:7px 10px 5px;font-size:12.5px;font-weight:700;color:var(--dsw-alias-label-primary)}\r\n.mapnode .mmhdr .micon{width:22px;height:22px;border-radius:5px;background:linear-gradient(135deg,#dfe8ff,#b9ccff);display:inline-flex;align-items:center;justify-content:center;font-size:12px;flex:none}\r\n.mapnode .mmsum{padding:0 10px 6px;font-size:11.5px;line-height:1.5;color:var(--dsw-alias-label-secondary);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}\r\n.mapnode .mmmeta{display:flex;align-items:center;gap:6px;padding:0 10px 8px}\r\n.mapnode .mmbadge{font-size:10px;border-radius:5px;padding:1px 6px;line-height:16px;color:#3b6fe0;background:rgba(59,111,224,.1)}\r\n.mapnode .mmarr{margin-left:auto;font-size:11px;color:#3b6fe0}\r\n.mapnode .thumbsvg{display:block;width:100%;height:44px;border-bottom:1px solid var(--dsw-alias-border-l1);background:linear-gradient(180deg,#f3f7ff,#eef3ff)}\r\n\r\n/* 面包屑（可点：上一级 / 子导图） */\r\n.crumb{display:flex;align-items:center;gap:5px;background:transparent;border:none;border-radius:0;padding:0;font-size:12px;color:var(--dsw-alias-label-primary);white-space:nowrap}\r\n.crumb .cp{cursor:pointer;border:none;background:none;font:inherit;color:var(--dsw-alias-label-secondary);padding:2px 4px;border-radius:5px}\r\n.crumb .cp:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}\r\n.crumb .cp.cur{color:var(--dsw-alias-label-primary);font-weight:600;cursor:default}\r\n.crumb .sep{opacity:.5}\r\n.crumb .file{color:var(--dsw-alias-label-secondary);opacity:.85;font-size:11.5px}\r\n\r\n/* 画布工具条 */\r\n.canvastop{position:absolute;left:16px;top:14px;z-index:5;display:flex;flex-direction:column;align-items:flex-start;gap:6px}\r\n.canvastop .toprow{display:flex;align-items:center;gap:8px}\r\n.canvastop .crumb{background:transparent;border:none;border-radius:0;padding:0;font-size:12px;color:var(--dsw-alias-label-primary)}\r\n.canvastop .crumb b{color:var(--dsw-alias-label-primary)}\r\n.canvastop .crumb .crumb-btn{border:none;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;cursor:pointer;padding:2px 4px;border-radius:5px}\r\n.canvastop .crumb .crumb-btn:hover{background:transparent;color:var(--dsw-alias-label-primary);text-decoration:underline}\r\n.canvastop button{background:var(--dsw-alias-bg-overlay);border:1px solid var(--dsw-alias-border-l1);border-radius:7px;padding:5px 9px;font-size:12px;color:var(--dsw-alias-label-secondary);cursor:pointer}\r\n.canvastop button.primary{background:var(--dsw-alias-brand-primary);color:#fff;border-color:var(--dsw-alias-brand-primary)}\r\n.canvastop .layoutdock{display:flex;flex-direction:column;gap:4px}\r\n.canvastop .layoutdock .layicon{width:30px;height:30px;padding:0;display:flex;align-items:center;justify-content:center;border-radius:7px;line-height:1;background:#fff;color:#8a94a6;border:1px solid var(--dsw-alias-border-l1)}\r\n.canvastop .layoutdock .layicon:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}\r\n.canvastop .layoutdock .layicon.on{background:#fff;color:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);box-shadow:inset 0 0 0 1px var(--dsw-alias-brand-primary)}\r\n.zoomrow{display:inline-flex;align-items:center;gap:4px}\r\n.zoomrow button{background:var(--dsw-alias-bg-overlay);border:1px solid var(--dsw-alias-border-l1);border-radius:6px;width:28px;height:26px;padding:0;cursor:pointer;color:var(--dsw-alias-label-secondary)}\r\n.hintbar{position:absolute;left:50%;bottom:14px;transform:translateX(-50%);font-size:11.5px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-overlay);border:1px solid var(--dsw-alias-border-l1);border-radius:999px;padding:4px 12px;z-index:5;white-space:nowrap}\r\n\r\n/* 右键上下文菜单 v2：分组 + 图标列 + 快捷键 + 危险项 + 二级菜单 */\r\n.ctxmenu{position:fixed;z-index:300;display:none;flex-direction:column;width:276px;background:var(--dsw-alias-bg-overlay);border:1px solid var(--dsw-alias-border-l2);border-radius:10px;padding:5px;box-shadow:0 10px 30px rgba(0,0,0,.18);font-size:12.5px;user-select:none}\r\n.ctxmenu.show{display:flex}\r\n.ctxmenu .ctxhead{display:flex;align-items:center;gap:6px;font-size:11px;color:var(--dsw-alias-label-secondary);padding:6px 9px 4px;border-bottom:1px solid var(--dsw-alias-border-l1);margin-bottom:2px}\r\n.ctxmenu .ctxhead .dot{width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-brand-primary);flex:none}\r\n.ctxmenu .ctxhead .nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\r\n.ctxmenu .ctxgroup{display:flex;flex-direction:column}\r\n.ctxmenu .sep{height:1px;background:var(--dsw-alias-border-l1);margin:4px 6px}\r\n.ctxmenu .mh{font-size:10.5px;color:var(--dsw-alias-label-secondary);opacity:.72;letter-spacing:.04em;padding:5px 9px 2px}\r\n.ctxmenu .mi{display:flex;align-items:center;gap:9px;width:100%;border:none;background:transparent;text-align:left;padding:7px 9px;border-radius:6px;color:var(--dsw-alias-label-primary);font:inherit;cursor:pointer}\r\n.ctxmenu .mi .ic{width:18px;flex:none;text-align:center;font-size:13.5px;line-height:1;color:var(--dsw-alias-label-secondary)}\r\n.ctxmenu .mi .lb{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\r\n.ctxmenu .mi .kb{flex:none;font-size:11px;font-family:Consolas,\"Cascadia Mono\",monospace;color:var(--dsw-alias-label-secondary);opacity:.75}\r\n.ctxmenu .mi .arrow{flex:none;font-size:11px;color:var(--dsw-alias-label-secondary);opacity:.75}\r\n.ctxmenu .mi:hover{background:var(--dsw-alias-bg-layer-2)}\r\n.ctxmenu .mi.accent{color:var(--dsw-alias-brand-primary)}\r\n.ctxmenu .mi.accent .ic{color:var(--dsw-alias-brand-primary)}\r\n.ctxmenu .mi.ai{color:#7a4dd8}\r\n.ctxmenu .mi.ai .ic{color:#7a4dd8}\r\n.ctxmenu .mi.ai:hover{background:color-mix(in srgb,#7a4dd8 12%,transparent)}\r\n.ctxmenu .mi.danger{color:var(--dsw-alias-state-error-primary)}\r\n.ctxmenu .mi.danger .ic{color:var(--dsw-alias-state-error-primary)}\r\n.ctxmenu .mi.danger:hover{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 12%,transparent)}\r\n.ctxmenu .mi.disabled{opacity:.42;cursor:default}\r\n.ctxmenu .mi.disabled:hover{background:transparent}\r\n/* 动作小按钮：图标+文字左右并排、左对齐（同一行横排多个；矮而紧凑） */\r\n.ctxmenu .mmenu-row{display:flex;gap:2px;padding:2px 2px 4px;flex-wrap:wrap}\r\n.ctxmenu .mtile{flex:1 1 auto;min-width:0;display:flex;flex-direction:row;align-items:center;justify-content:flex-start;gap:3px;border:none;background:transparent;border-radius:6px;padding:5px 4px;color:var(--dsw-alias-label-primary);font:inherit;cursor:pointer;white-space:nowrap}\r\n.ctxmenu .mtile:hover{background:var(--dsw-alias-bg-layer-2)}\r\n.ctxmenu .mtile .ti{flex:none;font-size:12px;line-height:1;color:var(--dsw-alias-label-secondary)}\r\n.ctxmenu .mtile .tl{font-size:11px;line-height:1.2;color:var(--dsw-alias-label-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\r\n.ctxmenu .mtile .tn{font-size:10px;line-height:1.2;color:var(--dsw-alias-label-secondary);opacity:.75;white-space:nowrap;flex:none}\r\n.ctxmenu .mtile.accent{color:var(--dsw-alias-brand-primary)}\r\n.ctxmenu .mtile.accent .ti{color:var(--dsw-alias-brand-primary)}\r\n.ctxmenu .mtile.ai{color:#7a4dd8}\r\n.ctxmenu .mtile.ai .ti{color:#7a4dd8}\r\n.ctxmenu .mtile.ai:hover{background:color-mix(in srgb,#7a4dd8 12%,transparent)}\r\n.ctxmenu .mtile.danger{color:var(--dsw-alias-state-error-primary)}\r\n.ctxmenu .mtile.danger .ti{color:var(--dsw-alias-state-error-primary)}\r\n.ctxmenu .mtile.disabled{opacity:.42;cursor:default}\r\n.ctxmenu .mtile.disabled:hover{background:transparent}\r\n.ctxmenu .mtile.on{background:var(--dsw-alias-bg-layer-2)}\r\n/* 节点主题色：点击后在菜单内下方展开（不浮侧边） */\r\n.ctxmenu .ctxpalette{margin:2px 4px 4px;padding:4px 4px 2px;border-top:1px solid var(--dsw-alias-border-l1)}\r\n.ctxmenu .ctxpalette .smh{font-size:10.5px;color:var(--dsw-alias-label-secondary);opacity:.72;padding:3px 5px 2px}\r\n.ctxmenu .ctxswatch{display:flex;flex-wrap:wrap;gap:6px;padding:6px 9px 4px}\r\n.ctxmenu .ctxcolor{width:20px;height:20px;border-radius:50%;display:block;border:2px solid var(--dsw-alias-bg-overlay);box-shadow:0 0 0 1px var(--dsw-alias-border-l2);cursor:pointer;padding:0}\r\n\r\n/* 右侧格式面板（XMind 的「格式」面板，可收起） */\r\n.fmtpanel{position:absolute;right:0;top:0;bottom:0;width:236px;background:var(--dsw-alias-bg-overlay);border-left:1px solid var(--dsw-alias-border-l1);padding:12px;font-size:12px;color:var(--dsw-alias-label-secondary);z-index:4}\r\n.fmtpanel h4{margin:0 0 8px;font-size:12px;color:var(--dsw-alias-label-primary)}\r\n.fmtpanel .sec{margin-bottom:14px}\r\n.fmtpanel .row{display:flex;justify-content:space-between;padding:3px 0}\r\n.fmtpanel .swatch{width:16px;height:16px;border-radius:5px;display:inline-block}\r\n.fmtpanel .k{color:var(--dsw-alias-label-secondary)}\r\n.fmtpanel .pill{display:inline-block;padding:1px 8px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);font-size:11px;margin:2px 3px 0 0}\r\n\r\n/* 弹窗 */\r\n.modal-mask{position:fixed;inset:0;background:rgba(16,18,22,.45);z-index:100;display:none;align-items:center;justify-content:center}\r\n.modal-mask.show{display:flex}\r\n.modal{width:min(720px,86vw);max-height:80vh;background:var(--dsw-alias-bg-overlay);border:1px solid var(--dsw-alias-border-l2);border-radius:14px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 24px 70px rgba(0,0,0,.35)}\r\n.modal .mhdr{display:flex;align-items:center;gap:8px;padding:11px 14px;border-bottom:1px solid var(--dsw-alias-border-l1);font-size:13px;font-weight:600}\r\n.modal .mhdr .path{font-weight:400;color:var(--dsw-alias-label-secondary);font-size:12px}\r\n.modal .mhdr .grow{flex:1}\r\n.modal .mhdr button{border:1px solid var(--dsw-alias-border-l2);border-radius:6px;padding:4px 10px;font-size:12px;background:transparent;color:var(--dsw-alias-label-primary);cursor:pointer}\r\n.modal .mhdr button.primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:#fff}\r\n.modal .segtabs{display:inline-flex;border:1px solid var(--dsw-alias-border-l2);border-radius:7px;overflow:hidden;margin-right:8px}\r\n.modal .segtabs button{border:0;border-radius:0;padding:4px 12px;font-size:12px}\r\n.modal .segtabs button.on{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-weight:600}\r\n.modal .docview{flex:1;min-height:300px;overflow:auto;padding:14px 20px}\r\n.modal .docview h1{font-size:20px;margin:0 0 12px;padding-bottom:6px;border-bottom:1px solid var(--dsw-alias-border-l1)}\r\n.modal .docview h2{font-size:16px;margin:14px 0 6px}\r\n.modal .docview h3{font-size:14px;margin:12px 0 4px}\r\n.modal .docview p{margin:6px 0;line-height:1.7}\r\n.modal .docview ul{margin:4px 0 4px;padding-left:20px}\r\n.modal .docview li{margin:2px 0;line-height:1.6}\r\n.modal .docview code{background:var(--dsw-alias-bg-layer-2);border-radius:4px;padding:1px 5px;font-family:ui-monospace,Consolas,monospace;font-size:12px}\r\n.modal .docview pre{background:var(--dsw-alias-bg-layer-2);border-radius:8px;padding:10px 12px;overflow:auto;font-size:12px}\r\n.modal .docview blockquote{border-left:3px solid var(--dsw-alias-border-l2);margin:6px 0;padding:2px 10px;color:var(--dsw-alias-label-secondary)}\r\n.modal .docview a{color:var(--dsw-alias-brand-primary)}\r\n.modal textarea{flex:1;min-height:300px;border:none;resize:none;padding:14px 16px;font-family:ui-monospace,Consolas,monospace;font-size:12.5px;line-height:1.65;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);outline:none}\r\n.modal .mfoot{display:flex;justify-content:space-between;padding:8px 14px;border-top:1px solid var(--dsw-alias-border-l1);font-size:11.5px;color:var(--dsw-alias-label-secondary)}\r\n\r\n.toast{position:fixed;left:50%;bottom:50px;transform:translateX(-50%);background:#111418;color:#fff;border-radius:8px;padding:8px 16px;font-size:12.5px;z-index:200;opacity:0;pointer-events:none;transition:opacity .2s}\r\n.toast.show{opacity:1}\r\n\r\n/* ── U4 改名框（重做样式） ─────────────────────────────── */\r\n.mmd-rename{display:flex;align-items:center;gap:6px;background:var(--dsw-alias-bg-overlay);border:1px solid var(--dsw-alias-border-l2);border-radius:12px;padding:8px 10px;box-shadow:0 10px 28px rgba(15,23,42,.16);}\r\n.mmd-rename input{flex:1;min-width:170px;font-size:13px;line-height:1.5;padding:6px 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);outline:none;}\r\n.mmd-rename input:focus{border-color:#4dc4ff;box-shadow:0 0 0 2px rgba(77,196,255,.25);}\r\n.mmd-rename button{border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary);border-radius:8px;padding:5px 10px;font-size:12.5px;cursor:pointer;}\r\n.mmd-rename button:first-of-type{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:#fff;}\r\n.mmd-rename button:hover{filter:brightness(.96);}\r\n\r\n/* ── 挂文档 / 绑会话面板（DSH 风格：跟 ctxmenu 一致：bg-overlay + border-l2 + 裸 button hover 高亮） ── */\r\n.mmd-bindpanel{position:fixed;left:50%;top:12%;transform:translateX(-50%);z-index:220;width:340px;max-height:76vh;display:flex;flex-direction:column;overflow:hidden;background:var(--dsw-alias-bg-overlay);border:1px solid var(--dsw-alias-border-l2);border-radius:10px;padding:4px;box-shadow:0 10px 30px rgba(0,0,0,.22);font-size:12.5px;color:var(--dsw-alias-label-primary)}\r\n.mmd-bindpanel .bp-hdr{padding:6px 10px 4px;font-size:11.5px;font-weight:600;color:var(--dsw-alias-label-secondary)}\r\n.mmd-bindpanel .bp-tabs{display:flex;gap:2px;padding:0 4px 4px}\r\n.mmd-bindpanel .bp-tab{border:none;background:transparent;color:var(--dsw-alias-label-secondary);padding:5px 10px;border-radius:6px;font:inherit;cursor:pointer}\r\n.mmd-bindpanel .bp-tab:hover{background:var(--dsw-alias-bg-layer-2)}\r\n.mmd-bindpanel .bp-tab.on{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-weight:600}\r\n.mmd-bindpanel .bp-list{overflow:auto;max-height:44vh;padding:0 2px}\r\n.mmd-bindpanel .bp-row{display:flex;flex-direction:row;align-items:center;gap:6px;width:100%;border:none;background:transparent;text-align:left;padding:6px 10px;border-radius:6px;font:inherit;color:var(--dsw-alias-label-primary);cursor:pointer}\r\n.mmd-bindpanel .bp-row:hover{background:var(--dsw-alias-bg-layer-2)}\r\n.mmd-bindpanel .bp-row.on{background:var(--dsw-alias-bg-layer-2);font-weight:600}\r\n.mmd-bindpanel .bp-sub{font-size:11px;color:var(--dsw-alias-label-secondary);font-weight:400;flex:none;white-space:nowrap}\r\n.mmd-bindpanel .bp-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\r\n.mmd-bindpanel .bp-dot{display:inline-block;width:6px;height:6px;border-radius:50%;margin-right:5px;background:var(--dsw-alias-state-idle-primary)}\r\n.mmd-bindpanel .bp-dot.running{background:var(--dsw-alias-state-success-primary)}\r\n.mmd-bindpanel .bp-dot.waiting{background:var(--dsw-alias-state-warn-primary)}\r\n.mmd-bindpanel .bp-dot.error{background:var(--dsw-alias-state-error-primary)}\r\n.mmd-bindpanel .bp-empty{padding:8px 10px;color:var(--dsw-alias-label-secondary)}\r\n.mmd-bindpanel .bp-foot{display:flex;justify-content:flex-end;gap:4px;padding:4px;flex:none}\r\n/* 中段滚动容器：节点卡片加进来后面板可能超高 → 滚中段、footer 固定可见 */\r\n.mmd-bindpanel .bp-scroll{flex:1;min-height:0;overflow-y:auto;padding-bottom:2px}\r\n/* 内层树的滚动交给外层统一处理，避免双滚动条 */\r\n.mmd-bindpanel .bp-scroll .bp-tree{max-height:none}\r\n.mmd-bindpanel .bp-scroll .bp-list{max-height:none}\r\n.mmd-bindpanel .bp-btn{border:none;background:transparent;color:var(--dsw-alias-label-primary);padding:5px 10px;border-radius:6px;font:inherit;cursor:pointer}\r\n.mmd-bindpanel .bp-btn:hover{background:var(--dsw-alias-bg-layer-2)}\r\n.mmd-bindpanel .bp-btn.primary{background:var(--dsw-alias-brand-primary);color:#fff}\r\n.mmd-bindpanel .bp-btn:disabled{opacity:.4;cursor:default}\r\n.mmd-bindpanel .bp-input{width:100%;box-sizing:border-box;margin:0 0 4px;padding:6px 10px;border-radius:6px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;outline:none}\r\n.mmd-bindpanel .bp-input:focus{border-color:var(--dsw-alias-brand-primary)}\r\n.mmd-bindpanel .bp-zone{padding:0 2px}\r\n.mmd-bindpanel .bp-card{margin:4px 2px;padding:8px 10px;border-radius:6px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2)}\r\n.mmd-bindpanel .bp-card .bp-ct{font-weight:600}\r\n.mmd-bindpanel .bp-card .bp-cs{font-size:11.5px;color:var(--dsw-alias-label-secondary);margin-top:2px}\r\n.mmd-bindpanel .bp-meta-row{display:flex;flex-direction:column;gap:3px;margin-top:6px}\r\n.mmd-bindpanel .bp-meta-lbl{font-size:11px;color:var(--dsw-alias-label-secondary)}\r\n.mmd-bindpanel .bp-meta-input{margin:0;resize:vertical}\r\n.mmd-bindpanel .bp-loading{padding:8px 10px;color:var(--dsw-alias-label-secondary)}\r\n/* 挂文件 · 目录树 + 新建 */\r\n.mmd-bindpanel{width:400px}\r\n.mmd-bindpanel .bp-toolbar{display:flex;gap:4px;padding:0 2px 4px}\r\n.mmd-bindpanel .bp-tbtn{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);padding:4px 8px;border-radius:6px;font:inherit;font-size:12px;cursor:pointer}\r\n.mmd-bindpanel .bp-tbtn:hover{background:var(--dsw-alias-bg-layer-2)}\r\n.mmd-bindpanel .bp-tbtn.on{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:#fff}\r\n.mmd-bindpanel .bp-inline-new{display:flex;gap:4px;align-items:center;padding:0 2px}\r\n.mmd-bindpanel .bp-inline-new .bp-input{margin:0;flex:1}\r\n.mmd-bindpanel .bp-hint{font-size:11px;color:var(--dsw-alias-label-secondary);padding:2px 4px 2px}\r\n.mmd-bindpanel .bp-hint.err{color:var(--dsw-alias-state-error-primary)}\r\n/* AI 处理此分支（弹窗） */\r\n.mmd-aidialog{width:520px;max-width:calc(100vw - 32px)}\r\n.mmd-aidialog .bp-hdr{font-size:13px;font-weight:700;color:var(--dsw-alias-label-primary);padding:10px 12px 6px}\r\n.mmd-aidialog .bp-ai-node{display:flex;align-items:center;gap:8px;padding:2px 12px 8px;font-size:12.5px;color:var(--dsw-alias-label-secondary)}\r\n.mmd-aidialog .bp-ai-node b{color:var(--dsw-alias-label-primary);font-weight:700}\r\n.mmd-aidialog .bp-ai-count{font-size:11px;border:1px solid var(--dsw-alias-border-l2);border-radius:999px;padding:1px 8px;color:var(--dsw-alias-label-secondary);white-space:nowrap}\r\n.mmd-aidialog .bp-ai-body{padding:0 12px 4px;display:flex;flex-direction:column;gap:4px}\r\n.mmd-aidialog .bp-ai-label{font-size:12px;color:var(--dsw-alias-label-secondary)}\r\n.mmd-aidialog .bp-input{border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);padding:8px 10px;font:inherit;line-height:1.5;resize:vertical;outline:none}\r\n.mmd-aidialog .bp-input:focus{border-color:var(--dsw-alias-brand-primary)}\r\n.mmd-aidialog .bp-hint{font-size:11px;color:var(--dsw-alias-label-secondary);padding:2px 2px}\r\n.mmd-aidialog .bp-hint-err{color:var(--dsw-alias-state-error-primary)}\r\n.mmd-aidialog .bp-foot{padding:8px 12px 10px;border-top:1px solid var(--dsw-alias-border-l1);margin-top:4px}\r\n.mmd-aidialog .bp-btn.primary{background:#7a4dd8;color:#fff}\r\n.mmd-aidialog .bp-btn.primary:disabled{opacity:.45}\r\n.mmd-bindpanel .bp-tree{border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:var(--dsw-alias-bg-base);max-height:38vh;overflow:auto;padding:2px;margin-bottom:4px}\r\n.mmd-bindpanel .bp-trow{display:flex;align-items:center;gap:4px;width:100%;border:none;background:transparent;text-align:left;padding:4px 6px;border-radius:5px;font:inherit;color:var(--dsw-alias-label-primary);cursor:pointer;white-space:nowrap}\r\n.mmd-bindpanel .bp-trow:hover{background:var(--dsw-alias-bg-layer-2)}\r\n.mmd-bindpanel .bp-trow.on{background:var(--dsw-alias-bg-layer-2);font-weight:600}\r\n.mmd-bindpanel .bp-tw{width:14px;text-align:center;color:var(--dsw-alias-label-secondary);font-size:10px;flex:none}\r\n.mmd-bindpanel .bp-ico{width:16px;text-align:center;flex:none}\r\n.mmd-bindpanel .bp-nm{overflow:hidden;text-overflow:ellipsis;min-width:0}\r\n.mmd-bindpanel .bp-cnt{margin-left:auto;color:var(--dsw-alias-label-secondary);font-size:11px;flex:none}\r\n.mmd-bindpanel .bp-treefoot{font-size:11.5px;color:var(--dsw-alias-label-secondary);padding:0 4px 4px}\r\n.mmd-missing .mmd-missing-new{border:1px solid var(--dsw-alias-brand-primary);background:var(--dsw-alias-brand-primary);color:#fff;border-radius:6px;padding:3px 8px;font:inherit;cursor:pointer}\r\n\r\n/* ── 文档窗口（固定尺寸居中弹窗：实心白底，不占满屏，窗口外可正常点击） ── */\r\n.mmd-docpage{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:860px;height:640px;max-width:92vw;max-height:88vh;z-index:1000;display:flex;flex-direction:column;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;overflow:hidden;box-shadow:0 18px 50px rgba(0,0,0,.22);background:#ffffff;color:var(--dsw-alias-label-primary)}\r\n.mmd-docpage-hdr{display:flex;align-items:center;gap:8px;padding:10px 16px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:none;background:#ffffff}\r\n.mmd-docpage-title{font-size:14px;font-weight:600;display:flex;align-items:baseline;gap:8px;min-width:0}\r\n.mmd-docpage-path{font-size:12px;color:var(--dsw-alias-label-secondary);font-weight:400}\r\n.mmd-docpage-hdr .grow{flex:1}\r\n.mmd-docpage-hdr .segtabs{display:inline-flex;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;overflow:hidden}\r\n.mmd-docpage-hdr .segtabs button{border:0;border-radius:0;padding:4px 12px;font-size:12.5px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}\r\n.mmd-docpage-hdr .segtabs button.on{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-weight:600}\r\n.mmd-docpage-hdr button{border:1px solid var(--dsw-alias-border-l2);border-radius:8px;padding:4px 12px;font-size:12.5px;background:transparent;color:var(--dsw-alias-label-primary);cursor:pointer}\r\n.mmd-docpage-hdr button.primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:#fff}\r\n.mmd-docpage-hdr button:hover{background:var(--dsw-alias-bg-layer-2)}\r\n.mmd-docpage-close{border:0!important;width:28px;height:28px;padding:0!important;border-radius:6px;font-size:14px}\r\n.mmd-docpage-body{flex:1;overflow:auto;padding:20px 28px 28px;display:flex;justify-content:center}\r\n.mmd-docpage-prose{width:100%;max-width:760px;font-size:14px;line-height:1.75}\r\n.mmd-docpage-prose h1{font-size:22px;font-weight:700;margin:0 0 12px;line-height:1.4}\r\n.mmd-docpage-prose h2{font-size:17px;font-weight:650;margin:18px 0 8px;line-height:1.4}\r\n.mmd-docpage-prose h3{font-size:15px;font-weight:600;margin:14px 0 6px}\r\n.mmd-docpage-prose p{margin:8px 0}\r\n.mmd-docpage-prose ul{margin:6px 0;padding-left:22px}\r\n.mmd-docpage-prose li{margin:3px 0}\r\n.mmd-docpage-prose blockquote{margin:10px 0;padding:4px 14px;border-left:3px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary)}\r\n.mmd-docpage-prose code{background:var(--dsw-alias-bg-layer-2);border-radius:4px;padding:1px 5px;font-family:ui-monospace,Consolas,monospace;font-size:13px}\r\n.mmd-docpage-prose pre{background:var(--dsw-alias-bg-layer-2);border-radius:8px;padding:12px 14px;overflow:auto;font-size:13px;line-height:1.55}\r\n.mmd-docpage-prose pre code{background:transparent;padding:0}\r\n.mmd-docpage-prose a{color:var(--dsw-alias-brand-primary);text-decoration:none}\r\n.mmd-docpage-prose a:hover{text-decoration:underline}\r\n.mmd-docpage-input{flex:1;width:100%;max-width:900px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:12px 14px;font-family:ui-monospace,Consolas,monospace;font-size:12.5px;line-height:1.65;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);outline:none;resize:none;box-sizing:border-box}\r\n.mmd-docpage-foot{flex:none;display:flex;justify-content:space-between;padding:6px 16px;border-top:1px solid var(--dsw-alias-border-l1);font-size:11.5px;color:var(--dsw-alias-label-secondary)}\r\n\r\n/* ---------- 会话弹窗（点会话节点） ---------- */\r\n.mmd-sesspage .mmd-docpage-body{align-items:flex-start;justify-content:flex-start}\r\n.mmd-sesslist{width:100%;max-width:760px;margin:0 auto;display:flex;flex-direction:column;gap:8px}\r\n.mmd-msg{border-radius:8px;padding:6px 10px;border:1px solid var(--dsw-alias-border-l1);font-size:13px;line-height:1.6;background:var(--dsw-alias-bg-base)}\r\n.mmd-msg-role{font-size:11px;font-weight:600;color:var(--dsw-alias-label-secondary);margin-bottom:2px}\r\n.mmd-msg-text{white-space:pre-wrap;word-break:break-word;font-size:12.5px;font-family:ui-monospace,Consolas,monospace}\r\n.mmd-msg-user{background:var(--dsw-alias-bg-layer-2)}\r\n.mmd-msg-tool,.mmd-msg-tool-call{opacity:.78}\r\n\r\n/* ---------- 会话节点卡片（参考上下文编队卡） ---------- */\r\n.md-node.sessnode{width:250px;border-radius:12px}\r\n.md-node.sessnode .hit{padding:8px 12px 9px}\r\n.md-node.sessnode .stitle{font-size:13px;font-weight:650;line-height:1.35;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}\r\n.md-node.sessnode .srow{display:flex;align-items:center;gap:6px;margin-top:6px}\r\n.md-node.sessnode .spill{display:inline-flex;align-items:center;gap:4px;padding:1px 6px;border-radius:6px;font-size:11px;font-weight:600}\r\n.md-node.sessnode .spill.s-running{background:rgba(64,160,43,.14);color:#2e7d32}\r\n.md-node.sessnode .spill.s-pending,.md-node.sessnode .spill.s-waiting{background:rgba(230,69,83,.12);color:#c2413c}\r\n.md-node.sessnode .spill.s-idle{background:rgba(120,140,170,.12);color:#7b8798}\r\n.md-node.sessnode .spill.s-error{background:rgba(230,69,83,.16);color:#c2413c}\r\n.md-node.sessnode .sunread{font-size:10.5px;font-weight:600;color:#1e66f5}\r\n.md-node.sessnode .spend{margin-top:6px;border-left:3px solid #e64553;background:rgba(230,69,83,.08);border-radius:0 6px 6px 0;padding:4px 8px;font-size:11.5px;line-height:1.45;display:flex;flex-direction:column;gap:2px}\r\n.md-node.sessnode .spend b{font-weight:700;color:#c2413c}\r\n.md-node.sessnode .spend span{color:#6b5a55;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}\r\n.md-node.sessnode .sdesc{margin-top:5px;font-size:11.5px;color:#8a93a2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\r\n.md-node.sessnode .scwd{margin-top:4px;font-size:10.5px;color:#9aa3b2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\r\n.md-node.sessnode.running{border-color:rgba(64,160,43,.45);box-shadow:0 0 0 1px rgba(64,160,43,.12)}\r\n.md-node.sessnode.waiting{border-color:rgba(230,69,83,.45);box-shadow:0 0 0 1px rgba(230,69,83,.12)}\r\n\r\n/* ---------- 文件预览弹窗（图片 / Excel / PDF / Word） ---------- */\r\n.mmd-filebody{align-items:flex-start;justify-content:center;overflow:auto}\r\n.mmd-file-img{max-width:100%;max-height:68vh;object-fit:contain;display:block}\r\n.mmd-file-pdf{width:100%;height:70vh;border:0}\r\n.mmd-file-xls,.mmd-file-word{width:100%;font-size:12.5px}\r\n.mmd-xls-tab{font-weight:600;margin:8px 0 4px}\r\n.mmd-xtable{border-collapse:collapse;margin:6px 0;font-size:12px}\r\n.mmd-xtable td{border:1px solid var(--dsw-alias-border-l1);padding:3px 6px;white-space:nowrap}\r\n.mmd-word-p{margin:6px 0;line-height:1.7}\r\n.mmd-file-text{width:100%;max-height:70vh;overflow:auto;margin:0;padding:10px 14px;white-space:pre-wrap;word-break:break-word;\r\n  font-family:Consolas,\"Cascadia Mono\",monospace;font-size:12.5px;line-height:1.65;color:#2a2f3a;background:#fbfcfe;border-radius:6px}\r\n.mmd-file-text.notice{font-family:inherit;color:var(--dsw-alias-label-secondary)}\r\n\r\n/* ---------- 新建文件类型选择 popover（草图 §2） ---------- */\r\n.mmd-bindpanel .bp-typemenu{border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-base);box-shadow:0 6px 18px rgba(0,0,0,.12);padding:4px;margin:0 2px 4px}\r\n.mmd-bindpanel .bp-tm-h{font-size:11px;color:var(--dsw-alias-label-secondary);padding:4px 8px 2px}\r\n.mmd-bindpanel .bp-tm-row{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:6px;width:100%;border:none;background:transparent;text-align:left;font:inherit;color:var(--dsw-alias-label-primary);cursor:pointer}\r\n.mmd-bindpanel .bp-tm-row:hover{background:var(--dsw-alias-bg-layer-2)}\r\n.mmd-bindpanel .bp-tm-ico{width:20px;text-align:center;flex:none}\r\n.mmd-bindpanel .bp-tm-t{flex:1}\r\n.mmd-bindpanel .bp-tm-d{font-size:11px;color:var(--dsw-alias-label-secondary)}\r\n.mmd-bindpanel .bp-tm-ext{font-size:10.5px;color:var(--dsw-alias-label-secondary);font-family:Consolas,monospace}\r\n\r\n/* ---------- 导出 HTML 按钮（右上角） ---------- */\r\n.exportdock{position:absolute;right:16px;top:14px;z-index:6}\r\n.exportbtn{background:#fff;border:1px solid var(--dsw-alias-border-l1);border-radius:7px;padding:6px 12px;font-size:12px;color:var(--dsw-alias-label-primary);cursor:pointer}\r\n.exportbtn:hover{background:var(--dsw-alias-bg-layer-2)}\r\n.exportbtn:disabled{opacity:.72;cursor:default}\r\n.exportbtn.err{color:#c2413c;border-color:#e64553}\r\n</style>\r\n\r\n/* 子导图重新拼接弹窗 */\r\n.mmd-mgdialog{width:440px;max-width:calc(100vw - 32px)}\r\n.mmd-mgdialog .bp-hdr{font-size:13px;font-weight:700;color:var(--dsw-alias-label-primary);padding:10px 12px 6px}\r\n.mmd-mgdialog .bp-mg-body{padding:0 12px 8px;display:flex;flex-direction:column;gap:6px}\r\n.mmd-mgdialog .bp-mg-note{font-size:12.5px;color:var(--dsw-alias-label-secondary)}\r\n.mmd-mgdialog .bp-mg-note b{color:var(--dsw-alias-label-primary)}\r\n.mmd-mgdialog .bp-mg-label{font-size:11.5px;color:var(--dsw-alias-label-secondary);margin-top:2px}\r\n.mmd-mgdialog .bp-mg-radio{display:flex;align-items:flex-start;gap:6px;padding:6px 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;font-size:12px;color:var(--dsw-alias-label-primary);cursor:pointer}\r\n.mmd-mgdialog .bp-mg-radio.on{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-2)}\r\n.mmd-mgdialog .bp-mg-radio input{margin-top:2px}\r\n.mmd-mgdialog .bp-foot{padding:8px 12px 10px;border-top:1px solid var(--dsw-alias-border-l1);margin-top:4px}\r\n\r\n/* ---------- 内置 drawio 画布编辑器 Modal ---------- */\r\n.mmd-drawio{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(1180px,94vw);height:min(760px,90vh);z-index:1000;display:flex;flex-direction:column;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;overflow:hidden;box-shadow:0 18px 50px rgba(0,0,0,.22);background:#fff;color:var(--dsw-alias-label-primary)}\r\n.mmd-drawio .mmd-docpage-hdr{display:flex;align-items:center;gap:8px;padding:8px 12px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:none}\r\n.mmd-drawio .mmd-docpage-title{font-weight:700;font-size:13px;white-space:nowrap}\r\n.mmd-drawio .mmd-docpage-path{font-size:11.5px;color:var(--dsw-alias-label-secondary);font-weight:400;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\r\n.mmd-drawio .mmd-docpage-hdr button{border:1px solid var(--dsw-alias-border-l2);border-radius:6px;padding:3px 9px;font-size:12px;background:transparent;color:var(--dsw-alias-label-primary);cursor:pointer}\r\n.mmd-drawio .mmd-docpage-hdr button.primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:#fff}\r\n.mmd-drawio .mmd-docpage-foot{display:flex;justify-content:space-between;padding:6px 14px;border-top:1px solid var(--dsw-alias-border-l1);font-size:11.5px;color:var(--dsw-alias-label-secondary);flex:none}\r\n\r\n/* drawio 官方编辑器不可用提示 */\r\n.mmd-drawio-fail{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;text-align:center;padding:24px;color:var(--dsw-alias-label-primary);font-size:13.5px}\r\n.mmd-drawio-fail-hint{font-size:12px;color:var(--dsw-alias-label-secondary);max-width:420px;line-height:1.7}\r\n\r\n/* drawio 画布（better-sidebar 编辑器内）：隐藏 better-sidebar 自带的路径输入行，\r\n   只保留我们自己的单条工具栏（对齐 dsh-drawio 的图一样式）。仅当我们的 viewer 渲染时生效。 */\r\n[data-sidebar-surface=\"editor\"]:has(.mmd-drawio-viewer) > [class*=\"editorHeader\"] { display: none !important; }\r\n";
};

// mind-elixir kernel 内联（ESM 已改 CJS）
__CODE__['mind-elixir'] = function (module, exports) {
//#region \0rolldown/runtime.js
var e = Object.defineProperty, t = (t, n) => {
	let r = {};
	for (var i in t) e(r, i, {
		get: t[i],
		enumerable: !0
	});
	return n || e(r, Symbol.toStringTag, { value: "Module" }), r;
}, n = 0, r = 1, i = 2, a = 3, o = {
	name: "Latte",
	type: "light",
	palette: [
		"#dd7878",
		"#ea76cb",
		"#8839ef",
		"#e64553",
		"#fe640b",
		"#df8e1d",
		"#40a02b",
		"#209fb5",
		"#1e66f5",
		"#7287fd"
	],
	cssVar: {
		"--node-gap-x": "30px",
		"--node-gap-y": "10px",
		"--main-gap-x": "65px",
		"--main-gap-y": "45px",
		"--root-radius": "30px",
		"--main-radius": "20px",
		"--root-color": "#ffffff",
		"--root-bgcolor": "#4c4f69",
		"--root-border-color": "rgba(0, 0, 0, 0)",
		"--main-border": "",
		"--main-color": "#444446",
		"--main-bgcolor": "#ffffff",
		"--main-bgcolor-transparent": "rgba(255, 255, 255, 0.8)",
		"--topic-padding": "3px",
		"--color": "#777777",
		"--bgcolor": "#f6f6f6",
		"--selected": "#4dc4ff",
		"--accent-color": "#e64553",
		"--panel-color": "#444446",
		"--panel-bgcolor": "#ffffff",
		"--panel-border-color": "#eaeaea",
		"--map-padding": "50px 80px"
	}
}, s = {
	name: "Dark",
	type: "dark",
	palette: [
		"#848FA0",
		"#748BE9",
		"#D2F9FE",
		"#4145A5",
		"#789AFA",
		"#706CF4",
		"#EF987F",
		"#775DD5",
		"#FCEECF",
		"#DA7FBC"
	],
	cssVar: {
		"--node-gap-x": "30px",
		"--node-gap-y": "10px",
		"--main-gap-x": "65px",
		"--main-gap-y": "45px",
		"--root-radius": "30px",
		"--main-radius": "20px",
		"--root-color": "#ffffff",
		"--root-bgcolor": "#2d3748",
		"--root-border-color": "rgba(255, 255, 255, 0.1)",
		"--main-border": "",
		"--main-color": "#ffffff",
		"--main-bgcolor": "#4c4f69",
		"--main-bgcolor-transparent": "rgba(76, 79, 105, 0.8)",
		"--topic-padding": "3px",
		"--color": "#cccccc",
		"--bgcolor": "#252526",
		"--selected": "#4dc4ff",
		"--accent-color": "#789AFA",
		"--panel-color": "#ffffff",
		"--panel-bgcolor": "#2d3748",
		"--panel-border-color": "#696969",
		"--map-padding": "50px 80px"
	}
};
//#endregion
//#region src/utils/index.ts
function c(e) {
	return e.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
}
var l = function(e, t) {
	if (t.id === e) return t;
	if (t.children && t.children.length) {
		for (let n = 0; n < t.children.length; n++) {
			let r = l(e, t.children[n]);
			if (r) return r;
		}
		return null;
	}
	return null;
}, u = (e, t) => {
	if (e.parent = t, e.children) for (let t = 0; t < e.children.length; t++) u(e.children[t], e);
}, d = (e, t, n) => {
	if (e.expanded = t, e.children) if (n === void 0 || n > 0) {
		let r = n === void 0 ? void 0 : n - 1;
		e.children.forEach((e) => {
			d(e, t, r);
		});
	} else e.children.forEach((e) => {
		d(e, !1);
	});
};
function f(e) {
	if (e.id = m(), e.children) for (let t = 0; t < e.children.length; t++) f(e.children[t]);
}
function p(e, t, n, r) {
	let i = n - e, a = r - t, o = Math.atan2(a, i) * 180 / Math.PI, s = (o + 180 - 30) * Math.PI / 180, c = (o + 180 + 30) * Math.PI / 180;
	return {
		x1: n + Math.cos(s) * 12,
		y1: r + Math.sin(s) * 12,
		x2: n + Math.cos(c) * 12,
		y2: r + Math.sin(c) * 12
	};
}
function m() {
	return Date.now().toString(36) + Math.random().toString(36).substring(2, 8);
}
var h = function() {
	let e = m();
	return {
		topic: this.newTopicName,
		id: e
	};
};
function g(e) {
	return JSON.parse(JSON.stringify(e, (e, t) => {
		if (e !== "parent") return t;
	}));
}
var _ = (e, t) => {
	let n = 0, r = 0;
	for (; t && t !== e;) n += t.offsetLeft, r += t.offsetTop, t = t.offsetParent;
	return {
		offsetLeft: n,
		offsetTop: r
	};
}, v = (e, t) => {
	for (let n in t) e.setAttribute(n, t[n]);
}, y = (e) => e ? e.classList.contains("me-tpc") : !1, b = (e) => {
	let t = new Set(e.map((e) => e.nodeObj));
	return e.filter((e) => e.nodeObj.parent).filter((e) => {
		let n = e.nodeObj.parent;
		for (; n;) {
			if (t.has(n)) return !1;
			n = n.parent;
		}
		return !0;
	});
}, x = (e) => {
	let t = e.match(/translate3d\(([^,]+),\s*([^,]+)/);
	return t ? {
		x: parseFloat(t[1]),
		y: parseFloat(t[2])
	} : {
		x: 0,
		y: 0
	};
}, S = function(e) {
	for (let t = 0; t < e.length; t++) {
		let { dom: n, evt: r, func: i } = e[t];
		n.addEventListener(r, i);
	}
	return function() {
		for (let t = 0; t < e.length; t++) {
			let { dom: n, evt: r, func: i } = e[t];
			n.removeEventListener(r, i);
		}
	};
}, C = (e, t) => {
	let n = e.x - t.x, r = e.y - t.y;
	return Math.sqrt(n * n + r * r);
}, w = function(e, t) {
	if (!t) return T(e), e;
	let n = e.querySelector(".insert-preview"), r = `insert-preview ${t} show`;
	return n || (n = document.createElement("div"), e.appendChild(n)), n.className = r, e;
}, T = function(e) {
	if (!e) return;
	let t = e.querySelectorAll(".insert-preview");
	for (let e of t || []) e.remove();
}, E = function(e, t) {
	for (let n of t) {
		let t = n.parentElement.parentElement.contains(e);
		if (!(e && e.classList.contains("me-tpc") && e !== n && !t && e.nodeObj.parent)) return !1;
	}
	return !0;
}, D = function(e) {
	let t = document.createElement("div");
	return t.className = "mind-elixir-ghost", e.container.appendChild(t), t;
}, O = class {
	mind;
	isMoving = !1;
	interval = null;
	speed = 20;
	constructor(e) {
		this.mind = e;
	}
	move(e, t) {
		this.isMoving || (this.isMoving = !0, this.interval = setInterval(() => {
			this.mind.move(e * this.speed * this.mind.scaleVal, t * this.speed * this.mind.scaleVal);
		}, 100));
	}
	stop() {
		this.isMoving = !1, this.interval &&= (clearInterval(this.interval), null);
	}
};
function k(e) {
	return {
		isDragging: !1,
		insertType: null,
		meet: null,
		ghost: D(e),
		edgeMoveController: new O(e),
		startX: 0,
		startY: 0,
		pointerId: null
	};
}
var A = 5;
function j(e, t, n, r = !1) {
	if (e.spacePressed) return !1;
	let i = n.target;
	if (!i?.classList.contains("me-tpc") || !i.nodeObj.parent) return !1;
	if (t.startX = n.clientX, t.startY = n.clientY, t.pointerId = n.pointerId, e.dragged = e.currentNodes, r) {
		N(e, t);
		let r = e.container.getBoundingClientRect();
		M(t.ghost, n.clientX - r.x, n.clientY - r.y);
	}
	return !0;
}
function M(e, t, n) {
	e.style.transform = `translate(${t - 10}px, ${n - 10}px)`, e.style.display = "block";
}
function N(e, t) {
	let { dragged: n } = e;
	if (!n) return;
	let r = document.activeElement;
	r && r.isContentEditable && r.blur(), t.isDragging = !0, n.length > 1 ? t.ghost.innerHTML = n.length + "" : t.ghost.innerHTML = n[0].innerHTML;
	for (let e of n) e.parentElement.parentElement.style.opacity = "0.5";
	e.panHelper.clear();
}
function ee(e, t, n) {
	let { dragged: r } = e;
	if (!r || t.pointerId !== n.pointerId) return;
	let i = n.clientX - t.startX, a = n.clientY - t.startY, o = Math.sqrt(i * i + a * a);
	if (!t.isDragging && o > A && N(e, t), !t.isDragging) return;
	let s = e.container.getBoundingClientRect();
	M(t.ghost, n.clientX - s.x, n.clientY - s.y), n.clientX < s.x + 50 ? t.edgeMoveController.move(1, 0) : n.clientX > s.x + s.width - 50 ? t.edgeMoveController.move(-1, 0) : n.clientY < s.y + 50 ? t.edgeMoveController.move(0, 1) : n.clientY > s.y + s.height - 50 ? t.edgeMoveController.move(0, -1) : t.edgeMoveController.stop(), T(t.meet);
	let c = 12 * e.scaleVal;
	if (e.direction === 3) {
		let e = document.elementFromPoint(n.clientX - c, n.clientY);
		if (E(e, r)) {
			t.meet = e;
			let r = e.getBoundingClientRect();
			t.insertType = n.clientX > r.x + r.width ? "after" : "in";
		} else {
			let e = document.elementFromPoint(n.clientX + c, n.clientY);
			if (E(e, r)) {
				t.meet = e;
				let r = e.getBoundingClientRect();
				t.insertType = n.clientX < r.x ? "before" : "in";
			} else t.insertType = null, t.meet = null;
		}
		t.meet && w(t.meet, t.insertType);
		return;
	}
	let l = document.elementFromPoint(n.clientX, n.clientY - c);
	if (E(l, r)) {
		t.meet = l;
		let e = l.getBoundingClientRect(), r = e.y;
		t.insertType = n.clientY > r + e.height ? "after" : "in";
	} else {
		let e = document.elementFromPoint(n.clientX, n.clientY + c);
		if (E(e, r)) {
			t.meet = e;
			let r = e.getBoundingClientRect().y;
			t.insertType = n.clientY < r ? "before" : "in";
		} else t.insertType = null, t.meet = null;
	}
	t.meet && w(t.meet, t.insertType);
}
function te(e, t, n) {
	let { dragged: r } = e;
	if (!(!r || t.pointerId !== n.pointerId)) {
		t.edgeMoveController.stop();
		for (let e of r) e.parentElement.parentElement.style.opacity = "1";
		t.ghost.style.display = "none", t.ghost.innerHTML = "", t.isDragging && t.meet && (T(t.meet), t.insertType === "before" ? e.moveNodesBefore(r, t.meet) : t.insertType === "after" ? e.moveNodesAfter(r, t.meet) : t.insertType === "in" && e.moveNodesIn(r, t.meet)), e.dragged = null, t.isDragging = !1, t.insertType = null, t.meet = null, t.pointerId = null;
	}
}
function ne(e, t) {
	let { dragged: n } = e;
	if (n) {
		t.edgeMoveController.stop();
		for (let e of n) e.parentElement.parentElement.style.opacity = "1";
		t.meet && T(t.meet), t.ghost.style.display = "none", t.ghost.innerHTML = "", e.dragged = null, t.isDragging = !1, t.insertType = null, t.meet = null, t.pointerId = null;
	}
}
function re(e) {
	return () => {};
}
//#endregion
//#region src/types/index.ts
var P = {
	LHS: "lhs",
	RHS: "rhs",
	DOWN: "down"
}, ie = function() {
	this.nodes.innerHTML = "", this.nodes.classList.toggle("down", this.direction === 3);
	let e = this.createTopic(this.nodeData);
	ce.call(this, e, this.nodeData), e.draggable = !1;
	let t = document.createElement("div");
	t.className = "me-root", t.appendChild(e);
	let n = this.nodeData.children || [];
	if (this.direction === 2) {
		let e = 0, t = 0;
		n.map((n) => {
			n.direction === 0 ? e += 1 : n.direction === 1 ? t += 1 : e <= t ? (n.direction = 0, e += 1) : (n.direction = 1, t += 1);
		});
	}
	ae(this, n, t);
}, ae = function(e, t, n) {
	if (e.direction === 3) {
		let r = pe(P.DOWN);
		for (let n = 0; n < t.length; n++) {
			let { grp: i } = e.createWrapper(t[n]);
			r.appendChild(i);
		}
		e.nodes.appendChild(n), e.nodes.appendChild(r), e.nodes.appendChild(e.lines), e.nodes.appendChild(e.labelContainer);
		return;
	}
	let r = pe(P.LHS), i = pe(P.RHS);
	for (let n = 0; n < t.length; n++) {
		let a = t[n], { grp: o } = e.createWrapper(a);
		e.direction === 2 ? a.direction === 0 ? r.appendChild(o) : i.appendChild(o) : e.direction === 0 ? r.appendChild(o) : i.appendChild(o);
	}
	e.nodes.appendChild(r), e.nodes.appendChild(n), e.nodes.appendChild(i), e.nodes.appendChild(e.lines), e.nodes.appendChild(e.labelContainer);
}, oe = function(e, t) {
	let n = document.createElement("div");
	n.className = "me-children";
	for (let r = 0; r < t.length; r++) {
		let i = t[r], { grp: a } = e.createWrapper(i);
		n.appendChild(a);
	}
	return n;
}, se = function(e, t) {
	let n = (this?.el ? this.el : t || document).querySelector(`[data-nodeid="me${e}"]`);
	if (!n) throw Error(`FindEle: Node ${e} not found, maybe it's collapsed.`);
	return n;
}, ce = function(e, t) {
	if (e.innerHTML = "", t.style) {
		let n = t.style;
		for (let t in n) e.style[t] = n[t];
	}
	if (t.dangerouslySetInnerHTML) {
		e.innerHTML = t.dangerouslySetInnerHTML;
		return;
	}
	if (t.image) {
		let n = t.image;
		if (n.url && n.width && n.height) {
			let t = document.createElement("img");
			t.src = this.imageProxy ? this.imageProxy(n.url) : n.url, t.style.width = n.width + "px", t.style.height = n.height + "px", n.fit && (t.style.objectFit = n.fit), e.appendChild(t), e.image = t;
		} else console.warn("Image url/width/height are required");
	} else e.image &&= void 0;
	{
		let n = document.createElement("span");
		n.className = "text", this.markdown ? n.innerHTML = this.markdown(t.topic, t) : n.textContent = t.topic, e.appendChild(n), e.text = n;
	}
	if (t.hyperLink) {
		let n = document.createElement("a");
		n.className = "hyper-link", n.target = "_blank", n.innerText = "🔗", n.href = t.hyperLink, e.appendChild(n), e.link = n;
	} else e.link &&= void 0;
	if (t.icons && t.icons.length) {
		let n = document.createElement("span");
		n.className = "icons", n.innerHTML = t.icons.map((e) => `<span>${c(e)}</span>`).join(""), e.appendChild(n), e.icons = n;
	} else e.icons &&= void 0;
	if (t.tags && t.tags.length) {
		let n = document.createElement("div");
		n.className = "tags", t.tags.forEach((e) => {
			let t = document.createElement("span");
			typeof e == "string" ? t.textContent = e : (t.textContent = e.text, e.className && (t.className = e.className), e.style && Object.assign(t.style, e.style)), n.appendChild(t);
		}), e.appendChild(n), e.tags = n;
	} else e.tags &&= void 0;
}, le = function(e, t) {
	let n = document.createElement("div");
	n.className = "me-wrapper";
	let { p: r, tpc: i } = this.createParent(e);
	if (n.appendChild(r), !t && e.children && e.children.length > 0) {
		let t = be(e.expanded);
		if (r.appendChild(t), e.expanded !== !1) {
			let t = oe(this, e.children);
			n.appendChild(t);
		}
	}
	return {
		grp: n,
		top: r,
		tpc: i
	};
}, ue = function(e) {
	let t = document.createElement("div");
	t.className = "me-parent";
	let n = this.createTopic(e);
	return ce.call(this, n, e), t.appendChild(n), {
		p: t,
		tpc: n
	};
}, de = function(e) {
	let t = document.createElement("div");
	return t.className = "me-children", t.append(...e), t;
}, fe = function(e) {
	let t = document.createElement("div");
	return t.className = "me-tpc", t.nodeObj = e, t.dataset.nodeid = "me" + e.id, t;
}, pe = function(e) {
	let t = document.createElement("div");
	return t.className = `me-main ${e}`, t;
}, me = function(e) {
	let t = e.classList;
	return t.contains(P.DOWN) ? P.DOWN : t.contains(P.LHS) ? P.LHS : P.RHS;
};
function he(e) {
	let t = document.createRange();
	t.selectNodeContents(e);
	let n = window.getSelection();
	n && (n.removeAllRanges(), n.addRange(t));
}
var ge = function(e, t, n) {
	let r = !1;
	e.addEventListener("compositionend", () => {
		r = !0, setTimeout(() => {
			r = !1;
		}, 0);
	}), e.addEventListener("keydown", (i) => {
		if (i.stopPropagation(), !(i.isComposing || i.keyCode === 229) && !(r && (i.key === "Enter" || i.key === "Escape"))) if (i.key === "Enter" || i.key === "Tab") {
			if (i.shiftKey) return;
			i.preventDefault(), e.blur(), t.focus();
		} else i.key === "Escape" && (i.preventDefault(), e.textContent = n, e.blur(), t.focus());
	});
}, _e = function(e, t) {
	let n = !1, r = 0, i = 0, a = () => {
		r &&= (cancelAnimationFrame(r), 0), i &&= (cancelAnimationFrame(i), 0);
	}, o = () => {
		n || document.activeElement !== t || e.map.style.transition && e.map.style.transition !== "none" || (a(), r = requestAnimationFrame(() => {
			if (r = 0, n || document.activeElement !== t) return;
			let e = window.getSelection();
			if (!e || e.rangeCount === 0 || !t.contains(e.anchorNode)) return;
			let a = e.getRangeAt(0).cloneRange();
			e.removeAllRanges(), i = requestAnimationFrame(() => {
				if (i = 0, n || document.activeElement !== t) return;
				let e = window.getSelection();
				e && (t.getBoundingClientRect(), e.removeAllRanges(), e.addRange(a));
			});
		}));
	}, s = (t) => {
		t.target === e.map && t.propertyName === "transform" && o();
	}, c = () => {
		n = !0, a();
	}, l = () => {
		n = !1;
	}, u = () => {
		a();
	};
	return t.addEventListener("compositionstart", c), t.addEventListener("compositionend", l), t.addEventListener("input", u), e.bus.addListener("move", o), e.bus.addListener("scale", o), e.map.addEventListener("transitionend", s), () => {
		a(), t.removeEventListener("compositionstart", c), t.removeEventListener("compositionend", l), t.removeEventListener("input", u), e.bus.removeListener("move", o), e.bus.removeListener("scale", o), e.map.removeEventListener("transitionend", s);
	};
}, ve = function(e) {
	let { mei: t, editor: n, host: r, original: i, onCommit: a, onRestore: o } = e;
	n.id = "input-box", n.textContent = i, n.contentEditable = "plaintext-only", n.spellcheck = !1, he(n), ge(n, t.container, i);
	let s = _e(t, n);
	r.style.opacity = "0", n.addEventListener("blur", () => {
		s();
		let e = n.innerText?.trim() || "";
		n.remove(), r.style.opacity = "1", o?.(), a(e);
	});
}, ye = function(e) {
	if (!e) return;
	let t = document.createElement("div"), n = e.nodeObj, r = n.topic, i = e.text, a = _(this.nodes, i), o = getComputedStyle(e), s = a.offsetLeft - parseFloat(o.paddingLeft || "0"), c = a.offsetTop - parseFloat(o.paddingTop || "0");
	this.nodes.appendChild(t), t.style.cssText = `
  left: ${s}px;
  top: ${c}px;
  min-width:${i.offsetWidth - 8}px;
  color:${o.color};
  font-size:${o.fontSize};
  padding:${o.padding};
  margin:${o.margin}; 
  background-color:${o.backgroundColor !== "rgba(0, 0, 0, 0)" && o.backgroundColor};
  border: ${o.border};
  border-radius:${o.borderRadius}; `, this.direction === 0 && (t.style.right = "0"), e.style.outline = "none", this.bus.fire("operation", {
		name: "beginEdit",
		target: e.nodeObj
	}), ve({
		mei: this,
		editor: t,
		host: i,
		original: r,
		onRestore: () => {
			e.style.outline = "";
		},
		onCommit: (t) => {
			t !== r && t !== "" && (n.topic = t, this.markdown ? e.text.innerHTML = this.markdown(n.topic, n) : e.text.textContent = t, this.linkDiv(), this.bus.fire("operation", {
				name: "finishEdit",
				target: n,
				origin: r
			}));
		}
	});
}, be = function(e) {
	let t = document.createElement("div");
	return t.className = "me-epd" + (e === !1 ? "" : " minus"), t.expanded = e !== !1, t;
}, xe = (e) => {
	let t = e.parent?.children;
	return {
		siblings: t,
		index: t?.indexOf(e) ?? 0
	};
};
function Se(e) {
	let { siblings: t, index: n } = xe(e);
	return t === void 0 ? 0 : (n === -1 || t.splice(n, 1), t.length);
}
function Ce(e, t, n) {
	let { siblings: r, index: i } = xe(n);
	r !== void 0 && (t === "before" ? r.splice(i, 0, e) : r.splice(i + 1, 0, e));
}
function we(e, t) {
	let { siblings: n, index: r } = xe(e);
	n !== void 0 && (n[r] = t, t.children = [e]);
}
function Te(e, t) {
	let n = t, r = /* @__PURE__ */ new Set();
	for (; n && !r.has(n);) {
		if (n === e) return !0;
		r.add(n), n = n.parent;
	}
	return !1;
}
function Ee(e, t, n) {
	if (Te(t, n)) return !1;
	if (Se(t), n.parent?.parent || (t.direction = n.direction), e === "in") n.children ? n.children.push(t) : n.children = [t];
	else {
		t.direction !== void 0 && (t.direction = n.direction);
		let { siblings: r, index: i } = xe(n);
		if (r === void 0) return !1;
		e === "before" ? r.splice(i, 0, t) : r.splice(i + 1, 0, t);
	}
	return !0;
}
//#endregion
//#region src/utils/domManipulation.ts
var De = function({ map: e, direction: t }, n) {
	if (t === 0) return 0;
	if (t === 1) return 1;
	if (t === 3) return 3;
	if (t === 2) return (e.querySelector(".lhs")?.childElementCount || 0) <= (e.querySelector(".rhs")?.childElementCount || 0) ? (n.direction = 0, 0) : (n.direction = 1, 1);
}, Oe = function(e, t, n) {
	let r = n.children[0].children[0], i = t.parentElement;
	if (i.classList.contains("me-parent")) {
		if (F(r), i.children[1]) i.nextSibling.appendChild(n);
		else {
			let t = e.createChildren([n]);
			i.appendChild(be(!0)), i.insertAdjacentElement("afterend", t);
		}
		e.linkDiv(n.offsetParent);
	} else if (i.classList.contains("me-root")) {
		let t = De(e, r.nodeObj);
		t === 3 ? e.container.querySelector(".me-main.down")?.appendChild(n) : t === 0 ? e.container.querySelector(".lhs")?.appendChild(n) : e.container.querySelector(".rhs")?.appendChild(n), e.linkDiv();
	}
}, ke = function(e, t) {
	let n = e.parentNode;
	if (t === 0) {
		let e = n.parentNode.parentNode;
		e.classList.contains("me-main") || (e.previousSibling.children[1].remove(), e.remove());
	}
	n.parentNode.remove();
}, Ae = /* @__PURE__ */ t({
	addChild: () => Ie,
	beginEdit: () => Ge,
	copyNodes: () => Le,
	insertParent: () => Fe,
	insertSibling: () => Pe,
	moveDownNode: () => Be,
	moveNodesAfter: () => We,
	moveNodesBefore: () => Ue,
	moveNodesIn: () => He,
	moveUpNode: () => ze,
	removeNodes: () => Ve,
	reshapeNode: () => Me,
	rmSubline: () => F,
	setNodeTopic: () => Ke
}), je = {
	before: "beforebegin",
	after: "afterend"
}, F = function(e) {
	let t = e.parentElement.parentElement.lastElementChild;
	t?.tagName === "svg" && t?.remove();
}, Me = function(e, t) {
	let n = e.nodeObj, r = g(n);
	r.style && t.style && (t.style = Object.assign({}, r.style, t.style));
	let i = Object.assign(n, t);
	ce.call(this, e, i), this.linkDiv(), this.bus.fire("operation", {
		name: "reshapeNode",
		target: i,
		origin: r
	});
}, Ne = function(e, t, n) {
	if (!t) return null;
	let r = t.nodeObj;
	r.expanded === !1 && (e.expandNode(t, !0, { silent: !0 }), t = e.findEle(r.id));
	let i = n || e.generateNewObj();
	r.children ? r.children.push(i) : r.children = [i], u(e.nodeData);
	let { grp: a, top: o } = e.createWrapper(i);
	return Oe(e, t, a), {
		newTop: o,
		newNodeObj: i
	};
}, Pe = function(e, t, n) {
	let r = t || this.currentNode;
	if (!r) return;
	let i = r.nodeObj;
	if (!i.parent) {
		this.addChild();
		return;
	}
	if (!i.parent?.parent && this.direction === 2) {
		let e = this.map.querySelector(".lhs")?.childElementCount || 0, t = this.map.querySelector(".rhs")?.childElementCount || 0;
		if (!e || !t) {
			this.addChild(this.findEle(i.parent.id), n);
			return;
		}
	}
	let a = n || this.generateNewObj();
	i.parent?.parent || (a.direction = +!r.closest(".me-main").classList.contains(P.LHS)), Ce(a, e, i), u(this.nodeData);
	let o = r.parentElement, { grp: s, top: c } = this.createWrapper(a);
	o.parentElement.insertAdjacentElement(je[e], s), this.linkDiv(s.offsetParent), n || this.editTopic(c.firstChild), this.bus.fire("operation", {
		name: "insertSibling",
		position: e,
		target: a
	}), this.selectNode(c.firstChild, !0);
}, Fe = function(e, t) {
	let n = e || this.currentNode;
	if (!n) return;
	F(n);
	let r = n.nodeObj;
	if (!r.parent) return;
	let i = t || this.generateNewObj();
	r.parent?.parent || (i.direction = +!n.closest(".me-main").classList.contains(P.LHS)), we(r, i), u(this.nodeData);
	let a = n.parentElement.parentElement, { grp: o, top: s } = this.createWrapper(i, !0);
	s.appendChild(be(!0)), a.insertAdjacentElement("afterend", o);
	let c = this.createChildren([a]);
	s.insertAdjacentElement("afterend", c), this.linkDiv(), t || this.editTopic(s.firstChild), this.bus.fire("operation", {
		name: "insertParent",
		target: i
	}), this.selectNode(s.firstChild, !0);
}, Ie = function(e, t) {
	let n = e || this.currentNode;
	if (!n) return;
	let r = Ne(this, n, t);
	if (!r) return;
	let { newTop: i, newNodeObj: a } = r;
	this.bus.fire("operation", {
		name: "addChild",
		target: a
	}), t || this.editTopic(i.firstChild), this.selectNode(i.firstChild, !0);
}, Le = function(e, t) {
	let n = [];
	for (let r = 0; r < e.length; r++) {
		let i = e[r], a = g(i.nodeObj);
		f(a);
		let o = Ne(this, t, a);
		if (!o) return;
		let { newNodeObj: s } = o;
		n.push(s);
	}
	this.bus.fire("operation", {
		name: "copyNodes",
		target: n
	}), this.unselectNodes(this.currentNodes), this.selectNodes(n.map((e) => this.findEle(e.id)));
}, Re = function(e, t, n) {
	let r = t.parent?.children;
	if (r === void 0) return;
	let i = e.direction === 2 && !t.parent?.parent, a = (e) => !i || e.direction === t.direction, o, s = !1;
	for (let e of r) if (a(e)) {
		if (e === t) {
			if (n === -1) return o ? {
				to: o,
				type: "before"
			} : void 0;
			s = !0;
			continue;
		}
		if (s) return {
			to: e,
			type: "after"
		};
		o = e;
	}
}, ze = function(e) {
	let t = e || this.currentNode;
	if (!t) return;
	let n = t.nodeObj;
	if (!n.parent) return;
	let r = Re(this, n, -1);
	r && I([t], r.type, this.findEle(r.to.id), this);
}, Be = function(e) {
	let t = e || this.currentNode;
	if (!t) return;
	let n = t.nodeObj;
	if (!n.parent) return;
	let r = Re(this, n, 1);
	r && I([t], r.type, this.findEle(r.to.id), this);
}, Ve = function(e) {
	if (e = b(e), e.length === 0) return;
	for (let t of e) {
		let e = t.nodeObj;
		ke(t, Se(e));
	}
	let t = e[e.length - 1];
	this.tidyGroup(), this.selectNode(this.findEle(t.nodeObj.parent.id)), this.linkDiv(), this.bus.fire("operation", {
		name: "removeNodes",
		target: e.map((e) => e.nodeObj)
	});
}, I = (e, t, n, r) => {
	e = b(e);
	let i = n.nodeObj;
	for (let t of e) if (Te(t.nodeObj, i)) return !1;
	t === "in" && i.expanded === !1 && (r.expandNode(n, !0, { silent: !0 }), n = r.findEle(i.id), i = n.nodeObj), t === "after" && (e = e.reverse());
	let a = /* @__PURE__ */ new Set();
	for (let o of e) {
		let e = o.nodeObj;
		if (Ee(t, e, i), t === "in") {
			let e = o.parentElement.parentElement, t = e.parentElement;
			Oe(r, n, e), a.add(t);
		} else {
			F(o);
			let e = o.parentElement.parentNode;
			a.add(e.parentElement), n.parentElement.parentNode.insertAdjacentElement(je[t], e);
		}
	}
	u(r.nodeData);
	for (let e of a) e.childElementCount === 0 && !e.classList.contains("me-main") && (e.previousSibling.children[1].remove(), e.remove());
	r.linkDiv(), r.scrollIntoView(e[e.length - 1]);
	let o = t === "before" ? "moveNodesBefore" : t === "after" ? "moveNodesAfter" : "moveNodesIn";
	return r.bus.fire("operation", {
		name: o,
		target: e.map((e) => e.nodeObj),
		destination: i
	}), !0;
}, He = function(e, t) {
	return I(e, "in", t, this);
}, Ue = function(e, t) {
	return I(e, "before", t, this);
}, We = function(e, t) {
	return I(e, "after", t, this);
}, Ge = function(e) {
	let t = e || this.currentNode;
	t && (t.nodeObj.dangerouslySetInnerHTML || this.editTopic(t));
}, Ke = function(e, t) {
	e.text.textContent = t, e.nodeObj.topic = t, this.linkDiv();
}, qe = /* @__PURE__ */ t({
	cancelFocus: () => ft,
	clearSelection: () => $e,
	disableEdit: () => it,
	enableEdit: () => rt,
	expandNode: () => yt,
	expandNodeAll: () => bt,
	focusNode: () => dt,
	getData: () => nt,
	getDataString: () => tt,
	initDown: () => gt,
	initLeft: () => pt,
	initRight: () => mt,
	initSide: () => ht,
	install: () => ut,
	move: () => st,
	refresh: () => xt,
	scale: () => at,
	scaleFit: () => ot,
	scrollIntoView: () => Ye,
	selectNode: () => Xe,
	selectNodes: () => Ze,
	stringifyData: () => et,
	toCenter: () => lt,
	unselectNodes: () => Qe
});
function Je(e) {
	return {
		nodeData: e.isFocusMode ? e.nodeDataBackup : e.nodeData,
		arrows: e.arrows,
		summaries: e.summaries,
		groups: e.groups,
		direction: e.isFocusMode ? e.tempDirection ?? e.direction : e.direction,
		theme: e.theme,
		compact: e.compact,
		meta: e.meta
	};
}
var Ye = function(e, t = !1) {
	let n = this.container, r = e.getBoundingClientRect(), i = n.getBoundingClientRect();
	if (t || r.top > i.bottom - 50 || r.bottom < i.top + 50 || r.left > i.right - 50 || r.right < i.left + 50) {
		let e = r.left + r.width / 2, t = r.top + r.height / 2, n = i.left + i.width / 2, a = i.top + i.height / 2, o = e - n, s = t - a, c = !!this.nodes.querySelector("#input-box");
		this.move(-o, -s, !c);
	}
}, Xe = function(e, t, n) {
	this.clearSelection(), this.scrollIntoView(e), this.selection?.select(e), t && this.bus.fire("selectNewNode", e.nodeObj);
}, Ze = function(e) {
	this.selection?.select(e);
}, Qe = function(e) {
	this.selection?.deselect(e);
}, $e = function() {
	this.unselectNodes(this.currentNodes), this.unselectSummary(), this.unselectArrow(), this.unselectGroup();
}, et = function(e) {
	return JSON.stringify(e, (e, t) => {
		if (e !== "parent" || typeof t == "string") return t;
	});
}, tt = function() {
	return et(Je(this));
}, nt = function() {
	return JSON.parse(this.getDataString());
}, rt = function() {
	this.editable = !0;
}, it = function() {
	this.editable = !1;
}, at = function(e, t = {
	x: 0,
	y: 0
}) {
	if (e < this.scaleMin && e < this.scaleVal || e > this.scaleMax && e > this.scaleVal) return;
	let n = this.container.getBoundingClientRect(), r = t.x ? t.x - n.left - n.width / 2 : 0, i = t.y ? t.y - n.top - n.height / 2 : 0, { dx: a, dy: o } = ct(this), s = this.map.style.transform, { x: c, y: l } = x(s), u = c - a, d = l - o, f = this.scaleVal, p = (-r + u) * (1 - e / f), m = (-i + d) * (1 - e / f);
	this.map.style.transform = `translate3d(${c - p}px, ${l - m}px, 0) scale(${e})`, this.scaleVal = e, this.bus.fire("scale", e);
}, ot = function() {
	let e = this.nodes.offsetHeight / this.container.offsetHeight, t = this.nodes.offsetWidth / this.container.offsetWidth, n = 1 / Math.max(1, Math.max(e, t));
	this.scaleVal = n;
	let { dx: r, dy: i } = ct(this, !0);
	this.map.style.transform = `translate3d(${r}px, ${i}px, 0) scale(${n})`, this.bus.fire("scale", n);
}, st = function(e, t, n = !1) {
	let { map: r, scaleVal: i, bus: a, container: o, nodes: s } = this;
	if (n && r.style.transition === "transform 0.3s") return !1;
	let c = r.style.transform, { x: l, y: u } = x(c), d = o.getBoundingClientRect(), f = s.getBoundingClientRect(), p = (d.left + d.right) / 2, m = (d.top + d.bottom) / 2;
	return e > 0 ? e = Math.min(e, Math.max(0, p - f.left)) : e < 0 && (e = Math.max(e, Math.min(0, p - f.right))), t > 0 ? t = Math.min(t, Math.max(0, m - f.top)) : t < 0 && (t = Math.max(t, Math.min(0, m - f.bottom))), e === 0 && t === 0 ? !1 : (l += e, u += t, n && (r.style.transition = "transform 0.3s", setTimeout(() => {
		r.style.transition = "none";
	}, 300)), r.style.transform = `translate3d(${l}px, ${u}px, 0) scale(${i})`, a.fire("move", {
		dx: e,
		dy: t
	}), !0);
}, ct = (e, t = !1) => {
	let { container: n, map: r, nodes: i } = e, a, o;
	if (e.alignment === "nodes" || t || e.direction === 3) a = (n.offsetWidth - i.offsetWidth) / 2, o = (n.offsetHeight - i.offsetHeight) / 2, r.style.transformOrigin = "50% 50%";
	else {
		let e = r.querySelector(".me-root"), t = e.offsetTop, i = e.offsetLeft, s = e.offsetWidth, c = e.offsetHeight;
		a = n.offsetWidth / 2 - i - s / 2, o = n.offsetHeight / 2 - t - c / 2, r.style.transformOrigin = `${i + s / 2}px 50%`;
	}
	return {
		dx: a,
		dy: o
	};
}, lt = function() {
	let { map: e, container: t } = this, { dx: n, dy: r } = ct(this);
	t.scrollTop = 0, t.scrollLeft = 0, e.style.transform = `translate3d(${n}px, ${r}px, 0) scale(${this.scaleVal})`;
}, ut = function(e) {
	e(this);
}, dt = function(e) {
	e.nodeObj.parent && (this.clearSelection(), this.tempDirection === null && (this.tempDirection = this.direction), this.isFocusMode ||= (this.nodeDataBackup = this.nodeData, !0), this.nodeData = e.nodeObj, this.initRight(), this.clearHistory?.(), this.toCenter());
}, ft = function() {
	if (this.isFocusMode = !1, this.tempDirection !== null) {
		let e = this.nodeData;
		this.nodeData = this.nodeDataBackup, this.direction = this.tempDirection, this.tempDirection = null, this.refresh(), this.clearHistory?.();
		let t = e?.id ? this.findEle(e.id) : null;
		t ? this.scrollIntoView(t, !0) : this.toCenter();
	}
}, pt = function() {
	this.direction = 0, this.refresh(), this.toCenter(), this.bus.fire("changeDirection", this.direction);
}, mt = function() {
	this.direction = 1, this.refresh(), this.toCenter(), this.bus.fire("changeDirection", this.direction);
}, ht = function() {
	this.direction = 2, this.refresh(), this.toCenter(), this.bus.fire("changeDirection", this.direction);
}, gt = function() {
	this.direction = 3, this.refresh(), this.toCenter(), this.bus.fire("changeDirection", this.direction);
}, _t = (e) => e.expanded !== !1 || (e.children ?? []).some(_t), vt = (e, t, n) => {
	if (e.expanded !== !1 !== t) return !0;
	let r = e.children ?? [];
	if (!r.length) return !1;
	if (n !== void 0 && n <= 0) return r.some(_t);
	let i = n === void 0 ? void 0 : n - 1;
	return r.some((e) => vt(e, t, i));
}, yt = function(e, t, n) {
	let r = e.nodeObj;
	if (!r.children?.length) return;
	let i = r.expanded !== !1, a = typeof t == "boolean" ? t : !i;
	if (a === i) return;
	r.expanded = a;
	let o = e.getBoundingClientRect(), s = {
		x: o.left,
		y: o.top
	}, c = e.parentNode, l = c.children[1];
	if (l.expanded = r.expanded, l.className = "me-epd" + (r.expanded ? " minus" : ""), F(e), r.expanded) {
		let e = this.createChildren(r.children.map((e) => this.createWrapper(e).grp));
		c.parentNode.appendChild(e);
	} else c.parentNode.children[1].remove();
	this.linkDiv(e.closest(".me-main > .me-wrapper"));
	let u = e.getBoundingClientRect(), d = {
		x: u.left,
		y: u.top
	}, f = s.x - d.x, p = s.y - d.y;
	this.move(f, p), this.bus.fire("operation", {
		name: a ? "expandNode" : "collapseNode",
		target: r,
		silent: n?.silent
	});
}, bt = function(e, t, n) {
	let r = e.nodeObj, i = t ?? !r.expanded;
	if (!vt(r, i)) return;
	let a = e.getBoundingClientRect(), o = {
		x: a.left,
		y: a.top
	};
	d(r, i), this.refresh();
	let s = this.findEle(r.id).getBoundingClientRect(), c = {
		x: s.left,
		y: s.top
	}, l = o.x - c.x, u = o.y - c.y;
	this.move(l, u), this.bus.fire("operation", {
		name: i ? "expandNode" : "collapseNode",
		target: r,
		recursive: !0,
		silent: n?.silent
	});
}, xt = function(e) {
	this.clearSelection(), e && (e = JSON.parse(JSON.stringify(e)), this.nodeData = e.nodeData, this.arrows = e.arrows || [], this.summaries = e.summaries || [], this.groups = e.groups || [], e.meta && (this.meta = e.meta), this.isFocusMode = !1, this.nodeDataBackup = this.nodeData, this.bus.fire("refresh")), u(this.nodeData), this.layout(), this.linkDiv();
}, St = "MIND-ELIXIR-WAIT-COPY", Ct = 40, wt = 10, Tt = ({ deltaMode: e, deltaY: t, viewportHeight: n }) => e === WheelEvent.DOM_DELTA_LINE ? t * Ct : e === WheelEvent.DOM_DELTA_PAGE ? t * n : t, Et = ({ deltaMode: e, deltaY: t, scaleSensitivity: n, viewportHeight: r }) => {
	let i = -Tt({
		deltaMode: e,
		deltaY: t,
		viewportHeight: r
	}) / wt * n;
	return Math.max(-n, Math.min(n, i));
}, Dt = (e, t, n) => {
	t !== 0 && e.scale(e.scaleVal + t, n);
}, L = (e) => {
	let t = e.currentNodes;
	return t && t.length > 0 ? t[t.length - 1] : null;
}, Ot = (e, t) => {
	let n = e.map.querySelectorAll(`.${t}>.me-wrapper>.me-parent>.me-tpc`);
	n.length !== 0 && e.selectNode(n[Math.ceil(n.length / 2) - 1]);
}, kt = (e) => {
	e.selectNode(e.map.querySelector(".me-root>.me-tpc"));
}, At = function(e, t) {
	let n = t.parentElement.parentElement.parentElement.previousSibling;
	if (n) {
		let t = n.firstChild;
		e.selectNode(t);
	}
}, jt = function(e, t) {
	let n = t.parentElement.nextSibling;
	if (n && n.firstChild) {
		let t = n.firstChild.firstChild.firstChild;
		e.selectNode(t);
	}
}, Mt = function(e, t) {
	let n = L(e);
	if (!n) return;
	let r = n.nodeObj;
	r.parent ? me(n.closest(".me-main")) === t ? jt(e, n) : r.parent?.parent ? At(e, n) : kt(e) : Ot(e, t);
}, Nt = (e, t) => {
	let n = t === "next" ? "nextElementSibling" : "previousElementSibling", r = t === "next" ? "firstElementChild" : "lastElementChild", i = e;
	for (; i;) {
		let e = i[n];
		if (e) {
			let t = e.children[1];
			return ((t ? t[r] : null) || e).firstElementChild?.firstElementChild || null;
		}
		let t = i.parentElement;
		if (!t || t.classList.contains("me-main")) return null;
		i = t.parentElement;
	}
	return null;
}, Pt = function(e, t) {
	let n = L(e);
	if (!n || !n.nodeObj.parent) return;
	let r = t + "Sibling", i = n.parentElement.parentElement[r];
	if (i) e.selectNode(i.firstChild.firstChild);
	else {
		let r = Nt(n.parentElement.parentElement, t);
		if (r) {
			e.selectNode(r);
			return;
		}
		e.currentNodes && e.currentNodes.length !== 1 && e.selectNode(n);
	}
}, Ft = function(e, t) {
	let n = t.nodeObj;
	n.parent && (n.parent.parent ? At(e, t) : kt(e));
}, It = function(e, t) {
	if (t.nodeObj.parent) jt(e, t);
	else {
		let t = e.map.querySelectorAll(".down>.me-wrapper>.me-parent>.me-tpc");
		if (t.length === 0) return;
		e.selectNode(t[Math.ceil(t.length / 2) - 1]);
	}
}, Lt = function(e, t, n) {
	Dt(e, t === "in" ? e.scaleSensitivity : -e.scaleSensitivity, n);
}, Rt = (e, t) => {
	Dt(e, Et({
		deltaMode: t.deltaMode,
		deltaY: t.deltaY,
		scaleSensitivity: e.scaleSensitivity,
		viewportHeight: e.container.clientHeight || window.innerHeight
	}), {
		x: t.clientX,
		y: t.clientY
	});
};
function zt(e, t) {
	t = t === !0 ? {} : t;
	let n = () => {
		e.currentArrow ? e.removeArrow() : e.currentSummary ? e.removeSummary(e.currentSummary.summaryObj.id) : e.currentGroup ? e.removeGroup(e.currentGroup.groupObj.id) : e.currentNodes && e.removeNodes(e.currentNodes);
	}, r = !1, i = null, a = () => {
		r = !1, i &&= (clearTimeout(i), null), e.container.removeEventListener("keydown", o);
	}, o = (t) => {
		if ([
			"Control",
			"Meta",
			"Shift",
			"Alt"
		].includes(t.key)) return;
		let n = e.nodeData;
		if (!n.children?.length) {
			a();
			return;
		}
		let r = !0, i = null, o;
		if (t.key === "0") {
			i = !1;
			for (let e of n.children) d(e, !1);
		} else if (t.key === "=") {
			i = !0;
			for (let e of n.children) d(e, !0);
		} else if ([
			"1",
			"2",
			"3",
			"4",
			"5",
			"6",
			"7",
			"8",
			"9"
		].includes(t.key)) {
			i = !0, o = Number(t.key) - 1;
			for (let e of n.children) d(e, !0, o);
		} else r = !1;
		r && (e.refresh(), e.toCenter(), i !== null && e.bus.fire("operation", {
			name: i ? "expandNode" : "collapseNode",
			target: n,
			recursive: !0,
			level: o
		})), a();
	}, s = {
		Enter: (t) => {
			t.shiftKey ? e.insertSibling("before") : t.ctrlKey || t.metaKey ? e.insertParent() : e.insertSibling("after");
		},
		Tab: () => {
			e.addChild();
		},
		F1: () => {
			e.toCenter();
		},
		F2: () => {
			e.currentSummary ? e.editSummary(e.currentSummary) : e.currentArrow ? e.editArrowLabel(e.currentArrow) : e.currentGroup ? e.editGroup(e.currentGroup) : e.beginEdit();
		},
		ArrowUp: (t) => {
			if (t.altKey) e.moveUpNode();
			else if (t.metaKey || t.ctrlKey) return e.initSide();
			else if (e.direction === 3) {
				let t = L(e);
				t && Ft(e, t);
			} else Pt(e, "previous");
		},
		ArrowDown: (t) => {
			if (t.altKey) e.moveDownNode();
			else if (e.direction === 3) {
				let t = L(e);
				t && It(e, t);
			} else Pt(e, "next");
		},
		ArrowLeft: (t) => {
			if (t.metaKey || t.ctrlKey) return e.initLeft();
			e.direction === 3 ? Pt(e, "previous") : Mt(e, P.LHS);
		},
		ArrowRight: (t) => {
			if (t.metaKey || t.ctrlKey) return e.initRight();
			e.direction === 3 ? Pt(e, "next") : Mt(e, P.RHS);
		},
		PageUp: () => e.moveUpNode(),
		PageDown: () => {
			e.moveDownNode();
		},
		"=": (t) => {
			(t.metaKey || t.ctrlKey) && Lt(e, "in");
		},
		"-": (t) => {
			(t.metaKey || t.ctrlKey) && Lt(e, "out");
		},
		0: (t) => {
			if (t.metaKey || t.ctrlKey) {
				if (r) return;
				e.scale(1);
			}
		},
		k: (t) => {
			(t.metaKey || t.ctrlKey) && (a(), r = !0, i = window.setTimeout(() => {
				i = null, a();
			}, 2e3), e.container.addEventListener("keydown", o));
		},
		Delete: n,
		Backspace: n,
		...t
	};
	e.container.onkeydown = (t) => {
		if ((t.ctrlKey || t.metaKey) && [
			"c",
			"v",
			"x"
		].includes(t.key) || t.preventDefault(), !e.editable) return;
		let n = s[t.key];
		n && n(t);
	};
	let c = (t) => {
		if (t.target instanceof HTMLElement && t.target.id === "input-box" || e.currentNodes.length === 0) return !1;
		if (t.clipboardData) {
			let n = et({
				magic: St,
				data: b(e.currentNodes).map((e) => e.nodeObj)
			});
			return t.clipboardData.setData("text/plain", n), t.preventDefault(), !0;
		}
		return !1;
	};
	e.container.addEventListener("copy", c), e.container.addEventListener("cut", (t) => {
		e.editable && c(t) && n();
	}), e.container.addEventListener("paste", (t) => {
		if (!e.editable) return;
		let n = t.clipboardData?.getData("text/plain");
		if (n) try {
			let r = JSON.parse(n);
			if (r && r.magic === St && Array.isArray(r.data)) {
				let n = r.data, i = n.map((e) => ({ nodeObj: e }));
				n.length > 0 && e.currentNode && (e.copyNodes(i, e.currentNode), t.preventDefault());
				return;
			}
		} catch {}
		e.pasteHandler && e.pasteHandler(t);
	});
}
//#endregion
//#region src/mouse.ts
function Bt(e) {
	let { panHelper: t, container: n } = e, r = null, i = 0;
	e.spacePressed = !1;
	let a = {
		lastTap: 0,
		lastTapTarget: null,
		DOUBLE_CLICK_THRESHOLD: 300,
		detect(e, t) {
			if (e.button !== 0) {
				this.clear();
				return;
			}
			let n = (/* @__PURE__ */ new Date()).getTime(), r = n - this.lastTap, i = r < this.DOUBLE_CLICK_THRESHOLD && r > 0 && this.lastTapTarget === e.target;
			this.lastTap = n, this.lastTapTarget = e.target, i && t(e);
		},
		clear() {
			this.lastTap = 0, this.lastTapTarget = null;
		}
	}, o = {
		Idle: 0,
		Pinch: 1,
		DragWait: 2,
		Drag: 3,
		Pan: 4,
		BoxSelect: 5
	};
	e.ptState = o.Idle;
	let s = {
		lastDistance: null,
		activePointers: /* @__PURE__ */ new Map(),
		handlePointerDown(e) {
			if (e.pointerType !== "touch") return !1;
			if (this.activePointers.set(e.pointerId, {
				x: e.clientX,
				y: e.clientY
			}), this.activePointers.size >= 2) {
				let [e, t] = Array.from(this.activePointers.values());
				return this.lastDistance = C(e, t), !0;
			}
			return !1;
		},
		handlePointerMove(t) {
			if (t.pointerType !== "touch" || !this.activePointers.has(t.pointerId)) return !1;
			if (this.activePointers.set(t.pointerId, {
				x: t.clientX,
				y: t.clientY
			}), this.activePointers.size >= 2) {
				let [t, n] = Array.from(this.activePointers.values()), r = C(t, n);
				if (this.lastDistance !== null && this.lastDistance > 0) {
					let i = r / this.lastDistance;
					e.scale(e.scaleVal * i, {
						x: (t.x + n.x) / 2,
						y: (t.y + n.y) / 2
					});
				}
				return this.lastDistance = r, !0;
			}
			return !1;
		},
		handlePointerUp(e) {
			e.pointerType === "touch" && (this.activePointers.delete(e.pointerId), this.activePointers.size < 2 && (this.lastDistance = null));
		},
		clear() {
			this.activePointers.clear(), this.lastDistance = null;
		}
	}, c = k(e), l = {
		timer: null,
		startPos: null,
		pointerId: null,
		DURATION: 500,
		MOVE_THRESHOLD: 10,
		clear() {
			this.timer !== null && (clearTimeout(this.timer), this.timer = null, this.startPos = null, this.pointerId = null);
		},
		start(e, t) {
			this.timer = window.setTimeout(() => {
				t(e), this.timer = null, this.startPos = null, this.pointerId = null;
			}, this.DURATION), this.startPos = {
				x: e.clientX,
				y: e.clientY
			}, this.pointerId = e.pointerId;
		},
		handleMove(e) {
			if (this.timer !== null && this.startPos !== null && e.pointerId === this.pointerId) {
				let t = e.clientX - this.startPos.x, n = e.clientY - this.startPos.y;
				Math.sqrt(t * t + n * n) > this.MOVE_THRESHOLD && this.clear();
			}
		}
	}, u = (t, n) => {
		if (t.closest("#input-box")) return !1;
		let r = t.closest(".svg-label"), i = t.closest(".topiclinks, .summary, .groups"), a = r ? {
			type: r.dataset.type,
			element: e.nodes.querySelector(`#${CSS.escape(r.dataset.svgId)}`)
		} : i ? {
			type: i.classList.contains("topiclinks") ? "arrow" : i.classList.contains("groups") ? "group" : "summary",
			element: t.closest("g")
		} : null;
		if (!a?.type || !a?.element) return !1;
		let { type: o, element: s } = a;
		return e.clearSelection(), o === "arrow" ? n ? e.editArrowLabel(s) : e.selectArrow(s) : o === "group" ? n ? e.editGroup(s) : e.selectGroup(s) : n ? e.editSummary(s) : e.selectSummary(s), !0;
	}, d = (n) => {
		if (n.pointerType === "mouse" && n.button !== 0) return;
		if (e.helper1?.moved) {
			e.helper1.clear();
			return;
		}
		if (e.helper2?.moved) {
			e.helper2.clear();
			return;
		}
		if (t.moved) {
			t.clear();
			return;
		}
		if (c?.isDragging) return;
		let r = n.target;
		r.classList.contains("me-epd") && (n.ctrlKey || n.metaKey ? e.expandNodeAll(r.previousSibling) : e.expandNode(r.previousSibling));
	}, f = (t) => {
		if (!e.editable) return;
		let n = t.target;
		if (y(n)) {
			if (e.selectNode(n), n.image) {
				let e = n.text.getBoundingClientRect(), { clientX: r, clientY: i } = t;
				if (r < e.left || r > e.right || i < e.top || i > e.bottom) return;
			}
			e.beginEdit(n);
			return;
		}
		u(n, !0);
	}, p = (a) => {
		if (a.pointerType === "touch" && s.handlePointerDown(a)) {
			e.ptState = o.Pinch, l.clear(), t.clear(), (c.isDragging || c.pointerId !== null) && ne(e, c);
			return;
		}
		if (e.ptState === o.Pinch) return;
		let d = a.target, f = a.button === e.mouseSelectionButton;
		if (d === n && (a.pointerType === "touch" || e.mouseSelectionButton === 2 && a.button === 0 && a.pointerType === "mouse") && e.clearSelection(), e.editable && !e.spacePressed && d === n && f && a.pointerType === "mouse") {
			if (!a.ctrlKey && !a.metaKey && e.clearSelection(), i = 0, e.ptState = o.BoxSelect, !e.selection?.start(a)) {
				e.ptState = o.Idle;
				return;
			}
			return;
		}
		let p = y(d);
		if (e.editable && p && d.nodeObj.parent && a.button === 0 && a.pointerType === "mouse" || (t.handlePointerDown(a), t.mousedown && (e.ptState = o.Pan)), a.button === 0 || a.pointerType === "touch") if (p) {
			e.selection?.cancel();
			let t = e.currentNodes || [];
			if (a.ctrlKey || a.metaKey || e.mobileMultiSelect ? t.includes(d) ? r = d : ((e.currentArrow || e.currentSummary || e.currentGroup) && e.clearSelection(), e.selection?.select(d)) : t.includes(d) || e.selectNode(d), !e.editable) return;
			a.pointerType === "touch" ? (e.ptState = o.DragWait, l.start(a, (t) => {
				j(e, c, t, !0) && (e.ptState = o.Drag, d.setPointerCapture(t.pointerId));
			})) : j(e, c, a, !1) && (e.ptState = o.Drag, d.setPointerCapture(a.pointerId));
		} else u(d, !1);
	}, m = (n) => {
		switch (e.ptState) {
			case o.Pinch:
				s.handlePointerMove(n);
				break;
			case o.BoxSelect:
				n.pointerType === "mouse" && e.selection?.move(n);
				break;
			case o.DragWait:
				l.handleMove(n), l.timer === null && (e.ptState = o.Pan, t.handlePointerMove(n));
				break;
			case o.Drag:
				ee(e, c, n);
				break;
			case o.Pan: t.handlePointerMove(n);
		}
	}, h = (e) => {
		e.preventDefault(), e.stopImmediatePropagation(), window.removeEventListener("contextmenu", h, !0);
	}, g = () => {
		i = Date.now() + 500, window.addEventListener("contextmenu", h, {
			capture: !0,
			once: !0
		}), window.setTimeout(() => window.removeEventListener("contextmenu", h, !0), 500);
	}, _ = (n) => {
		n.pointerType === "touch" && s.handlePointerUp(n);
		let i = c.isDragging, u = t.moved;
		switch (e.ptState) {
			case o.BoxSelect:
				(e.selection?.stop(n) ?? !1) && n.button === 2 && n.pointerType === "mouse" && g();
				break;
			case o.DragWait:
				l.clear(), t.handlePointerUp(n);
				break;
			case o.Drag:
				te(e, c, n), t.handlePointerUp(n);
				break;
			case o.Pan: t.handlePointerUp(n), t.moved && n.button === 2 && n.pointerType === "mouse" && (window.addEventListener("contextmenu", h, {
				capture: !0,
				once: !0
			}), setTimeout(() => window.removeEventListener("contextmenu", h, !0), 300));
		}
		a.detect(n, f), (e.ptState !== o.Pinch || s.activePointers.size < 2) && (e.ptState = o.Idle), r &&= (!i && !u && e.selection?.deselect(r), null);
	}, v = () => {
		let n = e.ptState === o.BoxSelect;
		s.clear(), n && e.selection?.cancel(), l.clear(), t.clear(), a.clear(), i = 0, (c.isDragging || c.pointerId !== null) && ne(e, c), e.ptState = o.Idle, r = null;
	};
	return S([
		{
			dom: n,
			evt: "pointerdown",
			func: p
		},
		{
			dom: n,
			evt: "pointermove",
			func: m
		},
		{
			dom: n,
			evt: "pointerup",
			func: _
		},
		{
			dom: n,
			evt: "pointercancel",
			func: v
		},
		{
			dom: n,
			evt: "click",
			func: d
		},
		{
			dom: n,
			evt: "contextmenu",
			func: (t) => {
				t.preventDefault(), t.button === 2 && e.editable && setTimeout(() => {
					if (e.panHelper.moved || Date.now() < i || e.ptState !== o.Idle && e.ptState !== o.Pan) return;
					let n = t.target;
					y(n) && !n.classList.contains("selected") && e.selectNode(n), e.bus.fire("showContextMenu", t);
				}, 200);
			}
		},
		{
			dom: n,
			evt: "wheel",
			func: typeof e.handleWheel == "function" ? e.handleWheel : (t) => {
				if (t.ctrlKey || t.metaKey) return t.stopPropagation(), t.preventDefault(), Rt(e, t);
				(t.shiftKey ? e.move(-t.deltaY, 0) : e.move(-t.deltaX, -t.deltaY)) && (t.stopPropagation(), t.preventDefault());
			}
		},
		{
			dom: n,
			evt: "blur",
			func: v
		},
		{
			dom: n,
			evt: "keydown",
			func: (t) => {
				t.code === "Space" && (e.spacePressed = !0, e.container.classList.add("space-pressed"));
			}
		},
		{
			dom: n,
			evt: "keyup",
			func: (t) => {
				t.code === "Space" && (e.spacePressed = !1, e.container.classList.remove("space-pressed"));
			}
		}
	]);
}
//#endregion
//#region src/utils/pubsub.ts
function Vt() {
	return {
		handlers: {},
		addListener: function(e, t) {
			this.handlers[e] === void 0 && (this.handlers[e] = []), this.handlers[e].push(t);
		},
		fire: function(e, ...t) {
			if (this.handlers[e] instanceof Array) {
				let n = this.handlers[e];
				for (let e = 0; e < n.length; e++) n[e](...t);
			}
		},
		removeListener: function(e, t) {
			if (!this.handlers[e]) return;
			let n = this.handlers[e];
			if (!t) n.length = 0;
			else if (n.length) for (let e = n.length - 1; e >= 0; e--) n[e] === t && n.splice(e, 1);
		}
	};
}
//#endregion
//#region src/utils/svg.ts
var R = "http://www.w3.org/2000/svg", z = function(e) {
	let t = e.clientWidth, n = e.clientHeight, r = e.dataset, i = Number(r.x), a = Number(r.y), o = r.anchor, s = i;
	o === "middle" ? s = i - t / 2 : o === "end" && (s = i - t), e.style.left = `${s}px`, r.valign === "top" ? e.style.top = `${a}px` : r.valign === "bottom" ? e.style.top = `${a - n}px` : e.style.top = `${a - n / 2}px`, e.style.visibility = "visible";
}, B = function(e, t, n, r) {
	let { anchor: i = "middle", color: a, dataType: o, svgId: s } = r, c = document.createElement("div");
	return c.className = "svg-label", c.style.color = a || "#666", c.id = "label-" + s, r.html ? c.innerHTML = e : c.textContent = e, c.dataset.type = o, c.dataset.svgId = s, c.dataset.x = t.toString(), c.dataset.y = n.toString(), c.dataset.anchor = i, c.dataset.valign = r.valign || "middle", c;
}, Ht = function(e, t, n) {
	let r = document.createElementNS(R, "path");
	return v(r, {
		d: e,
		stroke: t || "#666",
		fill: "none",
		"stroke-width": n
	}), r;
}, V = function(e) {
	let t = document.createElementNS(R, "svg");
	return t.setAttribute("class", e), t.setAttribute("overflow", "visible"), t;
}, Ut = function() {
	let e = document.createElementNS(R, "line");
	return e.setAttribute("stroke", "#4dc4ff"), e.setAttribute("fill", "none"), e.setAttribute("stroke-width", "2"), e.setAttribute("opacity", "0.45"), e;
}, Wt = function(e, t, n, r) {
	let i = document.createElementNS(R, "g");
	return [
		{
			name: "line",
			d: e
		},
		{
			name: "arrow1",
			d: t
		},
		{
			name: "arrow2",
			d: n
		}
	].forEach((e, t) => {
		let n = e.d, a = document.createElementNS(R, "path"), o = {
			d: n,
			stroke: r?.stroke || "rgb(227, 125, 116)",
			fill: "none",
			"stroke-width": String(r?.strokeWidth || "2")
		};
		r?.opacity !== void 0 && (o.opacity = String(r.opacity)), v(a, o), t === 0 && a.setAttribute("stroke-dasharray", r?.strokeDasharray || "8,2");
		let s = document.createElementNS(R, "path");
		v(s, {
			d: n,
			stroke: "transparent",
			fill: "none",
			"stroke-width": "15"
		}), i.appendChild(s), i.appendChild(a), i[e.name] = a;
	}), i;
}, Gt = function(e, t, n) {
	if (!t) return;
	let r = n.label, i = t.cloneNode(!0);
	e.nodes.appendChild(i), i.style.cssText = `
    left:${t.style.left};
    top:${t.style.top}; 
    max-width: 200px;
  `, e.scrollIntoView(i), ve({
		mei: e,
		editor: i,
		host: t,
		original: r,
		onCommit: (i) => {
			n.label = i === "" ? r : i, i !== r && (e.markdown ? t.innerHTML = e.markdown(n.label, n) : t.textContent = n.label, z(t), "parent" in n ? (e.renderSummary(), e.bus.fire("operation", {
				name: "finishEditSummary",
				target: n
			})) : "nodeIds" in n ? (e.renderGroup(), e.bus.fire("operation", {
				name: "finishEditGroup",
				target: n
			})) : e.bus.fire("operation", {
				name: "finishEditArrowLabel",
				target: n
			}));
		}
	});
}, Kt = (e, t, n) => {
	let r = e[e.length - 1];
	r && r.color === n ? r.d += " " + t : e.push({
		d: t,
		color: n
	});
}, qt = function(e) {
	let t = this.map.querySelector(".me-root"), n = t.offsetTop, r = t.offsetLeft, i = t.offsetWidth, a = t.offsetHeight, o = this.nodes.offsetHeight, s = this.nodes.offsetWidth, c = this.map.querySelectorAll(".me-main > .me-wrapper");
	this.lines.innerHTML = "";
	let l = [];
	for (let t = 0; t < c.length; t++) {
		let n = c[t];
		if (e && e !== n) {
			l.push(null);
			continue;
		}
		let r = V("subLines"), i = n.lastChild;
		i.tagName === "svg" && i.remove(), n.appendChild(r), l.push(r);
	}
	let u = [], d = this.theme.palette;
	for (let e = 0; e < c.length; e++) {
		let t = c[e], f = t.querySelector(".me-tpc"), { offsetLeft: p, offsetTop: m } = _(this.nodes, f), h = f.offsetWidth, g = f.offsetHeight, v = me(t.parentNode), y = f.nodeObj.branchColor || d[e % d.length], b = this.generateMainBranch({
			pT: n,
			pL: r,
			pW: i,
			pH: a,
			cT: m,
			cL: p,
			cW: h,
			cH: g,
			direction: v,
			containerHeight: o,
			containerWidth: s
		}), x = null;
		l[e] && (x = [], Jt(this, x, y, t, v, !0)), u.push({
			el: t,
			tpc: f,
			svg: l[e],
			d: b,
			branchColor: y,
			subPaths: x
		});
	}
	let f = document.createDocumentFragment();
	for (let e of u) {
		if (e.tpc.style.borderColor = e.branchColor, f.appendChild(Ht(e.d, e.branchColor, "3")), !e.svg || !e.subPaths) continue;
		let t = document.createDocumentFragment();
		for (let n of e.subPaths) t.appendChild(Ht(n.d, n.color, "2"));
		e.svg.appendChild(t);
	}
	this.lines.appendChild(f), this.labelContainer.innerHTML = "", this.renderGroup(), this.renderArrow(), this.renderSummary(), this.bus.fire("linkDiv");
}, Jt = function(e, t, n, r, i, a) {
	let o = r.firstChild, s = r.children[1].children;
	if (s.length === 0) return;
	let c = o.offsetTop, l = o.offsetLeft, u = o.offsetWidth, d = o.offsetHeight;
	for (let r = 0; r < s.length; r++) {
		let o = s[r], f = o.firstChild, p = f.offsetTop, m = f.offsetLeft, h = f.offsetWidth, g = f.offsetHeight, _ = f.firstChild.nodeObj.branchColor || n;
		Kt(t, e.generateSubBranch({
			pT: c,
			pL: l,
			pW: u,
			pH: d,
			cT: p,
			cL: m,
			cW: h,
			cH: g,
			direction: i,
			isFirst: a
		}), _);
		let v = f.children[1];
		if (v) {
			if (!v.expanded) continue;
		} else continue;
		Jt(e, t, _, o, i);
	}
}, Yt = {
	addChild: "Add child",
	addParent: "Add parent",
	addSibling: "Add sibling",
	removeNode: "Remove node",
	focus: "Focus Mode",
	cancelFocus: "Cancel Focus Mode",
	moveUp: "Move up",
	moveDown: "Move down",
	link: "Link",
	linkBidirectional: "Bidirectional Link",
	clickTips: "Please click the target node",
	summary: "Summary",
	group: "Group"
};
//#endregion
//#region src/plugin/contextMenu.ts
function Xt(e, t) {
	let n = {
		focus: !0,
		link: !0,
		locale: Yt
	};
	t = t === !0 ? n : Object.assign(n, t);
	let r = (e) => {
		let t = document.createElement("div");
		return t.innerText = e, t.className = "tips", t;
	}, i = (e, t, n) => {
		let r = document.createElement("li");
		return r.id = e, r.innerHTML = `<span>${c(t)}</span><span ${n ? "class=\"key\"" : ""}>${c(n)}</span>`, r;
	}, a = t.locale, o = i("cm-add_child", a.addChild, "Tab"), s = i("cm-add_parent", a.addParent, "Ctrl + Enter"), l = i("cm-add_sibling", a.addSibling, "Enter"), u = i("cm-remove_child", a.removeNode, "Delete"), d = i("cm-fucus", a.focus, ""), f = i("cm-unfucus", a.cancelFocus, ""), p = i("cm-up", a.moveUp, "PgUp"), m = i("cm-down", a.moveDown, "Pgdn"), h = i("cm-link", a.link, ""), g = i("cm-link-bidirectional", a.linkBidirectional, ""), _ = i("cm-summary", a.summary, ""), v = i("cm-group", a.group || Yt.group, ""), b = document.createElement("ul");
	if (b.className = "menu-list", b.appendChild(o), b.appendChild(s), b.appendChild(l), b.appendChild(u), t.focus && (b.appendChild(d), b.appendChild(f)), b.appendChild(p), b.appendChild(m), b.appendChild(_), b.appendChild(v), t.link && (b.appendChild(h), b.appendChild(g)), t && t.extend) for (let e = 0; e < t.extend.length; e++) {
		let n = t.extend[e], r = i(n.name, n.name, n.key || "");
		b.appendChild(r), r.onclick = (e) => {
			n.onclick(e);
		};
	}
	let x = document.createElement("div");
	x.className = "context-menu", x.appendChild(b), x.hidden = !0, e.container.append(x);
	let S = !0;
	e.bus.addListener("showContextMenu", (e) => {
		let t = e.target;
		if (y(t)) {
			S = !!t.parentElement.classList.contains("me-root"), S ? (d.className = "disabled", p.className = "disabled", m.className = "disabled", s.className = "disabled", l.className = "disabled", u.className = "disabled") : (d.className = "", p.className = "", m.className = "", s.className = "", l.className = "", u.className = ""), x.hidden = !1, b.style.top = "", b.style.bottom = "", b.style.left = "", b.style.right = "";
			let n = b.offsetHeight, r = b.offsetWidth, i = b.getBoundingClientRect(), a = e.clientY - i.top, o = e.clientX - i.left;
			n + a > window.innerHeight ? (b.style.top = "", b.style.bottom = "0px") : (b.style.bottom = "", b.style.top = a + 15 + "px"), r + o > window.innerWidth ? (b.style.left = "", b.style.right = "0px") : (b.style.right = "", b.style.left = o + 10 + "px");
		}
	}), x.onclick = (e) => {
		e.target === x && (x.hidden = !0);
	}, o.onclick = () => {
		e.addChild(), x.hidden = !0;
	}, s.onclick = () => {
		e.insertParent(), x.hidden = !0;
	}, l.onclick = () => {
		S || (e.insertSibling("after"), x.hidden = !0);
	}, u.onclick = () => {
		S || (e.removeNodes(e.currentNodes || []), x.hidden = !0);
	}, d.onclick = () => {
		S || (e.focusNode(e.currentNode), x.hidden = !0);
	}, f.onclick = () => {
		e.cancelFocus(), x.hidden = !0;
	}, p.onclick = () => {
		S || (e.moveUpNode(), x.hidden = !0);
	}, m.onclick = () => {
		S || (e.moveDownNode(), x.hidden = !0);
	};
	let C = null, w = () => {
		if (!C) return;
		let e = C;
		C = null, e();
	}, T = (t) => {
		x.hidden = !0, w();
		let n = e.currentNode, i = r(a.clickTips);
		e.container.appendChild(i);
		let o = (r) => {
			C = null, document.removeEventListener("click", o, !0), i.remove();
			let a = r.target, s = a.parentElement;
			s && (s.classList.contains("me-parent") || s.classList.contains("me-root")) && (r.preventDefault(), e.createArrow(n, a, t));
		};
		C = () => {
			document.removeEventListener("click", o, !0), i.remove();
		}, document.addEventListener("click", o, !0);
	};
	return h.onclick = () => T(), g.onclick = () => T({ bidirectional: !0 }), _.onclick = () => {
		x.hidden = !0, e.createSummary(), e.unselectNodes(e.currentNodes);
	}, v.onclick = () => {
		x.hidden = !0, e.createGroup(), e.unselectNodes(e.currentNodes);
	}, () => {
		o.onclick = null, s.onclick = null, l.onclick = null, u.onclick = null, d.onclick = null, f.onclick = null, p.onclick = null, m.onclick = null, h.onclick = null, _.onclick = null, v.onclick = null, x.onclick = null, e.container.oncontextmenu = null, w();
	};
}
//#endregion
//#region src/utils/treePatch.ts
var Zt = [
	"topic",
	"style",
	"tags",
	"icons",
	"hyperLink",
	"expanded",
	"image",
	"branchColor",
	"dangerouslySetInnerHTML",
	"note",
	"metadata",
	"direction"
], Qt = /* @__PURE__ */ new Set([
	"topic",
	"style",
	"tags",
	"icons",
	"hyperLink",
	"expanded",
	"image",
	"branchColor",
	"dangerouslySetInnerHTML"
]), $t = (e) => e, en = (e, t) => {
	let n = [[
		e,
		null,
		0
	]];
	for (; n.length;) {
		let [e, r, i] = n.pop();
		t.set(e.id, {
			node: e,
			parentId: r,
			index: i
		});
		let a = e.children;
		if (a) for (let t = a.length - 1; t >= 0; t--) n.push([
			a[t],
			e.id,
			t
		]);
	}
}, tn = (e) => {
	let t = [], n = [e];
	for (; n.length;) {
		let e = n.pop();
		t.push(e.id);
		let r = e.children;
		if (r) for (let e = r.length - 1; e >= 0; e--) n.push(r[e]);
	}
	return t;
}, nn = (e, t) => {
	if (e === t) return !0;
	if (e === null || t === null || e === void 0 || t === void 0 || typeof e != "object" || typeof t != "object") return !1;
	try {
		return JSON.stringify(e) === JSON.stringify(t);
	} catch {
		return !1;
	}
}, rn = (e) => {
	let t = {};
	for (let n in e) {
		let r = e[n];
		t[n] = r === void 0 ? void 0 : g(r);
	}
	return t;
};
function an(e, t, n) {
	if (e === t) return [];
	if (e.id !== t.id) return [{ type: "resync" }];
	let r = /* @__PURE__ */ new Map(), i = /* @__PURE__ */ new Map();
	en(e, r), en(t, i);
	for (let [t, n] of i) {
		let i = r.get(t);
		if (!(!i || i.node.direction === n.node.direction) && (i.parentId === e.id || n.parentId === e.id)) return [{ type: "resync" }];
	}
	if (n?.sideLayout) {
		let n = (e) => (e.children ?? []).some((e) => e.direction !== 0 && e.direction !== 1);
		if (n(e) || n(t)) return [{ type: "resync" }];
	}
	let a = /* @__PURE__ */ new Set();
	for (let e of r.keys()) i.has(e) || a.add(e);
	let o = /* @__PURE__ */ new Set();
	for (let e of i.keys()) r.has(e) || o.add(e);
	let s = [], c = /* @__PURE__ */ new Map(), l = /* @__PURE__ */ new Map(), u = (e, t, n) => {
		let r = c.get(t);
		r || c.set(t, r = []);
		let i = n === null ? r.length : r.indexOf(n);
		r.splice(i < 0 ? r.length : i, 0, e), l.set(e, t);
	}, d = (e) => {
		let t = l.get(e);
		if (t == null) return;
		let n = c.get(t);
		if (!n) return;
		let r = n.indexOf(e);
		r > -1 && n.splice(r, 1);
	}, f = (e) => {
		for (let t of e.children ?? []) u(t.id, e.id, null), f(t);
	};
	f(e), l.set(e.id, null);
	let p = tn(t);
	for (let e of p) {
		if (!o.has(e)) continue;
		let t = i.get(e), n = t.parentId;
		if (n === null || o.has(n)) continue;
		let r = (e) => {
			let t = {}, n = $t(e);
			for (let e in n) e !== "children" && e !== "parent" && (t[e] = n[e]);
			return e.children && (t.children = e.children.filter((e) => o.has(e.id)).map(r)), t;
		}, a = g(r(t.node)), l = c.get(n) ?? [], d = new Set(l), p = i.get(n).node.children ?? [], m = null;
		for (let e = t.index + 1; e < p.length; e++) if (d.has(p[e].id)) {
			m = p[e].id;
			break;
		}
		s.push({
			type: "insert",
			parentId: n,
			index: m === null ? l.length : l.indexOf(m),
			node: a
		}), u(e, n, m), f(a);
	}
	let m = [], h = /* @__PURE__ */ new Set();
	for (let e of p) {
		let t = i.get(e);
		t.parentId === null || h.has(t.parentId) || (h.add(t.parentId), m.push(t.parentId));
	}
	for (let e of m) {
		let t = (i.get(e).node.children ?? []).filter((e) => !a.has(e.id)).map((e) => e.id), n = new Set(t), r = (c.get(e) ?? []).filter((e) => n.has(e));
		if (r.length === t.length && r.every((e, n) => e === t[n])) continue;
		let o = null;
		for (let r = t.length - 1; r >= 0; r--) {
			let i = t[r], a = l.get(i) === e;
			if (a) {
				let t = c.get(e) ?? [], r = null;
				for (let e = t.indexOf(i) + 1; e < t.length; e++) if (n.has(t[e])) {
					r = t[e];
					break;
				}
				a = r === o;
			}
			a || (s.push({
				type: "move",
				id: i,
				parentId: e,
				before: o
			}), d(i), u(i, e, o)), o = i;
		}
	}
	for (let t of tn(e)) {
		if (!a.has(t)) continue;
		let e = r.get(t).parentId;
		e !== null && a.has(e) || s.push({
			type: "remove",
			id: t
		});
	}
	for (let e of p) {
		let t = r.get(e);
		if (!t) continue;
		let n = i.get(e), a = "children" in n.node;
		a !== "children" in t.node && s.push({
			type: "children",
			id: e,
			present: a
		});
		let o = null;
		for (let e of Zt) nn($t(t.node)[e], $t(n.node)[e]) || (o ||= {}, o[e] = $t(n.node)[e]);
		o && s.push({
			type: "update",
			id: e,
			patch: rn(o)
		});
	}
	return s;
}
var on = (e) => {
	let t = e.parentElement?.parentElement?.lastElementChild;
	t?.tagName === "svg" && t.remove();
}, H = (e) => {
	let t = e.parent;
	for (; t;) {
		if (t.expanded === !1) return !1;
		t = t.parent;
	}
	return !0;
}, sn = (e, t) => {
	e.parent = t;
	for (let t of e.children ?? []) sn(t, e);
}, cn = function(e, t) {
	return e.direction === 2 ? e.container.querySelector(t.direction === 0 ? ".lhs" : ".rhs") : e.direction === 3 ? e.container.querySelector(".me-main.down") : e.container.querySelector(e.direction === 0 ? ".me-main.lhs" : ".me-main.rhs");
}, ln = function(e, t, n) {
	let r = t.parentElement;
	if (!r) return null;
	if (!r.children[1]) {
		let t = e.createChildren([]);
		return r.appendChild(be(n.expanded)), r.insertAdjacentElement("afterend", t), t;
	}
	let i = r.nextElementSibling;
	return i?.classList.contains("me-children") ? i : null;
}, un = (e, t, n, r) => {
	let i = n.children ?? [];
	for (let n = i.indexOf(t) + 1; n < i.length; n++) {
		let t = r.get(i[n].id)?.parentElement?.parentElement;
		if (t?.parentElement === e) return t;
	}
	return null;
}, dn = (e, t, n) => {
	(t.parentElement !== e || t.nextElementSibling !== n) && e.insertBefore(t, n);
}, fn = function(e, t, n, r, i) {
	let a = t.parentNode, o = a.children[1];
	o && (o.expanded = r, o.className = "me-epd" + (r ? " minus" : "")), on(t);
	let s = a.parentNode;
	if (r) {
		let t = e.createChildren((n.children ?? []).map((t) => e.createWrapper(t).grp));
		s.appendChild(t);
		for (let e of t.querySelectorAll(".me-tpc")) i.set(e.nodeObj.id, e);
	} else {
		let e = s.children[1];
		if (e && e.classList.contains("me-children")) {
			for (let t of e.querySelectorAll(".me-tpc")) i.delete(t.nodeObj.id);
			e.remove();
		}
	}
}, pn = (e, t) => {
	let n = (e.parentElement?.parentNode)?.children[1];
	if (n?.classList.contains("me-children")) {
		for (let e of n.querySelectorAll(".me-tpc")) t.delete(e.nodeObj.id);
		(n.previousElementSibling?.children[1])?.remove(), n.remove();
	}
}, mn = function(e, t, n = !1) {
	for (let e of t) if (e.type === "resync") return !1;
	let r = e.nodeData;
	if (!r) return !1;
	let i = /* @__PURE__ */ new Map(), a = /* @__PURE__ */ new Map(), o = (e, t) => {
		e.parent = t, i.set(e.id, e);
		for (let t of e.children ?? []) o(t, e);
	}, s = (e) => {
		i.delete(e.id);
		for (let t of e.children ?? []) s(t);
	}, c = (e) => {
		for (let t of e.querySelectorAll(".me-tpc")) a.set(t.nodeObj.id, t);
	};
	o(r, void 0), c(e.map);
	for (let n of t) if (n.type === "insert") {
		let t = i.get(n.parentId);
		if (!t) continue;
		let s = g(n.node);
		t.children ||= [], t.children.splice(Math.min(Math.max(n.index, 0), t.children.length), 0, s), o(s, t);
		let l = a.get(n.parentId), u = null;
		if (t.id === r.id ? u = cn(e, s) : l && t.expanded !== !1 && H(t) && (u = ln(e, l, t)), !u) continue;
		let { grp: d } = e.createWrapper(s);
		dn(u, d, un(u, s, t, a)), c(d);
	} else if (n.type === "move") {
		let t = i.get(n.id), o = i.get(n.parentId);
		if (!t || !o) continue;
		let s = t.parent, c = s ? a.get(s.id) : void 0, l = s ? H(s) : !1;
		if (s?.children) {
			let e = s.children.indexOf(t);
			e > -1 && s.children.splice(e, 1);
		}
		o.children ||= [];
		let u = n.before === null ? void 0 : o.children.find((e) => e.id === n.before), d = u ? o.children.indexOf(u) : -1;
		d < 0 ? o.children.push(t) : o.children.splice(d, 0, t), t.parent = o;
		let f = !!s && !!c && l && (s.children?.length ?? 0) === 0, p = a.get(n.id), m = p?.parentElement?.parentElement, h = a.get(n.parentId);
		if (!p || !m) {
			f && pn(c, a);
			continue;
		}
		if (o.id !== r.id && (!h || o.expanded === !1 || !H(o))) {
			f && pn(c, a);
			continue;
		}
		let g = o.id === r.id ? cn(e, t) : ln(e, h, o);
		g && dn(g, m, un(g, t, o, a)), f && pn(c, a);
	} else if (n.type === "remove") {
		let e = i.get(n.id);
		if (!e) continue;
		let t = e.parent, r = a.get(n.id), o = t?.children ? t.children.length - 1 : 0;
		if (r && H(e)) {
			on(r), ke(r, o);
			for (let e of r.querySelectorAll(".me-tpc")) a.delete(e.nodeObj.id);
		}
		if (a.delete(n.id), t?.children) {
			let n = t.children.indexOf(e);
			n > -1 && t.children.splice(n, 1);
		}
		s(e);
	} else if (n.type === "children") {
		let e = i.get(n.id);
		if (!e) continue;
		n.present ? e.children ||= [] : e.children && e.children.length === 0 && delete e.children;
	} else if (n.type === "update") {
		let t = i.get(n.id);
		if (!t) continue;
		let r = n.patch, o = !1;
		for (let e in r) e !== "children" && e !== "parent" && e !== "expanded" && (t[e] = r[e] === void 0 ? void 0 : g(r[e]), Qt.has(e) && (o = !0));
		let s = a.get(n.id);
		if (s && o && ("style" in r && s.removeAttribute("style"), ce.call(e, s, t)), !("expanded" in r)) continue;
		let c = t.expanded === !1 != (r.expanded === !1);
		if (t.expanded = r.expanded, !c || !s || !t.children?.length || !H(t)) continue;
		fn(e, s, t, t.expanded !== !1, a);
	}
	return sn(r, void 0), (t.length || n) && e.linkDiv(), !0;
};
//#endregion
//#region src/plugin/diffRefresh.ts
function hn(e) {
	e.diffRefresh = function(e) {
		if (!e?.nodeData || !this.nodeData || this.isFocusMode) return this.refresh(e), !1;
		let t = JSON.parse(JSON.stringify(e)), n = an(this.nodeData, t.nodeData, { sideLayout: this.direction === 2 });
		if (n.some((e) => e.type === "resync")) return this.refresh(e), !1;
		this.clearSelection(), this.isFocusMode = !1, this.nodeDataBackup = this.nodeData, this.bus.fire("refresh");
		let r = !nn(this.arrows, t.arrows) || !nn(this.summaries, t.summaries) || !nn(this.groups, t.groups);
		return r && (this.arrows = t.arrows || [], this.summaries = t.summaries || [], this.groups = t.groups || []), t.meta && (this.meta = t.meta), mn(this, n, r), !0;
	};
}
//#endregion
//#region src/utils/historyStack.ts
var gn = class {
	entries = [];
	index = 0;
	restorers = /* @__PURE__ */ new Map();
	listeners = [];
	register(e, t) {
		return this.restorers.set(e, t), () => {
			this.restorers.get(e) === t && this.restorers.delete(e);
		};
	}
	subscribe(e) {
		return this.listeners.push(e), () => {
			let t = this.listeners.indexOf(e);
			t !== -1 && this.listeners.splice(t, 1);
		};
	}
	push(e, t, n, r) {
		this.entries.length = this.index, this.entries.push({
			doc: e,
			before: t,
			after: n,
			meta: r,
			time: Date.now()
		}), this.index = this.entries.length, this.emit();
	}
	get canUndo() {
		return this.index > 0;
	}
	get canRedo() {
		return this.index < this.entries.length;
	}
	get size() {
		return this.entries.length;
	}
	get currentIndex() {
		return this.index;
	}
	getEntries() {
		return this.entries;
	}
	undo() {
		if (!this.canUndo) return null;
		this.index--;
		let e = this.entries[this.index];
		return this.restorers.get(e.doc)?.(e, "undo"), this.emit(), e;
	}
	redo() {
		if (!this.canRedo) return null;
		let e = this.entries[this.index];
		return this.index++, this.restorers.get(e.doc)?.(e, "redo"), this.emit(), e;
	}
	clear() {
		this.entries.length = 0, this.index = 0, this.emit();
	}
	emit() {
		this.listeners.forEach((e) => e());
	}
}, _n = function(e) {
	switch (e.name) {
		case "createSummary":
		case "finishEditSummary":
		case "removeSummary": return {
			type: "summary",
			value: e.target.id
		};
		case "createArrow":
		case "finishEditArrowLabel":
		case "removeArrow":
		case "reshapeArrow": return {
			type: "arrow",
			value: e.target.id
		};
		case "createGroup":
		case "finishEditGroup":
		case "removeGroup":
		case "reshapeGroup": return {
			type: "group",
			value: e.target.id
		};
		case "removeNodes":
		case "copyNodes":
		case "moveNodesBefore":
		case "moveNodesAfter":
		case "moveNodesIn": return {
			type: "nodes",
			value: e.target.map((e) => e.id)
		};
		case "expandNode":
		case "collapseNode": return {
			type: "nodes",
			value: [e.target.id]
		};
		default: return {
			type: "nodes",
			value: [e.target.id]
		};
	}
};
function vn(e) {
	let t = new gn(), n = [], r = e.getData(), i = !1, a = function() {
		i || (r = e.getData());
	}, o = (t) => {
		let n = [];
		t.forEach((t) => {
			try {
				n.push(e.findEle(t));
			} catch {}
		}), n.length && (e.selectNodes(n), e.scrollIntoView(n[n.length - 1]));
	}, s = (e, t) => {
		if (e.id === t) return e;
		for (let n of e.children ?? []) {
			let e = s(n, t);
			if (e) return e;
		}
		return null;
	};
	t.register("map", (t, n) => {
		let a = t.meta, c = n === "undo" ? t.before : t.after, l = e.isFocusMode ? e.nodeData?.id : null;
		if (i = !0, e.diffRefresh ? e.diffRefresh(c) : e.refresh(c), i = !1, l) {
			let t = e.nodeData, n = s(t, l);
			n ? (e.nodeDataBackup = t, e.nodeData = n, e.isFocusMode = !0, e.refresh()) : (e.nodeDataBackup = t, e.isFocusMode = !1, e.tempDirection = null);
		}
		if (r = c, !a) return;
		let { currentTarget: u, operation: d, currentSelected: f } = a, p = d === "removeNodes" || d === "removeSummary" || d === "removeArrow" || d === "removeGroup", m = d === "expandNode" || d === "collapseNode", h = u.type !== "nodes", g = !m && (h || n === "undo" === p);
		if (u.type === "nodes") {
			o(g ? u.value : f);
			return;
		}
		let _ = u.type === "summary" ? "s-" : u.type === "group" ? "g-" : "a-";
		if (g) {
			let t = e.nodes.querySelector(`#${CSS.escape(_ + u.value)}`);
			if (t) {
				u.type === "summary" ? e.selectSummary(t) : u.type === "group" ? e.selectGroup(t) : e.selectArrow(t);
				return;
			}
		}
		o(f);
	}), e.historyStack = t, e.undo = function() {
		t.undo();
	}, e.redo = function() {
		t.redo();
	}, e.clearHistory = function() {
		t.clear(), e.clearSelection(), r = e.getData();
	};
	let c = function(i) {
		if (i.name === "beginEdit" || i.silent) return;
		let a = e.getData();
		t.push("map", r, a, {
			operation: i.name,
			currentSelected: n,
			currentTarget: _n(i)
		}), r = a;
	}, l = function(t) {
		if (!e.editable || !t.metaKey && !t.ctrlKey) return;
		let n = t.key.toLowerCase();
		n === "z" ? t.shiftKey ? e.redo() : e.undo() : n === "y" && e.redo();
	}, u = function() {
		n = e.currentNodes.map((e) => e.nodeObj.id);
	};
	return e.bus.addListener("operation", c), e.bus.addListener("refresh", a), e.bus.addListener("selectNodes", u), e.bus.addListener("unselectNodes", u), e.container.addEventListener("keydown", l), () => {
		t.clear(), e.bus.removeListener("operation", c), e.bus.removeListener("refresh", a), e.bus.removeListener("selectNodes", u), e.bus.removeListener("unselectNodes", u), e.container.removeEventListener("keydown", l);
	};
}
//#endregion
//#region src/plugin/toolBar.ts
var yn = {
	side: "<?xml version=\"1.0\" standalone=\"no\"?><!DOCTYPE svg PUBLIC \"-//W3C//DTD SVG 1.1//EN\" \"http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd\"><svg t=\"1750169394918\" class=\"icon\" viewBox=\"0 0 1024 1024\" version=\"1.1\" xmlns=\"http://www.w3.org/2000/svg\" p-id=\"2021\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" width=\"200\" height=\"200\"><path d=\"M851.91168 328.45312c-59.97056 0-108.6208 48.47104-108.91264 108.36992l-137.92768 38.4a109.14304 109.14304 0 0 0-63.46752-46.58688l1.39264-137.11872c47.29344-11.86816 82.31936-54.66624 82.31936-105.64096 0-60.15488-48.76288-108.91776-108.91776-108.91776s-108.91776 48.76288-108.91776 108.91776c0 49.18784 32.60928 90.75712 77.38368 104.27392l-1.41312 138.87488a109.19936 109.19936 0 0 0-63.50336 48.55808l-138.93632-39.48544 0.01024-0.72704c0-60.15488-48.76288-108.91776-108.91776-108.91776s-108.91776 48.75776-108.91776 108.91776c0 60.15488 48.76288 108.91264 108.91776 108.91264 39.3984 0 73.91232-20.92032 93.03552-52.2496l139.19232 39.552-0.00512 0.2304c0 25.8304 9.00096 49.5616 24.02816 68.23424l-90.14272 132.63872a108.7488 108.7488 0 0 0-34.2528-5.504c-60.15488 0-108.91776 48.768-108.91776 108.91776 0 60.16 48.76288 108.91776 108.91776 108.91776 60.16 0 108.92288-48.75776 108.92288-108.91776 0-27.14624-9.9328-51.968-26.36288-71.04l89.04704-131.03104a108.544 108.544 0 0 0 37.6832 6.70208 108.672 108.672 0 0 0 36.48512-6.272l93.13792 132.57216a108.48256 108.48256 0 0 0-24.69888 69.0688c0 60.16 48.768 108.92288 108.91776 108.92288 60.16 0 108.91776-48.76288 108.91776-108.92288 0-60.14976-48.75776-108.91776-108.91776-108.91776a108.80512 108.80512 0 0 0-36.69504 6.3488l-93.07136-132.48a108.48768 108.48768 0 0 0 24.79616-72.22784l136.09984-37.888c18.99008 31.93856 53.84192 53.3504 93.69088 53.3504 60.16 0 108.92288-48.75776 108.92288-108.91264-0.00512-60.15488-48.77312-108.92288-108.92288-108.92288z\" p-id=\"2022\"></path></svg>",
	left: "<?xml version=\"1.0\" standalone=\"no\"?><!DOCTYPE svg PUBLIC \"-//W3C//DTD SVG 1.1//EN\" \"http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd\"><svg t=\"1750169375313\" class=\"icon\" viewBox=\"0 0 1024 1024\" version=\"1.1\" xmlns=\"http://www.w3.org/2000/svg\" p-id=\"1775\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" width=\"200\" height=\"200\"><path d=\"M639 463.30000001L639 285.1c0-36.90000001-26.4-68.5-61.3-68.5l-150.2 0c-1.5 0-3 0.1-4.5 0.3-10.2-38.7-45.5-67.3-87.5-67.3-50 0-90.5 40.5-90.5 90.5s40.5 90.5 90.5 90.5c42 0 77.3-28.6 87.5-67.39999999 1.4 0.3 2.9 0.4 4.5 0.39999999L577.7 263.6c6.8 0 14.3 8.9 14.3 21.49999999l0 427.00000001c0 12.7-7.40000001 21.5-14.30000001 21.5l-150.19999999 0c-1.5 0-3 0.2-4.5 0.4-10.2-38.8-45.5-67.3-87.5-67.3-50 0-90.5 40.5-90.5 90.4 0 49.9 40.5 90.6 90.5 90.59999999 42 0 77.3-28.6 87.5-67.39999999 1.4 0.2 2.9 0.4 4.49999999 0.4L577.7 780.7c34.80000001 0 61.3-31.6 61.3-68.50000001L639 510.3l79.1 0c10.4 38.5 45.49999999 67 87.4 67 50 0 90.5-40.5 90.5-90.5s-40.5-90.5-90.5-90.5c-41.79999999 0-77.00000001 28.4-87.4 67L639 463.30000001z\" fill=\"currentColor\" p-id=\"1776\"></path></svg>",
	right: "<?xml version=\"1.0\" standalone=\"no\"?><!DOCTYPE svg PUBLIC \"-//W3C//DTD SVG 1.1//EN\" \"http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd\"><svg t=\"1750169667709\" class=\"icon\" viewBox=\"0 0 1024 1024\" version=\"1.1\" xmlns=\"http://www.w3.org/2000/svg\" p-id=\"3037\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" width=\"200\" height=\"200\"><path d=\"M385 560.69999999L385 738.9c0 36.90000001 26.4 68.5 61.3 68.5l150.2 0c1.5 0 3-0.1 4.5-0.3 10.2 38.7 45.5 67.3 87.5 67.3 50 0 90.5-40.5 90.5-90.5s-40.5-90.5-90.5-90.5c-42 0-77.3 28.6-87.5 67.39999999-1.4-0.3-2.9-0.4-4.5-0.39999999L446.3 760.4c-6.8 0-14.3-8.9-14.3-21.49999999l0-427.00000001c0-12.7 7.40000001-21.5 14.30000001-21.5l150.19999999 0c1.5 0 3-0.2 4.5-0.4 10.2 38.8 45.5 67.3 87.5 67.3 50 0 90.5-40.5 90.5-90.4 0-49.9-40.5-90.6-90.5-90.59999999-42 0-77.3 28.6-87.5 67.39999999-1.4-0.2-2.9-0.4-4.49999999-0.4L446.3 243.3c-34.80000001 0-61.3 31.6-61.3 68.50000001L385 513.7l-79.1 0c-10.4-38.5-45.49999999-67-87.4-67-50 0-90.5 40.5-90.5 90.5s40.5 90.5 90.5 90.5c41.79999999 0 77.00000001-28.4 87.4-67L385 560.69999999z\" fill=\"currentColor\" p-id=\"3038\"></path></svg>",
	full: "<?xml version=\"1.0\" standalone=\"no\"?><!DOCTYPE svg PUBLIC \"-//W3C//DTD SVG 1.1//EN\" \"http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd\"><svg t=\"1750169402629\" class=\"icon\" viewBox=\"0 0 1024 1024\" version=\"1.1\" xmlns=\"http://www.w3.org/2000/svg\" p-id=\"2170\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" width=\"200\" height=\"200\"><path d=\"M639.328 416c8.032 0 16.096-3.008 22.304-9.056l202.624-197.184-0.8 143.808c-0.096 17.696 14.144 32.096 31.808 32.192 0.064 0 0.128 0 0.192 0 17.6 0 31.904-14.208 32-31.808l1.248-222.208c0-0.672-0.352-1.248-0.384-1.92 0.032-0.512 0.288-0.896 0.288-1.408 0.032-17.664-14.272-32-31.968-32.032L671.552 96l-0.032 0c-17.664 0-31.968 14.304-32 31.968C639.488 145.632 653.824 160 671.488 160l151.872 0.224-206.368 200.8c-12.672 12.32-12.928 32.608-0.64 45.248C622.656 412.736 630.976 416 639.328 416z\" p-id=\"2171\"></path><path d=\"M896.032 639.552 896.032 639.552c-17.696 0-32 14.304-32.032 31.968l-0.224 151.872-200.832-206.4c-12.32-12.64-32.576-12.96-45.248-0.64-12.672 12.352-12.928 32.608-0.64 45.248l197.184 202.624-143.808-0.8c-0.064 0-0.128 0-0.192 0-17.6 0-31.904 14.208-32 31.808-0.096 17.696 14.144 32.096 31.808 32.192l222.24 1.248c0.064 0 0.128 0 0.192 0 0.64 0 1.12-0.32 1.76-0.352 0.512 0.032 0.896 0.288 1.408 0.288l0.032 0c17.664 0 31.968-14.304 32-31.968L928 671.584C928.032 653.952 913.728 639.584 896.032 639.552z\" p-id=\"2172\"></path><path d=\"M209.76 159.744l143.808 0.8c0.064 0 0.128 0 0.192 0 17.6 0 31.904-14.208 32-31.808 0.096-17.696-14.144-32.096-31.808-32.192L131.68 95.328c-0.064 0-0.128 0-0.192 0-0.672 0-1.248 0.352-1.888 0.384-0.448 0-0.8-0.256-1.248-0.256 0 0-0.032 0-0.032 0-17.664 0-31.968 14.304-32 31.968L96 352.448c-0.032 17.664 14.272 32 31.968 32.032 0 0 0.032 0 0.032 0 17.664 0 31.968-14.304 32-31.968l0.224-151.936 200.832 206.4c6.272 6.464 14.624 9.696 22.944 9.696 8.032 0 16.096-3.008 22.304-9.056 12.672-12.32 12.96-32.608 0.64-45.248L209.76 159.744z\" p-id=\"2173\"></path><path d=\"M362.368 617.056l-202.624 197.184 0.8-143.808c0.096-17.696-14.144-32.096-31.808-32.192-0.064 0-0.128 0-0.192 0-17.6 0-31.904 14.208-32 31.808l-1.248 222.24c0 0.704 0.352 1.312 0.384 2.016 0 0.448-0.256 0.832-0.256 1.312-0.032 17.664 14.272 32 31.968 32.032L352.448 928c0 0 0.032 0 0.032 0 17.664 0 31.968-14.304 32-31.968s-14.272-32-31.968-32.032l-151.936-0.224 206.4-200.832c12.672-12.352 12.96-32.608 0.64-45.248S375.008 604.704 362.368 617.056z\" p-id=\"2174\"></path></svg>",
	living: "<?xml version=\"1.0\" standalone=\"no\"?><!DOCTYPE svg PUBLIC \"-//W3C//DTD SVG 1.1//EN\" \"http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd\"><svg t=\"1750169573443\" class=\"icon\" viewBox=\"0 0 1024 1024\" version=\"1.1\" xmlns=\"http://www.w3.org/2000/svg\" p-id=\"2883\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" width=\"200\" height=\"200\"><path d=\"M514.133333 488.533333m-106.666666 0a106.666667 106.666667 0 1 0 213.333333 0 106.666667 106.666667 0 1 0-213.333333 0Z\" fill=\"currentColor\" p-id=\"2884\"></path><path d=\"M512 64C264.533333 64 64 264.533333 64 512c0 236.8 183.466667 428.8 416 445.866667v-134.4c-53.333333-59.733333-200.533333-230.4-200.533333-334.933334 0-130.133333 104.533333-234.666667 234.666666-234.666666s234.666667 104.533333 234.666667 234.666666c0 61.866667-49.066667 153.6-145.066667 270.933334l-59.733333 68.266666V960C776.533333 942.933333 960 748.8 960 512c0-247.466667-200.533333-448-448-448z\" fill=\"currentColor\" p-id=\"2885\"></path></svg>",
	zoomin: "<?xml version=\"1.0\" standalone=\"no\"?><!DOCTYPE svg PUBLIC \"-//W3C//DTD SVG 1.1//EN\" \"http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd\"><svg t=\"1750169419447\" class=\"icon\" viewBox=\"0 0 1024 1024\" version=\"1.1\" xmlns=\"http://www.w3.org/2000/svg\" p-id=\"2480\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" width=\"200\" height=\"200\"><path d=\"M863.328 482.56l-317.344-1.12L545.984 162.816c0-17.664-14.336-32-32-32s-32 14.336-32 32l0 318.4L159.616 480.064c-0.032 0-0.064 0-0.096 0-17.632 0-31.936 14.24-32 31.904C127.424 529.632 141.728 544 159.392 544.064l322.592 1.152 0 319.168c0 17.696 14.336 32 32 32s32-14.304 32-32l0-318.944 317.088 1.12c0.064 0 0.096 0 0.128 0 17.632 0 31.936-14.24 32-31.904C895.264 496.992 880.96 482.624 863.328 482.56z\" p-id=\"2481\"></path></svg>",
	zoomout: "<?xml version=\"1.0\" standalone=\"no\"?><!DOCTYPE svg PUBLIC \"-//W3C//DTD SVG 1.1//EN\" \"http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd\"><svg t=\"1750169426515\" class=\"icon\" viewBox=\"0 0 1024 1024\" version=\"1.1\" xmlns=\"http://www.w3.org/2000/svg\" p-id=\"2730\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" width=\"200\" height=\"200\"><path d=\"M863.744 544 163.424 544c-17.664 0-32-14.336-32-32s14.336-32 32-32l700.32 0c17.696 0 32 14.336 32 32S881.44 544 863.744 544z\" p-id=\"2731\"></path></svg>"
}, U = (e, t) => {
	let n = document.createElement("span");
	return n.id = e, n.innerHTML = yn[t], n;
};
function bn(e) {
	let t = document.createElement("div"), n = U("fullscreen", "full"), r = U("toCenter", "living"), i = U("zoomout", "zoomout"), a = U("zoomin", "zoomin");
	t.appendChild(n), t.appendChild(r), t.appendChild(i), t.appendChild(a), t.className = "mind-elixir-toolbar rb";
	let o = null, s = () => {
		let t = e.container.getBoundingClientRect(), n = x(e.map.style.transform), r = t.width / 2, i = t.height / 2;
		o = {
			containerRect: t,
			currentTransform: n,
			mapCenterX: (r - n.x) / e.scaleVal,
			mapCenterY: (i - n.y) / e.scaleVal
		};
	}, c = () => {
		if (o) {
			let t = e.container.getBoundingClientRect(), n = t.width / 2, r = t.height / 2, i = n - o.mapCenterX * e.scaleVal, a = r - o.mapCenterY * e.scaleVal, s = i - o.currentTransform.x, c = a - o.currentTransform.y;
			e.move(s, c);
		}
	}, l = e.el;
	l.addEventListener("fullscreenchange", c);
	let u = !1;
	return n.onclick = () => {
		s(), document.fullscreenElement === e.el ? document.exitFullscreen() : e.el.requestFullscreen();
	}, r.onclick = () => {
		e.toCenter();
	}, i.onclick = () => {
		e.scale(e.scaleVal - e.scaleSensitivity);
	}, a.onclick = () => {
		e.scale(e.scaleVal + e.scaleSensitivity);
	}, {
		element: t,
		dispose: () => {
			u || (u = !0, l.removeEventListener("fullscreenchange", c), o = null);
		}
	};
}
function xn(e) {
	let t = document.createElement("div"), n = U("tbltl", "left"), r = U("tbltr", "right"), i = U("tblts", "side");
	return t.appendChild(n), t.appendChild(r), t.appendChild(i), t.className = "mind-elixir-toolbar lt", n.onclick = () => {
		e.initLeft();
	}, r.onclick = () => {
		e.initRight();
	}, i.onclick = () => {
		e.initSide();
	}, t;
}
function Sn(e) {
	let t = bn(e);
	return e.container.append(t.element), e.container.append(xn(e)), t.dispose;
}
//#endregion
//#region src/viselect/src/EventEmitter.ts
var Cn = class {
	_listeners = /* @__PURE__ */ new Map();
	addEventListener(e, t) {
		let n = this._listeners.get(e) ?? /* @__PURE__ */ new Set();
		return this._listeners.set(e, n), n.add(t), this;
	}
	removeEventListener(e, t) {
		return this._listeners.get(e)?.delete(t), this;
	}
	dispatchEvent(e, ...t) {
		let n = !0;
		for (let r of this._listeners.get(e) ?? []) n = r(...t) !== !1 && n;
		return n;
	}
	unbindAllListeners() {
		this._listeners.clear();
	}
	on = this.addEventListener;
	off = this.removeEventListener;
	emit = this.dispatchEvent;
}, wn = (e, t = "px") => typeof e == "number" ? e + t : e, W = ({ style: e }, t, n) => {
	if (typeof t == "object") for (let [n, r] of Object.entries(t)) r !== void 0 && (e[n] = wn(r));
	else n !== void 0 && (e[t] = wn(n));
}, Tn = (e = 0, t = 0, n = 0, r = 0) => {
	let i = {
		x: e,
		y: t,
		width: n,
		height: r,
		top: t,
		left: e,
		right: e + n,
		bottom: t + r
	}, a = () => JSON.stringify(i);
	return {
		...i,
		toJSON: a
	};
}, En = (e) => {
	let t, n = -1, r = !1;
	return {
		next: (...i) => {
			t = i, r || (r = !0, n = requestAnimationFrame(() => {
				e(...t), r = !1;
			}));
		},
		cancel: () => {
			cancelAnimationFrame(n), r = !1;
		}
	};
}, Dn = (e, t, n = "touch") => {
	switch (n) {
		case "center": {
			let n = t.left + t.width / 2, r = t.top + t.height / 2;
			return n >= e.left && n <= e.right && r >= e.top && r <= e.bottom;
		}
		case "cover": return t.left >= e.left && t.top >= e.top && t.right <= e.right && t.bottom <= e.bottom;
		case "touch": return e.right >= t.left && e.left <= t.right && e.bottom >= t.top && e.top <= t.bottom;
	}
}, On = () => matchMedia("(hover: none), (pointer: coarse)").matches, kn = () => "safari" in window, An = (e) => Array.isArray(e) ? e : [e], jn = (e) => (t, n, r, i = {}) => {
	(t instanceof HTMLCollection || t instanceof NodeList) && (t = Array.from(t)), n = An(n), t = An(t);
	for (let a of t) if (a) for (let t of n) a[e](t, r, {
		capture: !1,
		...i
	});
}, Mn = jn("addEventListener"), G = jn("removeEventListener"), Nn = (e) => {
	let { clientX: t, clientY: n, target: r } = e.touches?.[0] ?? e;
	return {
		x: t,
		y: n,
		target: r
	};
}, K = (e, t = document) => An(e).map((e) => typeof e == "string" ? Array.from(t.querySelectorAll(e)) : e instanceof Element ? e : null).flat().filter(Boolean), Pn = (e, t) => t.some((t) => typeof t == "number" ? e.button === t : typeof t == "object" && t.button === e.button && t.modifiers.every((t) => {
	switch (t) {
		case "alt": return e.altKey;
		case "ctrl": return e.ctrlKey || e.metaKey;
		case "shift": return e.shiftKey;
	}
})), { abs: q, max: Fn, min: In, ceil: Ln } = Math, Rn = (e = []) => ({
	stored: e,
	selected: [],
	touched: [],
	changed: {
		added: [],
		removed: []
	}
}), zn = class extends Cn {
	static version = "mind-elixir-fork";
	_options;
	_selection = Rn();
	_area;
	_clippingElement;
	_targetElement;
	_targetBoundary;
	_targetBoundaryScrolled = !0;
	_targetRect;
	_selectables = [];
	_latestElement;
	_pointerTarget;
	_pointerId = null;
	_areaLocation = {
		y1: 0,
		x2: 0,
		y2: 0,
		x1: 0
	};
	_areaRect = Tn();
	_singleClick = !0;
	_frame;
	_scrollAvailable = !0;
	_scrollingActive = !1;
	_scrollSpeed = {
		x: 0,
		y: 0
	};
	_scrollDelta = {
		x: 0,
		y: 0
	};
	constructor(e) {
		super(), this._options = {
			selectionAreaClass: "selection-area",
			selectionContainerClass: void 0,
			selectables: [],
			document: window.document,
			startAreas: ["html"],
			boundaries: ["html"],
			container: "body",
			manual: !0,
			mindElixirInstance: void 0,
			...e,
			behaviour: {
				overlap: "invert",
				intersect: "touch",
				triggers: [0],
				...e.behaviour,
				startThreshold: e.behaviour?.startThreshold ? typeof e.behaviour.startThreshold == "number" ? e.behaviour.startThreshold : {
					x: 10,
					y: 10,
					...e.behaviour.startThreshold
				} : {
					x: 10,
					y: 10
				},
				scrolling: {
					speedDivider: 10,
					...e.behaviour?.scrolling,
					startScrollMargins: {
						x: 0,
						y: 0,
						...e.behaviour?.scrolling?.startScrollMargins
					}
				}
			},
			features: {
				range: !0,
				touch: !0,
				deselectOnBlur: !1,
				...e.features,
				singleTap: {
					allow: !0,
					intersect: "native",
					...e.features?.singleTap
				}
			}
		};
		for (let e of Object.getOwnPropertyNames(Object.getPrototypeOf(this))) typeof this[e] == "function" && (this[e] = this[e].bind(this));
		let { document: t, selectionAreaClass: n, selectionContainerClass: r } = this._options;
		this._area = t.createElement("div"), this._clippingElement = t.createElement("div"), this._clippingElement.appendChild(this._area), this._area.classList.add(n), r && this._clippingElement.classList.add(r), W(this._area, {
			willChange: "top, left, bottom, right, width, height",
			top: 0,
			left: 0,
			position: "fixed"
		}), W(this._clippingElement, {
			overflow: "hidden",
			position: "fixed",
			transform: "translate3d(0, 0, 0)",
			pointerEvents: "none",
			zIndex: "1"
		}), this._frame = En((e) => {
			this._recalculateSelectionAreaRect(), this._updateElementSelection(), this._emitEvent("move", e), this._redrawSelectionArea();
		});
	}
	_onTapStart(e) {
		let { x: t, y: n, target: r } = Nn(e), { document: i, startAreas: a, boundaries: o, behaviour: s, features: c } = this._options, l = r.getBoundingClientRect();
		if (!Pn(e, s.triggers)) return !1;
		let u = K(a, i), d = K(o, i);
		this._targetElement = d.find((e) => Dn(e.getBoundingClientRect(), l));
		let f = e.composedPath(), p = u.find((e) => f.includes(e));
		if (this._targetBoundary = d.find((e) => f.includes(e)), !this._targetElement || !p || !this._targetBoundary) return !1;
		this._areaLocation = {
			x1: t,
			y1: n,
			x2: 0,
			y2: 0
		};
		let m = i.scrollingElement ?? i.body;
		return this._scrollDelta = {
			x: m.scrollLeft,
			y: m.scrollTop
		}, this._singleClick = !0, this._pointerTarget = r, this._pointerId = e.pointerId, r.setPointerCapture(e.pointerId), this.clearSelection(!1, !0), Mn(i, "scroll", this._onScroll), c.deselectOnBlur && (this._targetBoundaryScrolled = !1, Mn(this._targetBoundary, "scroll", this._onStartAreaScroll)), !0;
	}
	_onSingleTap(e) {
		let { singleTap: { intersect: t }, range: n } = this._options.features, r = Nn(e), i;
		if (t === "native") i = r.target;
		else if (t === "touch") {
			this.resolveSelectables();
			let { x: e, y: t } = r;
			i = this._selectables.find((n) => {
				let { right: r, left: i, top: a, bottom: o } = n.getBoundingClientRect();
				return e < r && e > i && t < o && t > a;
			});
		}
		if (!i) return;
		for (this.resolveSelectables(); !this._selectables.includes(i);) if (i.parentElement) i = i.parentElement;
		else {
			this._targetBoundaryScrolled || this.clearSelection();
			return;
		}
		let { stored: a } = this._selection;
		if (this._emitEvent("start", e), e.shiftKey && n && this._latestElement) {
			let e = this._latestElement, [t, n] = e.compareDocumentPosition(i) & 4 ? [i, e] : [e, i], r = [
				...this._selectables.filter((e) => e.compareDocumentPosition(t) & 4 && e.compareDocumentPosition(n) & 2),
				t,
				n
			];
			this.select(r), this._latestElement = e;
		} else a.includes(i) && (a.length === 1 || e.ctrlKey || a.every((e) => this._selection.stored.includes(e))) ? this.deselect(i) : (this.select(i), this._latestElement = i);
	}
	_delayedTapMove(e) {
		let { container: t, document: n, behaviour: { startThreshold: r } } = this._options, { x1: i, y1: a } = this._areaLocation, { x: o, y: s } = Nn(e);
		if (typeof r == "number" && q(o + s - (i + a)) >= r || typeof r == "object" && q(o - i) >= r.x || q(s - a) >= r.y) {
			if (this._emitEvent("beforedrag", e) === !1) return;
			W(this._area, "display", "block"), K(t, n)[0].appendChild(this._clippingElement), this.resolveSelectables(), this._singleClick = !1, this._targetRect = this._targetElement.getBoundingClientRect(), this._scrollAvailable = this._targetElement.scrollHeight !== this._targetElement.clientHeight || this._targetElement.scrollWidth !== this._targetElement.clientWidth, this._scrollAvailable && (this._selectables = this._selectables.filter((e) => this._targetElement.contains(e))), this._setupSelectionArea(), this._emitEvent("start", e), this._onTapMove(e);
		}
		this._handleMoveEvent(e);
	}
	_setupSelectionArea() {
		let { _clippingElement: e, _targetElement: t, _area: n } = this, r = this._targetRect = t.getBoundingClientRect();
		this._scrollAvailable ? (W(e, {
			top: r.top,
			left: r.left,
			width: r.width,
			height: r.height
		}), W(n, {
			marginTop: -r.top,
			marginLeft: -r.left
		})) : (W(e, {
			top: 0,
			left: 0,
			width: "100%",
			height: "100%"
		}), W(n, {
			marginTop: 0,
			marginLeft: 0
		}));
	}
	_onTapMove(e) {
		let { _scrollSpeed: t, _areaLocation: n, _options: r, _frame: i } = this, { speedDivider: a } = r.behaviour.scrolling, { x: o, y: s } = Nn(e);
		if (n.x2 = o, n.y2 = s, this._scrollAvailable && !this._scrollingActive && (t.y || t.x)) {
			this._scrollingActive = !0;
			let r = () => {
				if (!t.x && !t.y) {
					this._scrollingActive = !1;
					return;
				}
				let o = this._options.mindElixirInstance;
				if (o && o.move) {
					let e = t.x ? Ln(t.x / a) : 0, r = t.y ? Ln(t.y / a) : 0;
					if (e || r) {
						let t = x(o.map.style.transform);
						o.move(-e, -r);
						let i = x(o.map.style.transform);
						n.x1 += i.x - t.x, n.y1 += i.y - t.y;
					}
				}
				i.next(e), requestAnimationFrame(r);
			};
			requestAnimationFrame(r);
		} else i.next(e);
		this._handleMoveEvent(e);
	}
	_handleMoveEvent(e) {
		let { features: t } = this._options;
		(t.touch && On() || this._scrollAvailable && kn()) && e.preventDefault();
	}
	_onScroll() {
		let { _scrollDelta: e, _options: { document: t } } = this, { scrollTop: n, scrollLeft: r } = t.scrollingElement ?? t.body;
		this._areaLocation.x1 += e.x - r, this._areaLocation.y1 += e.y - n, e.x = r, e.y = n, this._setupSelectionArea(), this._frame.next(null);
	}
	_onStartAreaScroll() {
		this._targetBoundaryScrolled = !0, G(this._targetElement, "scroll", this._onStartAreaScroll);
	}
	_recalculateSelectionAreaRect() {
		let { _scrollSpeed: e, _areaLocation: t, _targetElement: n, _options: r } = this, i = this._targetRect, { x1: a, y1: o } = t, { x2: s, y2: c } = t, { behaviour: { scrolling: { startScrollMargins: l } } } = r;
		s < i.left + l.x ? (e.x = -q(i.left - s + l.x), s = s < i.left ? i.left : s) : s > i.right - l.x ? (e.x = q(i.left + i.width - s - l.x), s = s > i.right ? i.right : s) : e.x = 0, c < i.top + l.y ? (e.y = -q(i.top - c + l.y), c = c < i.top ? i.top : c) : c > i.bottom - l.y ? (e.y = q(i.top + i.height - c - l.y), c = c > i.bottom ? i.bottom : c) : e.y = 0;
		let u = In(a, s), d = In(o, c), f = Fn(a, s), p = Fn(o, c);
		this._areaRect = Tn(u, d, f - u, p - d);
	}
	_redrawSelectionArea() {
		let { x: e, y: t, width: n, height: r } = this._areaRect, { style: i } = this._area;
		i.left = `${e}px`, i.top = `${t}px`, i.width = `${n}px`, i.height = `${r}px`;
	}
	_onTapStop(e, t) {
		let { document: n, features: r } = this._options, { _singleClick: i } = this;
		this._pointerTarget && this._pointerId !== null && this._pointerTarget.hasPointerCapture(this._pointerId) && this._pointerTarget.releasePointerCapture(this._pointerId), this._pointerTarget = void 0, this._pointerId = null, G(this._targetElement, "scroll", this._onStartAreaScroll), G(n, ["pointermove"], this._delayedTapMove), G(n, ["pointermove"], this._onTapMove), G(n, ["pointerup", "pointercancel"], this._onTapStop), G(n, "scroll", this._onScroll), this._keepSelection(), e && i && r.singleTap.allow ? this._onSingleTap(e) : !i && !t && (this._updateElementSelection(), this._emitEvent("stop", e)), this._scrollSpeed.x = 0, this._scrollSpeed.y = 0, this._clippingElement.remove(), this._frame?.cancel(), W(this._area, "display", "none");
	}
	_updateElementSelection() {
		let { _selectables: e, _options: t, _selection: n, _areaRect: r } = this, { stored: i, selected: a, touched: o } = n, { intersect: s, overlap: c } = t.behaviour, l = c === "invert", u = [], d = [], f = [];
		for (let t = 0; t < e.length; t++) {
			let n = e[t];
			if (Dn(r, n.getBoundingClientRect(), s)) {
				if (a.includes(n)) i.includes(n) && !o.includes(n) && o.push(n);
				else if (l && i.includes(n)) {
					f.push(n);
					continue;
				} else d.push(n);
				u.push(n);
			}
		}
		l && d.push(...i.filter((e) => !a.includes(e)));
		let p = c === "keep";
		for (let e = 0; e < a.length; e++) {
			let t = a[e];
			!u.includes(t) && !(p && i.includes(t)) && f.push(t);
		}
		n.selected = u, n.changed = {
			added: d,
			removed: f
		}, this._latestElement = void 0;
	}
	_emitEvent(e, t) {
		return this.emit(e, {
			event: t,
			store: this._selection,
			selection: this
		});
	}
	_keepSelection() {
		let { _options: e, _selection: t } = this, { selected: n, changed: r, touched: i, stored: a } = t, o = n.filter((e) => !a.includes(e));
		switch (e.behaviour.overlap) {
			case "drop":
				t.stored = [...o, ...a.filter((e) => !i.includes(e))];
				break;
			case "invert":
				t.stored = [...o, ...a.filter((e) => !r.removed.includes(e))];
				break;
			case "keep": t.stored = [...a, ...n.filter((e) => !a.includes(e))];
		}
	}
	start(e) {
		return this._onTapStart(e);
	}
	move(e) {
		this._singleClick ? this._delayedTapMove(e) : this._onTapMove(e);
	}
	stop(e, t = !1) {
		let n = !this._singleClick;
		return this._onTapStop(e, t), n;
	}
	trigger(e) {
		return this._onTapStart(e);
	}
	resolveSelectables() {
		this._selectables = K(this._options.selectables, this._options.document);
	}
	clearSelection(e = !0, t = !1) {
		let { selected: n, stored: r, changed: i } = this._selection;
		i.added = [], i.removed.push(...n, ...e ? r : []), t || (this._emitEvent("move", null), this._emitEvent("stop", null)), this._selection = Rn(e ? [] : r);
	}
	getSelection() {
		return this._selection.stored;
	}
	getSelectionArea() {
		return this._area;
	}
	getSelectables() {
		return this._selectables;
	}
	setAreaLocation(e) {
		Object.assign(this._areaLocation, e), this._redrawSelectionArea();
	}
	getAreaLocation() {
		return this._areaLocation;
	}
	cancel(e = !1) {
		this._onTapStop(null, !e);
	}
	destroy() {
		this.cancel(), this._clippingElement.remove(), super.unbindAllListeners();
	}
	select(e, t = !1) {
		let { changed: n, selected: r, stored: i } = this._selection, a = K(e, this._options.document).filter((e) => !r.includes(e) && !i.includes(e));
		return i.push(...a), r.push(...a), n.added.push(...a), n.removed = [], this._latestElement = void 0, t || (this._emitEvent("move", null), this._emitEvent("stop", null)), a;
	}
	deselect(e, t = !1) {
		let { selected: n, stored: r, changed: i } = this._selection, a = K(e, this._options.document).filter((e) => n.includes(e) || r.includes(e));
		this._selection.stored = r.filter((e) => !a.includes(e)), this._selection.selected = n.filter((e) => !a.includes(e)), this._selection.changed.added = [], this._selection.changed.removed.push(...a.filter((e) => !i.removed.includes(e))), this._latestElement = void 0, t || (this._emitEvent("move", null), this._emitEvent("stop", null));
	}
};
//#endregion
//#region src/plugin/selection.ts
function Bn(e) {
	let t = e.mouseSelectionButton === 2 ? [2] : [0], n = new zn({
		selectables: [".map-container .me-tpc"],
		boundaries: [e.container],
		container: e.selectionContainer,
		manual: !0,
		mindElixirInstance: e,
		features: {
			touch: !1,
			singleTap: { allow: !1 }
		},
		behaviour: {
			triggers: t,
			scrolling: {
				speedDivider: 10,
				startScrollMargins: {
					x: 50,
					y: 50
				}
			}
		}
	}), r = n.getSelectionArea();
	r.style.background = "#4f90f22d", r.style.border = "1px solid #4f90f2", r.style.borderRadius = "3px", n.on("move", ({ store: { changed: { added: t, removed: n } } }) => {
		if (t.length > 0) {
			let n = t.filter((t) => !e.currentNodes?.includes(t));
			if (n.length > 0) {
				for (let e of n) e.classList.add("selected");
				e.currentNodes = [...e.currentNodes || [], ...n], e.bus.fire("selectNodes", n.map((e) => e.nodeObj));
			}
		}
		if (n.length > 0) {
			let t = n.filter((t) => e.currentNodes?.includes(t));
			if (t.length > 0) {
				for (let e of t) e.classList.remove("selected");
				e.currentNodes = (e.currentNodes || []).filter((e) => !t.includes(e)), e.bus.fire("unselectNodes", t.map((e) => e.nodeObj));
			}
		}
	}), e.selection = n;
}
//#endregion
//#region src/utils/generateBranch.ts
var Vn = function(e, t, n, r, i = 8) {
	if (e === n) return `M ${e} ${t} V ${r}`;
	let a = (t + r) / 2, o = n > e ? 1 : -1, s = Math.min(i, Math.abs(n - e) / 2, Math.abs(a - t), Math.abs(r - a));
	return `M ${e} ${t} V ${a - s} Q ${e} ${a} ${e + o * s} ${a} H ${n - o * s} Q ${n} ${a} ${n} ${a + s} V ${r}`;
};
function Hn({ pT: e, pL: t, pW: n, pH: r, cT: i, cL: a, cW: o, cH: s, direction: c, containerHeight: l, containerWidth: u }) {
	if (c === P.DOWN) {
		let s = t + n / 2, c = a + o / 2;
		return Vn(s, e + r, c, i);
	}
	let d = t + n / 2, f = e + r / 2, p;
	p = c === P.LHS ? a + o : a;
	let m = i + s / 2, h = (1 - Math.abs(m - f) / l) * .25 * (n / 2);
	return d = c === P.LHS ? d - n / 10 - h : d + n / 10 + h, `M ${d} ${f} Q ${d} ${m} ${p} ${m}`;
}
function Un({ pT: e, pL: t, pW: n, pH: r, cT: i, cL: a, cW: o, cH: s, direction: c, isFirst: l }) {
	if (c === P.DOWN) return Vn(t + n / 2, e + r, a + o / 2, i);
	let u = parseInt(this.container.style.getPropertyValue("--node-gap-x")), d = 0, f = 0;
	d = l ? e + r / 2 : e + r;
	let p = i + s, m = 0, h = 0, g = 0, _ = Math.min(Math.abs(d - p) / 300 * u, u);
	return c === P.LHS ? (g = t, m = g + u, h = g - u, f = a + u, `M ${m} ${d} C ${g - _} ${d} ${g + _} ${p} ${h} ${p} H ${f}`) : (g = t + n, m = g - u, h = g + u, f = a + o - u, `M ${m} ${d} C ${g + _} ${d} ${g - _} ${p} ${h} ${p} H ${f}`);
}
//#endregion
//#region src/utils/theme.ts
var Wn = function(e, t = !0) {
	this.theme = e, this.generateMainBranch = this.theme.generateMainBranch || Hn, this.generateSubBranch = this.theme.generateSubBranch || Un;
	let n = {
		...(this.theme.type === "dark" ? s : o).cssVar,
		...this.theme.cssVar
	};
	this.compact && (n["--node-gap-x"] = "15px", n["--node-gap-y"] = "2px", n["--main-gap-x"] = "30px", n["--main-gap-y"] = "6px");
	let r = Object.keys(n);
	for (let e = 0; e < r.length; e++) {
		let t = r[e];
		this.container.style.setProperty(t, n[t]);
	}
	t && this.refresh();
}, Gn = function(e) {
	this.compact = e, this.theme && this.changeTheme(this.theme);
}, Kn = { create: function(e) {
	return {
		dom: e,
		moved: !1,
		sessionMoved: !1,
		pointerdown: !1,
		lastX: 0,
		lastY: 0,
		handlePointerMove(e) {
			if (this.pointerdown) {
				this.moved = !0, this.sessionMoved = !0;
				let t = e.clientX - this.lastX, n = e.clientY - this.lastY;
				this.lastX = e.clientX, this.lastY = e.clientY, this.cb && this.cb(t, n);
			}
		},
		handlePointerDown(e) {
			e.button === 0 && (this.pointerdown = !0, this.sessionMoved = !1, this.lastX = e.clientX, this.lastY = e.clientY, this.dom.setPointerCapture(e.pointerId));
		},
		handleClear(e) {
			let t = this.pointerdown && this.sessionMoved;
			this.pointerdown = !1, this.sessionMoved = !1, e.pointerId !== void 0 && this.dom.releasePointerCapture(e.pointerId), t && this.onEnd && this.onEnd();
		},
		cb: null,
		onEnd: null,
		init(e, t, n) {
			this.cb = t, this.onEnd = n || null, this.handleClear = this.handleClear.bind(this), this.handlePointerMove = this.handlePointerMove.bind(this), this.handlePointerDown = this.handlePointerDown.bind(this), this.destroy = S([
				{
					dom: e,
					evt: "pointermove",
					func: this.handlePointerMove
				},
				{
					dom: e,
					evt: "pointerleave",
					func: this.handleClear
				},
				{
					dom: e,
					evt: "pointerup",
					func: this.handleClear
				},
				{
					dom: this.dom,
					evt: "pointerdown",
					func: this.handlePointerDown
				}
			]);
		},
		destroy: null,
		clear() {
			this.moved = !1, this.pointerdown = !1;
		}
	};
} }, qn = /* @__PURE__ */ t({
	createArrow: () => er,
	createArrowFrom: () => tr,
	editArrowLabel: () => dr,
	removeArrow: () => nr,
	renderArrow: () => ur,
	reshapeArrow: () => pr,
	selectArrow: () => rr,
	tidyArrow: () => fr,
	unselectArrow: () => ir
}), Jn = "#4dc4ff";
function Yn(e, t, n, r, i, a, o, s) {
	return {
		x: e / 8 + n * 3 / 8 + i * 3 / 8 + o / 8,
		y: t / 8 + r * 3 / 8 + a * 3 / 8 + s / 8
	};
}
function Xn(e, t, n) {
	e && (e.dataset.x = t.toString(), e.dataset.y = n.toString(), z(e));
}
function J(e, t, n, r, i) {
	v(e, {
		x1: t + "",
		y1: n + "",
		x2: r + "",
		y2: i + ""
	});
}
function Zn(e, t, n, r, i, a, o, s, c, l) {
	let u = `M ${t} ${n} C ${r} ${i} ${a} ${o} ${s} ${c}`;
	e.line.setAttribute("d", u);
	let d = l.style || {};
	e.line.setAttribute("stroke", d.stroke || "rgb(227, 125, 116)"), e.line.setAttribute("stroke-width", String(d.strokeWidth || "2")), e.line.setAttribute("stroke-dasharray", d.strokeDasharray || "8,2"), d.opacity !== void 0 && d.opacity !== null && d.opacity !== "" ? e.line.setAttribute("opacity", String(d.opacity)) : e.line.removeAttribute("opacity");
	let f = e.querySelectorAll("path[stroke=\"transparent\"]");
	f.length > 0 && f[0].setAttribute("d", u);
	let m = p(a, o, s, c);
	if (m) {
		let t = `M ${m.x1} ${m.y1} L ${s} ${c} L ${m.x2} ${m.y2}`;
		e.arrow1.setAttribute("d", t), f.length > 1 && f[1].setAttribute("d", t), e.arrow1.setAttribute("stroke", d.stroke || "rgb(227, 125, 116)"), e.arrow1.setAttribute("stroke-width", String(d.strokeWidth || "2")), d.opacity !== void 0 && d.opacity !== null && d.opacity !== "" ? e.arrow1.setAttribute("opacity", String(d.opacity)) : e.arrow1.removeAttribute("opacity");
	}
	if (l.bidirectional) {
		let a = p(r, i, t, n);
		if (a) {
			let r = `M ${a.x1} ${a.y1} L ${t} ${n} L ${a.x2} ${a.y2}`;
			e.arrow2.setAttribute("d", r), f.length > 2 && f[2].setAttribute("d", r);
		}
	} else e.arrow2.setAttribute("d", ""), f.length > 2 && f[2].setAttribute("d", "");
	e.arrow2.setAttribute("stroke", d.stroke || "rgb(227, 125, 116)"), e.arrow2.setAttribute("stroke-width", String(d.strokeWidth || "2")), d.opacity !== void 0 && d.opacity !== null && d.opacity !== "" ? e.arrow2.setAttribute("opacity", String(d.opacity)) : e.arrow2.removeAttribute("opacity");
	let { x: h, y: g } = Yn(t, n, r, i, a, o, s, c);
	e.labelEl && Xn(e.labelEl, h, g);
	let _ = e.labelEl;
	_ && (_.style.color = d.labelColor || "rgb(235, 95, 82)"), cr(e);
}
function Y(e, t, n) {
	let { offsetLeft: r, offsetTop: i } = _(e.nodes, t), a = t.offsetWidth, o = t.offsetHeight, s = r + a / 2, c = i + o / 2;
	return {
		w: a,
		h: o,
		cx: s,
		cy: c,
		ctrlX: s + n.x,
		ctrlY: c + n.y
	};
}
function X(e) {
	let t = e.w / 2, n = e.h / 2, r = e.ctrlX - e.cx, i = e.ctrlY - e.cy, a = Math.hypot(r, i);
	if (a === 0 || t === 0 && n === 0) return {
		x: e.cx,
		y: e.cy
	};
	let o = r / a, s = i / a, c = Math.min(t / Math.abs(o), n / Math.abs(s));
	return {
		x: e.cx + o * c,
		y: e.cy + s * c
	};
}
var Qn = function(e, t, n) {
	let r = _(e.nodes, t), i = _(e.nodes, n), a = r.offsetLeft + t.offsetWidth / 2, o = r.offsetTop + t.offsetHeight / 2, s = i.offsetLeft + n.offsetWidth / 2, c = i.offsetTop + n.offsetHeight / 2, l = s - a, u = c - o, d = Math.sqrt(l * l + u * u), f = Math.max(50, Math.min(200, d * .3)), p = Math.abs(l), m = Math.abs(u), h, g;
	if (d < 150) {
		let e = t.closest(".me-main"), n = e ? e.classList.contains("lhs") ? -1 : 1 : l > 0 ? -1 : 1;
		h = {
			x: 200 * n,
			y: 0
		}, g = {
			x: 200 * n,
			y: 0
		};
	} else if (p > m * 1.5) {
		let e = l > 0 ? t.offsetWidth / 2 : -t.offsetWidth / 2, r = l > 0 ? -n.offsetWidth / 2 : n.offsetWidth / 2;
		h = {
			x: e + (l > 0 ? f : -f),
			y: 0
		}, g = {
			x: r + (l > 0 ? -f : f),
			y: 0
		};
	} else if (m > p * 1.5) {
		let e = u > 0 ? t.offsetHeight / 2 : -t.offsetHeight / 2, r = u > 0 ? -n.offsetHeight / 2 : n.offsetHeight / 2;
		h = {
			x: 0,
			y: e + (u > 0 ? f : -f)
		}, g = {
			x: 0,
			y: r + (u > 0 ? -f : f)
		};
	} else {
		let e = Math.atan2(u, l), r = t.offsetWidth / 2 * Math.cos(e), i = t.offsetHeight / 2 * Math.sin(e), a = -(n.offsetWidth / 2) * Math.cos(e), o = -(n.offsetHeight / 2) * Math.sin(e), s = f * .7 * (l > 0 ? 1 : -1), c = f * .7 * (u > 0 ? 1 : -1);
		h = {
			x: r + s,
			y: i + c
		}, g = {
			x: a - s,
			y: o - c
		};
	}
	return {
		delta1: {
			x: Math.round(h.x),
			y: Math.round(h.y)
		},
		delta2: {
			x: Math.round(g.x),
			y: Math.round(g.y)
		}
	};
}, $n = function(e, t, n, r, i) {
	if (!t || !n) return;
	if (!r.delta1 || !r.delta2) {
		let i = Qn(e, t, n);
		r.delta1 = i.delta1, r.delta2 = i.delta2;
	}
	let a = Y(e, t, r.delta1), o = Y(e, n, r.delta2), { x: s, y: c } = X(a), { ctrlX: l, ctrlY: u } = a, { ctrlX: d, ctrlY: f } = o, { x: m, y: h } = X(o), g = p(d, f, m, h);
	if (!g) return;
	let _ = `M ${g.x1} ${g.y1} L ${m} ${h} L ${g.x2} ${g.y2}`, v = "";
	if (r.bidirectional) {
		let e = p(l, u, s, c);
		if (!e) return;
		v = `M ${e.x1} ${e.y1} L ${s} ${c} L ${e.x2} ${e.y2}`;
	}
	let y = Wt(`M ${s} ${c} C ${l} ${u} ${d} ${f} ${m} ${h}`, _, v, r.style), { x: b, y: x } = Yn(s, c, l, u, d, f, m, h), S = r.style?.labelColor || "rgb(235, 95, 82)", C = "a-" + r.id;
	y.id = C;
	let w = B(e.markdown ? e.markdown(r.label, r) : r.label, b, x, {
		anchor: "middle",
		color: S,
		dataType: "arrow",
		svgId: C,
		html: !!e.markdown
	});
	y.labelEl = w, y.arrowObj = r, y.dataset.linkid = r.id, e.labelContainer.appendChild(w), e.arrowSvg.appendChild(y), z(w), i || (e.arrows.push(r), Z(e), e.currentArrow = y, lr(e, r, a, o));
}, er = function(e, t, n = {}) {
	let r = {
		id: m(),
		label: "Custom Link",
		from: e.nodeObj.id,
		to: t.nodeObj.id,
		...n
	};
	$n(this, e, t, r), this.bus.fire("operation", {
		name: "createArrow",
		target: r
	});
}, tr = function(e) {
	Z(this);
	let t = {
		...e,
		id: m()
	};
	$n(this, this.findEle(t.from), this.findEle(t.to), t), this.bus.fire("operation", {
		name: "createArrow",
		target: t
	});
}, nr = function(e) {
	let t;
	if (t = e || this.currentArrow, !t) return;
	Z(this);
	let n = g(t.arrowObj);
	this.arrows = this.arrows.filter((e) => e.id !== n.id), t.labelEl?.remove(), t.remove(), this.currentArrow === t && this.unselectArrow(), this.bus.fire("operation", {
		name: "removeArrow",
		target: n
	});
}, rr = function(e) {
	this.currentArrow = e;
	let t = e.arrowObj, n = this.findEle(t.from), r = this.findEle(t.to), i = Y(this, n, t.delta1), a = Y(this, r, t.delta2);
	this.editable ? lr(this, t, i, a) : or(e, Jn), this.bus.fire("selectArrow", t);
}, ir = function() {
	Z(this), this.currentArrow = null, this.bus.fire("unselectArrow");
}, ar = function(e, t) {
	let n = document.createElementNS(R, "path");
	return v(n, {
		d: e,
		stroke: t,
		fill: "none",
		"stroke-width": "6",
		"stroke-linecap": "round",
		"stroke-linejoin": "round"
	}), n;
}, or = function(e, t) {
	let n = document.createElementNS(R, "g");
	n.setAttribute("class", "arrow-highlight"), n.setAttribute("opacity", "0.45");
	let r = ar(e.line.getAttribute("d"), t);
	n.appendChild(r);
	let i = ar(e.arrow1.getAttribute("d"), t);
	if (n.appendChild(i), e.arrow2.getAttribute("d")) {
		let r = ar(e.arrow2.getAttribute("d"), t);
		n.appendChild(r);
	}
	e.insertBefore(n, e.firstChild);
}, sr = function(e) {
	let t = e.querySelector(".arrow-highlight");
	t && t.remove();
}, cr = function(e) {
	let t = e.querySelector(".arrow-highlight");
	if (!t) return;
	let n = t.querySelectorAll("path");
	n.length >= 1 && n[0].setAttribute("d", e.line.getAttribute("d")), n.length >= 2 && n[1].setAttribute("d", e.arrow1.getAttribute("d")), n.length >= 3 && e.arrow2.getAttribute("d") && n[2].setAttribute("d", e.arrow2.getAttribute("d"));
}, Z = function(e) {
	e.helper1?.destroy(), e.helper2?.destroy(), e.linkController.style.display = "none", e.P2.style.display = "none", e.P3.style.display = "none", e.currentArrow && sr(e.currentArrow);
}, lr = function(e, t, n, r) {
	let { linkController: i, P2: a, P3: o, line1: s, line2: c, nodes: l, map: u, currentArrow: d, bus: f } = e;
	if (!d) return;
	i.style.display = "initial", a.style.display = "initial", o.style.display = "initial", l.appendChild(i), l.appendChild(a), l.appendChild(o), or(d, Jn);
	let { x: p, y: m } = X(n), { ctrlX: h, ctrlY: _ } = n, { ctrlX: v, ctrlY: y } = r, { x: b, y: x } = X(r);
	a.style.cssText = `top:${_}px;left:${h}px;`, o.style.cssText = `top:${y}px;left:${v}px;`, J(s, p, m, h, _), J(c, v, y, b, x), e.helper1 = Kn.create(a), e.helper2 = Kn.create(o);
	let S = g(t), C = () => {
		f.fire("operation", {
			name: "reshapeArrow",
			target: t,
			origin: S
		}), S = g(t);
	};
	e.helper1.init(u, (r, i) => {
		h += r / e.scaleVal, _ += i / e.scaleVal;
		let o = X({
			...n,
			ctrlX: h,
			ctrlY: _
		});
		p = o.x, m = o.y, a.style.top = _ + "px", a.style.left = h + "px", Zn(d, p, m, h, _, v, y, b, x, t), J(s, p, m, h, _), t.delta1.x = Math.round(h - n.cx), t.delta1.y = Math.round(_ - n.cy), f.fire("updateArrowDelta", t);
	}, C), e.helper2.init(u, (n, i) => {
		v += n / e.scaleVal, y += i / e.scaleVal;
		let a = X({
			...r,
			ctrlX: v,
			ctrlY: y
		});
		b = a.x, x = a.y, o.style.top = y + "px", o.style.left = v + "px", Zn(d, p, m, h, _, v, y, b, x, t), J(c, v, y, b, x), t.delta2.x = Math.round(v - r.cx), t.delta2.y = Math.round(y - r.cy), f.fire("updateArrowDelta", t);
	}, C);
};
function ur() {
	this.arrowSvg.innerHTML = "", this.labelContainer.querySelectorAll(".svg-label[data-type=\"arrow\"]").forEach((e) => e.remove());
	for (let e = 0; e < this.arrows.length; e++) {
		let t = this.arrows[e];
		try {
			$n(this, this.findEle(t.from), this.findEle(t.to), t, !0);
		} catch {
			console.warn("Node may not be expanded");
		}
	}
	this.nodes.appendChild(this.arrowSvg);
}
function dr(e) {
	Z(this), e && e.labelEl && Gt(this, e.labelEl, e.arrowObj);
}
function fr() {
	this.arrows = this.arrows.filter((e) => l(e.from, this.nodeData) && l(e.to, this.nodeData));
}
var pr = function(e, t) {
	let n = g(e);
	n.style && t.style && (t.style = Object.assign({}, n.style, t.style)), Object.assign(e, t);
	let r = this.arrowSvg.querySelector(`g[data-linkid="${e.id}"]`);
	if (r) {
		t.label !== void 0 && r.labelEl && (this.markdown ? r.labelEl.innerHTML = this.markdown(e.label, e) : r.labelEl.textContent = e.label);
		let n = this.findEle(e.from), i = this.findEle(e.to);
		if (n && i) {
			if (!e.delta1 || !e.delta2) {
				let t = Qn(this, n, i);
				e.delta1 = e.delta1 || t.delta1, e.delta2 = e.delta2 || t.delta2;
			}
			let t = Y(this, n, e.delta1), a = Y(this, i, e.delta2), { x: o, y: s } = X(t), { ctrlX: c, ctrlY: l } = t, { ctrlX: u, ctrlY: d } = a, { x: f, y: p } = X(a);
			Zn(r, o, s, c, l, u, d, f, p, e), this.currentArrow?.arrowObj?.id === e.id && (this.P2.style.cssText = `top:${l}px;left:${c}px;`, this.P3.style.cssText = `top:${d}px;left:${u}px;`, J(this.line1, o, s, c, l), J(this.line2, u, d, f, p));
		}
	}
	this.bus.fire("operation", {
		name: "reshapeArrow",
		target: e,
		origin: n
	});
}, mr = /* @__PURE__ */ t({
	createGroup: () => jr,
	createGroupFrom: () => Mr,
	editGroup: () => Ir,
	removeGroup: () => Nr,
	renderGroup: () => Ar,
	reshapeGroup: () => Lr,
	selectGroup: () => Pr,
	tidyGroup: () => Rr,
	unselectGroup: () => Fr
}), hr = 12, Q = 10, gr = 10, _r = 6, vr = 6, yr = 10, br = 1.5, xr = 2, Sr = (e, t) => {
	if (!t) return e;
	let n = e.parentElement;
	return n.classList.contains("me-root") ? n : n.parentElement;
}, Cr = (e) => e.style?.stroke ? e.style.stroke : "color-mix(in srgb, var(--color) 25%, transparent)", wr = (e) => e.style?.fill ? e.style.fill : e.style?.stroke ? `color-mix(in srgb, ${e.style.stroke} 6%, transparent)` : "color-mix(in srgb, var(--color) 4%, transparent)", Tr = (e) => e.style?.labelColor ? e.style.labelColor : e.style?.stroke ? e.style.stroke : "color-mix(in srgb, var(--color) 65%, transparent)", Er = (e, t) => {
	if (e.size >= t.size) return !1;
	for (let n of e) if (!t.has(n)) return !1;
	return !0;
}, Dr = (e, t, n, r, i, a, o, s) => {
	let c = document.createElementNS(R, "g");
	c.setAttribute("id", "g-" + e), c.setAttribute("class", "me-group"), c.dataset.groupid = e;
	let l = s?.borderRadius ?? yr, u = String(l), d = String(s?.strokeWidth ?? br), f = document.createElementNS(R, "rect"), p = {
		x: String(t),
		y: String(n),
		width: String(r),
		height: String(i),
		rx: u,
		ry: u,
		fill: o,
		stroke: a,
		"stroke-width": d,
		class: "me-group-rect"
	};
	s?.strokeDasharray && (p["stroke-dasharray"] = s.strokeDasharray), v(f, p);
	let m = String(l + xr), h = document.createElementNS(R, "rect");
	v(h, {
		x: String(t - xr),
		y: String(n - xr),
		width: String(r + 4),
		height: String(i + 4),
		rx: m,
		ry: m,
		fill: "none",
		stroke: "var(--selected)",
		"stroke-width": "2",
		class: "me-group-highlight"
	});
	let g = document.createElementNS(R, "rect");
	return v(g, {
		x: String(t),
		y: String(n),
		width: String(r),
		height: String(i),
		rx: u,
		ry: u,
		fill: "none",
		stroke: "transparent",
		"stroke-width": "15",
		class: "me-group-hotzone"
	}), c.appendChild(f), c.appendChild(h), c.appendChild(g), c.rect = f, c.highlight = h, c.hotzone = g, c;
}, Or = (e) => {
	e.classList.add("selected"), e.labelEl?.classList.add("selected");
}, kr = (e) => {
	e && (e.classList.remove("selected"), e.labelEl?.classList.remove("selected"));
}, Ar = function() {
	let e = this.currentGroup?.groupObj.id ?? null;
	if (kr(this.currentGroup), this.groupSvg.innerHTML = "", this.labelContainer.querySelectorAll(".svg-label[data-type=\"group\"]").forEach((e) => e.remove()), this.groups.length === 0) {
		this.nodes.insertAdjacentElement("afterbegin", this.groupSvg), e && (this.currentGroup = null);
		return;
	}
	let t = [];
	for (let e = 0; e < this.groups.length; e++) {
		let n = this.groups[e], r = Infinity, i = Infinity, a = -Infinity, o = -Infinity, s = /* @__PURE__ */ new Set();
		for (let e of n.nodeIds) {
			let t;
			try {
				t = this.findEle(e);
			} catch {
				continue;
			}
			let c = Sr(t, n.includeSubtree), { offsetLeft: l, offsetTop: u } = _(this.nodes, c), d = c.offsetWidth, f = c.offsetHeight;
			(d !== 0 || f !== 0) && (s.add(e), l < r && (r = l), u < i && (i = u), l + d > a && (a = l + d), u + f > o && (o = u + f));
		}
		s.size !== 0 && t.push({
			group: n,
			index: e,
			visibleIds: s,
			box: {
				left: r,
				top: i,
				right: a,
				bottom: o
			}
		});
	}
	t.sort((e, t) => e.visibleIds.size - t.visibleIds.size || e.index - t.index);
	let n = /* @__PURE__ */ new Map(), r = [];
	for (let e of t) {
		let { group: t, visibleIds: i, box: a } = e, o = t.padding ?? hr, s = a.left, c = a.top, l = a.right, u = a.bottom;
		for (let e of r) {
			if (!Er(e.visibleIds, i)) continue;
			let t = n.get(e.group.id);
			t && (t.left - Q < s && (s = t.left - Q), t.top - Q < c && (c = t.top - Q), t.right + Q > l && (l = t.right + Q), t.bottom + Q > u && (u = t.bottom + Q));
		}
		let d = Cr(t), f = wr(t), p = Tr(t), m = "g-" + t.id, h = s - o, g = l + o, _ = Math.max(0, g - h), v = B(this.markdown ? this.markdown(t.label, t) : t.label, 0, 0, {
			anchor: "start",
			valign: "top",
			color: p,
			dataType: "group",
			svgId: m,
			html: !!this.markdown
		});
		t.style?.labelBgColor && (v.style.backgroundColor = t.style.labelBgColor), v.querySelector(".katex") || (v.style.maxWidth = `${Math.max(40, _ - 20)}px`), this.labelContainer.appendChild(v);
		let y = v.offsetWidth, b = v.offsetHeight, x = Math.max(g, h + 20 + y), S = Math.max(0, x - h), C = Math.min(c - o, c - vr - b - _r), w = u + o;
		v.dataset.x = String(h + gr), v.dataset.y = String(C + _r), z(v);
		let T = Math.max(0, w - C), E = Dr(t.id, h, C, S, T, d, f, t.style);
		E.groupObj = t, E.labelEl = v, this.groupSvg.appendChild(E), n.set(t.id, {
			left: h,
			top: C,
			right: x,
			bottom: w
		}), r.push(e);
	}
	if (this.nodes.insertAdjacentElement("afterbegin", this.groupSvg), e) {
		let t = this.groupSvg.querySelector(`#g-${CSS.escape(e)}`);
		this.currentGroup = t, t && Or(t);
	}
}, jr = function(e, t = {}) {
	let n = e ?? this.currentNodes;
	if (!n || n.length === 0) return;
	let r = Array.from(new Set(n.map((e) => e.nodeObj.id))), i = {
		id: m(),
		label: t.label ?? "Group",
		nodeIds: r,
		...t.includeSubtree === void 0 ? {} : { includeSubtree: t.includeSubtree },
		...t.padding === void 0 ? {} : { padding: t.padding },
		...t.style ? { style: { ...t.style } } : {}
	};
	this.groups.push(i), this.renderGroup();
	let a = this.groupSvg.querySelector(`#g-${CSS.escape(i.id)}`);
	a && this.editGroup(a), this.bus.fire("operation", {
		name: "createGroup",
		target: i
	});
}, Mr = function(e) {
	let t = {
		...e,
		id: m(),
		nodeIds: Array.from(new Set(e.nodeIds))
	};
	this.groups.push(t), this.renderGroup(), this.bus.fire("operation", {
		name: "createGroup",
		target: t
	});
}, Nr = function(e) {
	let t = e ?? this.currentGroup?.groupObj.id;
	if (!t) return;
	let n = this.groups.findIndex((e) => e.id === t);
	if (n === -1) return;
	let [r] = this.groups.splice(n, 1);
	this.currentGroup?.groupObj.id === t && this.unselectGroup(), this.renderGroup(), this.bus.fire("operation", {
		name: "removeGroup",
		target: r
	});
}, Pr = function(e) {
	this.currentGroup && this.currentGroup !== e && kr(this.currentGroup), this.currentGroup = e, Or(e), this.bus.fire("selectGroup", e.groupObj);
}, Fr = function() {
	this.currentGroup && (kr(this.currentGroup), this.currentGroup = null, this.bus.fire("unselectGroup"));
}, Ir = function(e) {
	!e || !e.labelEl || Gt(this, e.labelEl, e.groupObj);
}, Lr = function(e, t) {
	let n = g(e);
	n.style && t.style && (t = {
		...t,
		style: Object.assign({}, n.style, t.style)
	}), t.nodeIds && (t = {
		...t,
		nodeIds: Array.from(new Set(t.nodeIds))
	}), Object.assign(e, t), this.renderGroup(), this.bus.fire("operation", {
		name: "reshapeGroup",
		target: e,
		origin: n
	});
}, Rr = function() {
	this.groups = this.groups.map((e) => ({
		...e,
		nodeIds: e.nodeIds.filter((e) => !!l(e, this.nodeData))
	})).filter((e) => e.nodeIds.length > 0);
}, zr = /* @__PURE__ */ t({
	createSummary: () => Zr,
	createSummaryFrom: () => Qr,
	editSummary: () => ri,
	removeSummary: () => $r,
	renderSummary: () => ni,
	selectSummary: () => ei,
	unselectSummary: () => ti
}), Br = function(e) {
	if (e.length === 0) return null;
	if (e.length === 1) {
		let t = e[0].nodeObj, n = e[0].nodeObj.parent;
		if (!n) return null;
		let r = n.children.findIndex((e) => t === e);
		return {
			parent: n.id,
			start: r,
			end: r
		};
	}
	let t = 0, n = e.map((e) => {
		let n = e.nodeObj, r = [];
		for (; n.parent;) {
			let e = n.parent, t = e.children?.indexOf(n);
			n = e, r.unshift({
				node: n,
				index: t
			});
		}
		return r.length > t && (t = r.length), r;
	}), r = 0;
	findMcp: for (; r < t; r++) {
		let e = n[0][r]?.node;
		for (let t = 1; t < n.length; t++) if (n[t][r]?.node !== e) break findMcp;
	}
	if (!r) return null;
	let i = n.map((e) => e[r - 1].index).sort((e, t) => e - t), a = i[0] || 0, o = i[i.length - 1] || 0, s = n[0][r - 1].node;
	return s.parent ? {
		parent: s.id,
		start: a,
		end: o
	} : null;
}, Vr = function(e) {
	let t = document.createElementNS(R, "g");
	return t.setAttribute("id", e), t;
}, Hr = function(e, t) {
	let n = document.createElementNS(R, "path");
	return v(n, {
		d: e,
		stroke: t || "#666",
		fill: "none",
		"stroke-linecap": "round",
		"stroke-width": "2"
	}), n;
}, Ur = (e) => e.parentElement.parentElement, Wr = 12, Gr = 28, Kr = 8, qr = function(e, t) {
	if (t.length === 0) return {
		order: [],
		contained: /* @__PURE__ */ new Map()
	};
	let n = /* @__PURE__ */ new Map();
	for (let e of t) {
		let t = n.get(e.parent);
		t ? t.push(e) : n.set(e.parent, [e]);
	}
	let r = /* @__PURE__ */ new Map(), i = /* @__PURE__ */ new Map(), a = [], o = (e) => {
		r.set(e.id, e);
		let t = e.children;
		if (t) for (let e = 0; e < t.length; e++) i.set(t[e], e), o(t[e]);
		let s = n.get(e.id);
		s && (s.sort((e, t) => t.start - e.start || e.end - t.end), a.push(...s));
	};
	o(e);
	let s = (e, t) => {
		let n = r.get(t.parent);
		if (!n) return !1;
		let a = r.get(e.parent);
		for (; a;) {
			if (a === n) return e.start >= t.start && e.end <= t.end;
			if (a.parent === n) {
				let e = i.get(a);
				return e !== void 0 && e >= t.start && e <= t.end;
			}
			a = a.parent;
		}
		return !1;
	}, c = /* @__PURE__ */ new Map(), l = [];
	for (let e of a) {
		let t = [];
		for (let n of l) s(n, e) && t.push(n);
		c.set(e.id, t), l.push(e);
	}
	return {
		order: a,
		contained: c
	};
}, Jr = function(e, t) {
	let n = e.summaries.findIndex((e) => e.id === t);
	return n !== -1 && (e.summaries.splice(n, 1), e.nodes.querySelector("#s-" + t)?.remove(), e.nodes.querySelector("#label-s-" + t)?.remove(), !0);
}, Yr = function(e, { parent: t, start: n }) {
	let r = e.findEle(t), i = r.nodeObj, a;
	return a = i.parent ? me(r.closest(".me-main")) : me(e.findEle(i.children[n].id).closest(".me-main")), a;
}, Xr = function(e, t, n = [], r) {
	let { id: i, label: a, parent: o, start: s, end: c, style: l } = t, { nodes: u, theme: d, summarySvg: f } = e, p = e.findEle(o).nodeObj, m = Yr(e, t), h = Infinity, g = 0, v = 0, y = 0, b = 0, x = Infinity, S = 0;
	for (let t = s; t <= c; t++) {
		let n = p.children?.[t];
		if (!n) return console.warn("Child not found"), null;
		let r = Ur(e.findEle(n.id)), { offsetLeft: i, offsetTop: a } = _(u, r), o = s === c ? 10 : 20;
		t === s && (v = a + o), t === c && (y = a + r.offsetHeight - o), t === s && (x = i + o), t === c && (S = i + r.offsetWidth - o), a + r.offsetHeight > b && (b = a + r.offsetHeight), i < h && (h = i), r.offsetWidth + i > g && (g = r.offsetWidth + i);
	}
	let C = 0;
	if (n.length > 0 && r) if (m === P.DOWN) {
		let e = -Infinity;
		for (let t of n) {
			let n = r.get(t.id);
			n && n.bottom > e && (e = n.bottom);
		}
		e !== -Infinity && (C = Math.max(0, e - b + Wr));
	} else if (m === P.LHS) {
		let e = Infinity;
		for (let t of n) {
			let n = r.get(t.id);
			n && n.left < e && (e = n.left);
		}
		e !== Infinity && (C = Math.max(0, h + 10 - e + Wr));
	} else {
		let e = -Infinity;
		for (let t of n) {
			let n = r.get(t.id);
			n && n.right > e && (e = n.right);
		}
		e !== -Infinity && (C = Math.max(0, e - g + 10 + Wr));
	}
	let w, T, E = l?.stroke || d.cssVar["--color"], D = l?.labelColor || d.cssVar["--color"], O = "s-" + i, k = e.markdown ? e.markdown(a, t) : a;
	if (m === P.DOWN) {
		let t = b + Gr + C, n = (x + S) / 2;
		w = Hr(`M ${x} ${t - 10} c 0 5 5 10 10 10 L ${S - 10} ${t} c 5 0 10 -5 10 -10 M ${n} ${t} v 10`, E), T = B(k, n, t + 10 + Kr, {
			anchor: "middle",
			valign: "top",
			color: D,
			dataType: "summary",
			svgId: O,
			html: !!e.markdown
		});
	} else {
		let t = p.parent ? 10 : 0, n = v + t, r = y + t, i = (n + r) / 2;
		m === P.LHS ? (w = Hr(`M ${h + 10 - C} ${n} c -5 0 -10 5 -10 10 L ${h - C} ${r - 10} c 0 5 5 10 10 10 M ${h - C} ${i} h -10`, E), T = B(k, h - 20 - C, i, {
			anchor: "end",
			color: D,
			dataType: "summary",
			svgId: O,
			html: !!e.markdown
		})) : (w = Hr(`M ${g - 10 + C} ${n} c 5 0 10 5 10 10 L ${g + C} ${r - 10} c 0 5 -5 10 -10 10 M ${g + C} ${i} h 10`, E), T = B(k, g + 20 + C, i, {
			anchor: "start",
			color: D,
			dataType: "summary",
			svgId: O,
			html: !!e.markdown
		}));
	}
	let A = Vr(O);
	A.appendChild(w), e.labelContainer.appendChild(T), z(T), A.summaryObj = t, A.labelEl = T, f.appendChild(A);
	let j = T.offsetWidth, M = T.offsetHeight, N;
	if (m === P.DOWN) {
		let e = b + Gr + C, t = (x + S) / 2;
		N = {
			top: e - 10,
			bottom: e + 10 + Kr + M,
			left: Math.min(x, t - j / 2),
			right: Math.max(S, t + j / 2)
		};
	} else if (m === P.LHS) {
		let e = p.parent ? 10 : 0, t = (v + e + y + e) / 2;
		N = {
			left: h - 20 - C - j,
			right: h - C + 10,
			top: Math.min(v + e, t - M / 2),
			bottom: Math.max(y + e, t + M / 2)
		};
	} else {
		let e = p.parent ? 10 : 0, t = (v + e + y + e) / 2;
		N = {
			left: g + C - 10,
			right: g + 20 + C + j,
			top: Math.min(v + e, t - M / 2),
			bottom: Math.max(y + e, t + M / 2)
		};
	}
	return r?.set(i, N), A;
}, Zr = function(e = {}) {
	let { currentNodes: t, summaries: n, bus: r } = this, i = Br(t);
	if (!i) return;
	let { parent: a, start: o, end: s } = i, c = {
		id: m(),
		parent: a,
		start: o,
		end: s,
		label: "summary",
		style: e.style
	};
	n.push(c), this.renderSummary();
	let l = this.nodes.querySelector("#s-" + c.id);
	l && this.editSummary(l), r.fire("operation", {
		name: "createSummary",
		target: c
	});
}, Qr = function(e) {
	let t = m(), n = {
		...e,
		id: t
	};
	this.summaries.push(n), this.renderSummary(), this.bus.fire("operation", {
		name: "createSummary",
		target: n
	});
}, $r = function(e) {
	let t = this.summaries.find((t) => t.id === e);
	!t || !Jr(this, e) || (this.currentSummary?.summaryObj.id === e && this.unselectSummary(), this.renderSummary(), this.bus.fire("operation", {
		name: "removeSummary",
		target: t
	}));
}, ei = function(e) {
	let t = e.labelEl;
	t && t.classList.add("selected"), this.currentSummary = e, this.bus.fire("selectSummary", e.summaryObj);
}, ti = function() {
	this.currentSummary?.labelEl?.classList.remove("selected"), this.currentSummary = null, this.bus.fire("unselectSummary");
}, ni = function() {
	if (this.summarySvg.innerHTML = "", this.labelContainer.querySelectorAll(".svg-label[data-type=\"summary\"]").forEach((e) => e.remove()), this.summaries.length === 0) {
		this.nodes.insertAdjacentElement("beforeend", this.summarySvg);
		return;
	}
	let e = [], { order: t, contained: n } = qr(this.nodeData, this.summaries), r = /* @__PURE__ */ new Map();
	for (let i of t) try {
		Xr(this, i, n.get(i.id) || [], r) === null && e.push(i.id);
	} catch {
		console.warn("Node may not be expanded");
	}
	e.forEach((e) => Jr(this, e)), this.nodes.insertAdjacentElement("beforeend", this.summarySvg);
}, ri = function(e) {
	e && e.labelEl && Gt(this, e.labelEl, e.summaryObj);
};
//#endregion
//#region src/methods.ts
function ii(e, t) {
	return async function(...n) {
		let r = this.before[t];
		if (!(r && !await r.apply(this, n))) return e.apply(this, n);
	};
}
var ai = Object.keys(Ae), oi = {};
for (let e = 0; e < ai.length; e++) {
	let t = ai[e];
	oi[t] = ii(Ae[t], t);
}
var si = {
	getObjById: l,
	generateNewObj: h,
	layout: ie,
	linkDiv: qt,
	editTopic: ye,
	createWrapper: le,
	createParent: ue,
	createChildren: de,
	createTopic: fe,
	findEle: se,
	changeTheme: Wn,
	changeCompact: Gn,
	...qe,
	...oi,
	...qn,
	...zr,
	...mr,
	async init(e) {
		if (!this.pluginsInitialized) {
			if (e = JSON.parse(JSON.stringify(e)), !e || !e.nodeData) return /* @__PURE__ */ Error("MindElixir: `data` is required");
			e.direction !== void 0 && (this.direction = e.direction), e.compact !== void 0 && (this.compact = e.compact), this.changeTheme(e.theme || this.theme, !1), e.meta && (this.meta = e.meta), this.nodeData = e.nodeData, u(this.nodeData), this.arrows = e.arrows || [], this.summaries = e.summaries || [], this.groups = e.groups || [], this.tidyArrow(), this.tidyGroup(), this.container.style.opacity = "0", this.layout(), this.pluginsInitialized = !0, await document.fonts.ready, this.container && (this.linkDiv(), this.toCenter(), this.container.style.opacity = "", this.toolBar && this.disposable.push(Sn(this)), this.keypress && zt(this, this.keypress), Bn(this), this.disposable.push(re(this)), this.contextMenu && this.disposable.push(Xt(this, this.contextMenu)), hn(this), this.allowUndo && this.disposable.push(vn(this)));
		}
	},
	destroy() {
		this.pluginsInitialized = !0;
		let e = this.disposable || [];
		this.disposable = [], e.forEach((e) => e()), this.helper1?.destroy?.(), this.helper2?.destroy?.(), this.el && (this.el.innerHTML = ""), this.el = void 0, this.nodeData = void 0, this.arrows = void 0, this.summaries = void 0, this.groups = void 0, this.currentArrow = void 0, this.currentNodes = void 0, this.currentSummary = void 0, this.currentGroup = void 0, this.theme = void 0, this.direction = void 0, this.bus = void 0, this.container = void 0, this.map = void 0, this.lines = void 0, this.linkController = void 0, this.arrowSvg = void 0, this.P2 = void 0, this.P3 = void 0, this.line1 = void 0, this.line2 = void 0, this.nodes = void 0, this.root = void 0, this.summarySvg = void 0, this.groupSvg = void 0, this.labelContainer = void 0, this.dragged = null, this.nodeDataBackup = void 0, this.meta = void 0, this.panHelper = void 0, this.helper1 = void 0, this.helper2 = void 0, this.historyStack = void 0, this.selection?.destroy(), this.selection = void 0;
	},
	enableMobileMultiSelect(e) {
		this.mobileMultiSelect = e;
	}
}, ci = "6.1.0";
//#endregion
//#region src/utils/panHelper.ts
function li(e) {
	return {
		x: 0,
		y: 0,
		moved: !1,
		mousedown: !1,
		handlePointerDown(t) {
			this.moved = !1;
			let n = t.target, r = e.mouseSelectionButton === 0 ? 2 : 0, i = e.spacePressed && t.button === 0 && t.pointerType === "mouse", a = !e.editable || t.button === r && t.pointerType === "mouse" || t.pointerType === "touch";
			!i && !a || (this.x = t.clientX, this.y = t.clientY, n.className !== "circle" && n.contentEditable !== "plaintext-only" && (this.mousedown = !0, n.setPointerCapture(t.pointerId)));
		},
		handlePointerMove(t) {
			if (!this.mousedown || t.target.contentEditable === "plaintext-only" && !e.spacePressed) return !1;
			let n = t.clientX - this.x, r = t.clientY - this.y;
			return this.x = t.clientX, this.y = t.clientY, this.moved = !0, e.move(n, r), !0;
		},
		handlePointerUp(e) {
			if (!this.mousedown) return;
			let t = e.target;
			t.hasPointerCapture && t.hasPointerCapture(e.pointerId) && t.releasePointerCapture(e.pointerId), this.mousedown = !1;
		},
		clear() {
			this.mousedown = !1, this.moved = !1;
		}
	};
}
//#endregion
//#region src/outliner/icons.ts
var ui = {
	home: "<path d=\"M3 9.5 12 3l9 6.5\"/><path d=\"M5 10v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V10\"/><path d=\"M9 21v-6h6v6\"/>",
	ellipsis: "<circle cx=\"12\" cy=\"12\" r=\"1\"/><circle cx=\"19\" cy=\"12\" r=\"1\"/><circle cx=\"5\" cy=\"12\" r=\"1\"/>",
	chevronDown: "<path d=\"m6 9 6 6 6-6\"/>",
	chevronRight: "<path d=\"m9 18 6-6-6-6\"/>",
	arrowLeft: "<path d=\"m12 19-7-7 7-7\"/><path d=\"M19 12H5\"/>",
	arrowRight: "<path d=\"M5 12h14\"/><path d=\"m12 5 7 7-7 7\"/>",
	trash: "<path d=\"M3 6h18\"/><path d=\"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6\"/><path d=\"M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2\"/><path d=\"M10 11v6\"/><path d=\"M14 11v6\"/>"
}, di = (e, t) => `<svg xmlns="http://www.w3.org/2000/svg" width="${t}" height="${t}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ui[e] ?? ""}</svg>`, fi = /* @__PURE__ */ new Map();
function $(e, t = 16) {
	let n = `${e}:${t}`, r = fi.get(n);
	return r === void 0 && (r = di(e, t), fi.set(n, r)), r;
}
//#endregion
//#region src/outliner/types.ts
var pi = {
	menuTitle: "操作菜单",
	outdent: "取消缩进",
	indent: "缩进",
	delete: "删除",
	untitled: "(无标题)",
	zoomInAndDrag: "点击进入 / 拖拽移动"
}, mi = (e) => {
	e.children ||= [], e.children.forEach(mi);
}, hi = class {
	el;
	breadcrumbEl;
	itemsEl;
	root;
	history;
	mei;
	suppressSync = !1;
	syncDirty = !1;
	syncQueued = !1;
	readonly;
	markdown;
	i18n;
	fileName;
	onChange;
	zoomedId = null;
	editingId = null;
	compositionJustEnded = !1;
	openMenuId = null;
	draggedId = null;
	draggedContainer = null;
	dropIndicator = null;
	views = /* @__PURE__ */ new Map();
	seen = /* @__PURE__ */ new Set();
	breadcrumbSig = "";
	disposers = [];
	constructor(e) {
		let t = typeof e.el == "string" ? document.querySelector(e.el) : e.el;
		if (!t) throw Error("Outliner: el is not a valid element");
		if (this.el = t, this.el.innerHTML = "", this.mei = e.mei, !this.mei.historyStack) throw Error("Outliner: mei.historyStack is missing — create the MindElixir instance with `allowUndo: true` and await `init`");
		this.history = this.mei.historyStack, this.readonly = e.readonly ?? !1, this.markdown = e.markdown, this.i18n = {
			...pi,
			...e.i18n
		}, this.fileName = e.fileName, this.onChange = e.onChange, this.bindRoot(), this.breadcrumbEl = document.createElement("div"), this.breadcrumbEl.className = "outliner-breadcrumb", this.itemsEl = document.createElement("div"), this.itemsEl.className = "outliner-items";
		let n = document.createElement("div");
		n.className = "outliner-container", n.appendChild(this.breadcrumbEl), n.appendChild(this.itemsEl), this.el.appendChild(n), this.disposers.push(this.history.subscribe(this.requestSync));
		let r = (e) => {
			e.silent && this.scheduleSync();
		}, i = this.mei.bus;
		i.addListener("operation", r), this.disposers.push(() => i.removeListener("operation", r)), document.addEventListener("keydown", this.handleGlobalKeydown), this.disposers.push(() => document.removeEventListener("keydown", this.handleGlobalKeydown)), document.addEventListener("mousedown", this.handleDocumentMousedown), this.disposers.push(() => document.removeEventListener("mousedown", this.handleDocumentMousedown)), this.el.addEventListener("keydown", this.handleTopicKeydown), this.el.addEventListener("compositionend", this.handleCompositionEnd), this.disposers.push(() => this.el.removeEventListener("compositionend", this.handleCompositionEnd)), this.el.addEventListener("click", this.handleClick), this.el.addEventListener("focusin", this.handleFocusIn), this.el.addEventListener("focusout", this.handleFocusOut), this.el.addEventListener("dragstart", this.handleDragStart), this.el.addEventListener("dragend", this.handleDragEnd), this.el.addEventListener("dragover", this.handleDragOver), this.el.addEventListener("dragleave", this.handleDragLeave), this.el.addEventListener("drop", this.handleDrop), this.render();
	}
	getData() {
		return JSON.parse(this.mei.stringifyData(this.root));
	}
	addChild(e) {
		let t = this.meiEle(e);
		if (!t) return;
		this.flushEditingText();
		let n = m();
		this.mei.addChild(t, {
			id: n,
			topic: "",
			children: []
		}), this.focusItem(n);
	}
	destroy() {
		this.disposers.forEach((e) => e()), this.disposers = [], this.el.removeEventListener("keydown", this.handleTopicKeydown), this.el.removeEventListener("keydown", this.handleGlobalKeydown), this.el.removeEventListener("click", this.handleClick), this.el.removeEventListener("focusin", this.handleFocusIn), this.el.removeEventListener("focusout", this.handleFocusOut), this.el.removeEventListener("dragstart", this.handleDragStart), this.el.removeEventListener("dragend", this.handleDragEnd), this.el.removeEventListener("dragover", this.handleDragOver), this.el.removeEventListener("dragleave", this.handleDragLeave), this.el.removeEventListener("drop", this.handleDrop), this.views.clear(), this.seen.clear(), this.dropIndicator = null, this.draggedContainer = null, this.syncDirty = !1, this.el.innerHTML = "";
	}
	focusItem(e) {
		let t = this.itemsEl.querySelector(`[data-outline-item][data-item-id="${CSS.escape(e)}"]`);
		if (!t) return;
		let n = document.activeElement === t;
		t.focus(), n && this.placeCaretAtEnd(t);
	}
	bindRoot() {
		let e = this.mei.nodeData;
		this.root !== e && (this.root = e), mi(e);
	}
	byId(e) {
		return l(e, this.root);
	}
	isRoot(e) {
		return this.root.id === e;
	}
	parentOf(e) {
		return this.byId(e)?.parent ?? null;
	}
	prevSiblingOf(e) {
		let t = this.byId(e), n = t?.parent?.children;
		if (!t || !n) return null;
		let r = n.indexOf(t);
		return r > 0 ? n[r - 1] : null;
	}
	pathTo(e) {
		let t = [], n = this.byId(e);
		for (; n && (t.unshift({
			id: n.id,
			topic: n.topic
		}), n.id !== this.root.id);) n = n.parent ?? null;
		return t;
	}
	meiEle(e) {
		try {
			return this.mei.findEle(e);
		} catch {
			return null;
		}
	}
	requestSync = () => {
		this.suppressSync || (this.syncDirty = !1, this.rerenderFromMei());
	};
	scheduleSync = () => {
		this.suppressSync || (this.syncDirty = !0, !this.syncQueued && (this.syncQueued = !0, queueMicrotask(() => {
			this.syncQueued = !1, this.syncDirty && (this.syncDirty = !1, this.rerenderFromMei());
		})));
	};
	rerenderFromMei() {
		if (this.suppressSync) return;
		this.bindRoot(), this.zoomedId && !this.byId(this.zoomedId) && (this.zoomedId = null), this.flushEditingText();
		let e = this.editingId ? this.views.get(this.editingId) : null;
		this.openMenuId = null, this.render(), this.editingId && this.views.get(this.editingId) !== e && (this.editingId = null), this.emitChange();
	}
	emitChange() {
		this.onChange?.(this.getData());
	}
	flushEditingText() {
		let e = this.liveEditingText();
		if (!e) return;
		let t = this.byId(e.id);
		t && t.topic !== e.text && this.setNodeTopicBound(e.id, e.text);
	}
	setNodeTopicBound(e, t) {
		let n = this.meiEle(e);
		if (n) {
			this.suppressSync = !0;
			try {
				this.mei.reshapeNode(n, { topic: t });
			} finally {
				this.suppressSync = !1;
			}
		}
	}
	expandBound(e, t) {
		let n = this.meiEle(e);
		n && this.mei.expandNode(n, t);
	}
	applyOperation(e) {
		if (this.readonly || this.isRoot(e.id)) return;
		this.flushEditingText();
		let t = this.meiEle(e.id);
		if (!t) return;
		let n = e.type === "addSibling" || e.type === "addSiblingBefore" ? m() : null, r = n ? {
			id: n,
			topic: e.newNodeContent ?? "",
			children: []
		} : void 0;
		switch (e.type) {
			case "addSibling":
				this.mei.insertSibling("after", t, r);
				break;
			case "addSiblingBefore":
				this.mei.insertSibling("before", t, r);
				break;
			case "indent": {
				let n = this.prevSiblingOf(e.id), r = n ? this.meiEle(n.id) : null;
				r && this.mei.moveNodesIn([t], r);
				break;
			}
			case "outdent": {
				let n = this.parentOf(e.id), r = n && !this.isRoot(n.id) ? this.meiEle(n.id) : null;
				r && this.mei.moveNodesAfter([t], r);
				break;
			}
			case "moveUp":
				this.mei.moveUpNode(t);
				break;
			case "moveDown":
				this.mei.moveDownNode(t);
				break;
			case "moveTo": {
				let n = e.targetId ? this.meiEle(e.targetId) : null;
				if (!n || this.isRoot(e.targetId) && e.dropPosition !== "inside") break;
				e.dropPosition === "before" ? this.mei.moveNodesBefore([t], n) : e.dropPosition === "after" ? this.mei.moveNodesAfter([t], n) : this.mei.moveNodesIn([t], n);
				break;
			}
		}
		n ? this.focusItem(n) : e.shouldFocusCurrent && this.focusItem(e.id);
	}
	deleteItem(e) {
		if (this.readonly || this.isRoot(e)) return;
		let t = this.getTopicEl(e), n = null;
		if (t) {
			let r = Array.from(this.itemsEl.querySelectorAll("[data-outline-item]")), i = r.indexOf(t);
			n = i > 0 ? r[i - 1].getAttribute("data-item-id") : this.parentOf(e)?.id ?? null;
		}
		this.flushEditingText();
		let r = this.meiEle(e);
		r && (this.mei.removeNodes([r]), n && this.focusItem(n));
	}
	render() {
		this.zoomedId && !this.byId(this.zoomedId) && (this.zoomedId = null), this.renderBreadcrumb();
		let e = this.zoomedId ? this.byId(this.zoomedId) : null, t = e ? e.children : [this.root];
		this.seen.clear();
		let n = null;
		for (let e of t) n = this.syncItem(e, 0, this.zoomedId ?? void 0, t.length, this.itemsEl, n);
		this.unmountUnseen();
	}
	renderBreadcrumb() {
		let e = this.zoomedId ? this.pathTo(this.zoomedId) : [], t = `${this.fileName ?? ""}\u0000${e.map((e) => `${e.id}:${e.topic}`).join("\0")}`;
		if (t === this.breadcrumbSig) return;
		this.breadcrumbSig = t, this.breadcrumbEl.innerHTML = "";
		let n = document.createElement("button");
		n.className = "breadcrumb-item breadcrumb-root", n.innerHTML = `${$("home")}<span class="breadcrumb-text">${this.escapeText(this.fileName ?? "")}</span>`, n.addEventListener("click", () => this.zoomTo(null)), this.breadcrumbEl.appendChild(n), e.forEach((t, n) => {
			let r = document.createElement("span");
			r.className = "breadcrumb-segment";
			let i = n === e.length - 1, a = this.escapeText(t.topic || this.i18n.untitled);
			if (i) r.innerHTML = `<span class="breadcrumb-separator">/</span><span class="breadcrumb-item breadcrumb-current">${a}</span>`;
			else {
				let e = document.createElement("button");
				e.className = "breadcrumb-item", e.innerHTML = a, e.addEventListener("click", () => this.zoomTo(t.id)), r.innerHTML = "<span class=\"breadcrumb-separator\">/</span>", r.appendChild(e);
			}
			this.breadcrumbEl.appendChild(r);
		});
	}
	syncItem(e, t, n, r, i, a) {
		let o = this.views.get(e.id);
		o ? this.patchItemView(o, e, t, n, r) : (o = this.createItemView(e, t, n, r), this.views.set(e.id, o));
		let s = a ? a.nextSibling : i.firstChild;
		if (s !== o.container && i.insertBefore(o.container, s), this.seen.add(e.id), e.expanded !== !1) {
			let n = o.wrapper;
			for (let r of e.children) n = this.syncItem(r, t + 1, e.id, e.children.length, o.container, n);
		}
		return o.container;
	}
	unmountUnseen() {
		for (let [e, t] of this.views) this.seen.has(e) || (t.container.remove(), this.views.delete(e), this.openMenuId === e && (this.openMenuId = null));
	}
	createItemView(e, t, n, r) {
		let i = document.createElement("div");
		i.className = "outline-item-container", i.dataset.itemId = e.id, this.readonly && (i.style.pointerEvents = "none");
		let a = null;
		t > 0 && (a = document.createElement("div"), a.className = "outline-item-vertical-line", a.style.left = `${t * 24 - 13}px`, a.style.height = "100%", i.appendChild(a));
		let o = document.createElement("div");
		o.className = "outline-item-wrapper", o.dataset.itemId = e.id, o.style.marginLeft = `${t * 24}px`, i.appendChild(o);
		let s = document.createElement("div");
		s.className = "outline-item-front";
		let c = document.createElement("div");
		c.className = `outline-item-dot${this.readonly ? "" : " outline-item-dot-zoomable"}`, c.title = this.i18n.zoomInAndDrag, this.readonly || (c.draggable = !0), s.appendChild(c), o.appendChild(s);
		let l = document.createElement("div");
		l.className = "outline-item-topic", l.dataset.outlineItem = "", l.dataset.itemId = e.id, this.readonly || (l.contentEditable = "plaintext-only"), this.writeTopicHtml(l, e.topic, e), o.appendChild(l);
		let u = document.createElement("div");
		u.className = "outline-item-btn-group";
		let d = null, f = null;
		this.readonly || (d = document.createElement("div"), d.className = "outline-item-menu-wrapper", f = document.createElement("button"), f.className = "outline-item-menu-btn", f.title = this.i18n.menuTitle, f.draggable = !1, f.innerHTML = $("ellipsis", 12), d.appendChild(f), u.appendChild(d));
		let p = document.createElement("button");
		return p.className = "outline-item-collapse-btn", p.dataset.state = e.children.length === 0 ? "hidden" : e.expanded === !1 ? "collapsed" : "expanded", p.innerHTML = $(e.expanded === !1 ? "chevronRight" : "chevronDown"), u.appendChild(p), o.appendChild(u), {
			container: i,
			wrapper: o,
			line: a,
			dot: c,
			topic: l,
			btnGroup: u,
			menuWrapper: d,
			menuBtn: f,
			dropdown: null,
			menuOpen: !1,
			collapse: p,
			topicText: e.topic,
			topicDirty: !1,
			item: e,
			level: t,
			parentId: n,
			siblingCount: r
		};
	}
	patchItemView(e, t, n, r, i) {
		let a = e.level !== n;
		e.item = t, e.level = n, e.parentId = r, e.siblingCount = i, a && (e.wrapper.style.marginLeft = `${n * 24}px`, e.line && (e.line.style.left = `${n * 24 - 13}px`)), this.editingId !== t.id && (e.topicDirty || e.topicText !== t.topic) && (this.writeTopicHtml(e.topic, t.topic, t), e.topicText = t.topic, e.topicDirty = !1);
		let o = t.children.length === 0 ? "hidden" : t.expanded === !1 ? "collapsed" : "expanded";
		e.collapse.dataset.state !== o && (e.collapse.dataset.state = o, e.collapse.innerHTML = $(t.expanded === !1 ? "chevronRight" : "chevronDown")), this.syncDropdown(e);
	}
	syncDropdown(e) {
		let t = !!e.menuWrapper && this.openMenuId === e.item.id;
		t && !e.dropdown ? (e.dropdown = this.createDropdown(e), e.menuWrapper.appendChild(e.dropdown)) : !t && e.dropdown && (e.dropdown.remove(), e.dropdown = null), e.menuOpen !== t && (e.wrapper.classList.toggle("menu-open", t), e.menuOpen = t);
	}
	createDropdown(e) {
		let t = document.createElement("div");
		t.className = "outline-item-menu-dropdown";
		let n = (e, n, r, i = !1) => {
			let a = document.createElement("button");
			a.className = `outline-item-menu-item${i ? " outline-item-menu-item-danger" : ""}`, a.dataset.action = r, a.innerHTML = `${$(n, 12)}<span>${e}</span>`, t.appendChild(a);
		};
		return n(this.i18n.outdent, "arrowLeft", "outdent"), n(this.i18n.indent, "arrowRight", "indent"), (e.level > 0 || e.siblingCount > 1) && n(this.i18n.delete, "trash", "delete", !0), t;
	}
	toggleMenu(e) {
		this.setOpenMenu(this.openMenuId === e ? null : e);
	}
	setOpenMenu(e) {
		let t = this.openMenuId;
		if (t !== e) {
			if (this.openMenuId = e, t) {
				let e = this.views.get(t);
				e && this.syncDropdown(e);
			}
			if (e) {
				let t = this.views.get(e);
				t && this.syncDropdown(t);
			}
		}
	}
	runMenuAction(e) {
		let t = this.openMenuId;
		if (!t) return;
		let n = this.views.get(t);
		if (!n) return;
		let { item: r, level: i, siblingCount: a } = n;
		this.setOpenMenu(null), e === "outdent" ? this.applyOperation({
			type: "outdent",
			id: r.id,
			shouldFocusCurrent: !0
		}) : e === "indent" ? this.applyOperation({
			type: "indent",
			id: r.id,
			shouldFocusCurrent: !0
		}) : e === "delete" && (i > 0 || a > 1) && this.deleteItem(r.id);
	}
	handleDragStart = (e) => {
		let t = e.target;
		if (!t.closest?.(".outline-item-dot")) return;
		let n = t.closest(".outline-item-container"), r = n?.dataset.itemId;
		!n || !r || (e.stopPropagation(), this.draggedId = r, this.draggedContainer = n, e.dataTransfer && (e.dataTransfer.effectAllowed = "move"), n.style.opacity = "0.4");
	};
	handleDragEnd = () => {
		this.clearDropIndicator(), this.draggedId = null, this.draggedContainer &&= (this.draggedContainer.style.opacity = "", null);
	};
	handleDragOver = (e) => {
		let t = e.target.closest?.(".outline-item-wrapper");
		if (!t) return;
		e.stopPropagation(), e.preventDefault();
		let n = () => t.classList.remove("drag-over", "drag-over-bottom", "drag-over-inside"), r = this.views.get(t.dataset.itemId ?? "");
		if (!r || !this.draggedId || this.draggedId === r.item.id) {
			n();
			return;
		}
		let i = t.closest(".outline-item-container");
		if (!this.draggedContainer || !i || this.draggedContainer.contains(i)) {
			n(), e.dataTransfer && (e.dataTransfer.dropEffect = "none");
			return;
		}
		e.dataTransfer && (e.dataTransfer.dropEffect = "move");
		let a = t.getBoundingClientRect(), o = e.clientY - a.top, s = o < a.height * .25 ? "before" : o > a.height * .75 ? "after" : "inside";
		(this.dropIndicator?.el !== t || this.dropIndicator.position !== s) && (this.clearDropIndicator(), t.classList.add(s === "before" ? "drag-over" : s === "after" ? "drag-over-bottom" : "drag-over-inside"), this.dropIndicator = {
			el: t,
			position: s
		});
	};
	handleDragLeave = (e) => {
		let t = e.target.closest?.(".outline-item-wrapper");
		t && (e.stopPropagation(), t.contains(e.relatedTarget) || t.classList.remove("drag-over", "drag-over-bottom", "drag-over-inside"));
	};
	handleDrop = (e) => {
		let t = e.target.closest?.(".outline-item-wrapper");
		if (!t) return;
		e.preventDefault(), e.stopPropagation();
		let n = this.dropIndicator?.el === t ? this.dropIndicator.position : null;
		this.clearDropIndicator();
		let r = this.views.get(t.dataset.itemId ?? ""), i = this.draggedId;
		!r || !i || i === r.item.id || !n || this.applyOperation({
			type: "moveTo",
			id: i,
			targetId: r.item.id,
			dropPosition: n,
			shouldFocusCurrent: !0
		});
	};
	clearDropIndicator() {
		this.dropIndicator &&= (this.dropIndicator.el.classList.remove("drag-over", "drag-over-bottom", "drag-over-inside"), null);
	}
	writeTopicHtml(e, t, n) {
		this.markdown ? e.innerHTML = this.markdown(t, n) : e.textContent = t;
	}
	escapeText(e) {
		let t = document.createElement("div");
		return t.textContent = e, t.innerHTML;
	}
	getTopicEl(e) {
		return this.itemsEl.querySelector(`[data-outline-item][data-item-id="${CSS.escape(e)}"]`);
	}
	liveEditingText() {
		if (!this.editingId) return null;
		let e = this.getTopicEl(this.editingId);
		return e ? {
			id: this.editingId,
			text: e.textContent ?? ""
		} : null;
	}
	handleFocusIn = (e) => {
		let t = e.target;
		if (!t.matches?.("[data-outline-item]")) return;
		let n = t.getAttribute("data-item-id"), r = this.byId(n);
		if (!r) return;
		this.editingId = n, t.textContent = r.topic;
		let i = this.views.get(n);
		i && (i.topicDirty = !0), this.placeCaretAtEnd(t);
	};
	placeCaretAtEnd(e) {
		let t = document.createRange();
		t.selectNodeContents(e), t.collapse(!1);
		let n = window.getSelection();
		n?.removeAllRanges(), n?.addRange(t);
	}
	markTopicClean(e, t) {
		let n = this.views.get(e);
		n && (n.topicText = t, n.topicDirty = !1);
	}
	handleFocusOut = (e) => {
		let t = e.target;
		if (!t.matches?.("[data-outline-item]")) return;
		let n = t.getAttribute("data-item-id");
		if (this.editingId !== n) return;
		this.editingId = null;
		let r = t.textContent ?? "", i = this.byId(n);
		i && i.topic !== r && this.setNodeTopicBound(n, r);
		let a = this.byId(n);
		a && this.writeTopicHtml(t, a.topic, a), this.markTopicClean(n, a?.topic ?? r);
	};
	handleCompositionEnd = () => {
		this.compositionJustEnded = !0, setTimeout(() => {
			this.compositionJustEnded = !1;
		}, 0);
	};
	handleTopicKeydown = (e) => {
		if (e.isComposing || e.keyCode === 229 || this.compositionJustEnded && (e.key === "Enter" || e.key === "Escape")) return;
		let t = e.target.closest?.("[data-outline-item]");
		if (!t || this.readonly) return;
		let n = t.getAttribute("data-item-id"), r = t.textContent?.trim();
		if (e.key === "ArrowUp" && e.altKey) e.preventDefault(), this.applyOperation({
			type: "moveUp",
			id: n,
			shouldFocusCurrent: !0
		});
		else if (e.key === "ArrowDown" && e.altKey) e.preventDefault(), this.applyOperation({
			type: "moveDown",
			id: n,
			shouldFocusCurrent: !0
		});
		else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
			e.preventDefault();
			let n = Array.from(this.itemsEl.querySelectorAll("[data-outline-item]")), r = n.indexOf(t);
			if (r === -1) return;
			let i = n[r + (e.key === "ArrowUp" ? -1 : 1)];
			i && (t.blur(), i.focus());
		} else if (e.key === "Enter") {
			if (e.preventDefault(), this.isRoot(n)) return;
			if (e.shiftKey) {
				this.applyOperation({
					type: "addSiblingBefore",
					id: n
				});
				return;
			}
			let r = t.textContent ?? "", i = window.getSelection(), a = r.length;
			if (i && i.rangeCount > 0) {
				let e = i.getRangeAt(0), n = e.cloneRange();
				n.selectNodeContents(t), n.setEnd(e.endContainer, e.endOffset), a = n.toString().length;
			}
			let o = r.substring(0, a), s = r.substring(a);
			if (o.trim() === "" && s.trim() === "") this.applyOperation({
				type: "outdent",
				id: n,
				shouldFocusCurrent: !0
			});
			else if (s.trim() !== "") {
				let e = this.meiEle(n);
				if (!e) return;
				let r = m(), i = this.byId(n);
				t.textContent = o, o !== (i?.topic ?? "") && this.setNodeTopicBound(n, o), this.mei.insertSibling("after", e, {
					id: r,
					topic: s,
					children: []
				}), this.focusItem(r);
			} else this.applyOperation({
				type: "addSibling",
				id: n
			});
		} else e.key === "Tab" ? (e.preventDefault(), this.applyOperation({
			type: e.shiftKey ? "outdent" : "indent",
			id: n,
			shouldFocusCurrent: !0
		})) : e.key === "Backspace" && r === "" && !this.isRoot(n) && (e.preventDefault(), this.deleteItem(n));
	};
	handleClick = (e) => {
		let t = e.target;
		if (!t.closest || t.closest(".breadcrumb-item")) return;
		let n = t.closest(".outline-item-container")?.dataset.itemId, r = t.closest(".outline-item-menu-item");
		if (r) {
			e.stopPropagation(), this.runMenuAction(r.dataset.action ?? "");
			return;
		}
		if (t.closest(".outline-item-menu-btn")) {
			e.stopPropagation(), n && this.toggleMenu(n);
			return;
		}
		if (t.closest(".outline-item-collapse-btn")) {
			e.stopPropagation();
			let t = n ? this.views.get(n) : void 0;
			t && this.expandBound(t.item.id, t.item.expanded === !1);
			return;
		}
		if (t.closest(".outline-item-dot")) {
			e.stopPropagation(), n && this.zoomTo(n);
			return;
		}
		this.setOpenMenu(null);
	};
	handleDocumentMousedown = (e) => {
		this.openMenuId && (e.target.closest?.(".outline-item-menu-wrapper") || this.setOpenMenu(null));
	};
	handleGlobalKeydown = (e) => {
		if (this.mei.container?.contains(e.target)) return;
		let t = document.activeElement, n = !!t && (t.getAttribute("contenteditable") === "true" || t.isContentEditable), r = !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA"), i = e.metaKey || e.ctrlKey, a = e.key.toLowerCase();
		if (n && i && a === "z" && !e.shiftKey) {
			e.preventDefault();
			let n = t.textContent || "", r = !1;
			try {
				r = document.execCommand("undo");
			} catch {
				r = !1;
			}
			setTimeout(() => {
				let e = t.textContent || "";
				(!r || n === e) && this.mei.undo();
			}, 0);
			return;
		}
		r || n || (i && a === "z" && !e.shiftKey ? (e.preventDefault(), this.mei.undo()) : i && (a === "y" || a === "z" && e.shiftKey) && (e.preventDefault(), this.mei.redo()));
	};
	zoomTo(e) {
		this.setOpenMenu(null), this.zoomedId = e, this.syncDirty = !1, this.render();
	}
}, gi = class {
	static LEFT = 0;
	static RIGHT = 1;
	static SIDE = 2;
	static DOWN = 3;
	static THEME = o;
	static DARK_THEME = s;
	static version = ci;
	static E = se;
	static new = (e) => ({ nodeData: {
		id: m(),
		topic: e || "new topic",
		children: []
	} });
	get currentNode() {
		return this.currentNodes[this.currentNodes.length - 1];
	}
	constructor({ el: e, direction: t, rtl: n, editable: r, contextMenu: i, toolBar: a, keypress: c, mouseSelectionButton: l, selectionContainer: u, before: d, newTopicName: f, allowUndo: p, generateMainBranch: m, generateSubBranch: h, overflowHidden: g, compact: _, theme: v, alignment: y, scaleSensitivity: b, scaleMax: x, scaleMin: S, handleWheel: C, markdown: w, imageProxy: T, pasteHandler: E, mobileMultiSelect: D }) {
		let O = null, k = Object.prototype.toString.call(e);
		if (k === "[object HTMLDivElement]" ? O = e : k === "[object String]" && (O = document.querySelector(e)), !O) throw Error("MindElixir: el is not a valid element");
		O.style.position = "relative", O.innerHTML = "", this.el = O, this.disposable = [], this.pluginsInitialized = !1, this.before = d || {}, this.newTopicName = f || "New Node", this.contextMenu = i ?? !0, this.toolBar = a ?? !0, this.keypress = c ?? !0, this.mouseSelectionButton = l ?? 0, this.direction = t ?? 1, this.rtl = n ?? !1, this.editable = r ?? !0, this.allowUndo = p ?? !0, this.scaleSensitivity = b ?? .1, this.scaleMax = x ?? 1.4, this.scaleMin = S ?? .2, this.generateMainBranch = m || Hn, this.generateSubBranch = h || Un, this.overflowHidden = g ?? !1, this.compact = _ ?? !1, this.alignment = y ?? "root", this.handleWheel = C ?? !0, this.markdown = w || void 0, this.imageProxy = T || void 0, this.currentNodes = [], this.currentArrow = null, this.currentSummary = null, this.currentGroup = null, this.scaleVal = 1, this.tempDirection = null, this.mobileMultiSelect = D ?? !1, this.panHelper = li(this), this.bus = Vt(), this.container = document.createElement("div"), this.selectionContainer = u || this.container, this.container.className = this.rtl ? "map-container rtl" : "map-container";
		let A = window.matchMedia("(prefers-color-scheme: dark)");
		this.theme = v || (A.matches ? s : o);
		let j = document.createElement("div");
		j.className = "map-canvas", this.map = j, this.container.setAttribute("tabindex", "0"), this.container.appendChild(this.map), this.el.appendChild(this.container), this.nodes = document.createElement("div"), this.nodes.className = "me-nodes", this.lines = V("lines"), this.summarySvg = V("summary"), this.groupSvg = V("groups"), this.linkController = V("linkcontroller"), this.P2 = document.createElement("div"), this.P3 = document.createElement("div"), this.P2.className = this.P3.className = "circle", this.P2.style.display = this.P3.style.display = "none", this.line1 = Ut(), this.line2 = Ut(), this.linkController.appendChild(this.line1), this.linkController.appendChild(this.line2), this.arrowSvg = V("topiclinks"), this.labelContainer = document.createElement("div"), this.labelContainer.className = "label-container", this.map.appendChild(this.nodes), this.overflowHidden ? this.container.style.overflow = "hidden" : this.disposable.push(Bt(this)), E && (this.pasteHandler = E);
	}
};
Object.assign(gi.prototype, si);
//#endregion
module.exports = { "DARK_THEME": s, "DOWN": a, "HistoryStack": gn, "LEFT": n, "Outliner": hi, "RIGHT": r, "SIDE": i, "THEME": o, "default": gi, "generateUUID": m };

};

function __resolve(from, spec) {
  var stack = from.split('/').slice(0, -1);
  spec.split('/').forEach(function (s) { if (s === '.' || s === '') return; if (s === '..') stack.pop(); else stack.push(s); });
  var joined = stack.join('/');
  var candidates = [joined, joined + '.js', joined + '.jsx', joined + '/index.js'];
  for (var c = 0; c < candidates.length; c++) if (__CODE__[candidates[c]]) return candidates[c];
  return joined;
}
function __load(id) {
  if (__MODS[id]) return __MODS[id].exports;
  if (!__CODE__[id]) throw new Error('module not found: ' + id);
  var module = { exports: {} };
  __MODS[id] = module;
  var req = function (spec) {
    if (spec === 'react' || spec === 'react-dom') return require(spec);
    return __load(__resolve(id, spec));
  };
  __CODE__[id](module, module.exports, req);
  return module.exports;
}

window.__DSH_MINDE_MINDELIXIR__ = (function () { var m = __load('mind-elixir'); return m.default || m; })();
(function () { try { Object.assign(window.__DSH_MINDE_MINDELIXIR__, __load('mind-elixir')); } catch (e) {} })();

(function () {
  if (typeof document === 'undefined') return;
  var tagId = "dsh-ym-mindmap-dev/MindElixir.css";
  if (document.querySelector('style[data-plugin-css="' + tagId + '"]')) return;
  var tag = document.createElement('style');
  tag.dataset.plugin = "dsh-ym-mindmap-dev";
  tag.dataset.pluginCss = tagId;
  tag.textContent = ".map-container{--me-md-accent:var(--selected);--me-md-heading:var(--selected);direction:ltr}.map-container p{margin:0}.map-container{-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none;touch-action:none;outline:none;width:100%;height:100%;font-family:system-ui,-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Noto Sans,Ubuntu,Cantarell,Helvetica Neue,sans-serif;font-size:16px;overflow:hidden}.map-container *{box-sizing:border-box}.map-container::-webkit-scrollbar{width:0;height:0}.map-container .selected{outline:2px solid var(--selected);outline-offset:1px}.map-container.space-pressed,.map-container.space-pressed *{cursor:grab!important}.map-container.space-pressed:active,.map-container.space-pressed:active *{cursor:grabbing!important}.map-container .hyper-link{margin-left:.3em;text-decoration:none}.map-container .me-main>.me-wrapper>.me-parent>.me-epd{top:calc(50% - 9px)}.map-container .me-epd{top:calc(100% - 9px)}.map-container .lhs{direction:rtl}.map-container .lhs>.me-wrapper>.me-parent>.me-epd{left:-10px}.map-container .lhs .me-epd{left:5px}.map-container .lhs .me-tpc{direction:ltr}.map-container .rhs>.me-wrapper>.me-parent>.me-epd{right:-10px}.map-container .rhs .me-epd{right:5px}.map-container .me-nodes.down{flex-direction:column}.map-container .me-nodes.down .me-main{flex-direction:row;justify-content:center;align-items:flex-start;display:flex}.map-container .me-nodes.down>.me-main>.me-wrapper{margin:var(--main-gap-x) var(--main-gap-y)}.map-container .me-nodes.down .me-wrapper{flex-direction:column;align-items:center;display:flex}.map-container .me-nodes.down .me-children{margin-top:var(--node-gap-x);flex-direction:row;justify-content:center;align-items:flex-start;display:flex}.map-container .me-nodes.down .me-parent{padding:0 var(--node-gap-y);margin:0}.map-container .me-nodes.down .me-children .me-parent>.me-tpc{border:1px solid var(--main-color);background-color:var(--main-bgcolor);border-radius:6px;padding:6px 12px}.map-container .me-nodes.down .me-epd,.map-container .me-nodes.down>.me-main>.me-wrapper>.me-parent>.me-epd{top:calc(100% - 9px);left:calc(50% - 9px);right:auto}.map-container .me-nodes.down .insert-preview.before{width:14px;height:100%;top:0;left:-14px}.map-container .me-nodes.down .insert-preview.after{width:14px;height:100%;top:0;left:auto;right:-14px}.map-container{background-color:var(--bgcolor)}.map-container .map-canvas{pointer-events:none;-webkit-user-select:none;user-select:none;width:fit-content;position:relative;transform:scale(1)}.map-container .map-canvas .me-nodes{width:max-content;height:max-content;padding:var(--map-padding);justify-content:center;align-items:center;display:flex;position:relative}.map-container .me-main>.me-wrapper{margin:var(--main-gap-y) var(--main-gap-x);position:relative}.map-container .me-main>.me-wrapper>.me-parent{margin:10px;padding:0}.map-container .me-main>.me-wrapper>.me-parent>.me-tpc{border-radius:var(--main-radius);background-color:var(--main-bgcolor);border:var(--main-border,2px solid var(--main-color));color:var(--main-color);padding:8px 25px}.map-container .me-wrapper{width:fit-content;display:block}.map-container .me-children,.map-container .me-parent{vertical-align:middle;display:inline-block}.map-container .me-root{z-index:10;margin:45px 0;position:relative}.map-container .me-root .me-tpc{color:var(--root-color);border-radius:var(--root-radius);border:var(--root-border-color) 2px solid;background-color:var(--root-bgcolor);padding:10px 30px;font-size:25px}.map-container .me-parent{cursor:pointer;padding:6px var(--node-gap-x);margin-top:var(--node-gap-y);z-index:10;position:relative}.map-container .me-parent .me-tpc{color:var(--color);padding:var(--topic-padding);border-radius:3px;position:relative}.map-container .me-parent .me-tpc .insert-preview{z-index:9;width:100%;position:absolute;left:0}.map-container .me-parent .me-tpc .show{pointer-events:none;opacity:.7;background:#7ad5ff;border-radius:3px}.map-container .me-parent .me-tpc .before{height:14px;top:-14px}.map-container .me-parent .me-tpc .in{height:100%;top:0}.map-container .me-parent .me-tpc .after{height:14px;bottom:-14px}.map-container .me-parent .me-epd{opacity:.8;pointer-events:all;z-index:9;background-image:url(data:image/svg+xml;base64,PD94bWwgdmVyc2lvbj0iMS4wIiBzdGFuZGFsb25lPSJubyI/PjwhRE9DVFlQRSBzdmcgUFVCTElDICItLy9XM0MvL0RURCBTVkcgMS4xLy9FTiIgImh0dHA6Ly93d3cudzMub3JnL0dyYXBoaWNzL1NWRy8xLjEvRFREL3N2ZzExLmR0ZCI+CjxzdmcgdD0iMTY1NjY1NDcxNzI0MiIgY2xhc3M9Imljb24iIHZpZXdCb3g9IjAgMCAxMDI0IDEwMjQiIHZlcnNpb249IjEuMSIKICAgIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIKICAgIHhtbG5zOnhsaW5rPSJodHRwOi8vd3d3LnczLm9yZy8xOTk5L3hsaW5rIiB3aWR0aD0iMjAwIiBoZWlnaHQ9IjIwMCI+CiAgICA8cGF0aCBkPSJNNTEyIDc0LjY2NjY2N0MyNzAuOTMzMzMzIDc0LjY2NjY2NyA3NC42NjY2NjcgMjcwLjkzMzMzMyA3NC42NjY2NjcgNTEyUzI3MC45MzMzMzMgOTQ5LjMzMzMzMyA1MTIgOTQ5LjMzMzMzMyA5NDkuMzMzMzMzIDc1My4wNjY2NjcgOTQ5LjMzMzMzMyA1MTIgNzUzLjA2NjY2NyA3NC42NjY2NjcgNTEyIDc0LjY2NjY2N3oiIHN0cm9rZS13aWR0aD0iNTQiIHN0cm9rZT0nYmxhY2snIGZpbGw9J3doaXRlJyA+PC9wYXRoPgogICAgPHBhdGggZD0iTTY4Mi42NjY2NjcgNDgwaC0xMzguNjY2NjY3VjM0MS4zMzMzMzNjMC0xNy4wNjY2NjctMTQuOTMzMzMzLTMyLTMyLTMycy0zMiAxNC45MzMzMzMtMzIgMzJ2MTM4LjY2NjY2N0gzNDEuMzMzMzMzYy0xNy4wNjY2NjcgMC0zMiAxNC45MzMzMzMtMzIgMzJzMTQuOTMzMzMzIDMyIDMyIDMyaDEzOC42NjY2NjdWNjgyLjY2NjY2N2MwIDE3LjA2NjY2NyAxNC45MzMzMzMgMzIgMzIgMzJzMzItMTQuOTMzMzMzIDMyLTMydi0xMzguNjY2NjY3SDY4Mi42NjY2NjdjMTcuMDY2NjY3IDAgMzItMTQuOTMzMzMzIDMyLTMycy0xNC45MzMzMzMtMzItMzItMzJ6Ij48L3BhdGg+Cjwvc3ZnPg==);background-position:50%;background-repeat:no-repeat;background-size:contain;width:18px;height:18px;position:absolute}.map-container .me-parent .me-epd.minus{opacity:0;transition:opacity .3s;background-image:url(data:image/svg+xml;base64,PD94bWwgdmVyc2lvbj0iMS4wIiBzdGFuZGFsb25lPSJubyI/PjwhRE9DVFlQRSBzdmcgUFVCTElDICItLy9XM0MvL0RURCBTVkcgMS4xLy9FTiIgImh0dHA6Ly93d3cudzMub3JnL0dyYXBoaWNzL1NWRy8xLjEvRFREL3N2ZzExLmR0ZCI+CjxzdmcgdD0iMTY1NjY1NTU2NDk4NSIgY2xhc3M9Imljb24iIHZpZXdCb3g9IjAgMCAxMDI0IDEwMjQiIHZlcnNpb249IjEuMSIKICAgIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIKICAgIHhtbG5zOnhsaW5rPSJodHRwOi8vd3d3LnczLm9yZy8xOTk5L3hsaW5rIiB3aWR0aD0iMjAwIiBoZWlnaHQ9IjIwMCI+CiAgICA8cGF0aCBkPSJNNTEyIDc0LjY2NjY2N0MyNzAuOTMzMzMzIDc0LjY2NjY2NyA3NC42NjY2NjcgMjcwLjkzMzMzMyA3NC42NjY2NjcgNTEyUzI3MC45MzMzMzMgOTQ5LjMzMzMzMyA1MTIgOTQ5LjMzMzMzMyA5NDkuMzMzMzMzIDc1My4wNjY2NjcgOTQ5LjMzMzMzMyA1MTIgNzUzLjA2NjY2NyA3NC42NjY2NjcgNTEyIDc0LjY2NjY2N3oiIHN0cm9rZS13aWR0aD0iNTQiIHN0cm9rZT0nYmxhY2snIGZpbGw9J3doaXRlJyA+PC9wYXRoPgogICAgPHBhdGggZD0iTTY4Mi42NjY2NjcgNTQ0SDM0MS4zMzMzMzNjLTE3LjA2NjY2NyAwLTMyLTE0LjkzMzMzMy0zMi0zMnMxNC45MzMzMzMtMzIgMzItMzJoMzQxLjMzMzMzNGMxNy4wNjY2NjcgMCAzMiAxNC45MzMzMzMgMzIgMzJzLTE0LjkzMzMzMyAzMi0zMiAzMnoiPjwvcGF0aD4KPC9zdmc+)!important}@media (hover:hover){.map-container .me-parent .me-epd.minus:hover{opacity:.8}}@media (hover:none){.map-container .me-parent .me-epd.minus{opacity:.8}}.map-container .icon{vertical-align:-.15em;fill:currentColor;width:1em;height:1em;overflow:hidden}.map-container .lines,.map-container .summary,.map-container .groups,.map-container .subLines,.map-container .topiclinks,.map-container .linkcontroller{width:100%;height:102%;position:absolute;top:0;left:0}.map-container .groups{pointer-events:none;z-index:15}.map-container .groups>.me-group .me-group-rect,.map-container .groups>.me-group .me-group-highlight{pointer-events:none}.map-container .groups>.me-group .me-group-highlight{display:none}.map-container .groups>.me-group .me-group-hotzone{cursor:pointer;pointer-events:stroke}.map-container .groups>.me-group.selected{outline:none}.map-container .groups>.me-group.selected .me-group-highlight{display:block}.map-container .topiclinks,.map-container .linkcontroller,.map-container .summary{pointer-events:none;z-index:20}.map-container .summary>g,.map-container .topiclinks>g{cursor:pointer;pointer-events:stroke;z-index:20}.map-container .label-container{z-index:21}.map-container .lines,.map-container .subLines{pointer-events:none}.map-container #input-box{white-space:pre-wrap;-webkit-user-select:auto;user-select:auto;pointer-events:auto;width:max-content;max-width:35em;color:var(--color);background-color:var(--bgcolor);z-index:100;direction:ltr;border-radius:3px;outline:1px solid #ccc;position:absolute;top:0;left:0}.map-container .me-tpc{white-space:pre-wrap;pointer-events:all;max-width:35em;display:block}.map-container .me-tpc>*{pointer-events:none}.map-container .me-tpc>a,.map-container .me-tpc>iframe{pointer-events:auto}.map-container .me-tpc>.text{display:inline-block}.map-container .me-tpc>.text a{pointer-events:auto}.map-container .me-tpc>img{object-fit:cover;margin-bottom:8px;display:block}.map-container .circle{pointer-events:all;z-index:50;cursor:pointer;background:#757575;border:2px solid #fff;border-radius:100%;width:10px;height:10px;margin-top:-5px;margin-left:-5px;position:absolute}.map-container .circle:before{content:\"\";background:0 0;width:30px;height:30px;position:absolute;top:50%;left:50%;transform:translate(-50%,-50%)}.map-container .tags{direction:ltr;font-size:12px}.map-container .tags span{color:#276f86;background:#d6f0f8;border-radius:3px;margin:4px 4px 0 0;padding:2px 4px;line-height:1.3em;display:inline-block}.map-container .icons{direction:ltr;margin-left:5px;display:inline-block}.map-container .icons span{line-height:1.3em;display:inline-block}.map-container .mind-elixir-ghost{box-sizing:content-box;opacity:.7;background-color:var(--main-bgcolor);border:2px solid var(--main-color);color:var(--main-color);white-space:nowrap;text-overflow:ellipsis;pointer-events:none;z-index:1000;scrollbar-width:none;border-radius:6px;width:fit-content;max-width:200px;padding:8px 16px;display:none;position:absolute;top:0;left:0;overflow:hidden}.map-container .mind-elixir-ghost::-webkit-scrollbar{width:0;height:0;display:none}.map-container .mind-elixir-ghost ::-webkit-scrollbar{width:0;height:0;display:none}.map-container .selection-area{background:#4f90f22d;border:1px solid #4f90f2}.map-container .svg-label{overflow-wrap:break-word;-webkit-hyphens:auto;hyphens:auto;pointer-events:auto;cursor:pointer;z-index:21;width:max-content;max-width:200px;line-height:1.2;position:absolute}.map-container .svg-label:has(.katex){max-width:none}.map-container .svg-label{padding:var(--topic-padding);border-radius:3px}.map-container .svg-label[data-type=arrow]{background-color:var(--main-bgcolor-transparent)}.map-container .svg-label[data-type=group]{border:none;border-radius:4px;padding:0 2px;font-size:12px;font-weight:500;line-height:1.3}.map-container .svg-label[data-type=group].selected{outline:none}.map-container.rtl .me-tpc,.map-container.rtl #input-box,.map-container.rtl .svg-label,.map-container.rtl .mind-elixir-ghost,.map-container.rtl .context-menu .menu-list li,.map-container.rtl .tips{direction:rtl}.map-container.rtl .context-menu .menu-list li span:last-child{float:left}.map-container.rtl .context-menu .key{direction:ltr}.map-container.rtl .hyper-link{margin-left:0;margin-right:.3em}.map-container.rtl .icons{margin-left:0;margin-right:5px}.map-container.rtl .tags{direction:rtl}.map-container.rtl .tags span{margin:4px 0 0 4px}:root{--me-md-accent:#4dc4ff;--me-md-heading:#4dc4ff}.me-md h1{color:var(--me-md-heading);font-size:1.5rem;font-weight:700}.me-md h2{color:var(--me-md-heading);font-size:1.25rem;font-weight:600}.me-md h3{color:var(--me-md-heading);font-size:1.125rem;font-weight:600}.me-md h4{color:var(--me-md-heading);font-size:1rem;font-weight:600}.me-md h5{color:var(--me-md-heading);font-size:.875rem;font-weight:600}.me-md h6{color:var(--me-md-heading);margin:.1rem 0;font-size:.875rem;font-style:italic;font-weight:500}.me-md strong.asterisk-emphasis,.me-md em{color:var(--me-md-accent)}.me-md strong.underscore-emphasis{background:#ffeb3b40;border-radius:.15em;padding:.05em .15em}.me-md a{color:var(--me-md-accent)}.me-md a:hover{color:var(--me-md-accent);text-decoration:underline}.map-container .context-menu{z-index:99;width:100%;height:100%;position:fixed;top:0;left:0}.map-container .context-menu .menu-list{color:var(--panel-color);border-radius:5px;margin:0;padding:0;list-style:none;position:fixed;overflow:hidden;box-shadow:0 12px 15px #0003}.map-container .context-menu .menu-list li{white-space:nowrap;background:var(--panel-bgcolor);border-bottom:1px solid var(--panel-border-color);cursor:pointer;min-width:200px;padding:6px 10px;overflow:hidden}.map-container .context-menu .menu-list li span{line-height:20px}.map-container .context-menu .menu-list li a{color:#333;text-decoration:none}.map-container .context-menu .menu-list li.disabled{display:none}.map-container .context-menu .menu-list li:hover{filter:brightness(.95)}.map-container .context-menu .menu-list li:last-child{border-bottom:0}.map-container .context-menu .menu-list li span:last-child{float:right}.map-container .context-menu .key{color:#333;background-color:#f1f1f1;border-radius:3px;padding:2px 5px;font-size:10px}.map-container .tips{color:var(--panel-color);background:var(--panel-bgcolor);opacity:.8;border-radius:5px;padding:5px 10px;font-weight:700;position:absolute;bottom:28px;left:50%;transform:translate(-50%)}.mind-elixir-toolbar{color:var(--panel-color);background:var(--panel-bgcolor);border-radius:5px;padding:10px;position:absolute;box-shadow:0 1px 2px #0003}.mind-elixir-toolbar svg{display:inline-block}.mind-elixir-toolbar span:active{opacity:.5}.mind-elixir-toolbar.rb{bottom:20px;right:20px}.mind-elixir-toolbar.rb span+span{margin-left:10px}.mind-elixir-toolbar.lt{font-size:20px;top:20px;left:20px}.mind-elixir-toolbar.lt span{display:block}.mind-elixir-toolbar.lt span+span{margin-top:10px}:root{--rol-primary-color:#3b35ab;--rol-danger-color:#ef4444;--rol-header-color:#433f96;--rol-text-disabled:#9ca3af;--rol-border-light:#f3f4f6;--rol-drag-indicator:#e1dcff;--rol-text-color:#1f2937;--rol-bg-color:transparent;--rol-drag-indicator-10:color-mix(in srgb, var(--rol-drag-indicator) 10%, transparent);--rol-drag-indicator-30:color-mix(in srgb, var(--rol-drag-indicator) 30%, transparent)}.dark{--rol-primary-color:#6b9ff3;--rol-danger-color:#f87171;--rol-header-color:#2563eb;--rol-text-disabled:#6b7280;--rol-border-light:#374151;--rol-drag-indicator:#2563eb;--rol-text-color:#f9fafb;--rol-bg-color:transparent;--rol-drag-indicator-10:color-mix(in srgb, var(--rol-drag-indicator) 10%, transparent);--rol-drag-indicator-30:color-mix(in srgb, var(--rol-drag-indicator) 30%, transparent)}.outliner-container{--me-md-accent:var(--rol-primary-color);--me-md-heading:var(--rol-header-color);background-color:var(--rol-bg-color);color:var(--rol-text-color);padding:1.5rem}.outliner-items{flex-direction:column;padding-left:1.25rem;display:flex}.outline-item-container{transition:opacity .2s;position:relative}.outline-item-wrapper.drag-over{position:relative}.outline-item-wrapper.drag-over:before{content:\"\";background-color:var(--rol-drag-indicator);z-index:10;height:2px;position:absolute;top:0;left:0;right:0}.outline-item-wrapper.drag-over-bottom:after{content:\"\";background-color:var(--rol-drag-indicator);z-index:10;height:2px;position:absolute;bottom:0;left:0;right:0}.outline-item-wrapper.drag-over-inside{background-color:var(--rol-drag-indicator-10);box-shadow:0 0 0 2px var(--rol-drag-indicator-30)}.outline-item-vertical-line{border-left:2px solid var(--rol-border-light);position:absolute;top:0;bottom:0;left:0}.outline-item-wrapper{border-radius:.25rem;align-items:baseline;gap:.25rem;padding:.25rem .5rem;display:flex;position:relative}.outline-item-collapse-btn,.outline-item-menu-btn{appearance:none;font:inherit;color:inherit;background-color:#0000;background-image:none;border:0;margin:0;padding:0}.outline-item-collapse-btn{pointer-events:none;cursor:pointer;border-radius:.25rem;justify-content:center;align-items:center;width:1rem;height:1rem;transition:background-color .2s,opacity .2s;display:flex}.outline-item-collapse-btn[data-state=hidden]{display:none}.outline-item-collapse-btn[data-state=expanded]{pointer-events:auto}.outline-item-collapse-btn[data-state=collapsed]{pointer-events:auto;opacity:1;background-color:var(--rol-drag-indicator)}.outline-item-front{flex-shrink:0;width:1rem;height:1rem}.outline-item-topic{cursor:text;outline:none;flex:1;padding:.125rem 0}.outline-item-dot{background-color:var(--rol-primary-color);border-radius:9999px;flex-shrink:0;width:.4rem;height:.4rem;transition:transform .15s,box-shadow .15s;position:absolute;top:15px;left:9px}.outline-item-dot-zoomable{cursor:pointer}.outline-item-dot-zoomable:hover{box-shadow:0 0 0 3px color-mix(in srgb, var(--rol-primary-color) 25%, transparent);transform:scale(1.5)}.outliner-breadcrumb{flex-wrap:wrap;align-items:center;gap:.125rem;padding:0 .25rem .75rem;font-size:.825rem;display:flex}.breadcrumb-segment{align-items:center;gap:.125rem;display:flex}.breadcrumb-separator{color:var(--rol-text-disabled);-webkit-user-select:none;user-select:none;padding:0 .125rem}.breadcrumb-item{cursor:pointer;color:var(--rol-text-disabled);text-overflow:ellipsis;white-space:nowrap;vertical-align:middle;background:0 0;border:none;border-radius:.25rem;align-items:center;gap:.25rem;max-width:180px;padding:.125rem .375rem;font-size:.825rem;transition:color .15s,background-color .15s;display:inline-flex;overflow:hidden}.breadcrumb-item:hover{color:var(--rol-primary-color);background-color:color-mix(in srgb, var(--rol-primary-color) 10%, transparent)}.breadcrumb-root{color:var(--rol-text-disabled);flex-shrink:0}.breadcrumb-current{cursor:default;color:var(--rol-text-color);font-weight:500}.breadcrumb-current:hover{color:var(--rol-text-color);background-color:#0000}.breadcrumb-icon{flex-shrink:0}.breadcrumb-text{text-overflow:ellipsis;white-space:nowrap;overflow:hidden}.outline-item-btn-group{pointer-events:none;justify-content:flex-end;align-items:center;gap:4px;width:36px;display:flex;position:absolute;top:10px;left:-39px}.outline-item-menu-wrapper{transition:opacity .2s;position:relative}.outline-item-menu-btn{cursor:pointer;width:1rem;height:1rem;color:var(--rol-text-color);pointer-events:auto;background:0 0;border:none;border-radius:.25rem;justify-content:center;align-items:center;padding:0;transition:background-color .2s;display:flex}.outline-item-wrapper{--row-control-opacity:0}.outline-item-wrapper:hover,.outline-item-wrapper.menu-open,.outline-item-wrapper:focus-within{--row-control-opacity:1}.outline-item-collapse-btn,.outline-item-menu-wrapper{opacity:var(--row-control-opacity)}.outline-item-wrapper:hover .outline-item-collapse-btn[data-state=expanded],.outline-item-wrapper:hover .outline-item-menu-btn,.outline-item-wrapper:focus-within .outline-item-collapse-btn[data-state=expanded],.outline-item-wrapper:focus-within .outline-item-menu-btn{background-color:var(--rol-drag-indicator)}.outline-item-menu-dropdown{border:1px solid var(--rol-border-light);z-index:100;pointer-events:auto;transform-origin:0 0;background-color:#fff;border-radius:.375rem;flex-direction:column;gap:1px;min-width:110px;padding:.25rem;animation:.12s ease-out outline-menu-in;display:flex;position:absolute;top:calc(100% + 4px);left:0;box-shadow:0 4px 8px -2px #0000001f,0 2px 4px -1px #00000014}@keyframes outline-menu-in{0%{opacity:0;transform:translateY(-4px)scale(.97)}to{opacity:1;transform:none}}@media (prefers-reduced-motion:reduce){.outline-item-menu-dropdown{animation:none}}.dark .outline-item-menu-dropdown{background-color:#1f2937}.outline-item-menu-item{cursor:pointer;text-align:left;width:100%;color:var(--rol-text-color);background:0 0;border:none;border-radius:.25rem;align-items:center;gap:.4rem;padding:.3rem .5rem;font-size:.8rem;transition:background-color .15s;display:flex}.outline-item-menu-item:hover{background-color:var(--rol-border-light)}.outline-item-menu-item-danger{color:var(--rol-danger-color)}.outline-item-topic strong{color:var(--rol-primary-color)}.outline-item-topic a{text-decoration:none}.outline-item-topic p,.outline-item-topic ul,.outline-item-topic ol,.outline-item-topic blockquote,.outline-item-topic pre,.outline-item-topic table{margin:0}.outline-item-topic ul,.outline-item-topic ol{padding-left:1.25rem}.outline-item-topic code{background-color:var(--rol-border-light);border-radius:.25rem;padding:.05em .3em;font-size:.9em}.outline-item-topic pre{background-color:var(--rol-border-light);border-radius:.375rem;padding:.4rem .5rem;overflow:auto}.outline-item-topic pre code{background-color:#0000;padding:0}.outline-item-topic table{border-collapse:collapse;font-size:.9em}.outline-item-topic th,.outline-item-topic td{border:1px solid var(--rol-border-light);padding:.1rem .4rem}.outline-item-topic .katex-display,.outline-item-topic .katex-display>.katex{text-align:left}.outline-item-topic .katex-display{margin:0;display:block}.outline-item-collapse-btn svg,.outline-item-menu-btn svg{width:14px;height:14px}.breadcrumb-item svg{flex-shrink:0;width:14px;height:14px}\n/*$vite$:1*/";
  document.head.appendChild(tag);
})();

module.exports = __load('src/client/index.js');

    return module.exports;
  }
});
