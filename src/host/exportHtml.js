/**
 * dsh-ym-mindmap — 导出只读 HTML 工程（zip）。
 * 产出：index.html（主图）+ maps/<mapId>.html + sessions/<id>.html + data/*.js + files/* + assets/*。
 */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { getWorkspace, readWorkspaceMap, memberSessions } from './workspace.js'
import { readChildMap } from './maps.js'
import { transcriptFromEvents } from './sessionTranscript.js'
import { excelPreview, wordPreview } from './officePreview.js'
import { fileKindOf } from '../shared/filekinds.js'
import { confine } from './confine.js'
import { buildZip } from './zip.js'
import { buildViewerJs, buildViewerCss } from './exportViewer.js'

const escScriptJson = (v) => JSON.stringify(v).replace(/</g, '\\u003c')
function safeName(s) { return (String(s ?? '').replace(/[^\w.\-\u4e00-\u9fff]+/g, '_').slice(0, 80) || 'x') }

function htmlPage(title, dataRel, base) {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${String(title).replace(/[<>&"]/g, '')}</title>
<link rel="stylesheet" href="${base}assets/app.css">
</head>
<body>
<div id="app"></div>
<script src="${base}${dataRel}"></script>
<script src="${base}assets/app.js"></script>
</body>
</html>`
}

async function tryReadDoc(ctx, ws, path) {
  const fk = fileKindOf(path)
  const abs = confine(ws.path, path)
  try {
    if (fk === 'md') {
      const text = await readFile(abs, 'utf8')
      return { kind: 'md', text }
    }
    if (fk === 'image' || fk === 'pdf') {
      const buf = await readFile(abs)
      return { kind: fk, buf, ext: String(path).split('.').pop().toLowerCase() }
    }
    if (fk === 'excel') return { kind: 'excel', ...(await excelPreview(abs)) }
    if (fk === 'word') return { kind: 'word', ...(await wordPreview(abs)) }
    if (fk === 'text') {
      const buf = await readFile(abs)
      const LIMIT = 200 * 1024
      const truncated = buf.length > LIMIT
      return { kind: 'text', text: buf.subarray(0, LIMIT).toString('utf8'), bytes: buf.length, truncated }
    }
    return null
  } catch (e) { return { kind: 'missing', error: String(e?.message ?? e) } }
}

async function readSessionEvents(ctx, sessionId) {
  try {
    const sq = (typeof ctx.get === 'function' ? ctx.get('sessionQuery') : undefined) ?? ctx.sessionQuery
    if (sq && typeof sq.readSession === 'function') {
      const snap = await sq.readSession(sessionId)
      return snap?.events ?? []
    }
  } catch { /* ignore */ }
  return []
}

/** @returns {{ filename: string, buffer: Buffer, stats: object }} */
export async function buildExportZip(ctx, workspaceId, opts = {}) {
  const ws = getWorkspace(ctx, workspaceId)
  if (!ws) throw new Error('workspace not found')
  const main = await readWorkspaceMap(ws)
  if (!main.exists || !main.tree) throw new Error('mindmap not found')

  const entries = []
  const docCache = new Map() // path -> doc data (with src relative)
  const sessions = new Map() // sessionId -> { title }


  // 收集整张图（含子导图）的 map 页面
  const pages = []
  const pageByMap = new Map()
  const mapQueue = [{ mapId: null }]
  const seenMapIds = new Set()
  while (mapQueue.length && pages.length < 80) {
    const cur = mapQueue.shift()
    const key = cur.mapId === null ? null : cur.mapId
    if (pageByMap.has(key)) continue
    let tree = cur.tree
    let title = cur.title
    if (cur.mapId !== null) {
      const child = await readChildMap(ws, cur.mapId)
      if (!child.exists || !child.tree) continue
      tree = child.tree
      title = child.tree.text || cur.mapId
    } else {
      tree = main.tree
      title = main.tree.text || ws.title || '导图'
    }
    const idx = pages.length
    const isRoot = cur.mapId === null
    const pageFile = isRoot ? 'index.html' : `maps/${safeName(cur.mapId)}.html`
    const base = isRoot ? '' : '../'
    const crumbs = [{ title: ws.title || '工作区', href: isRoot ? null : base + 'index.html' }, { title, href: null }]
    pages.push({ idx, mapId: cur.mapId, tree, title, pageFile, base, crumbs })
    pageByMap.set(key, pages[pages.length - 1])
    const walk = (n) => {
      if (!n) return
      if (n.mapRef && n.mapRef.mapId && !pageByMap.has(n.mapRef.mapId) && !seenMapIds.has(n.mapRef.mapId)) { seenMapIds.add(n.mapRef.mapId); mapQueue.push({ mapId: n.mapRef.mapId }) }
      if (n.docRef && n.docRef.kind === 'local' && n.docRef.path && !docCache.has(n.docRef.path)) docCache.set(n.docRef.path, null)
      if (n.sessionRef && n.sessionRef.sessionId && !sessions.has(n.sessionRef.sessionId)) sessions.set(n.sessionRef.sessionId, { title: n.sessionRef.title || '' })
      ;(n.children || []).forEach(walk)
    }
    walk(tree)
  }


  // 文档资料 + 图片/pdf 文件条目
  let fileSeq = 0
  for (const path of docCache.keys()) {
    const d = await tryReadDoc(ctx, ws, path)
    if (!d) continue
    let dd = d
    if (d.kind === 'image' || d.kind === 'pdf') {
      const fn = `files/${fileSeq++}-${safeName(String(path).split(/[\\/]/).pop() || 'file')}`
      entries.push({ name: fn, data: d.buf })
      dd = { kind: d.kind, src: fn }
    }
    if (!dd.kind) continue
    docCache.set(path, dd)
  }

  // 会话快照
  const sessInfo = new Map()
  for (const [sid, meta] of sessions) {
    const events = await readSessionEvents(ctx, sid)
    const t = transcriptFromEvents(events, { limit: 200 })
    let title = meta.title || ''
    if (!title) {
      try {
        const sq = (typeof ctx.get === 'function' ? ctx.get('sessionQuery') : undefined) ?? ctx.sessionQuery
        if (sq && typeof sq.readTitle === 'function') { const ts = await sq.readTitle(sid); if (ts && ts.title) title = ts.title }
      } catch { /* ignore */ }
    }
    if (!title) { try { const ms = memberSessions(ctx, ws).find((x) => x.sessionId === sid); if (ms && ms.title) title = ms.title } catch { /* ignore */ } }
    if (!title) title = sid
    sessInfo.set(sid, { sessionId: sid, title, total: t.total, messages: t.items })
    entries.push({ name: `sessions/${safeName(sid)}.html`, data: htmlPage(title, `data/session-${safeName(sid)}.js`, '../') })
    entries.push({ name: `data/session-${safeName(sid)}.js`, data: `window.__MMD_PAGE__ = ${escScriptJson({ kind: 'session', sessionId: sid, title, messages: t.items, total: t.total, chatSnapshot: (opts.chatSnapshots && opts.chatSnapshots[sid]) || null, back: '../index.html' })};\n` })
  }

  // 页数据
  for (const p of pages) {
    const docsForPage = {}
    const walk = (n) => { if (!n) return; if (n.docRef && n.docRef.kind === 'local' && n.docRef.path && docCache.has(n.docRef.path)) { const d = docCache.get(n.docRef.path); if (d) docsForPage[n.docRef.path] = d }; (n.children || []).forEach(walk) }
    walk(p.tree)
    const data = {
      kind: 'map', mapId: p.mapId === null ? null : p.mapId, title: p.title, tree: p.tree,
      crumbs: p.crumbs, cwd: ws.path || '', docs: docsForPage,
      mapLinks: Object.fromEntries(pages.filter((x) => x.mapId !== null).map((x) => [x.mapId, p.base + 'maps/' + safeName(x.mapId) + '.html'])),
      sessionLinks: Object.fromEntries([...sessions.keys()].map((id) => [id, p.base + 'sessions/' + safeName(id) + '.html'])),
      sessions: Object.fromEntries([...sessions.keys()].map((id) => [id, { title: (sessInfo.get(id) || {}).title || id }])),
    }
    const dataRel = `data/page-${p.idx}.js`
    entries.push({ name: dataRel, data: `window.__MMD_PAGE__ = ${escScriptJson(data)};\n` })
    entries.push({ name: p.pageFile, data: htmlPage(p.title, dataRel, p.base) })
  }

  // 共享资源
  entries.push({ name: 'assets/app.js', data: buildViewerJs() })
  entries.push({ name: 'assets/app.css', data: buildViewerCss() })
  entries.push({ name: 'manifest.json', data: JSON.stringify({ app: 'dsh-ym-mindmap-export', version: 1, exportedAt: new Date().toISOString(), workspace: { id: ws.id, title: ws.title || '', path: ws.path || '' }, pages: pages.map((p) => p.pageFile), sessions: [...sessions.keys()] }, null, 2) })
  entries.push({ name: 'README.txt', data: 'dsh-ym-mindmap 导出的只读 HTML 工程。\n直接打开 index.html 即可（无需联网）。\n地图：maps/*.html；会话：sessions/*.html（只读聊天，无输入框）。\n' })

  const buffer = buildZip(entries)
  const stamp = new Date().toISOString().slice(0, 10)
  const filename = `dsh-ym-mindmap-export-${stamp}.zip`
  return { filename, buffer, stats: { pages: pages.length, sessions: sessions.size, docs: docCache.size, files: entries.length } }
}
