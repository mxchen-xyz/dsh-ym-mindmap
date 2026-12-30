/**
 * dsh-ym-mindmap — Markdown ⇄ 树（沿用 TheycallmeXH 的 parseMarkdown / renderMarkdown 思路）。
 *
 * - `#` 标题 + 列表缩进 ⇄ 树；`%%…%%` 记号挂在节点 markers 上（读写无损）。
 * - 新增记号：`%%doc:file:<path>%%` / `%%doc:url:<url>%%` / `%%session:<id>%%` /
 *   `%%map:<id>%%` / `%%map-summary:"…"%%` / `%%doc-title:"…"%%` / `%%doc-preview:"…"%%`
 *   → 解析成 docRef / sessionRef / mapRef（docRef 带人工/AI 可改的 title / preview）。
 */

const HEADING = /^(#{1,6})[ \t]+(.*)$/
const ITEM = /^([ \t]*)(?:[-*+]|\d+[.)])[ \t]+(.*)$/
const MARKER_ONLY = /^\s*%%(.+?)%%\s*$/
const MARKER_TAIL = /\s*%%([^%\n]+)%%\s*$/

let nodeSeq = 0
export function newId() {
  nodeSeq += 1
  return `n${nodeSeq.toString(36)}`
}
export function resetIdSeq() {
  nodeSeq = 0
}

/** 拆出文本尾部的 `%%…%%` 记号（可多个）。 */
export function splitMarkers(text) {
  const markers = []
  let rest = String(text ?? '')
  for (;;) {
    const match = MARKER_TAIL.exec(rest)
    if (!match) break
    markers.unshift(match[1].trim())
    rest = rest.slice(0, match.index)
  }
  return { text: rest.trim(), markers }
}

/** 一行的记号 → docRef / sessionRef / mapRef（互斥，取第一个命中的）。 */
export function refsFromMarkers(markers) {
  const out = { docRef: null, sessionRef: null, mapRef: null }
  let summary = null
  let mapTitle = null
  let docTitle = null
  let docPreview = null
  // 去掉双引号包裹；支持简单转义 \" 与 \\，让标题/预览里能出现引号与反斜杠。
  const unquote = (s) => {
    let v = String(s ?? '').trim()
    if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) {
      v = v.slice(1, -1).replace(/\\(["\\])/g, '$1')
    }
    return v
  }
  for (const raw of markers ?? []) {
    const m = String(raw).trim()
    if (m.startsWith('doc:file:')) {
      out.docRef = { kind: 'local', path: m.slice('doc:file:'.length).trim() }
    } else if (m.startsWith('doc:url:')) {
      out.docRef = { kind: 'url', url: m.slice('doc:url:'.length).trim() }
    } else if (m.startsWith('session:')) {
      out.sessionRef = { sessionId: m.slice('session:'.length).trim() }
    } else if (m.startsWith('map:')) {
      out.mapRef = { mapId: m.slice('map:'.length).trim() }
    } else if (m.startsWith('map-summary:')) {
      summary = m.slice('map-summary:'.length).trim().replace(/^"|"$/g, '')
    } else if (m.startsWith('map-title:')) {
      mapTitle = unquote(m.slice('map-title:'.length))
    } else if (m.startsWith('doc-title:')) {
      docTitle = unquote(m.slice('doc-title:'.length))
    } else if (m.startsWith('doc-preview:')) {
      docPreview = unquote(m.slice('doc-preview:'.length))
    }
  }
  if (out.mapRef && summary !== null) out.mapRef.summary = summary
  if (out.mapRef && mapTitle) out.mapRef.title = mapTitle
  if (out.docRef && docTitle) out.docRef.title = docTitle
  if (out.docRef && docPreview) out.docRef.preview = docPreview
  // 互斥：docRef > sessionRef > mapRef（按优先级保留最先命中的一类）
  const kinds = [out.docRef, out.sessionRef, out.mapRef].filter(Boolean).length
  if (kinds > 1) {
    if (out.docRef) { out.sessionRef = null; out.mapRef = null }
    else if (out.sessionRef) { out.mapRef = null }
  }
  return out
}

/** 把 refs 还原成 markers 列表的写法（供 bind/unbind 用）。 */
export function markersFromRefs(ref) {
  if (!ref) return []
  if (ref.kind === 'local') return [`doc:file:${ref.path}`]
  if (ref.kind === 'url') return [`doc:url:${ref.url}`]
  if (ref.sessionId) return [`session:${ref.sessionId}`]
  if (ref.mapId) return [`map:${ref.mapId}`]
  return []
}

/**
 * Markdown → tree。第一个 H1 是中心节点（没有则用 fallbackTitle）。
 * @param {string} text
 * @param {string} [fallbackTitle]
 */
export function parseMarkdown(text, fallbackTitle) {
  const src = String(text ?? '')
  let parseSeq = 0
  const nid = () => `n${(parseSeq += 1)}`
  const lines = src.split(/\r?\n/)
  const root = { id: 'root', text: String(fallbackTitle || '思维导图'), note: '', markers: [], children: [] }
  const stack = [{ node: root, rank: 0 }]
  let sawH1 = false
  let noteBuf = []
  let inFence = false
  let inFront = lines[0] === '---'

  const flushNote = () => {
    const body = noteBuf.join('\n').replace(/^\n+|\n+$/g, '')
    if (body) {
      const target = stack[stack.length - 1].node
      target.note = target.note ? `${target.note}\n${body}` : body
    }
    noteBuf = []
  }
  const push = (rank, node) => {
    flushNote()
    while (stack.length > 1 && stack[stack.length - 1].rank >= rank) stack.pop()
    stack[stack.length - 1].node.children.push(node)
    stack.push({ node, rank })
  }
  const attach = (node) => {
    const refs = refsFromMarkers(node.markers)
    if (refs.docRef) node.docRef = refs.docRef
    if (refs.sessionRef) node.sessionRef = refs.sessionRef
    if (refs.mapRef) node.mapRef = refs.mapRef
    return node
  }

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    if (inFront) {
      if (i > 0 && /^---\s*$/.test(line)) inFront = false
      continue
    }
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence
      noteBuf.push(line)
      continue
    }
    if (inFence) {
      noteBuf.push(line)
      continue
    }
    const heading = HEADING.exec(line)
    if (heading) {
      const level = heading[1].length
      const { text: body, markers } = splitMarkers(heading[2].trim())
      if (level === 1 && !sawH1) {
        sawH1 = true
        flushNote()
        root.text = body || root.text
        root.markers = markers
        attach(root)
        stack.length = 1
        continue
      }
      push(level, attach({ id: nid(), text: body || '未命名', note: '', markers, children: [] }))
      continue
    }
    const item = ITEM.exec(line)
    if (item) {
      const indent = item[1].replace(/\t/g, '  ').length
      const { text: body, markers } = splitMarkers(item[2].trim())
      if (!body && !markers.length) { noteBuf.push(''); continue }
      push(1000 + indent, attach({ id: nid(), text: body || '未命名', note: '', markers, children: [] }))
      continue
    }
    const markerOnly = MARKER_ONLY.exec(line)
    if (markerOnly && stack.length > 1) {
      flushNote()
      const node = stack[stack.length - 1].node
      node.markers.push(markerOnly[1].trim())
      attach(node)
      continue
    }
    if (/^\s*%%[^%]*%%\s*$/.test(line) && stack.length === 1) {
      root.markers.push(line.trim().slice(2, -2).trim())
      continue
    }
    noteBuf.push(line)
  }
  flushNote()
  return root
}

