/**
 * dsh-ym-mindmap — draw.io 右侧栏文件查看器（对齐 dsh-drawio 的接入形态）。
 *
 * 通过 ctx.betterSidebar.registerFileViewer 把它注册为 `.drawio` 的查看器：
 * 在右侧文件树里点 `.drawio` 文件（或侧栏地址/聊天文件链接）→ better-sidebar 的 editor tab
 * 调用本查看器，而不是代码预览器。它不需要图钉/弹窗，就是右侧栏的标签页内容。
 *
 * iframe 走本插件 host 的本地离线运行时（vendor/drawio），不再访问 diagrams.net。
 */
import { BASE } from '../../shared/constants.js'

export const DRAWIO_VIEWER_ID = 'dsh-ym-mindmap:drawio'

export const RUNTIME_URL = (dark) =>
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
export function createDiagramViewerDescriptor(React) {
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
export function DiagramViewer(props) {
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

export default createDiagramViewerDescriptor
