/**
 * dsh-ym-mindmap — 工作区寻址（workspaceRegistry）。
 *
 * 一律走 ctx.workspaceRegistry（canonical path），不用会话 cwd 猜。
 * Workspace: { id, path, title, sessionIds[], getSessionHeaders() }
 */
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { MAP_FILE, MAX_SAVE_BYTES } from '../shared/constants.js'
import { parseMarkdown, renderMarkdown, declaresMindmap } from './markdown.js'

/** 该工作区的导图文件绝对路径：<workspace.path>/.dsh/mindmap.md */
export function mapPathOf(workspace) {
  return join(workspace.path, MAP_FILE)
}

/** 列所有工作区 → {id, title, path} */
export function listWorkspaces(ctx) {
  const reg = ctx.workspaceRegistry
  if (!reg) return []
  return (reg.list() ?? []).map((w) => ({ id: w.id, title: w.title ?? '', path: w.path }))
}

/** 按 id 取一个工作区。 */
export function getWorkspace(ctx, workspaceId) {
  return ctx.workspaceRegistry?.get(workspaceId)
}

/** 成员会话（workspace.sessionIds → session header 概要）。 */
export function memberSessions(ctx, workspace) {
  const ids = Array.isArray(workspace?.sessionIds) ? workspace.sessionIds : []
  let headers = []
  try {
    headers = typeof workspace.getSessionHeaders === 'function' ? workspace.getSessionHeaders() : []
  } catch { headers = [] }
  const byId = new Map(headers.map((h) => [h.sessionId ?? h.id, h]))
  return ids.map((sessionId) => {
    const h = byId.get(sessionId) ?? {}
    return {
      sessionId,
      title: h.title || sessionTitleOf(ctx, h, sessionId) || '',
      running: h.running ?? false,
      blank: h.blank ?? false,
      updatedAt: h.updatedAt ?? null,
      pending: h.pending ?? h.pendingInteractions ?? 0,
      lastAgentError: h.lastAgentError ?? null,
      inWorkspace: true,
    }
  })
}

/** U6：会话标题（SessionHeader 没有 title 字段）——从 sessionProjections 的 title 投影里取。 */
function sessionTitleOf(ctx, header, sessionId) {
  const get = (name) => { try { return typeof ctx?.get === 'function' ? ctx.get(name) : (ctx ? ctx[name] : undefined) } catch { return undefined } }
  try {
    const sp = get('sessionProjections')
    if (sp && typeof sp.getProjectionsFromCache === 'function' && header && Object.keys(header).length) {
      const snap = sp.getProjectionsFromCache(header, ['title'])
      const t = snap && snap.values ? snap.values.title : undefined
      if (typeof t === 'string' && t) return t
      if (t && typeof t === 'object' && t.title) return String(t.title)
    }
  } catch { /* ignore */ }
  try {
    const st = get('sessionTitle')
    const agents = get('agents')
    const agent = agents && typeof agents.get === 'function' ? agents.get(sessionId) : undefined
    if (st && typeof st.get === 'function' && agent && agent.session) {
      const s = st.get(agent.session)
      if (s && s.title) return s.title
    }
  } catch { /* ignore */ }
  return ''
}

/**
 * 读工作区导图：不存在 → { exists:false }（空状态，不是报错）。
 * @returns {{exists:boolean, path:string, markdown?:string, tree?:object, text?:string}}
 */
export async function readWorkspaceMap(workspace) {
  const path = mapPathOf(workspace)
  try {
    const text = await readFile(path, 'utf8')
    return { exists: true, path, text, markdown: text, tree: parseMarkdown(text, workspace.title || '思维导图') }
  } catch (error) {
    if (error && (error.code === 'ENOENT' || error.code === 'ENOTDIR')) return { exists: false, path }
    throw error
  }
}

/** 写回工作区导图（唯一目标 <workspace>/.dsh/mindmap.md）。 */
export async function writeWorkspaceMap(workspace, markdown) {
  const path = mapPathOf(workspace)
  const bytes = Buffer.byteLength(markdown, 'utf8')
  if (bytes > MAX_SAVE_BYTES) throw new Error('content exceeds MAX_SAVE_BYTES')
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, markdown, 'utf8')
  const info = await stat(path)
  return { path, bytes, mtimeMs: info.mtimeMs }
}

/** 新建导图：只有中心节点「新主题」。 */
export function newMapMarkdown(topic = '新主题') {
  return renderMarkdown({ id: 'root', text: topic, note: '', markers: [], children: [] })
}
