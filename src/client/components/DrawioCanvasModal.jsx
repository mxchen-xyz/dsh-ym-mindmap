/**
 * dsh-ym-mindmap — drawio 画布（只用 draw.io 官方 embed 编辑器）。
 *
 * iframe = https://embed.diagrams.net/?embed=1&proto=json&spin=0
 *   - 官方 JSON protocol：editor 发 {event:'init'} → 我们回 {action:'load', xml, autosave:1}
 *   - editor 发 {event:'autosave'|'save', xml} → 300ms 防抖 POST /docraw/save 写回工作区 .drawio
 *   - 只信 e.origin === 'https://embed.diagrams.net' 的消息
 *   - 官方编辑器访问不通（超时/被网络拦截）→ 只提示，不提供任何离线画布兜底
 *
 * 读：GET /file-preview → { kind:'drawio', text }；存：POST /docraw/save（纯文本 XML）
 */
const EMBED_ORIGIN = 'https://embed.diagrams.net'
const EMBED_URL = `${EMBED_ORIGIN}/?embed=1&proto=json&spin=0`
const LOAD_TIMEOUT_MS = 12000

/**
 * React 组件：DrawioCanvasModal({ React, modal:{path,text}, onClose, onSaved, saveText })
 */
export function DrawioCanvasModal({ React, modal, onClose, onSaved, saveText }) {
  const h = React.createElement
  const [text] = React.useState(modal.text || '')
  const [status, setStatus] = React.useState('正在连接 draw.io 官方编辑器…')
  const [ready, setReady] = React.useState(false)
  const [failed, setFailed] = React.useState('')
  const frameRef = React.useRef(null)
  const timerRef = React.useRef(null)
  const liveTextRef = React.useRef(modal.text || '')
  const timeoutRef = React.useRef(null)
  const readyRef = React.useRef(false)
  readyRef.current = ready

  // Esc 关闭
  React.useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose?.() }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  const persist = (nextText) => {
    setStatus('保存中…')
    Promise.resolve(saveText?.(nextText)).then((r) => {
      if (r && r.ok === false) { setStatus('保存失败：' + (r.error || '')); return }
      setStatus('已保存'); onSaved?.()
    }).catch((e) => setStatus('保存失败：' + String(e && e.message || e)))
  }
  const scheduleSave = (nextText) => {
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => persist(nextText), 300)
  }

  // 官方 embed：postMessage 协议
  React.useEffect(() => {
    const onMsg = (e) => {
      // 只信 embed.diagrams.net 的消息（其它来源可能伪造 autosave）
      if (e.origin !== EMBED_ORIGIN) return
      const d = e.data
      if (!d || typeof d !== 'object') return
      const win = frameRef.current && frameRef.current.contentWindow
      if (d.event === 'init' && win) {
        clearTimeout(timeoutRef.current)
        setReady(true); setFailed(''); setStatus('draw.io 官方编辑器已就绪')
        win.postMessage({ action: 'load', xml: liveTextRef.current, autosave: 1 }, EMBED_ORIGIN)
      } else if (d.event === 'autosave' || d.event === 'save') {
        if (typeof d.xml === 'string' && d.xml.trim()) {
          liveTextRef.current = d.xml
          setStatus('未保存'); scheduleSave(d.xml)
        }
        if (d.exit === true) onClose?.()
      } else if (d.event === 'exit' && d.modified === false) {
        onClose?.()
      }
    }
    window.addEventListener('message', onMsg)
    return () => window.removeEventListener('message', onMsg)
  }, [])

  // 访问不通 → 提示（不做任何离线画布兜底）
  React.useEffect(() => {
    timeoutRef.current = setTimeout(() => {
      if (!readyRef.current) { setFailed('无法访问 draw.io 官方编辑器（embed.diagrams.net）'); setStatus('') }
    }, LOAD_TIMEOUT_MS)
    return () => clearTimeout(timeoutRef.current)
  }, [])
  const pageEl = h('div', { className: 'mmd-docpage mmd-drawio', role: 'dialog', 'aria-modal': 'true' },
    h('div', { className: 'mmd-docpage-hdr' },
      h('div', { className: 'mmd-docpage-title' }, '🧭 ', String(modal.path || '').split('/').pop()),
      h('span', { className: 'mmd-docpage-path' }, modal.path),
      h('span', { className: 'grow' }),
      h('button', { className: 'mmd-docpage-close', title: '关闭 (Esc)', onClick: onClose }, '✕'),
    ),
    h('div', { className: 'mmd-drawio-embedbody', style: { position: 'relative', flex: 1, overflow: 'hidden', background: '#fff' } },
      failed
        ? h('div', { className: 'mmd-drawio-fail' },
            h('div', null, '⚠️ ' + failed),
            h('div', { className: 'mmd-drawio-fail-hint' }, '请检查网络，或稍后重试；也可以把这份 .drawio 文件下载到本机 draw.io 桌面版编辑。'),
          )
        : h('iframe', { ref: frameRef, src: EMBED_URL, title: 'draw.io editor', allow: 'clipboard-write; clipboard-read',
            style: { position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 },
            sandbox: 'allow-scripts allow-same-origin allow-popups allow-forms allow-modals',
            onLoad: () => { /* iframe 加载成功不代表 editor 已 init（可能被断网/拦截）→ 等 postMessage 的 init */ } }),
    ),
    h('div', { className: 'mmd-docpage-foot' },
      h('span', { className: 'mmd-docpage-path' }, 'draw.io 官方编辑器（embed.diagrams.net）· 编辑会自动保存回工作区 .drawio'),
      h('span', null, status || (failed ? '不可用' : '')),
    ),
  )
  try { return typeof document !== 'undefined' && createPortal ? createPortal(pageEl, document.body) : pageEl } catch { return pageEl }
}
