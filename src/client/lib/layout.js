/**
 * dsh-ym-mindmap — 按 preview HTML 移植的布局 + 连线。
 *
 * layoutAll / layoutSide / place / drawEdges 的逻辑原样搬过来（从 preview <script>）。
 * DOM 测量由调用方提供：measure(id) → {w,h}。
 */
import { PALETTE } from './mindmapModel.js'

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
export function computeLayout({ root, flat, measure, mode }) {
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
export function edgeSegments(e) {
  return [
    { sx: e.x1, sy: e.y1, ex: e.mx, ey: e.y1, w: e.w, color: e.color },
    { sx: e.mx, sy: e.y1, ex: e.mx, ey: e.y2, w: e.w, color: e.color },
    { sx: e.mx, sy: e.y2, ex: e.x2, ey: e.y2, w: e.w, color: e.color },
  ]
}

/** 段 → 一个可渲染的 div 样式对象（preview 的 addSeg 里那段 cssText）。 */
export function segStyle(seg) {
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
