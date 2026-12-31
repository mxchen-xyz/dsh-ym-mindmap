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
import { BASE } from '../../shared/constants.js'

// ui=kennedy：完整编辑器（菜单栏、形状面板、格式面板都在）；ui=min 是极简模式。
const RUNTIME_URL = (dark) =>
  `${BASE}/runtime/index.html?embed=1&proto=json&spin=1&offline=1&local=1&ui=kennedy&lang=zh&libraries=1&configure=1&noExitBtn=1&saveAndExit=0&dark=${dark ? '1' : '0'}`

const LOAD_TIMEOUT_MS = 20000

/**
 * React 组件：DrawioCanvasModal({ React, modal:{path,text,version}, onClose, onSaved, saveText, saveWithVersion })
 * saveWithVersion(text, baseVersion) → Promise<{ok, version?, conflict?, error?}>
 */
export function DrawioCanvasModal({ React, modal, onClose, onSaved, saveText, saveWithVersion }) {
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

export { RUNTIME_URL }
