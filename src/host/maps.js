/**
 * dsh-ym-mindmap — 子思维导图（mapRef / %%map:<mapId>%%）。
 *
 * 文件组织：主图 <workspace>/.dsh/mindmap.md；子图 <workspace>/.dsh/mindmaps/<mapId>.md。
 * 导航（面包屑）在客户端 pathStack 里维护；这里只负责读子图。
 */
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { MAPS_DIR, MAX_SAVE_BYTES } from '../shared/constants.js'
import { parseMarkdown } from './markdown.js'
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
