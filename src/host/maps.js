/**
 * dsh-ym-mindmap — 子思维导图（mapRef / %%map:<mapId>%%）。
 *
 * 文件组织：主图 <workspace>/.dsh/mindmap.md；子图 <workspace>/.dsh/mindmaps/<mapId>.md。
 * 导航（面包屑）在客户端 pathStack 里维护；这里只负责读子图。
 */
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { MAPS_DIR, MAX_SAVE_BYTES } from '../shared/constants.js'
import { parseMarkdown, renderMarkdown } from './markdown.js'
import { confine } from './confine.js'

/** mapId 只允许安全字符（防路径穿越）。 */
export function safeMapId(mapId) {
  return /^[A-Za-z0-9._\-\u4e00-\u9fff]+$/.test(String(mapId ?? '')) && !String(mapId).includes('..')
}

export function mapFileOf(workspace, mapId) {
  if (!safeMapId(mapId)) throw new Error('invalid mapId')
  return confine(workspace.path, join(workspace.path, MAPS_DIR, `${mapId}.md`))
}

/** 读子导图；不存在 → { exists:false }。 */
export async function readChildMap(workspace, mapId) {
  const path = mapFileOf(workspace, mapId)
  try {
    const text = await readFile(path, 'utf8')
    const tree = parseMarkdown(text, mapId)
    let nodes = 0
    const count = (n) => { nodes += 1; for (const k of n.children ?? []) count(k) }
    count(tree)
    return { exists: true, mapId, path, text, tree, nodes }
  } catch (error) {
    if (error && (error.code === 'ENOENT' || error.code === 'ENOTDIR')) return { exists: false, mapId }
    throw error
  }
}

/** 写子导图：<workspace>/.dsh/mindmaps/<mapId>.md（D-06：子导图编辑落盘）。 */
export async function writeChildMap(workspace, mapId, markdown) {
  const path = mapFileOf(workspace, mapId)
  const bytes = Buffer.byteLength(markdown, 'utf8')
  if (bytes > MAX_SAVE_BYTES) throw new Error('content exceeds MAX_SAVE_BYTES')
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, markdown, 'utf8')
  const info = await stat(path)
  return { path, bytes, mtimeMs: info.mtimeMs }
}

/** 子导图是否存在（不读内容）。 */
export async function childMapExists(workspace, mapId) {
  if (!safeMapId(mapId)) return false
  try { await stat(mapFileOf(workspace, mapId)); return true } catch { return false }
}

/** 生成一个还不存在的 mapId：优先用 title 当 mapId，撞了就叫 m2 / m3 … */
export async function newMapId(workspace, title = '') {
  const base = String(title || 'submap').trim().replace(/[^A-Za-z0-9._\-\u4e00-\u9fff]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 40) || 'submap'
  let id = base
  let n = 1
  while (await childMapExists(workspace, id)) { n += 1; id = `${base}-${n}` }
  return id
}

/** 新建一张子导图：只给一棵中心节点（默认文字 = title，缺省「子主题」）→ 写 .dsh/mindmaps/<mapId>.md。 */
export async function createChildMap(workspace, { mapId, title } = {}) {
  const text = String(title ?? '').trim() || '子主题'
  const id = mapId ? String(mapId) : await newMapId(workspace, text)
  if (!safeMapId(id)) throw new Error('invalid mapId')
  if (await childMapExists(workspace, id)) throw new Error(`map already exists: ${id}`)
  const tree = { id: 'root', text, note: '', markers: [], children: [] }
  const markdown = renderMarkdown(tree)
  const out = await writeChildMap(workspace, id, markdown)
  return { mapId: id, path: out.path, bytes: out.bytes, tree, markdown }
}
