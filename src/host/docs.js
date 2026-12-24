/**
 * dsh-ym-mindmap — 本地文档（docraw 读/写、thumb 缩略、list 列表）。
 */
import { readFile, writeFile, readdir, stat } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { confine, isDocPath } from './confine.js'
import { MAX_SAVE_BYTES, PREVIEW_LINES, DOC_EXT } from '../shared/constants.js'

/** 缩略信息：标题（第一行 heading 或文件名）+ 正文前 N 行。 */
export function makeThumb(text, path) {
  const src = String(text ?? '')
  const lines = src.split(/\r?\n/).filter((l) => l.trim() !== '')
  const firstHeading = lines.find((l) => /^#{1,6}\s+/.test(l))
  const title = firstHeading ? firstHeading.replace(/^#{1,6}\s+/, '').trim() : (String(path).split(/[\\/]/).pop() || '文档').replace(DOC_EXT, '')
  const preview = lines.slice(0, PREVIEW_LINES).join('\n').slice(0, 500)
  return { title, preview }
}

/** 读本地 md 全文（弹窗要全文）。path 相对 workspace.path。 */
export async function readDocRaw(workspace, path) {
  const target = confine(workspace.path, path)
  if (!isDocPath(target)) throw new Error('only .md / .markdown allowed')
  const text = await readFile(target, 'utf8')
  const info = await stat(target)
  return { path: relative(workspace.path, target), text, mtimeMs: info.mtimeMs, size: info.size }
}

/** 写本地 md 全文（弹窗保存）。 */
export async function saveDocRaw(workspace, path, content) {
  const target = confine(workspace.path, path)
  if (!isDocPath(target)) throw new Error('only .md / .markdown allowed')
  const text = String(content ?? '')
  if (Buffer.byteLength(text, 'utf8') > MAX_SAVE_BYTES) throw new Error('content exceeds MAX_SAVE_BYTES')
  await writeFile(target, text, 'utf8')
  const info = await stat(target)
  return { path: relative(workspace.path, target), mtimeMs: info.mtimeMs, size: info.size }
}

/** 读缩略（thumb?path=）。 */
export async function docThumb(workspace, path) {
  const target = confine(workspace.path, path)
  const text = await readFile(target, 'utf8')
  const thumb = makeThumb(text, target)
  const info = await stat(target)
  return { ...thumb, mtimeMs: info.mtimeMs, size: info.size }
}

/** 列工作区 .md（可含 .xmind 只读）。dir 相对 workspace.path。 */
export async function listDocs(workspace, dir = '') {
  const root = dir ? confine(workspace.path, dir) : workspace.path
  const out = []
  const SKIP = new Set(['node_modules', '.git', '.dsh', '.workflow-lite', 'dist', 'lib'])
  const walk = async (absDir) => {
    if (out.length >= 300) return
    let entries = []
    try { entries = await readdir(absDir, { withFileTypes: true }) } catch { return }
    for (const e of entries) {
      if (out.length >= 300) return
      const abs = join(absDir, e.name)
      if (e.isDirectory()) { if (!dir && (SKIP.has(e.name) || e.name.startsWith('.'))) continue; await walk(abs); continue }
      if (e.isFile() && (DOC_EXT.test(e.name) || /\.xmind$/i.test(e.name) || /\.(png|jpe?g|gif|webp|bmp|svg|xlsx|xls|csv|pdf|docx)$/i.test(e.name))) {
        out.push({ name: e.name, path: relative(workspace.path, abs).split('\\').join('/') })
      }
    }
  }
  await walk(root)
  return out.slice(0, 300)
}