/** Tree → markdown。H1/H2/H3 用标题，更深用列表；markers 写回行尾。 */
export function renderMarkdown(root) {
  const lines = []
  const refToMarkers = (node) => {
    const list = Array.isArray(node.markers) ? node.markers.filter(Boolean) : []
    // 若节点上有 ref 字段但 markers 没写，则补上（保证往返）
    const have = new Set(list)
    const add = (m) => { if (!have.has(m)) { list.push(m); have.add(m) } }
  if (node.docRef?.kind === 'local' && node.docRef.path) add(`doc:file:${node.docRef.path}`)
  if (node.docRef?.kind === 'url' && node.docRef.url) add(`doc:url:${node.docRef.url}`)
  if (node.docRef?.title) add(`doc-title:"${String(node.docRef.title).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`)
  if (node.docRef?.preview) add(`doc-preview:"${String(node.docRef.preview).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`)
    if (node.sessionRef?.sessionId) add(`session:${node.sessionRef.sessionId}`)
    if (node.mapRef?.mapId) {
      add(`map:${node.mapRef.mapId}`)
      if (node.mapRef.title) add(`map-title:"${String(node.mapRef.title).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`)
      if (node.mapRef.summary) add(`map-summary:"${node.mapRef.summary}"`)
    }
    return list
  }
  const walk = (node, depth) => {
    const text = String(node.text ?? '').replace(/\r?\n/g, '<br>')
    const markers = refToMarkers(node)
    if (depth === 0) {
      lines.push(`# ${text}`)
      for (const m of markers) lines.push(`%%${m}%%`)
    } else if (depth <= 3) {
      lines.push(`${'#'.repeat(depth + 1)} ${text}`)
      for (const m of markers) lines.push(`%%${m}%%`)
    } else {
      const indent = '  '.repeat(Math.max(0, depth - 4))
      const tail = markers.map((m) => ` %%${m}%%`).join('')
      lines.push(`${indent}- ${text}${tail}`)
    }
    if (node.note && String(node.note).trim()) {
      for (const line of String(node.note).replace(/\r\n/g, '\n').split('\n')) lines.push(line)
    }
    const kids = Array.isArray(node.children) ? node.children : []
    if (kids.length && depth >= 1) lines.push('')
    for (const kid of kids) walk(kid, depth + 1)
  }
  walk(root, 0)
  const body = lines.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()
  return `---\nmindmap: true\n---\n\n${body}\n`
}

export function countNodes(node) {
  let total = 1
  for (const kid of node.children ?? []) total += countNodes(kid)
  return total
}

export function treeDepth(node, depth = 0) {
  let best = depth
  for (const kid of node.children ?? []) best = Math.max(best, treeDepth(kid, depth + 1))
  return best
}

/** 文件是否自称是思维导图（front matter 或 ```mindmap 围栏）。 */
export function declaresMindmap(text) {
  const src = String(text ?? '')
  const front = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/.exec(src)
  if (front && /^\s*mindmap(-structure|-theme|-edge|-edge-dash|-edge-corner)?\s*:/im.test(front[1])) return true
  return /```(?:mindmap|gogoga-mindmap)\b/i.test(src)
}

export function looksLikeMindmap(tree) {
  return countNodes(tree) >= 1 && treeDepth(tree) >= 0
}

/** 从 tree 里按 id 找节点。 */
export function findNode(node, id) {
  if (!node) return null
  if (node.id === id) return node
  for (const kid of node.children ?? []) {
    const hit = findNode(kid, id)
    if (hit) return hit
  }
  return null
}
