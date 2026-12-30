/**
 * dsh-ym-mindmap — 按 preview HTML 移植的节点模型与 HTML（nodeHTML）。
 *
 * 从 MMNode 推导 kind：root（depth 0）/ branch（depth 1）/ doc / sess / map / leaf。
 * 输出 HTML 与 preview 的 nodeHTML 一致（同 class 名，便于同一份 CSS）。
 */

export const PALETTE = ['#dd7878', '#ea76cb', '#8839ef', '#e64553', '#fe640b', '#df8e1d', '#40a02b', '#209fb5', '#1e66f5', '#7287fd']
import { fileKindOf, FILE_KIND_ICON, FILE_KIND_LABEL } from '../../shared/filekinds.js'

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
}

/** MMNode → kind。kind 优先级：docRef/sessionRef/mapRef 优先（互斥），否则 root/branch/leaf。 */
export function kindOf(node, depth = 0) {
  if (node?.docRef) return 'doc'
  if (node?.sessionRef) return 'sess'
  if (node?.mapRef) return 'map'
  if (depth === 0) return 'root'
  if (depth === 1) return 'branch'
  return 'leaf'
}

/** 扁平化 → [{node, depth, parent}] */
export function flatten(tree) {
  const out = []
  const walk = (n, d, p) => { out.push({ node: n, depth: d, parent: p }); for (const k of n.children ?? []) walk(k, d + 1, n) }
  if (tree) walk(tree, 0, null)
  return out
}

/** 自定义的文档缩略信息（优先用 docRef.title/preview 缓存）。 */
export function docInfo(docRef) {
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
export function nodeHtml(node, ctx = {}) {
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
export function nodeColor(node) {
  const m = (node?.markers ?? []).find((x) => /^color:#[0-9a-fA-F]{3,8}$/.test(String(x)))
  return m ? String(m).slice('color:'.length) : ''
}

/**
 * D-03：改名输入框里只放「裸文字」。显示层的 L1 序号（`1. ` / `1、`）不是数据 ——
 * 若旧数据/手工文件把序号写进了 text，这里也剥掉，避免改名后 `nodeHtml` 再加一层「1. 1. 召回」。
 */
export function bareRenameText(text) {
  const s = String(text ?? '')
  const stripped = s.replace(/^\s*\d+\s*(?:\.\s+|、\s*)/, '')
  return stripped.trim() && stripped !== s ? stripped.trim() : s.trim()
}

/** 节点 div 的 className（对应 preview renderTree 的拼法）。 */
export function nodeClassOf(node, ctx = {}) {
  const k = kindOf(node, ctx.depth)
  const base = k === 'root' ? 'root' : k === 'branch' ? 'lvl1' : ''
  const extra = k === 'doc' ? ' docnode' : k === 'sess' ? ' sessnode' : k === 'map' ? ' mapnode' : ''
  const stName = ctx.sessionState === 'pending' ? 'waiting' : ctx.sessionState
  const st = k === 'sess' ? ' ' + (stName ?? 'idle') : ''
  return `md-node ${base}${extra}${st}`.replace(/\s+/g, ' ').trim()
}
