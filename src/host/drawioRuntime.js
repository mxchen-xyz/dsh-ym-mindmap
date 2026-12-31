/**
 * dsh-ym-mindmap — drawio 离线运行时（首次使用下载到 ~/.dsh/storages）+ .drawio 文件 API。
 *
 * 思路参考 @civilization/dsh-drawio 的本地静态运行时方案，但按我们插件的约定重写：
 *   - GET  /dsh-ym-mindmap/runtime/*      静态资源（index.html?embed=1&proto=json&offline=1… → draw.io 离线编辑器；未安装时 409 引导）
 *   - GET|POST /dsh-ym-mindmap/drawio/webapp-status   编辑器资源状态 / 启动下载（GET 查询，POST 启动）
 *   - POST /dsh-ym-mindmap/drawio/save    { workspaceId, path, content, baseVersion } 乐观锁写回 .drawio
 *   - GET  /dsh-ym-mindmap/drawio/meta    ?workspaceId=&path=  → { ok, path, version, size }（版本号 = mtimeMs:size）
 *
 * 路径一律 confine 在工作区根内；只允许 .drawio；上限 10MB。
 */
import { stat, readFile } from 'node:fs/promises'
import { extname, join, normalize, relative, sep } from 'node:path'
import { BASE } from '../shared/constants.js'
import { confine } from './confine.js'
import { DRAWIO_VERSION, DRAWIO_SHA256, resolveDshHome } from './webappInstall.js'

export const RUNTIME_BASE = `${BASE}/runtime`
export const DRAWIO_API = `${BASE}/drawio`

const MAX_DIAGRAM_BYTES = 10 * 1024 * 1024
export const MAX_DRAWIO_BYTES = MAX_DIAGRAM_BYTES

/** 运行时根目录：<DSH_HOME>/storages/dsh-ym-mindmap/webapp（由 WebappInstaller 管理；测试可注入 root）。 */
let runtimeRootOverride = null
export function setRuntimeRoot(root) { runtimeRootOverride = root || null }
export function getRuntimeRoot() { return runtimeRootOverride }
/** 生产默认根：与 WebappInstaller 的落盘位置一致。 */
function defaultRuntimeRoot() {
  try { return join(resolveDshHome(), 'storages', 'dsh-ym-mindmap', 'webapp') } catch { return null }
}
function activeRuntimeRoot() {
  return runtimeRootOverride || defaultRuntimeRoot()
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.eot': 'application/vnd.ms-fontobject',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
}

function mimeOf(p) {
  return MIME[extname(String(p)).toLowerCase()] || 'application/octet-stream'
}

function allowOrigin(pathname) {
  return pathname === RUNTIME_BASE || pathname.startsWith(`${RUNTIME_BASE}/`)
}

function guardRuntimeFile(rel) {
  const root = activeRuntimeRoot()
  if (!root) return null
  const requested = String(rel || '').replace(/\\/g, '/').replace(/^\/+/, '')
  if (!requested || requested.includes('\0')) return null
  const candidate = normalize(join(root, requested))
  const relToRoot = relative(root, candidate)
  if (!relToRoot || relToRoot.startsWith('..') || relToRoot.includes(`..${sep}`) || /^[A-Za-z]:/.test(relToRoot)) return null
  return candidate
}

/**
 * 处理 /runtime/* 静态资源。返回 true 表示已处理（命中本前缀），false 表示不是本路由。
 * 注意：我们的 routes.js 拿到的是 /dsh-ym-mindmap 截掉后的子路径（/runtime/…），这里接子路径。
 */
