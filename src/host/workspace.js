/**
 * dsh-ym-mindmap — 工作区寻址（workspaceRegistry）。
 *
 * 一律走 ctx.workspaceRegistry（canonical path），不用会话 cwd 猜。
 *
 * DSH 0.4 起 Workspace 不再有 path：工作区拥有一个环境（defaultEnvironmentId），
 * 目录在 ctx.workspaceRegistry.environments.mainDirectory(envId)。
 * 0.3.x 的 Workspace 上直接有 path —— 两条路都认（见 workspaceDir）。
 */
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { MAP_FILE, MAX_SAVE_BYTES } from '../shared/constants.js'
import { parseMarkdown, renderMarkdown, declaresMindmap } from './markdown.js'

/**
 * 取工作区根目录（0.3 / 0.4 兼容）。
 *   1) workspace.path 是字符串 → 直接用（DSH 0.3.x / 测试里的假对象）
 *   2) DSH 0.4+ → ctx.workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId)
 * @param {object} ctx Host ctx（要 ctx.workspaceRegistry.environments）
 * @param {object} workspace Workspace（0.4 的 Workspace 实体或带 path 的旧对象）
 * @returns {string} 绝对路径
 */
export function workspaceDir(ctx, workspace) {
  const direct = workspace?.path
  if (typeof direct === 'string' && direct) return direct
  const envs = ctx?.workspaceRegistry?.environments
  const envId = workspace?.defaultEnvironmentId
  if (envs && typeof envs.mainDirectory === 'function' && envId) {
    const dir = envs.mainDirectory(envId)
    if (typeof dir === 'string' && dir) return dir
  }
  throw new Error(`workspace directory unavailable: workspace ${workspace?.id ?? '?'} has no path and no defaultEnvironmentId`)
}

/**
 * 把 Workspace 包成「带 path 的视图」：下游各模块仍然读 workspace.path（0 改动）。
 *  - 0.3 的 workspace 本来就有 path → 原样返回
 *  - 0.4 的 Workspace 实体没有 path → 返回 { ...原对象, path: mainDirectory(defaultEnvironmentId) }
 *    注意 Workspace 的字段是 prototype getter，不能展开 —— 用 Proxy 代理读。
 */
export function withWorkspacePath(ctx, workspace) {
  if (!workspace) return workspace
  if (typeof workspace.path === 'string' && workspace.path) return workspace
  const path = workspaceDir(ctx, workspace)
  return new Proxy(workspace, {
    get(target, prop, receiver) {
      if (prop === 'path') return path
      const v = Reflect.get(target, prop, receiver)
      return typeof v === 'function' ? v.bind(target) : v
    },
    has(target, prop) { return prop === 'path' || Reflect.has(target, prop) },
  })
}

/** 该工作区的导图文件绝对路径：<workspace.path>/.dsh/mindmap.md */
export function mapPathOf(workspace) {
  return join(workspace.path, MAP_FILE)
}

/** 列所有工作区 → {id, title, path} */
export function listWorkspaces(ctx) {
  const reg = ctx.workspaceRegistry
  if (!reg) return []
  const out = []
  for (const raw of (reg.list() ?? [])) {
    let path = ''
    try { path = withWorkspacePath(ctx, raw).path } catch { /* 没目录的这条 path 留空，不整条失败 */ }
    out.push({ id: raw.id, title: raw.title ?? '', path })
  }
  return out
}

/** 按 id 取一个工作区（返回带 path 的视图）。 */
export function getWorkspace(ctx, workspaceId) {
  const raw = ctx.workspaceRegistry?.get(workspaceId)
  if (!raw) return undefined
  return withWorkspacePath(ctx, raw)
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
