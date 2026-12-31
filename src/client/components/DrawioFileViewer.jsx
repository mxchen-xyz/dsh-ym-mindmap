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
  `${BASE}/runtime/index.html?embed=1&proto=json&spin=1&offline=1&local=1&ui=min&libraries=1&configure=1&noExitBtn=1&saveAndExit=0&dark=${dark ? '1' : '0'}`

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

  /** 与 host 持久化（baseVersion 乐观锁）。 */
  const persist = React.useCallback((nextText) => {
    if (!path) { setFailed('缺少文件路径，无法保存'); return Promise.resolve(false) }
    if (conflictRef.current) return Promise.resolve(false)
    const sv = saveRef.current
    if (sv.running) { sv.pending = nextText; return Promise.resolve(false) }
    sv.running = true
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null }
    setStatus('保存中…'); setSaved(false)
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
        enabledLibraries: null, preserveViewState: true, noAutoFocus: true, compact: true,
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

  if (failed) {
    return h('div', { className: 'mmd-drawio-fail', style: { padding: 16, height: '100%', boxSizing: 'border-box' } },
      h('div', null, '⚠️ ' + failed),
      h('div', { className: 'mmd-drawio-fail-hint' }, '本地 draw.io 运行时资源没加载出来；请刷新页面重试，或检查插件 vendor/drawio 是否完整。'),
    )
  }

  const title = String(path || '').split('/').pop() || '图表编辑器'
  const headerButtons = []
  if (conflict) {
    headerButtons.push(h('button', { key: 'reload', className: 'primary', onClick: reloadFromDisk, title: '重新载入磁盘上的最新版本' }, '载入最新版本'))
  }
  if (!conflict) {
    headerButtons.push(h('button', { key: 'save', onClick: () => persist(liveTextRef.current), title: '立即保存 (Ctrl+S)' }, '保存'))
    headerButtons.push(h('button', { key: 'reload', onClick: reloadFromDisk, title: '从磁盘重新加载' }, '重新加载'))
  }

  return h('div', { className: 'mmd-drawio-viewer', style: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, width: '100%' } },
    h('div', { className: 'mmd-drawio-toolbar', style: { display: 'flex', alignItems: 'center', gap: 8, padding: '4px 8px', fontSize: 12, borderBottom: '1px solid rgba(127,127,127,0.25)' } },
      h('span', { style: { fontWeight: 600, whiteSpace: 'nowrap' } }, '图表编辑器'),
      h('span', { style: { flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, title: path }, path),
      h('span', { style: { opacity: 0.8, whiteSpace: 'nowrap' } }, status || ''),
      ...headerButtons,
    ),
    h('div', { style: { position: 'relative', flex: 1, minHeight: 0, overflow: 'hidden', background: 'var(--dsw-alias-bg-base, #fff)' } },
      h('iframe', {
        key: reloadKey, ref: frameRef, src: RUNTIME_URL(readThemeDark()), title: 'draw.io editor: ' + title,
        allow: 'clipboard-write; clipboard-read', style: { position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 },
      }),
    ),
  )
}

export default createDiagramViewerDescriptor
