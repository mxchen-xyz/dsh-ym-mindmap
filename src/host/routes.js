/**
 * dsh-ym-mindmap — Host 路由（前缀 /dsh-ym-mindmap）。
 *
 *   GET  /health                  { ok, version }
 *   GET  /workspaces              工作区列表
 *   GET  /workspace?workspaceId=  该工作区导图 + 成员会话
 *   POST /save                    写回 <workspace>/.dsh/mindmap.md（唯一目标）
 *   GET  /sessions?workspaceId=   成员会话
 *   GET  /session-activity?sessionId=  「正在做什么」一句摘要
 *   GET  /docraw?path=&workspaceId=     读本地 md 全文
 *   POST /docraw/save             写本地 md 全文
 *   GET  /list?dir=&workspaceId=  列工作区 .md
 *   GET  /thumb?path=&workspaceId= 缩略 {title, preview}
 *   GET  /map?mapId=&workspaceId= 子导图
 *   POST /bind-session            写 %%session:…%%
 */
import { readFile } from 'node:fs/promises'
import { BASE, MAX_SAVE_BYTES } from '../shared/constants.js'
import { fileKindOf, FILE_KIND_LABEL } from '../shared/filekinds.js'
import { confine } from './confine.js'
import { parseMarkdown, renderMarkdown, countNodes, declaresMindmap, findNode } from './markdown.js'
import { listWorkspaces, getWorkspace, memberSessions, readWorkspaceMap, writeWorkspaceMap, newMapMarkdown, withWorkspacePath } from './workspace.js'
import { readDocRaw, saveDocRaw, docThumb, listDocs, listTree, newDoc, newFolder } from './docs.js'
import { activityFromEvents } from './sessionActivity.js'
import { transcriptFromEvents } from './sessionTranscript.js'
import { readChildMap, writeChildMap, createChildMap } from './maps.js'
import { llmSummarize, localSummary } from './docSummary.js'
import { excelPreview, wordPreview } from './officePreview.js'
import { buildExportZip } from './exportHtml.js'
import { VERSION as PKG_VERSION } from './version.js'
import { serveRuntime, handleDrawioApi } from './drawioRuntime.js'

// 版本号唯一来源：package.json 的 version（发布时只改 package.json）。
export const VERSION = PKG_VERSION

export function sendJson(res, body, status = 200) {
  const payload = Buffer.from(JSON.stringify(body))
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': String(payload.length),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  })
  res.end(payload)
}

