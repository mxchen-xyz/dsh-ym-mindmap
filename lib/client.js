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
  const [expanded, setExpanded] = React.useState({})     // { path: true } 展开着的目录（默认全部折叠）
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
  const toggleDir = (path) => setExpanded((e) => { const n = { ...e }; if (n[path]) delete n[path]; else n[path] = true; return n })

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
    const open = ql ? true : !!expanded[d.path]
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
module.exports = "/* dsh-ym-mindmap — 按 preview HTML 移植的画布样式（原样搬）\r\n   局部变量回退：DSH 有 --dsw-alias-* token，--map-bg 是我们自定义的 */\r\n.dsh-ym-mindmap-root{\r\n  --map-bg: var(--dsw-alias-bg-layer-1, #f6f6f6);\r\n  --node-fg: var(--dsw-alias-label-primary, #444446);\r\n}\r\n/* ---------- 画布 ---------- */\r\n.canvas{position:absolute;inset:0;overflow:hidden;background:var(--map-bg);cursor:grab}\r\n.canvas.grabbing{cursor:grabbing}\r\n.world{position:absolute;left:50%;top:50%;transform-origin:0 0}\r\n.branch{position:absolute;pointer-events:none;overflow:visible}\r\n.lbl{position:absolute;transform:translate(-50%,-50%);font-size:11px;letter-spacing:.06em;color:var(--dsw-alias-label-secondary);text-transform:uppercase;pointer-events:none;opacity:.8}\r\n\r\n/* 节点：XMind 逻辑图风 —— 中心主题蓝块、L1 彩色文字（带序号）、子级纯文字无框 */\r\n.md-node{position:absolute;transform:translate(-50%,-50%);display:flex;align-items:center;justify-content:center;\r\n  padding:2px 4px;border-radius:4px;font-size:13px;line-height:1.4;white-space:nowrap;\r\n  background:transparent;color:var(--node-fg);border:none;\r\n  transition:background .12s ease}\r\n.md-node:hover{background:rgba(120,140,170,.08)}\r\n.md-node.root{background:#3b6fe0;color:#fff;border:none;border-radius:8px;font-size:14px;font-weight:600;padding:6px 12px;box-shadow:0 2px 6px rgba(59,111,224,.28)}\r\n.md-node.lvl1{font-size:13.5px;font-weight:600}\r\n.md-node.leaf{font-size:13px}\r\n.md-node.sel{outline:2px solid #4dc4ff;outline-offset:1px;border-radius:4px}\r\n.md-node .plus,.md-node .mmd-collapse{position:absolute;width:16px;height:16px;border-radius:50%;background:var(--dsw-alias-bg-overlay);border:1.2px solid var(--dsw-alias-border-l2);display:flex;align-items:center;justify-content:center;font-size:11px;line-height:1;cursor:pointer;color:#8a94a6;z-index:2}\r\n.md-node .plus{right:-20px;top:50%;transform:translateY(-50%);opacity:0}\r\n.md-node:hover .plus{opacity:1}\r\n.md-node .mmd-collapse{left:-20px;top:50%;transform:translateY(-50%)}\r\n\r\n/* 文档缩略卡片（挂在 docRef 的节点上，用 dangerouslySetInnerHTML） */\r\n.md-node.docnode{display:block;padding:0;border-radius:14px;white-space:normal;width:212px;overflow:visible;border:1.5px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-overlay)}\r\n.md-node.docnode .hit{cursor:pointer;display:block;border-radius:12px;overflow:hidden}\r\n.md-node.docnode .hdr{display:flex;align-items:center;gap:6px;padding:8px 11px 5px;font-size:12.5px;font-weight:700;color:var(--dsw-alias-label-primary)}\r\n.md-node.docnode .hdr .fn{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\r\n.md-node.docnode .body{padding:0 11px 7px;font-size:11.5px;line-height:1.55;color:#8a93a2;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}\r\n.md-node.docnode .tagrow{display:flex;align-items:center;gap:6px;padding:0 11px 9px}\r\n.badge{font-size:10px;border-radius:5px;padding:1px 6px;line-height:16px}\r\n.badge.local{color:#1d9a62;background:rgba(34,160,107,.1)}\r\n.badge.online{color:#3b6fe0;background:rgba(59,111,224,.1)}\r\n.docnode .stripe{position:absolute;left:0;top:0;bottom:0;width:4px;border-radius:14px 0 0 14px;background:currentColor}\r\n\r\n/* 会话卡片：状态点 + 「正在做什么」 */\r\n.md-node.sessnode{display:block;padding:0;border-radius:14px;white-space:normal;width:228px;border:1.5px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-overlay)}\r\n.md-node.sessnode .hit{cursor:pointer;display:block;padding:8px 11px 7px;border-radius:12px}\r\n.sessnode .top{display:flex;align-items:center;gap:7px;font-size:12.5px;font-weight:700;color:var(--dsw-alias-label-primary)}\r\n.sessnode .top .st{margin-left:auto;font-size:11px;font-weight:600;display:flex;align-items:center;gap:5px}\r\n.sessnode .desc{padding:3px 0 0;font-size:11.5px;color:#8a93a2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\r\n.sessnode .pend{margin:4px 0 0;padding:2px 6px;border-radius:5px;font-size:11.5px;font-weight:600;color:#8a5a00;background:rgba(223,142,29,.14);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\r\n.sessnode .sid{font-size:10.5px;color:#9aa3b2;font-family:ui-monospace,Consolas,monospace;margin-top:3px}\r\n.sessnode.running{box-shadow:inset 3px 0 0 var(--dsw-alias-state-success-primary)}\r\n.sessnode.waiting{box-shadow:inset 3px 0 0 var(--dsw-alias-state-warn-primary)}\r\n.sessnode.idle{box-shadow:inset 3px 0 0 var(--dsw-alias-state-idle-primary)}\r\n.sessnode.error{box-shadow:inset 3px 0 0 var(--dsw-alias-state-error-primary)}\r\n.sessnode.archived{opacity:.45}\r\n\r\n/* 子思维导图节点：缩略图 + AI 摘要 + 点击前往 */\r\n.md-node.mapnode{display:block;padding:0;border-radius:14px;white-space:normal;width:232px;border:1.5px solid #c9d6f5;background:var(--dsw-alias-bg-overlay)}\r\n.md-node.mapnode .hit{cursor:pointer;display:block;border-radius:12px;overflow:hidden}\r\n.mapnode .mmhdr{display:flex;align-items:center;gap:6px;padding:7px 10px 5px;font-size:12.5px;font-weight:700;color:var(--dsw-alias-label-primary)}\r\n.mapnode .mmhdr .micon{width:22px;height:22px;border-radius:5px;background:linear-gradient(135deg,#dfe8ff,#b9ccff);display:inline-flex;align-items:center;justify-content:center;font-size:12px;flex:none}\r\n.mapnode .mmsum{padding:0 10px 6px;font-size:11.5px;line-height:1.5;color:var(--dsw-alias-label-secondary);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}\r\n.mapnode .mmmeta{display:flex;align-items:center;gap:6px;padding:0 10px 8px}\r\n.mapnode .mmbadge{font-size:10px;border-radius:5px;padding:1px 6px;line-height:16px;color:#3b6fe0;background:rgba(59,111,224,.1)}\r\n.mapnode .mmarr{margin-left:auto;font-size:11px;color:#3b6fe0}\r\n.mapnode .thumbsvg{display:block;width:100%;height:44px;border-bottom:1px solid var(--dsw-alias-border-l1);background:linear-gradient(180deg,#f3f7ff,#eef3ff)}\r\n\r\n/* 面包屑（可点：上一级 / 子导图） */\r\n.crumb{display:flex;align-items:center;gap:5px;background:transparent;border:none;border-radius:0;padding:0;font-size:12px;color:var(--dsw-alias-label-primary);white-space:nowrap}\r\n.crumb .cp{cursor:pointer;border:none;background:none;font:inherit;color:var(--dsw-alias-label-secondary);padding:2px 4px;border-radius:5px}\r\n.crumb .cp:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}\r\n.crumb .cp.cur{color:var(--dsw-alias-label-primary);font-weight:600;cursor:default}\r\n.crumb .sep{opacity:.5}\r\n.crumb .file{color:var(--dsw-alias-label-secondary);opacity:.85;font-size:11.5px}\r\n\r\n/* 画布工具条 */\r\n.canvastop{position:absolute;left:16px;top:14px;z-index:5;display:flex;flex-direction:column;align-items:flex-start;gap:6px}\r\n.canvastop .toprow{display:flex;align-items:center;gap:8px}\r\n.canvastop .crumb{background:transparent;border:none;border-radius:0;padding:0;font-size:12px;color:var(--dsw-alias-label-primary)}\r\n.canvastop .crumb b{color:var(--dsw-alias-label-primary)}\r\n.canvastop .crumb .crumb-btn{border:none;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;cursor:pointer;padding:2px 4px;border-radius:5px}\r\n.canvastop .crumb .crumb-btn:hover{background:transparent;color:var(--dsw-alias-label-primary);text-decoration:underline}\r\n.canvastop button{background:var(--dsw-alias-bg-overlay);border:1px solid var(--dsw-alias-border-l1);border-radius:7px;padding:5px 9px;font-size:12px;color:var(--dsw-alias-label-secondary);cursor:pointer}\r\n.canvastop button.primary{background:var(--dsw-alias-brand-primary);color:#fff;border-color:var(--dsw-alias-brand-primary)}\r\n.canvastop .layoutdock{display:flex;flex-direction:column;gap:4px}\r\n.canvastop .layoutdock .layicon{width:30px;height:30px;padding:0;display:flex;align-items:center;justify-content:center;border-radius:7px;line-height:1;background:#fff;color:#8a94a6;border:1px solid var(--dsw-alias-border-l1)}\r\n.canvastop .layoutdock .layicon:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}\r\n.canvastop .layoutdock .layicon.on{background:#fff;color:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);box-shadow:inset 0 0 0 1px var(--dsw-alias-brand-primary)}\r\n.zoomrow{display:inline-flex;align-items:center;gap:4px}\r\n.zoomrow button{background:var(--dsw-alias-bg-overlay);border:1px solid var(--dsw-alias-border-l1);border-radius:6px;width:28px;height:26px;padding:0;cursor:pointer;color:var(--dsw-alias-label-secondary)}\r\n.hintbar{position:absolute;left:50%;bottom:14px;transform:translateX(-50%);font-size:11.5px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-overlay);border:1px solid var(--dsw-alias-border-l1);border-radius:999px;padding:4px 12px;z-index:5;white-space:nowrap}\r\n\r\n/* 右键上下文菜单 v2：分组 + 图标列 + 快捷键 + 危险项 + 二级菜单 */\r\n.ctxmenu{position:fixed;z-index:300;display:none;flex-direction:column;width:276px;background:var(--dsw-alias-bg-overlay);border:1px solid var(--dsw-alias-border-l2);border-radius:10px;padding:5px;box-shadow:0 10px 30px rgba(0,0,0,.18);font-size:12.5px;user-select:none}\r\n.ctxmenu.show{display:flex}\r\n.ctxmenu .ctxhead{display:flex;align-items:center;gap:6px;font-size:11px;color:var(--dsw-alias-label-secondary);padding:6px 9px 4px;border-bottom:1px solid var(--dsw-alias-border-l1);margin-bottom:2px}\r\n.ctxmenu .ctxhead .dot{width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-brand-primary);flex:none}\r\n.ctxmenu .ctxhead .nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\r\n.ctxmenu .ctxgroup{display:flex;flex-direction:column}\r\n.ctxmenu .sep{height:1px;background:var(--dsw-alias-border-l1);margin:4px 6px}\r\n.ctxmenu .mh{font-size:10.5px;color:var(--dsw-alias-label-secondary);opacity:.72;letter-spacing:.04em;padding:5px 9px 2px}\r\n.ctxmenu .mi{display:flex;align-items:center;gap:9px;width:100%;border:none;background:transparent;text-align:left;padding:7px 9px;border-radius:6px;color:var(--dsw-alias-label-primary);font:inherit;cursor:pointer}\r\n.ctxmenu .mi .ic{width:18px;flex:none;text-align:center;font-size:13.5px;line-height:1;color:var(--dsw-alias-label-secondary)}\r\n.ctxmenu .mi .lb{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\r\n.ctxmenu .mi .kb{flex:none;font-size:11px;font-family:Consolas,\"Cascadia Mono\",monospace;color:var(--dsw-alias-label-secondary);opacity:.75}\r\n.ctxmenu .mi .arrow{flex:none;font-size:11px;color:var(--dsw-alias-label-secondary);opacity:.75}\r\n.ctxmenu .mi:hover{background:var(--dsw-alias-bg-layer-2)}\r\n.ctxmenu .mi.accent{color:var(--dsw-alias-brand-primary)}\r\n.ctxmenu .mi.accent .ic{color:var(--dsw-alias-brand-primary)}\r\n.ctxmenu .mi.ai{color:#7a4dd8}\r\n.ctxmenu .mi.ai .ic{color:#7a4dd8}\r\n.ctxmenu .mi.ai:hover{background:color-mix(in srgb,#7a4dd8 12%,transparent)}\r\n.ctxmenu .mi.danger{color:var(--dsw-alias-state-error-primary)}\r\n.ctxmenu .mi.danger .ic{color:var(--dsw-alias-state-error-primary)}\r\n.ctxmenu .mi.danger:hover{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 12%,transparent)}\r\n.ctxmenu .mi.disabled{opacity:.42;cursor:default}\r\n.ctxmenu .mi.disabled:hover{background:transparent}\r\n/* 动作小按钮：图标+文字左右并排、左对齐（同一行横排多个；矮而紧凑） */\r\n.ctxmenu .mmenu-row{display:flex;gap:2px;padding:2px 2px 4px;flex-wrap:wrap}\r\n.ctxmenu .mtile{flex:1 1 auto;min-width:0;display:flex;flex-direction:row;align-items:center;justify-content:flex-start;gap:3px;border:none;background:transparent;border-radius:6px;padding:5px 4px;color:var(--dsw-alias-label-primary);font:inherit;cursor:pointer;white-space:nowrap}\r\n.ctxmenu .mtile:hover{background:var(--dsw-alias-bg-layer-2)}\r\n.ctxmenu .mtile .ti{flex:none;font-size:12px;line-height:1;color:var(--dsw-alias-label-secondary)}\r\n.ctxmenu .mtile .tl{font-size:11px;line-height:1.2;color:var(--dsw-alias-label-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\r\n.ctxmenu .mtile .tn{font-size:10px;line-height:1.2;color:var(--dsw-alias-label-secondary);opacity:.75;white-space:nowrap;flex:none}\r\n.ctxmenu .mtile.accent{color:var(--dsw-alias-brand-primary)}\r\n.ctxmenu .mtile.accent .ti{color:var(--dsw-alias-brand-primary)}\r\n.ctxmenu .mtile.ai{color:#7a4dd8}\r\n.ctxmenu .mtile.ai .ti{color:#7a4dd8}\r\n.ctxmenu .mtile.ai:hover{background:color-mix(in srgb,#7a4dd8 12%,transparent)}\r\n.ctxmenu .mtile.danger{color:var(--dsw-alias-state-error-primary)}\r\n.ctxmenu .mtile.danger .ti{color:var(--dsw-alias-state-error-primary)}\r\n.ctxmenu .mtile.disabled{opacity:.42;cursor:default}\r\n.ctxmenu .mtile.disabled:hover{background:transparent}\r\n.ctxmenu .mtile.on{background:var(--dsw-alias-bg-layer-2)}\r\n/* 节点主题色：点击后在菜单内下方展开（不浮侧边） */\r\n.ctxmenu .ctxpalette{margin:2px 4px 4px;padding:4px 4px 2px;border-top:1px solid var(--dsw-alias-border-l1)}\r\n.ctxmenu .ctxpalette .smh{font-size:10.5px;color:var(--dsw-alias-label-secondary);opacity:.72;padding:3px 5px 2px}\r\n.ctxmenu .ctxswatch{display:flex;flex-wrap:wrap;gap:6px;padding:6px 9px 4px}\r\n.ctxmenu .ctxcolor{width:20px;height:20px;border-radius:50%;display:block;border:2px solid var(--dsw-alias-bg-overlay);box-shadow:0 0 0 1px var(--dsw-alias-border-l2);cursor:pointer;padding:0}\r\n\r\n/* 右侧格式面板（XMind 的「格式」面板，可收起） */\r\n.fmtpanel{position:absolute;right:0;top:0;bottom:0;width:236px;background:var(--dsw-alias-bg-overlay);border-left:1px solid var(--dsw-alias-border-l1);padding:12px;font-size:12px;color:var(--dsw-alias-label-secondary);z-index:4}\r\n.fmtpanel h4{margin:0 0 8px;font-size:12px;color:var(--dsw-alias-label-primary)}\r\n.fmtpanel .sec{margin-bottom:14px}\r\n.fmtpanel .row{display:flex;justify-content:space-between;padding:3px 0}\r\n.fmtpanel .swatch{width:16px;height:16px;border-radius:5px;display:inline-block}\r\n.fmtpanel .k{color:var(--dsw-alias-label-secondary)}\r\n.fmtpanel .pill{display:inline-block;padding:1px 8px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);font-size:11px;margin:2px 3px 0 0}\r\n\r\n/* 弹窗 */\r\n.modal-mask{position:fixed;inset:0;background:rgba(16,18,22,.45);z-index:100;display:none;align-items:center;justify-content:center}\r\n.modal-mask.show{display:flex}\r\n.modal{width:min(720px,86vw);max-height:80vh;background:var(--dsw-alias-bg-overlay);border:1px solid var(--dsw-alias-border-l2);border-radius:14px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 24px 70px rgba(0,0,0,.35)}\r\n.modal .mhdr{display:flex;align-items:center;gap:8px;padding:11px 14px;border-bottom:1px solid var(--dsw-alias-border-l1);font-size:13px;font-weight:600}\r\n.modal .mhdr .path{font-weight:400;color:var(--dsw-alias-label-secondary);font-size:12px}\r\n.modal .mhdr .grow{flex:1}\r\n.modal .mhdr button{border:1px solid var(--dsw-alias-border-l2);border-radius:6px;padding:4px 10px;font-size:12px;background:transparent;color:var(--dsw-alias-label-primary);cursor:pointer}\r\n.modal .mhdr button.primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:#fff}\r\n.modal .segtabs{display:inline-flex;border:1px solid var(--dsw-alias-border-l2);border-radius:7px;overflow:hidden;margin-right:8px}\r\n.modal .segtabs button{border:0;border-radius:0;padding:4px 12px;font-size:12px}\r\n.modal .segtabs button.on{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-weight:600}\r\n.modal .docview{flex:1;min-height:300px;overflow:auto;padding:14px 20px}\r\n.modal .docview h1{font-size:20px;margin:0 0 12px;padding-bottom:6px;border-bottom:1px solid var(--dsw-alias-border-l1)}\r\n.modal .docview h2{font-size:16px;margin:14px 0 6px}\r\n.modal .docview h3{font-size:14px;margin:12px 0 4px}\r\n.modal .docview p{margin:6px 0;line-height:1.7}\r\n.modal .docview ul{margin:4px 0 4px;padding-left:20px}\r\n.modal .docview li{margin:2px 0;line-height:1.6}\r\n.modal .docview code{background:var(--dsw-alias-bg-layer-2);border-radius:4px;padding:1px 5px;font-family:ui-monospace,Consolas,monospace;font-size:12px}\r\n.modal .docview pre{background:var(--dsw-alias-bg-layer-2);border-radius:8px;padding:10px 12px;overflow:auto;font-size:12px}\r\n.modal .docview blockquote{border-left:3px solid var(--dsw-alias-border-l2);margin:6px 0;padding:2px 10px;color:var(--dsw-alias-label-secondary)}\r\n.modal .docview a{color:var(--dsw-alias-brand-primary)}\r\n.modal textarea{flex:1;min-height:300px;border:none;resize:none;padding:14px 16px;font-family:ui-monospace,Consolas,monospace;font-size:12.5px;line-height:1.65;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);outline:none}\r\n.modal .mfoot{display:flex;justify-content:space-between;padding:8px 14px;border-top:1px solid var(--dsw-alias-border-l1);font-size:11.5px;color:var(--dsw-alias-label-secondary)}\r\n\r\n.toast{position:fixed;left:50%;bottom:50px;transform:translateX(-50%);background:#111418;color:#fff;border-radius:8px;padding:8px 16px;font-size:12.5px;z-index:200;opacity:0;pointer-events:none;transition:opacity .2s}\r\n.toast.show{opacity:1}\r\n\r\n/* ── U4 改名框（重做样式） ─────────────────────────────── */\r\n.mmd-rename{display:flex;align-items:center;gap:6px;background:var(--dsw-alias-bg-overlay);border:1px solid var(--dsw-alias-border-l2);border-radius:12px;padding:8px 10px;box-shadow:0 10px 28px rgba(15,23,42,.16);}\r\n.mmd-rename input{flex:1;min-width:170px;font-size:13px;line-height:1.5;padding:6px 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);outline:none;}\r\n.mmd-rename input:focus{border-color:#4dc4ff;box-shadow:0 0 0 2px rgba(77,196,255,.25);}\r\n.mmd-rename button{border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary);border-radius:8px;padding:5px 10px;font-size:12.5px;cursor:pointer;}\r\n.mmd-rename button:first-of-type{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:#fff;}\r\n.mmd-rename button:hover{filter:brightness(.96);}\r\n\r\n/* ── 挂文档 / 绑会话面板（DSH 风格：跟 ctxmenu 一致：bg-overlay + border-l2 + 裸 button hover 高亮） ── */\r\n.mmd-bindpanel{position:fixed;left:50%;top:140px;transform:translateX(-50%);z-index:1200;width:340px;max-height:76vh;display:flex;flex-direction:column;overflow:hidden;background:var(--dsw-alias-bg-overlay);border:1px solid var(--dsw-alias-border-l2);border-radius:10px;padding:4px;box-shadow:0 10px 30px rgba(0,0,0,.22);font-size:12.5px;color:var(--dsw-alias-label-primary)}\r\n.mmd-bindpanel .bp-hdr{padding:6px 10px 4px;font-size:11.5px;font-weight:600;color:var(--dsw-alias-label-secondary)}\r\n.mmd-bindpanel .bp-tabs{display:flex;gap:2px;padding:0 4px 4px}\r\n.mmd-bindpanel .bp-tab{border:none;background:transparent;color:var(--dsw-alias-label-secondary);padding:5px 10px;border-radius:6px;font:inherit;cursor:pointer}\r\n.mmd-bindpanel .bp-tab:hover{background:var(--dsw-alias-bg-layer-2)}\r\n.mmd-bindpanel .bp-tab.on{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-weight:600}\r\n.mmd-bindpanel .bp-list{overflow:auto;max-height:44vh;padding:0 2px}\r\n.mmd-bindpanel .bp-row{display:flex;flex-direction:row;align-items:center;gap:6px;width:100%;border:none;background:transparent;text-align:left;padding:6px 10px;border-radius:6px;font:inherit;color:var(--dsw-alias-label-primary);cursor:pointer}\r\n.mmd-bindpanel .bp-row:hover{background:var(--dsw-alias-bg-layer-2)}\r\n.mmd-bindpanel .bp-row.on{background:var(--dsw-alias-bg-layer-2);font-weight:600}\r\n.mmd-bindpanel .bp-sub{font-size:11px;color:var(--dsw-alias-label-secondary);font-weight:400;flex:none;white-space:nowrap}\r\n.mmd-bindpanel .bp-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\r\n.mmd-bindpanel .bp-dot{display:inline-block;width:6px;height:6px;border-radius:50%;margin-right:5px;background:var(--dsw-alias-state-idle-primary)}\r\n.mmd-bindpanel .bp-dot.running{background:var(--dsw-alias-state-success-primary)}\r\n.mmd-bindpanel .bp-dot.waiting{background:var(--dsw-alias-state-warn-primary)}\r\n.mmd-bindpanel .bp-dot.error{background:var(--dsw-alias-state-error-primary)}\r\n.mmd-bindpanel .bp-empty{padding:8px 10px;color:var(--dsw-alias-label-secondary)}\r\n.mmd-bindpanel .bp-foot{display:flex;justify-content:flex-end;gap:4px;padding:4px;flex:none}\r\n/* 中段滚动容器：节点卡片加进来后面板可能超高 → 滚中段、footer 固定可见 */\r\n.mmd-bindpanel .bp-scroll{flex:1;min-height:0;overflow-y:auto;padding-bottom:2px}\r\n/* 内层树的滚动交给外层统一处理，避免双滚动条 */\r\n.mmd-bindpanel .bp-scroll .bp-tree{max-height:none}\r\n.mmd-bindpanel .bp-scroll .bp-list{max-height:none}\r\n.mmd-bindpanel .bp-btn{border:none;background:transparent;color:var(--dsw-alias-label-primary);padding:5px 10px;border-radius:6px;font:inherit;cursor:pointer}\r\n.mmd-bindpanel .bp-btn:hover{background:var(--dsw-alias-bg-layer-2)}\r\n.mmd-bindpanel .bp-btn.primary{background:var(--dsw-alias-brand-primary);color:#fff}\r\n.mmd-bindpanel .bp-btn:disabled{opacity:.4;cursor:default}\r\n.mmd-bindpanel .bp-input{width:100%;box-sizing:border-box;margin:0 0 4px;padding:6px 10px;border-radius:6px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;outline:none}\r\n.mmd-bindpanel .bp-input:focus{border-color:var(--dsw-alias-brand-primary)}\r\n.mmd-bindpanel .bp-zone{padding:0 2px}\r\n.mmd-bindpanel .bp-card{margin:4px 2px;padding:8px 10px;border-radius:6px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2)}\r\n.mmd-bindpanel .bp-card .bp-ct{font-weight:600}\r\n.mmd-bindpanel .bp-card .bp-cs{font-size:11.5px;color:var(--dsw-alias-label-secondary);margin-top:2px}\r\n.mmd-bindpanel .bp-meta-row{display:flex;flex-direction:column;gap:3px;margin-top:6px}\r\n.mmd-bindpanel .bp-meta-lbl{font-size:11px;color:var(--dsw-alias-label-secondary)}\r\n.mmd-bindpanel .bp-meta-input{margin:0;resize:vertical}\r\n.mmd-bindpanel .bp-loading{padding:8px 10px;color:var(--dsw-alias-label-secondary)}\r\n/* 挂文件 · 目录树 + 新建 */\r\n.mmd-bindpanel{width:400px}\r\n.mmd-bindpanel .bp-toolbar{display:flex;gap:4px;padding:0 2px 4px}\r\n.mmd-bindpanel .bp-tbtn{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);padding:4px 8px;border-radius:6px;font:inherit;font-size:12px;cursor:pointer}\r\n.mmd-bindpanel .bp-tbtn:hover{background:var(--dsw-alias-bg-layer-2)}\r\n.mmd-bindpanel .bp-tbtn.on{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:#fff}\r\n.mmd-bindpanel .bp-inline-new{display:flex;gap:4px;align-items:center;padding:0 2px}\r\n.mmd-bindpanel .bp-inline-new .bp-input{margin:0;flex:1}\r\n.mmd-bindpanel .bp-hint{font-size:11px;color:var(--dsw-alias-label-secondary);padding:2px 4px 2px}\r\n.mmd-bindpanel .bp-hint.err{color:var(--dsw-alias-state-error-primary)}\r\n/* AI 处理此分支（弹窗） */\r\n.mmd-aidialog{width:520px;max-width:calc(100vw - 32px)}\r\n.mmd-aidialog .bp-hdr{font-size:13px;font-weight:700;color:var(--dsw-alias-label-primary);padding:10px 12px 6px}\r\n.mmd-aidialog .bp-ai-node{display:flex;align-items:center;gap:8px;padding:2px 12px 8px;font-size:12.5px;color:var(--dsw-alias-label-secondary)}\r\n.mmd-aidialog .bp-ai-node b{color:var(--dsw-alias-label-primary);font-weight:700}\r\n.mmd-aidialog .bp-ai-count{font-size:11px;border:1px solid var(--dsw-alias-border-l2);border-radius:999px;padding:1px 8px;color:var(--dsw-alias-label-secondary);white-space:nowrap}\r\n.mmd-aidialog .bp-ai-body{padding:0 12px 4px;display:flex;flex-direction:column;gap:4px}\r\n.mmd-aidialog .bp-ai-label{font-size:12px;color:var(--dsw-alias-label-secondary)}\r\n.mmd-aidialog .bp-input{border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);padding:8px 10px;font:inherit;line-height:1.5;resize:vertical;outline:none}\r\n.mmd-aidialog .bp-input:focus{border-color:var(--dsw-alias-brand-primary)}\r\n.mmd-aidialog .bp-hint{font-size:11px;color:var(--dsw-alias-label-secondary);padding:2px 2px}\r\n.mmd-aidialog .bp-hint-err{color:var(--dsw-alias-state-error-primary)}\r\n.mmd-aidialog .bp-foot{padding:8px 12px 10px;border-top:1px solid var(--dsw-alias-border-l1);margin-top:4px}\r\n.mmd-aidialog .bp-btn.primary{background:#7a4dd8;color:#fff}\r\n.mmd-aidialog .bp-btn.primary:disabled{opacity:.45}\r\n.mmd-bindpanel .bp-tree{border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:var(--dsw-alias-bg-base);max-height:38vh;overflow:auto;padding:2px;margin-bottom:4px}\r\n.mmd-bindpanel .bp-trow{display:flex;align-items:center;gap:4px;width:100%;border:none;background:transparent;text-align:left;padding:4px 6px;border-radius:5px;font:inherit;color:var(--dsw-alias-label-primary);cursor:pointer;white-space:nowrap}\r\n.mmd-bindpanel .bp-trow:hover{background:var(--dsw-alias-bg-layer-2)}\r\n.mmd-bindpanel .bp-trow.on{background:var(--dsw-alias-bg-layer-2);font-weight:600}\r\n.mmd-bindpanel .bp-tw{width:14px;text-align:center;color:var(--dsw-alias-label-secondary);font-size:10px;flex:none}\r\n.mmd-bindpanel .bp-ico{width:16px;text-align:center;flex:none}\r\n.mmd-bindpanel .bp-nm{overflow:hidden;text-overflow:ellipsis;min-width:0}\r\n.mmd-bindpanel .bp-cnt{margin-left:auto;color:var(--dsw-alias-label-secondary);font-size:11px;flex:none}\r\n.mmd-bindpanel .bp-treefoot{font-size:11.5px;color:var(--dsw-alias-label-secondary);padding:0 4px 4px}\r\n.mmd-missing .mmd-missing-new{border:1px solid var(--dsw-alias-brand-primary);background:var(--dsw-alias-brand-primary);color:#fff;border-radius:6px;padding:3px 8px;font:inherit;cursor:pointer}\r\n\r\n/* ── 文档窗口（固定尺寸居中弹窗：实心白底，不占满屏，窗口外可正常点击） ── */\r\n.mmd-docpage{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:860px;height:640px;max-width:92vw;max-height:88vh;z-index:1000;display:flex;flex-direction:column;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;overflow:hidden;box-shadow:0 18px 50px rgba(0,0,0,.22);background:#ffffff;color:var(--dsw-alias-label-primary)}\r\n.mmd-docpage-hdr{display:flex;align-items:center;gap:8px;padding:10px 16px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:none;background:#ffffff}\r\n.mmd-docpage-title{font-size:14px;font-weight:600;display:flex;align-items:baseline;gap:8px;min-width:0}\r\n.mmd-docpage-path{font-size:12px;color:var(--dsw-alias-label-secondary);font-weight:400}\r\n.mmd-docpage-hdr .grow{flex:1}\r\n.mmd-docpage-hdr .segtabs{display:inline-flex;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;overflow:hidden}\r\n.mmd-docpage-hdr .segtabs button{border:0;border-radius:0;padding:4px 12px;font-size:12.5px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}\r\n.mmd-docpage-hdr .segtabs button.on{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-weight:600}\r\n.mmd-docpage-hdr button{border:1px solid var(--dsw-alias-border-l2);border-radius:8px;padding:4px 12px;font-size:12.5px;background:transparent;color:var(--dsw-alias-label-primary);cursor:pointer}\r\n.mmd-docpage-hdr button.primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:#fff}\r\n.mmd-docpage-hdr button:hover{background:var(--dsw-alias-bg-layer-2)}\r\n.mmd-docpage-close{border:0!important;width:28px;height:28px;padding:0!important;border-radius:6px;font-size:14px}\r\n.mmd-docpage-body{flex:1;overflow:auto;padding:20px 28px 28px;display:flex;justify-content:center}\r\n.mmd-docpage-prose{width:100%;max-width:760px;font-size:14px;line-height:1.75}\r\n.mmd-docpage-prose h1{font-size:22px;font-weight:700;margin:0 0 12px;line-height:1.4}\r\n.mmd-docpage-prose h2{font-size:17px;font-weight:650;margin:18px 0 8px;line-height:1.4}\r\n.mmd-docpage-prose h3{font-size:15px;font-weight:600;margin:14px 0 6px}\r\n.mmd-docpage-prose p{margin:8px 0}\r\n.mmd-docpage-prose ul{margin:6px 0;padding-left:22px}\r\n.mmd-docpage-prose li{margin:3px 0}\r\n.mmd-docpage-prose blockquote{margin:10px 0;padding:4px 14px;border-left:3px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary)}\r\n.mmd-docpage-prose code{background:var(--dsw-alias-bg-layer-2);border-radius:4px;padding:1px 5px;font-family:ui-monospace,Consolas,monospace;font-size:13px}\r\n.mmd-docpage-prose pre{background:var(--dsw-alias-bg-layer-2);border-radius:8px;padding:12px 14px;overflow:auto;font-size:13px;line-height:1.55}\r\n.mmd-docpage-prose pre code{background:transparent;padding:0}\r\n.mmd-docpage-prose a{color:var(--dsw-alias-brand-primary);text-decoration:none}\r\n.mmd-docpage-prose a:hover{text-decoration:underline}\r\n.mmd-docpage-input{flex:1;width:100%;max-width:900px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:12px 14px;font-family:ui-monospace,Consolas,monospace;font-size:12.5px;line-height:1.65;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);outline:none;resize:none;box-sizing:border-box}\r\n.mmd-docpage-foot{flex:none;display:flex;justify-content:space-between;padding:6px 16px;border-top:1px solid var(--dsw-alias-border-l1);font-size:11.5px;color:var(--dsw-alias-label-secondary)}\r\n\r\n/* ---------- 会话弹窗（点会话节点） ---------- */\r\n.mmd-sesspage .mmd-docpage-body{align-items:flex-start;justify-content:flex-start}\r\n.mmd-sesslist{width:100%;max-width:760px;margin:0 auto;display:flex;flex-direction:column;gap:8px}\r\n.mmd-msg{border-radius:8px;padding:6px 10px;border:1px solid var(--dsw-alias-border-l1);font-size:13px;line-height:1.6;background:var(--dsw-alias-bg-base)}\r\n.mmd-msg-role{font-size:11px;font-weight:600;color:var(--dsw-alias-label-secondary);margin-bottom:2px}\r\n.mmd-msg-text{white-space:pre-wrap;word-break:break-word;font-size:12.5px;font-family:ui-monospace,Consolas,monospace}\r\n.mmd-msg-user{background:var(--dsw-alias-bg-layer-2)}\r\n.mmd-msg-tool,.mmd-msg-tool-call{opacity:.78}\r\n\r\n/* ---------- 会话节点卡片（参考上下文编队卡） ---------- */\r\n.md-node.sessnode{width:250px;border-radius:12px}\r\n.md-node.sessnode .hit{padding:8px 12px 9px}\r\n.md-node.sessnode .stitle{font-size:13px;font-weight:650;line-height:1.35;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}\r\n.md-node.sessnode .srow{display:flex;align-items:center;gap:6px;margin-top:6px}\r\n.md-node.sessnode .spill{display:inline-flex;align-items:center;gap:4px;padding:1px 6px;border-radius:6px;font-size:11px;font-weight:600}\r\n.md-node.sessnode .spill.s-running{background:rgba(64,160,43,.14);color:#2e7d32}\r\n.md-node.sessnode .spill.s-pending,.md-node.sessnode .spill.s-waiting{background:rgba(230,69,83,.12);color:#c2413c}\r\n.md-node.sessnode .spill.s-idle{background:rgba(120,140,170,.12);color:#7b8798}\r\n.md-node.sessnode .spill.s-error{background:rgba(230,69,83,.16);color:#c2413c}\r\n.md-node.sessnode .sunread{font-size:10.5px;font-weight:600;color:#1e66f5}\r\n.md-node.sessnode .spend{margin-top:6px;border-left:3px solid #e64553;background:rgba(230,69,83,.08);border-radius:0 6px 6px 0;padding:4px 8px;font-size:11.5px;line-height:1.45;display:flex;flex-direction:column;gap:2px}\r\n.md-node.sessnode .spend b{font-weight:700;color:#c2413c}\r\n.md-node.sessnode .spend span{color:#6b5a55;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}\r\n.md-node.sessnode .sdesc{margin-top:5px;font-size:11.5px;color:#8a93a2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\r\n.md-node.sessnode .scwd{margin-top:4px;font-size:10.5px;color:#9aa3b2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\r\n.md-node.sessnode.running{border-color:rgba(64,160,43,.45);box-shadow:0 0 0 1px rgba(64,160,43,.12)}\r\n.md-node.sessnode.waiting{border-color:rgba(230,69,83,.45);box-shadow:0 0 0 1px rgba(230,69,83,.12)}\r\n\r\n/* ---------- 文件预览弹窗（图片 / Excel / PDF / Word） ---------- */\r\n.mmd-filebody{align-items:flex-start;justify-content:center;overflow:auto}\r\n.mmd-file-img{max-width:100%;max-height:68vh;object-fit:contain;display:block}\r\n.mmd-file-pdf{width:100%;height:70vh;border:0}\r\n.mmd-file-xls,.mmd-file-word{width:100%;font-size:12.5px}\r\n.mmd-xls-tab{font-weight:600;margin:8px 0 4px}\r\n.mmd-xtable{border-collapse:collapse;margin:6px 0;font-size:12px}\r\n.mmd-xtable td{border:1px solid var(--dsw-alias-border-l1);padding:3px 6px;white-space:nowrap}\r\n.mmd-word-p{margin:6px 0;line-height:1.7}\r\n.mmd-file-text{width:100%;max-height:70vh;overflow:auto;margin:0;padding:10px 14px;white-space:pre-wrap;word-break:break-word;\r\n  font-family:Consolas,\"Cascadia Mono\",monospace;font-size:12.5px;line-height:1.65;color:#2a2f3a;background:#fbfcfe;border-radius:6px}\r\n.mmd-file-text.notice{font-family:inherit;color:var(--dsw-alias-label-secondary)}\r\n\r\n/* ---------- 新建文件类型选择 popover（草图 §2） ---------- */\r\n.mmd-bindpanel .bp-typemenu{border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-base);box-shadow:0 6px 18px rgba(0,0,0,.12);padding:4px;margin:0 2px 4px}\r\n.mmd-bindpanel .bp-tm-h{font-size:11px;color:var(--dsw-alias-label-secondary);padding:4px 8px 2px}\r\n.mmd-bindpanel .bp-tm-row{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:6px;width:100%;border:none;background:transparent;text-align:left;font:inherit;color:var(--dsw-alias-label-primary);cursor:pointer}\r\n.mmd-bindpanel .bp-tm-row:hover{background:var(--dsw-alias-bg-layer-2)}\r\n.mmd-bindpanel .bp-tm-ico{width:20px;text-align:center;flex:none}\r\n.mmd-bindpanel .bp-tm-t{flex:1}\r\n.mmd-bindpanel .bp-tm-d{font-size:11px;color:var(--dsw-alias-label-secondary)}\r\n.mmd-bindpanel .bp-tm-ext{font-size:10.5px;color:var(--dsw-alias-label-secondary);font-family:Consolas,monospace}\r\n\r\n/* ---------- 导出 HTML 按钮（右上角） ---------- */\r\n.exportdock{position:absolute;right:16px;top:14px;z-index:6}\r\n.exportbtn{background:#fff;border:1px solid var(--dsw-alias-border-l1);border-radius:7px;padding:6px 12px;font-size:12px;color:var(--dsw-alias-label-primary);cursor:pointer}\r\n.exportbtn:hover{background:var(--dsw-alias-bg-layer-2)}\r\n.exportbtn:disabled{opacity:.72;cursor:default}\r\n.exportbtn.err{color:#c2413c;border-color:#e64553}\r\n</style>\r\n\r\n/* 子导图重新拼接弹窗 */\r\n.mmd-mgdialog{width:440px;max-width:calc(100vw - 32px)}\r\n.mmd-mgdialog .bp-hdr{font-size:13px;font-weight:700;color:var(--dsw-alias-label-primary);padding:10px 12px 6px}\r\n.mmd-mgdialog .bp-mg-body{padding:0 12px 8px;display:flex;flex-direction:column;gap:6px}\r\n.mmd-mgdialog .bp-mg-note{font-size:12.5px;color:var(--dsw-alias-label-secondary)}\r\n.mmd-mgdialog .bp-mg-note b{color:var(--dsw-alias-label-primary)}\r\n.mmd-mgdialog .bp-mg-label{font-size:11.5px;color:var(--dsw-alias-label-secondary);margin-top:2px}\r\n.mmd-mgdialog .bp-mg-radio{display:flex;align-items:flex-start;gap:6px;padding:6px 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;font-size:12px;color:var(--dsw-alias-label-primary);cursor:pointer}\r\n.mmd-mgdialog .bp-mg-radio.on{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-2)}\r\n.mmd-mgdialog .bp-mg-radio input{margin-top:2px}\r\n.mmd-mgdialog .bp-foot{padding:8px 12px 10px;border-top:1px solid var(--dsw-alias-border-l1);margin-top:4px}\r\n\r\n/* ---------- 内置 drawio 画布编辑器 Modal ---------- */\r\n.mmd-drawio{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(1180px,94vw);height:min(760px,90vh);z-index:1000;display:flex;flex-direction:column;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;overflow:hidden;box-shadow:0 18px 50px rgba(0,0,0,.22);background:#fff;color:var(--dsw-alias-label-primary)}\r\n.mmd-drawio .mmd-docpage-hdr{display:flex;align-items:center;gap:8px;padding:8px 12px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:none}\r\n.mmd-drawio .mmd-docpage-title{font-weight:700;font-size:13px;white-space:nowrap}\r\n.mmd-drawio .mmd-docpage-path{font-size:11.5px;color:var(--dsw-alias-label-secondary);font-weight:400;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\r\n.mmd-drawio .mmd-docpage-hdr button{border:1px solid var(--dsw-alias-border-l2);border-radius:6px;padding:3px 9px;font-size:12px;background:transparent;color:var(--dsw-alias-label-primary);cursor:pointer}\r\n.mmd-drawio .mmd-docpage-hdr button.primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:#fff}\r\n.mmd-drawio .mmd-docpage-foot{display:flex;justify-content:space-between;padding:6px 14px;border-top:1px solid var(--dsw-alias-border-l1);font-size:11.5px;color:var(--dsw-alias-label-secondary);flex:none}\r\n\r\n/* drawio 官方编辑器不可用提示 */\r\n.mmd-drawio-fail{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;text-align:center;padding:24px;color:var(--dsw-alias-label-primary);font-size:13.5px}\r\n.mmd-drawio-fail-hint{font-size:12px;color:var(--dsw-alias-label-secondary);max-width:420px;line-height:1.7}\r\n\r\n/* drawio 画布（better-sidebar 编辑器内）：隐藏 better-sidebar 自带的路径输入行，\r\n   只保留我们自己的单条工具栏（对齐 dsh-drawio 的图一样式）。仅当我们的 viewer 渲染时生效。 */\r\n[data-sidebar-surface=\"editor\"]:has(.mmd-drawio-viewer) > [class*=\"editorHeader\"] { display: none !important; }\r\n";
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

module.exports = __load('src/client/index.js');

    return module.exports;
  }
});
