/**
 * dsh-ym-mindmap — 内置 drawio 画布编辑器（自己实现，不依赖第三方插件）。
 *
 * 读：GET /file-preview?…&path=x.drawio → { kind:'drawio', text } → parseDrawio() → SVG 渲染
 * 画：节点画成 rect / rounded / ellipse / rhombus / 文本；边画成折线（按 source/target 节点几何 + 中部/侧边连接）
 * 改：拖节点（Pointer 捕获 + 吸附 10px）→ writeDrawioGeometry 写回 XML → 防抖 POST /docraw/save
 * 存：300ms 防抖；保存中/已保存状态显示在底栏
 *
 * 这是一个全屏 Modal 组件（不是 iframe）。用 h() 写，和本插件其它组件同一风格。
 */
import { parseDrawio, drawioPageSummary, writeDrawioGeometry, drawioLabelText, parseStyle } from '../lib/drawioModel.js'

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)) }

const PALETTE = ['#dae8fc:#6c8ebf', '#d5e8d4:#82b366', '#fff2cc:#d6b656', '#f8cecc:#b85450', '#e1d5e7:#9673a6', '#ffffff:#999999']

/** 根据 style 定图形外观（默认 blue 主题）。 */
function look(n) {
  const st = parseStyle(n.style)
  const fill = /^#[0-9a-f]{3,8}$/i.test(st.fillColor || '') ? st.fillColor : '#dae8fc'
  const stroke = /^#[0-9a-f]{3,8}$/i.test(st.strokeColor || '') ? st.strokeColor : '#6c8ebf'
  const isText = /\btext\b/.test(n.style || '') || st.text === '1'
  const isEllipse = st.ellipse === '1' || /\bellipse\b/.test(n.style || '')
  const isRhombus = st.rhombus === '1' || /\brhombus\b/.test(n.style || '')
  const rounded = st.rounded === '1' || /rounded/.test(n.style || '')
  const fontSize = Number(st.fontSize) || 12
  const fontColor = /^#[0-9a-f]{3,8}$/i.test(st.fontColor || '') ? st.fontColor : '#1b1f27'
  const bold = /bold/.test(st.fontStyle || '')
  return { fill, stroke, isText, isEllipse, isRhombus, rounded, fontSize, fontColor, bold, sw: Number(st.strokeWidth) || 1 }
}

/** 边：从 source 节点边到 target 节点边（中轴正交），手动折点（points）有就加上。 */
function edgePath(e, byId) {
  const a = byId[e.source]
  const b = byId[e.target]
  if (!a || !b) return null
  const ac = { x: a.x + a.w / 2, y: a.y + a.h / 2 }
  const bc = { x: b.x + b.w / 2, y: b.y + b.h / 2 }
  // 垂直方向为主（上下关系）→ 从 a 底边到 b 顶边；水平为主 → 从 a 右边到 b 左边
  const vertical = Math.abs(bc.y - ac.y) >= Math.abs(bc.x - ac.x)
  let p1, p2
  if (vertical) {
    const down = bc.y >= ac.y
    p1 = { x: ac.x, y: down ? a.y + a.h : a.y }
    p2 = { x: bc.x, y: down ? b.y : b.y + b.h }
  } else {
    const right = bc.x >= ac.x
    p1 = { x: right ? a.x + a.w : a.x, y: ac.y }
    p2 = { x: right ? b.x : b.x + b.w, y: bc.y }
  }
  const pts = [p1, ...(e.points ?? []), p2]
  let d = `M${pts[0].x} ${pts[0].y}`
  for (let i = 1; i < pts.length; i++) d += ` L${pts[i].x} ${pts[i].y}`
  const st = parseStyle(e.style)
  const stroke = /^#[0-9a-f]{3,8}$/i.test(st.strokeColor || '') ? st.strokeColor : '#475569'
  const sw = Number(st.strokeWidth) || 1.4
  return { d, stroke, sw, mid: { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }, label: drawioLabelText(e.value) }
}

/**
 * React 组件：DrawioCanvasModal({ React, modal:{path,text}, onClose, onSaved })
 * text 变（外部改了）由父组件刷新 key。
 */