export async function serveRuntime(req, res, subRoute) {
  if (subRoute !== '/runtime' && !subRoute.startsWith('/runtime/')) return false
  const root = activeRuntimeRoot()
  if (!root) {
    // 编辑器资源还没安装：引导客户端去拉 webapp-status / 启动下载。
    res.writeHead(409, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    res.end(JSON.stringify({ ok: false, error: 'webapp not installed', action: 'install', statusUrl: `${DRAWIO_API}/webapp-status` }))
    return true
  }
  // 根目录在但 index.html 缺失（安装中断/被清）→ 同样引导重装。
  try {
    const entry = await stat(join(root, 'index.html'))
    if (!entry.isFile()) throw new Error('not a file')
  } catch {
    res.writeHead(409, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    res.end(JSON.stringify({ ok: false, error: 'webapp not installed', action: 'install', statusUrl: `${DRAWIO_API}/webapp-status` }))
    return true
  }
  const raw = subRoute.slice('/runtime'.length) || '/index.html'
  const decoded = (() => { try { return decodeURIComponent(raw) } catch { return raw } })()
  const fileRel = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '')
  const candidate = guardRuntimeFile(fileRel)
  if (!candidate) { res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' }); res.end('Forbidden'); return true }
  try {
    const info = await stat(candidate)
    if (!info.isFile()) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('Not found'); return true }
    res.writeHead(200, {
      'content-type': mimeOf(candidate),
      'content-length': info.size,
      'cache-control': 'public, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'SAMEORIGIN',
    })
    if (String(req.method || 'GET').toUpperCase() === 'HEAD') { res.end(); return true }
    // 不用 s.pipe(res)：测试/自定义 res 可能没有 on()；手动读块再 end，兼容真实 ServerResponse。
    const buf = await readFile(candidate)
    res.end(buf)
    return true
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('Not found'); return true
  }
}

/** .drawio 路径校验 + 工作区内定位。 */
function locateDrawio(ws, path) {
  const p = String(path || '').replace(/\\/g, '/').trim()
  if (!/\.drawio$/i.test(p)) throw new Error('path must end with .drawio')
  const abs = confine(ws.path, p)
  return abs
}

async function versionOf(abs) {
  const st = await stat(abs)
  return `${Math.floor(st.mtimeMs)}:${st.size}`
}

/**
 * POST /drawio/save：乐观锁写回（baseVersion 不匹配 → 409 conflict）。
 * 返回 { handled:true }，由调用方直接回 JSON（先写到 res）。
 */
export async function handleDrawioApi(req, res, subRoute, ctx, helpers) {
  const sendJson = helpers.sendJson
  const readBody = helpers.readBody
  const getWorkspace = helpers.getWorkspace
  const resolveDrawioScope = helpers.resolveDrawioScope
  const installer = helpers.installer
  const route = subRoute.slice('/drawio'.length) // /save | /meta | /webapp-status
  const method = String(req.method || 'GET').toUpperCase()

  // 编辑器资源状态 / 启动下载：GET 查询，POST 启动（或加入）安装。
  if (route === '/webapp-status' && (method === 'GET' || method === 'POST')) {
    if (!installer) return sendJson(res, { ok: false, error: 'installer unavailable' }, 500)
    try {
      const snap = method === 'POST' ? await installer.ensure() : await installer.status()
      return sendJson(res, { ok: true, ...snap })
    } catch (e) {
      return sendJson(res, { ok: false, error: String(e?.message ?? e) }, 500)
    }
  }

  if (route === '/save' && method === 'POST') {
    const body = await readBody(req, MAX_DIAGRAM_BYTES + 64 * 1024)
    const ws = resolveDrawioScope ? resolveDrawioScope(ctx, body) : getWorkspace(ctx, String(body.workspaceId ?? ''))
    if (!ws) return sendJson(res, { ok: false, error: 'workspace not found' }, 404)
    try {
      const abs = locateDrawio(ws, body.path)
      const content = String(body.content ?? '')
      if (Buffer.byteLength(content, 'utf8') > MAX_DIAGRAM_BYTES) return sendJson(res, { ok: false, error: 'content exceeds 10MB' }, 413)
      let current = null
      try { current = await versionOf(abs) } catch { current = null }
      if (body.baseVersion && current && String(body.baseVersion) !== String(current)) {
        return sendJson(res, { ok: false, conflict: true, error: 'revision conflict：文件已被外部修改', current }, 409)
      }
      const { writeFile, mkdir } = await import('node:fs/promises')
      const { dirname } = await import('node:path')
      await mkdir(dirname(abs), { recursive: true })
      await writeFile(abs, content, 'utf8')
      const next = await versionOf(abs)
      return sendJson(res, { ok: true, path: body.path, version: next, bytes: Buffer.byteLength(content, 'utf8') })
    } catch (e) {
      return sendJson(res, { ok: false, error: String(e?.message ?? e) }, 400)
    }
  }

  if (route === '/meta' && method === 'GET') {
    const u = new URL(req.url || '/', 'http://127.0.0.1')
    const scopeInput = { workspaceId: u.searchParams.get('workspaceId') ?? '', sessionId: u.searchParams.get('sessionId') ?? '', cwd: u.searchParams.get('cwd') ?? '' }
    const ws = resolveDrawioScope ? resolveDrawioScope(ctx, scopeInput) : getWorkspace(ctx, scopeInput.workspaceId)
    if (!ws) return sendJson(res, { ok: false, error: 'workspace not found' }, 404)
    try {
      const abs = locateDrawio(ws, u.searchParams.get('path') ?? '')
      const version = await versionOf(abs)
      const info = await stat(abs)
      return sendJson(res, { ok: true, path: u.searchParams.get('path'), version, size: info.size })
    } catch (e) {
      return sendJson(res, { ok: false, error: String(e?.message ?? e) }, 404)
    }
  }

  // 读文本（带 version）——给画布 load 用；/file-preview 已有 text 但没 version，这里补一个轻量接口
  if (route === '/read' && method === 'GET') {
    const u = new URL(req.url || '/', 'http://127.0.0.1')
    const scopeInput = { workspaceId: u.searchParams.get('workspaceId') ?? '', sessionId: u.searchParams.get('sessionId') ?? '', cwd: u.searchParams.get('cwd') ?? '' }
    const ws = resolveDrawioScope ? resolveDrawioScope(ctx, scopeInput) : getWorkspace(ctx, scopeInput.workspaceId)
    if (!ws) return sendJson(res, { ok: false, error: 'workspace not found' }, 404)
    try {
      const abs = locateDrawio(ws, u.searchParams.get('path') ?? '')
      const info = await stat(abs)
      if (info.size > MAX_DIAGRAM_BYTES) return sendJson(res, { ok: false, error: 'file too large' }, 413)
      const text = await readFile(abs, 'utf8')
      return sendJson(res, { ok: true, text, version: `${Math.floor(info.mtimeMs)}:${info.size}`, size: info.size })
    } catch (e) {
      return sendJson(res, { ok: false, error: String(e?.message ?? e) }, 404)
    }
  }

  // 新建空白 draw.io：在工作区 <dir>（默认 docs/diagrams）下自动取 untitled-N.drawio，避免重名。
  if (route === '/new' && method === 'POST') {
    const body = await readBody(req, 64 * 1024)
    const ws = resolveDrawioScope ? resolveDrawioScope(ctx, body) : getWorkspace(ctx, String(body.workspaceId ?? ''))
    if (!ws) return sendJson(res, { ok: false, error: 'workspace not found' }, 404)
    try {
      const dirRel = String(body.dir || 'docs/diagrams').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')
      if (dirRel.split('/').some((s) => s === '..' || s === '.')) return sendJson(res, { ok: false, error: 'invalid dir' }, 400)
      const { mkdir, writeFile, access } = await import('node:fs/promises')
      const { dirname } = await import('node:path')
      const dirAbs = confine(ws.path, dirRel)
      await mkdir(dirAbs, { recursive: true })
      let pick = ''
      for (let n = 1; n <= 200; n++) {
        const rel = `${dirRel}/untitled-${n}.drawio`
        const abs = confine(ws.path, rel)
        try { await access(abs) } catch {
          const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<mxfile host="app.diagrams.net"><diagram id="page-1" name="Page-1"><mxGraphModel dx="800" dy="600" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="850" pageHeight="1100" math="0" shadow="0"><root><mxCell id="0"/><mxCell id="1" parent="0"/></root></mxGraphModel></diagram></mxfile>\n'
          await writeFile(abs, xml, 'utf8')
          pick = rel
          break
        }
      }
      if (!pick) return sendJson(res, { ok: false, error: '无法生成新的图纸文件名（目录里已有 200 个 untitled-N.drawio）' }, 409)
      const version = await versionOf(confine(ws.path, pick))
      return sendJson(res, { ok: true, path: pick, version })
    } catch (e) {
      return sendJson(res, { ok: false, error: String(e?.message ?? e) }, 400)
    }
  }

  return sendJson(res, { ok: false, error: 'unknown drawio api' }, 404)
}

export { allowOrigin as isRuntimePath }