export function readBody(req, limit = MAX_SAVE_BYTES) {
  return new Promise((resolvePromise, reject) => {
    const chunks = []
    let total = 0
    req.on('data', (chunk) => {
      total += chunk.length
      if (total > limit) { reject(new Error('request body is too large')); req.destroy(); return }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try { resolvePromise(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')) }
      catch (error) { reject(new Error(`invalid JSON body: ${error?.message ?? error}`)) }
    })
    req.on('error', reject)
  })
}

/**
 * 造路由 handler。ctx 依赖可注入（单测时给假实现）。
 * @param {object} ctx { workspaceRegistry, sessionEventReader? }
 */
export function createHandler(ctx, options = {}) {
  const installer = options.installer ?? null
  return async function handle(req, res) {
    const host = req.headers?.host ?? '127.0.0.1'
    const url = new URL(req.url ?? '/', `http://${host}`)
    if (!url.pathname.startsWith(BASE)) return
    const route = url.pathname.slice(BASE.length) || '/'
    const method = String(req.method ?? 'GET').toUpperCase()

    try {
      if (route === '/health') return sendJson(res, { ok: true, version: VERSION })

      // drawio 离线运行时（webapp，首次使用下载）静态资源：GET /dsh-ym-mindmap/runtime/*
      if (route === '/runtime' || route.startsWith('/runtime/')) {
        if (await serveRuntime(req, res, route)) return
      }
      // drawio 文件 API（乐观锁写回 / 版本查询 / 带 version 读取）
      if (route.startsWith('/drawio/')) {
        return handleDrawioApi(req, res, route, ctx, { sendJson, readBody, getWorkspace, resolveDrawioScope, installer })
      }

      if (route === '/workspaces' && method === 'GET') {
        return sendJson(res, { ok: true, workspaces: listWorkspaces(ctx) })
      }

      if (route === '/workspace' && method === 'GET') {
        const ws = getWorkspace(ctx, url.searchParams.get('workspaceId') ?? '')
        if (!ws) return sendJson(res, { ok: false, error: 'workspace not found' }, 404)
        const map = await readWorkspaceMap(ws)
        return sendJson(res, {
          ok: true,
          workspaceId: ws.id,
          title: ws.title ?? '',
          exists: map.exists,
          path: map.path,
          markdown: map.exists ? map.text : '',
          tree: map.exists ? map.tree : null,
          nodes: map.exists ? countNodes(map.tree) : 0,
          sessions: memberSessions(ctx, ws),
        })
      }

      if (route === '/save' && method === 'POST') {
        const body = await readBody(req)
        const ws = getWorkspace(ctx, String(body.workspaceId ?? ''))
        if (!ws) return sendJson(res, { ok: false, error: 'workspace not found' }, 404)
        let markdown
        if (typeof body.markdown === 'string') markdown = body.markdown
        else if (body.tree) markdown = renderMarkdown(body.tree)
        else return sendJson(res, { ok: false, error: 'markdown or tree required' }, 400)
        if (Buffer.byteLength(markdown, 'utf8') > MAX_SAVE_BYTES) return sendJson(res, { ok: false, error: 'too large' }, 413)
        // D-06：带 mapId 就写子导图 <ws>/.dsh/mindmaps/<mapId>.md；不带 = 原样写主图。
        if (body.mapId) {
          let out
          try { out = await writeChildMap(ws, String(body.mapId), markdown) }
          catch (e) { return sendJson(res, { ok: false, error: String(e?.message ?? e) }, 400) }
          return sendJson(res, { ok: true, path: out.path, bytes: out.bytes, mapId: String(body.mapId) })
        }
        const out = await writeWorkspaceMap(ws, markdown)
        return sendJson(res, { ok: true, path: out.path, bytes: out.bytes })
      }

      if (route === '/new' && method === 'POST') {
        const body = await readBody(req)
        const ws = getWorkspace(ctx, String(body.workspaceId ?? ''))
        if (!ws) return sendJson(res, { ok: false, error: 'workspace not found' }, 404)
        const markdown = newMapMarkdown(body.topic || '新主题')
        const out = await writeWorkspaceMap(ws, markdown)
        return sendJson(res, { ok: true, path: out.path, markdown })
      }

      if (route === '/sessions' && method === 'GET') {
        const ws = getWorkspace(ctx, url.searchParams.get('workspaceId') ?? '')
        if (!ws) return sendJson(res, { ok: false, error: 'workspace not found' }, 404)
        return sendJson(res, { ok: true, sessions: memberSessions(ctx, ws) })
      }

      if (route === '/session-activity' && method === 'GET') {
        const sessionId = url.searchParams.get('sessionId') ?? ''
        const read = await readSessionEvents(ctx, sessionId)
        return sendJson(res, { ok: true, activity: activityFromEvents(read.events) })
      }

      // 会话弹窗：读该会话的消息（最近 limit 条）
      if (route === '/session-messages' && method === 'GET') {
        const sessionId = url.searchParams.get('sessionId') ?? ''
        if (!sessionId) return sendJson(res, { ok: false, error: 'sessionId required' }, 400)
        const read = await readSessionEvents(ctx, sessionId)
        if (read.error) return sendJson(res, { ok: false, error: read.error })
        const asked = Number(url.searchParams.get('limit') ?? '')
        const t = transcriptFromEvents(read.events, { limit: Number.isFinite(asked) && asked > 0 ? asked : 120 })
        return sendJson(res, { ok: true, sessionId, total: t.total, messages: t.items, truncated: t.truncated })
      }

      if (route === '/docraw' && method === 'GET') {
        const ws = getWorkspace(ctx, url.searchParams.get('workspaceId') ?? '')
        if (!ws) return sendJson(res, { ok: false, error: 'workspace not found' }, 404)
        const path = url.searchParams.get('path') ?? ''
        const doc = await readDocRaw(ws, path)
        return sendJson(res, { ok: true, ...doc })
      }

      // 媒体文件原样字节（图片 <img> / PDF <iframe> 用）
      if (route === '/raw' && method === 'GET') {
        const ws = getWorkspace(ctx, url.searchParams.get('workspaceId') ?? '')
        if (!ws) return sendJson(res, { ok: false, error: 'workspace not found' }, 404)
        try {
          const abs = confine(ws.path, url.searchParams.get('path') ?? '')
          const data = await readFile(abs)
          const ext = String(abs).toLowerCase().split('.').pop()
          const mime = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml', pdf: 'application/pdf' }[ext] || 'application/octet-stream'
          res.writeHead(200, { 'content-type': mime, 'content-length': String(data.length), 'cache-control': 'no-store' })
          res.end(data)
          return
        } catch (error) { return sendJson(res, { ok: false, error: String(error?.message ?? error) }, 404) }
      }

      // 文件预览：图片 / PDF → src；Excel / Word → 服务端解析成 JSON
      if (route === '/file-preview' && method === 'GET') {
        const ws = getWorkspace(ctx, url.searchParams.get('workspaceId') ?? '')
        if (!ws) return sendJson(res, { ok: false, error: 'workspace not found' }, 404)
        const path = url.searchParams.get('path') ?? ''
        const kind = fileKindOf(path)
        try {
          if (kind === 'image' || kind === 'pdf') {
            const src = `${BASE}/raw?workspaceId=${encodeURIComponent(ws.id)}&path=${encodeURIComponent(path)}`
            return sendJson(res, { ok: true, kind, src })
          }
          const abs = confine(ws.path, path)
          if (kind === 'excel') return sendJson(res, { ok: true, kind, ...(await excelPreview(abs)) })
          if (kind === 'word') return sendJson(res, { ok: true, kind, ...(await wordPreview(abs)) })
          if (kind === 'text' || kind === 'drawio') {
            const buf = await readFile(abs)
            const LIMIT = 200 * 1024
            const truncated = buf.length > LIMIT
            const text = buf.subarray(0, LIMIT).toString('utf8')
            return sendJson(res, { ok: true, kind, text, bytes: buf.length, truncated })
          }
          return sendJson(res, { ok: false, error: 'unsupported preview kind: ' + kind })
        } catch (error) { return sendJson(res, { ok: false, error: String(error?.message ?? error) }) }
      }

      // 导出只读 HTML 工程（zip）
      if (route === '/export-zip' && (method === 'GET' || method === 'POST')) {
        try {
          let chatSnapshots
          if (method === 'POST') {
            try { const body = await readBody(req, 64 * 1024 * 1024); chatSnapshots = body && body.chatSnapshots } catch { chatSnapshots = undefined }
          }
          const out = await buildExportZip(ctx, url.searchParams.get('workspaceId') ?? '', { chatSnapshots })
          res.writeHead(200, {
            'content-type': 'application/zip',
            'content-length': String(out.buffer.length),
            'content-disposition': `attachment; filename="${out.filename}"`,
            'cache-control': 'no-store',
          })
          res.end(out.buffer)
          return
        } catch (error) { return sendJson(res, { ok: false, error: String(error?.message ?? error) }, 400) }
      }

      if (route === '/docraw/save' && method === 'POST') {
        const body = await readBody(req)
        const ws = getWorkspace(ctx, String(body.workspaceId ?? ''))
        if (!ws) return sendJson(res, { ok: false, error: 'workspace not found' }, 404)
        const out = await saveDocRaw(ws, String(body.path ?? ''), body.content ?? '')
        return sendJson(res, { ok: true, ...out })
      }

      if (route === '/list' && method === 'GET') {
        const ws = getWorkspace(ctx, url.searchParams.get('workspaceId') ?? '')
        if (!ws) return sendJson(res, { ok: false, error: 'workspace not found' }, 404)
        const t = await listTree(ws, url.searchParams.get('dir') ?? '')
        return sendJson(res, { ok: true, entries: t.entries, dirs: t.dirs })
      }

      // 草稿「新建 md 文件」/「新建此文件」：父目录不存在就自动建；已存在 → 400，不覆盖。
      if (route === '/docraw/new' && method === 'POST') {
        const body = await readBody(req)
        const ws = getWorkspace(ctx, String(body.workspaceId ?? ''))
        if (!ws) return sendJson(res, { ok: false, error: 'workspace not found' }, 404)
        try {
          const out = await newDoc(ws, body.path, body.content, body.kind)
          return sendJson(res, { ok: true, ...out, created: true })
        } catch (e) { return sendJson(res, { ok: false, error: String(e?.message ?? e) }, 400) }
      }

      // 草稿「新建文件夹」：只建目录（空目录也显示在树里）。
      if (route === '/folder/new' && method === 'POST') {
        const body = await readBody(req)
        const ws = getWorkspace(ctx, String(body.workspaceId ?? ''))
        if (!ws) return sendJson(res, { ok: false, error: 'workspace not found' }, 404)
        try {
          const out = await newFolder(ws, body.path)
          return sendJson(res, { ok: true, ...out })
        } catch (e) { return sendJson(res, { ok: false, error: String(e?.message ?? e) }, 400) }
      }

      if (route === '/thumb' && method === 'GET') {
        const ws = getWorkspace(ctx, url.searchParams.get('workspaceId') ?? '')
        if (!ws) return sendJson(res, { ok: false, error: 'workspace not found' }, 404)
        const t = await docThumb(ws, url.searchParams.get('path') ?? '')
        return sendJson(res, { ok: true, ...t })
      }

      if (route === '/map' && method === 'GET') {
        const ws = getWorkspace(ctx, url.searchParams.get('workspaceId') ?? '')
        if (!ws) return sendJson(res, { ok: false, error: 'workspace not found' }, 404)
        const m = await readChildMap(ws, url.searchParams.get('mapId') ?? '')
        return sendJson(res, { ok: true, ...m })
      }

      // 新建子导图：<ws>/.dsh/mindmaps/<mapId>.md（只有中心节点）。不给 mapId 时按 title 生成、撞名加后缀。
      if (route === '/map/new' && method === 'POST') {
        const body = await readBody(req)
        const ws = getWorkspace(ctx, String(body.workspaceId ?? ''))
        if (!ws) return sendJson(res, { ok: false, error: 'workspace not found' }, 404)
        try {
          const out = await createChildMap(ws, { mapId: body.mapId ? String(body.mapId) : undefined, title: body.title })
          return sendJson(res, { ok: true, mapId: out.mapId, path: out.path, bytes: out.bytes, tree: out.tree, markdown: out.markdown })
        } catch (e) { return sendJson(res, { ok: false, error: String(e?.message ?? e) }, 400) }
      }

      // U5：挂文档 → 读文档（本地 md 或 URL）→ 模型给「缩略图」{ title, summary }。模型不可用→本地兜底。
      if (route === '/doc-summary' && method === 'POST') {
        const body = await readBody(req)
        const ws = getWorkspace(ctx, String(body.workspaceId ?? ''))
        if (!ws) return sendJson(res, { ok: false, error: 'workspace not found' }, 404)
        let text = ''
        let fallbackTitle = ''
        let kind = 'doc'
        if (body.url) {
          const u = String(body.url)
          if (!/^https?:\/\//i.test(u)) return sendJson(res, { ok: false, error: 'only http(s) url' }, 400)
          try {
            const r = await fetch(u, { redirect: 'follow' })
            if (!r.ok) return sendJson(res, { ok: false, error: `fetch ${r.status}` }, 400)
            const html = await r.text()
            text = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 6000)
            fallbackTitle = u.replace(/^https?:\/\//, '').slice(0, 60)
            kind = 'url'
          } catch (e) { return sendJson(res, { ok: false, error: String(e?.message ?? e) }, 400) }
        } else if (body.path) {
          const fk = fileKindOf(String(body.path))
          if (fk && fk !== 'md') return sendJson(res, { ok: true, title: String(body.path).split(/[\\/]/).pop() || '', summary: (FILE_KIND_LABEL[fk] || '文件') + ' · 点击预览', via: 'local' })
          try { const d = await readDocRaw(ws, String(body.path)); text = d.text ?? '' } catch (e) { return sendJson(res, { ok: false, error: String(e?.message ?? e) }, 400) }
          fallbackTitle = String(body.path).split(/[\\/]/).pop() || ''
        } else return sendJson(res, { ok: false, error: 'path or url required' }, 400)
        const ai = await llmSummarize(ctx, text, kind)
        if (ai) return sendJson(res, { ok: true, ...ai })
        return sendJson(res, { ok: true, ...localSummary(text, fallbackTitle), via: 'local' })
      }

      if (route === '/bind-session' && method === 'POST') {
        const body = await readBody(req)
        const ws = getWorkspace(ctx, String(body.workspaceId ?? ''))
        if (!ws) return sendJson(res, { ok: false, error: 'workspace not found' }, 404)
        const map = await readWorkspaceMap(ws)
        if (!map.exists) return sendJson(res, { ok: false, error: 'mindmap not found' }, 404)
        const node = findNode(map.tree, String(body.nodeId ?? ''))
        if (!node) return sendJson(res, { ok: false, error: 'node not found' }, 404)
        const sessionId = String(body.sessionId ?? '')
        if (!sessionId) return sendJson(res, { ok: false, error: 'sessionId required' }, 400)
        node.sessionRef = { sessionId }
        node.docRef = null
        node.mapRef = null
        node.markers = (node.markers ?? []).filter((m) => !/^(doc:|session:|map:|map-summary:)/.test(m))
        const out = await writeWorkspaceMap(ws, renderMarkdown(map.tree))
        return sendJson(res, { ok: true, path: out.path })
      }

      return sendJson(res, { ok: false, error: 'unknown route' }, 404)
    } catch (error) {
      return sendJson(res, { ok: false, error: String(error?.message ?? error) }, 500)
    }
  }
}

/** 读原始 md 文件，供调用方校验 declaresMindmap。 */
export async function readTextOrEmpty(path) {
  try { return await readFile(path, 'utf8') } catch { return '' }
}

/**
 * 给 drawio 文件 API 解析作用域：优先 workspaceId；否则用 sessionId / cwd
 * （dsh-better-sidebar 的 .drawio 文件查看器只拿到 sessionId + cwd，没有 workspaceId）。
 *
 * cwd 只接受本机可用的绝对目录（host 端不信任客户端传入的任意相对路径）；
 * 拿 session cwd 时先问 ctx.sessions（权威），再退到客户端给的绝对 cwd。
 */
function resolveDrawioScope(ctx, input) {
  const workspaceId = String(input.workspaceId ?? '')
  if (workspaceId) return getWorkspace(ctx, workspaceId)
  const sessionId = String(input.sessionId ?? '')
  let cwd = ''
  if (sessionId) {
    try {
      const live = ctx.sessions && typeof ctx.sessions.get === 'function' ? ctx.sessions.get(sessionId) : undefined
      if (live) cwd = String(live.header?.cwd || live.cwd || '')
    } catch { /* fall through */ }
  }
  if (!cwd && input.cwd) cwd = String(input.cwd)
  if (!cwd) return undefined
  // 匹配已注册工作区（按 path，大小写/尾斜杠宽松比较）→ 拿 workspaceId，方便回给前端。
  try {
    for (const raw of (ctx.workspaceRegistry?.list?.() ?? [])) {
      let p = ''
      try { p = withWorkspacePath(ctx, raw).path } catch { /* skip */ }
      if (p && sameDir(p, cwd)) return getWorkspace(ctx, raw.id)
    }
  } catch { /* ignore */ }
  return { path: cwd, id: '', title: '' }
}

function sameDir(a, b) {
  const norm = (s) => String(s || '').replace(/[\\/]+$/, '').replace(/\\/g, '/').toLowerCase()
  return norm(a) === norm(b)
}

/** 读一个会话的原始事件：sessionQuery（正式路径）→ sessionEventReader（测试/注入）→ 活会话 snapshot。 */
async function readSessionEvents(ctx, sessionId) {
  try {
    const sq = (typeof ctx.get === 'function' ? ctx.get('sessionQuery') : undefined) ?? ctx.sessionQuery
    if (sq && typeof sq.readSession === 'function') {
      const snap = await sq.readSession(sessionId)
      return { events: snap?.events ?? [] }
    }
    if (typeof ctx.sessionEventReader === 'function') {
      const events = await ctx.sessionEventReader(sessionId)
      return { events: Array.isArray(events) ? events : events?.events ?? [] }
    }
    const live = ctx.sessions && typeof ctx.sessions.get === 'function' ? ctx.sessions.get(sessionId) : undefined
    if (live && typeof live.snapshotEvents === 'function') return { events: live.snapshotEvents() }
    return { events: [], error: 'session reader unavailable' }
  } catch (error) {
    return { events: [], error: String(error?.message ?? error) }
  }
}

export { declaresMindmap, parseMarkdown }