export function DrawioCanvasModal({ React, modal, onClose, onSaved, saveText }) {
  const h = React.createElement
  const [text, setText] = React.useState(modal.text || '')
  const [doc, setDoc] = React.useState(() => parseDrawio(modal.text || ''))
  const [dirty, setDirty] = React.useState(false)
  const [status, setStatus] = React.useState('')
  const [view, setView] = React.useState({ k: 1, tx: 0, ty: 0 })
  const svgRef = React.useRef(null)
  const dragRef = React.useRef(null)
  const saveTimer = React.useRef(null)
  const page = doc[0] ? drawioPageSummary(doc[0]) : { nodes: [], edges: [] }
  const byId = {}
  for (const n of page.nodes) byId[n.id] = n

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
      setStatus('已保存')
      setDirty(false); onSaved?.()
    }).catch((e) => setStatus('保存失败：' + String(e && e.message || e)))
  }
  const scheduleSave = (nextText) => {
    clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => persist(nextText), 300)
  }

  const onNodeDown = (e, n) => {
    e.stopPropagation()
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* ignore */ }
    dragRef.current = { id: n.id, sx: e.clientX, sy: e.clientY, ox: n.x, oy: n.y }
    e.preventDefault()
  }
  const onPointerMove = (e) => {
    const d = dragRef.current
    if (!d) return
    const k = view.k || 1
    const nx = Math.round((d.ox + (e.clientX - d.sx) / k) / 10) * 10
    const ny = Math.round((d.oy + (e.clientY - d.sy) / k) / 10) * 10
    if (nx === d.lx && ny === d.ly) return
    d.lx = nx; d.ly = ny
    // 直接改 DOM（避免每次 move 全量重渲染卡顿）→ 同时更新 text
    const nextText = writeDrawioGeometry(text, [{ id: d.id, x: nx, y: ny }])
    setText(nextText)
    setDirty(true)
    // 重新解析（小图很快）
    setDoc(parseDrawio(nextText))
    scheduleSave(nextText)
  }
  const onPointerUp = () => { dragRef.current = null }

  const onWheel = (e) => {
    e.preventDefault()
    const s = clamp(view.k * (e.deltaY < 0 ? 1.08 : 0.92), 0.3, 3)
    setView({ ...view, k: s })
  }
  const resetView = () => setView({ k: 1, tx: 0, ty: 0 })
  const fitView = () => {
    if (!page.nodes.length) { setView({ k: 1, tx: 0, ty: 0 }); return }
    let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9
    for (const n of page.nodes) { minX = Math.min(minX, n.x); minY = Math.min(minY, n.y); maxX = Math.max(maxX, n.x + n.w); maxY = Math.max(maxY, n.y + n.h) }
    const w = window.innerWidth || 1280, h = (window.innerHeight || 800) - 120
    const k = clamp(Math.min(w / (maxX - minX + 80), h / (maxY - minY + 80)), 0.3, 1.2)
    setView({ k, tx: (w - (maxX - minX) * k) / 2 - minX * k, ty: (h - (maxY - minY) * k) / 2 - minY * k })
  }
  React.useEffect(() => { fitView() }, [])

  const edges = page.edges.map((e) => ({ e, p: edgePath(e, byId) })).filter((x) => x.p)

  const nodeEls = page.nodes.map((n) => {
    const L = look(n)
    const label = drawioLabelText(n.value)
    const kids = []
    if (L.isText) {
      kids.push(h('text', { key: 't', x: n.x + (n.w || 100) / 2, y: n.y + (n.h || 30) / 2 + L.fontSize / 2 - 2, textAnchor: 'middle', fontSize: L.fontSize, fill: L.fontColor, fontWeight: L.bold ? 700 : 400 }, label))
    } else {
      if (L.isEllipse) kids.push(h('ellipse', { key: 's', cx: n.x + n.w / 2, cy: n.y + n.h / 2, rx: n.w / 2, ry: n.h / 2, fill: L.fill, stroke: L.stroke, strokeWidth: L.sw }))
      else if (L.isRhombus) kids.push(h('polygon', { key: 's', points: `${n.x + n.w / 2},${n.y} ${n.x + n.w},${n.y + n.h / 2} ${n.x + n.w / 2},${n.y + n.h} ${n.x},${n.y + n.h / 2}`, fill: L.fill, stroke: L.stroke, strokeWidth: L.sw }))
      else kids.push(h('rect', { key: 's', x: n.x, y: n.y, width: n.w, height: n.h, rx: L.rounded ? Math.min(12, Math.min(n.w, n.h) * 0.2) : 2, fill: L.fill, stroke: L.stroke, strokeWidth: L.sw }))
      if (label) kids.push(h('text', { key: 't', x: n.x + n.w / 2, y: n.y + n.h / 2 - (String(label).split('\n').length - 1) * L.fontSize * 0.35, textAnchor: 'middle', fontSize: L.fontSize, fill: L.fontColor, fontWeight: L.bold ? 700 : 400 },
        ...String(label).split('\n').map((ln, i) => h('tspan', { key: 'l' + i, x: n.x + n.w / 2, dy: i === 0 ? L.fontSize * 0.35 : L.fontSize * 1.25 }, ln))))
    }
    return h('g', { key: n.id, 'data-drawio-node': n.id, style: { cursor: 'move' }, onPointerDown: (e) => onNodeDown(e, n) }, ...kids)
  })

  const pageEl = h('div', { className: 'mmd-docpage mmd-drawio', role: 'dialog', 'aria-modal': 'true' },
    h('div', { className: 'mmd-docpage-hdr' },
      h('div', { className: 'mmd-docpage-title' }, '🧭 ', String(modal.path || '').split('/').pop()),
      h('span', { className: 'mmd-docpage-path' }, modal.path),
      h('span', { className: 'grow' }),
      h('button', { title: '适应内容', onClick: fitView }, '⤢'),
      h('button', { title: '重置视图', onClick: resetView }, '1:1'),
      dirty ? h('button', { className: 'primary', onClick: () => { clearTimeout(saveTimer.current); persist(text) } }, '保存') : null,
      h('button', { className: 'mmd-docpage-close', title: '关闭 (Esc)', onClick: onClose }, '✕'),
    ),
    h('div', { className: 'mmd-drawio-body', style: { position: 'relative', flex: 1, overflow: 'hidden', background: '#f6f7fb' } },
      h('svg', {
        ref: svgRef,
        style: { position: 'absolute', inset: 0, width: '100%', height: '100%', touchAction: 'none', cursor: 'grab' },
        onWheel, onPointerMove, onPointerUp, onPointerLeave: onPointerUp,
      },
        h('g', { transform: `translate(${view.tx},${view.ty}) scale(${view.k})` },
          h('rect', { x: 0, y: 0, width: page.pageWidth || 850, height: page.pageHeight || 1100, fill: '#ffffff', stroke: '#e5e7eb' }),
          ...edges.map(({ e, p }, i) => h('g', { key: 'e' + i },
            h('path', { d: p.d, fill: 'none', stroke: p.stroke, strokeWidth: p.sw, markerEnd: 'url(#mmd-arrow)' }),
            p.label ? h('text', { x: p.mid.x + 4, y: p.mid.y - 4, fontSize: 11, fill: '#475569' }, p.label) : null)),
          ...nodeEls,
          h('defs', null, h('marker', { id: 'mmd-arrow', markerWidth: 8, markerHeight: 8, refX: 7, refY: 3, orient: 'auto' }, h('path', { d: 'M0,0 L8,3 L0,6 z', fill: '#475569' }))),
        ),
        page.nodes.length === 0 ? h('text', { x: 20, y: 30, fontSize: 13, fill: '#9aa3b2' }, page.compressed ? '该 .drawio 使用压缩编码，暂不支持预览（可下载查看）' : '空画布：可在 draw.io 中编辑后保存，或让 AI 用工具画') : null,
      ),
    ),
    h('div', { className: 'mmd-docpage-foot' },
      h('span', { className: 'mmd-docpage-path' }, `${page.name} · ${page.nodes.length} 节点 / ${page.edges.length} 连线`),
      h('span', null, status || (dirty ? '未保存' : '已保存')),
    ),
  )
  try { return typeof document !== 'undefined' && createPortal ? createPortal(pageEl, document.body) : pageEl } catch { return pageEl }
}
