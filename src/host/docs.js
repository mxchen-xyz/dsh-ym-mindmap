/**
 * dsh-ym-mindmap — 本地文档（docraw 读/写、thumb 缩略、list 列表）。
 */
import { readFile, writeFile, readdir, stat, mkdir, access } from 'node:fs/promises'
import { join, relative, dirname, basename } from 'node:path'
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

const SKIP_DIRS = new Set(['node_modules', '.git', '.dsh', '.workflow-lite', 'dist', 'lib'])
const isListableFile = (name) => DOC_EXT.test(name) || /\.xmind$/i.test(name) || /\.(png|jpe?g|gif|webp|bmp|svg|xlsx|xls|csv|pdf|docx)$/i.test(name)

/**
 * 列工作区文件（一维 entries，兼容旧调用）。
 * @returns {Promise<Array<{name:string,path:string}>>}
 */
export async function listDocs(workspace, dir = '') {
  const tree = await listTree(workspace, dir)
  return tree.entries
}

/**
 * 列工作区文件 + 目录树。
 *  - entries: 一维 [{name, path}]（旧调用方照旧）
 *  - dirs:    树 [{ name, path, children:[dir…], files:[{name,path}], count }]
 *              同层：目录在前、文件在后，各按名字 localeCompare 排。
 *              空目录也保留（用户「新建文件夹」后要看得见）。
 */
export async function listTree(workspace, dir = '') {
  const root = dir ? confine(workspace.path, dir) : workspace.path
  const out = { entries: [], dirs: [] }
  const walk = async (absDir) => {
    const node = { name: basename(absDir), path: relative(workspace.path, absDir).split('\\').join('/'), children: [], files: [] }
    let read = []
    try { read = await readdir(absDir, { withFileTypes: true }) } catch { return node }
    for (const e of read) {
      if (out.entries.length >= 300) break
      const abs = join(absDir, e.name)
      if (e.isDirectory()) {
        if (SKIP_DIRS.has(e.name) || e.name.startsWith('.')) continue
        node.children.push(await walk(abs))
      } else if (e.isFile() && isListableFile(e.name)) {
        const item = { name: e.name, path: relative(workspace.path, abs).split('\\').join('/') }
        node.files.push(item)
        out.entries.push(item)
      }
    }
    node.children.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
    node.files.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
    return node
  }
  const top = await walk(root)
  out.dirs = top.children
  // 顶层文件直接挂 entries（walk 已按读取顺序 push）——再补上排好序的计数
  const countFiles = (n) => n.files.length + n.children.reduce((s, c) => s + countFiles(c), 0)
  top.children.forEach((c) => { c.count = countFiles(c) })
  return { entries: out.entries.slice(0, 300), dirs: top.children }
}

/** 把用户给的相对路径规整为『相对工作区根』的无斜杠开头路径（只允许 workspace 内）。 */
function normNewPath(workspace, raw) {
  let p = String(raw ?? '').trim().replace(/\\/g, '/')
  if (!p) throw new Error('path required')
  if (p.endsWith('/')) throw new Error('path is a folder, not a file')
  const base = p.split('/').pop()
  // 有后缀但不是 .md/.markdown → 拒绝（不能「自动补 .md」成 bad.exe.md）
  if (base.includes('.') && !/\.(md|markdown)$/i.test(p)) throw new Error('只允许 .md / .markdown 文件')
  if (!/\.(md|markdown)$/i.test(p)) p += '.md'
  const abs = confine(workspace.path, p)
  const rel = relative(workspace.path, abs).split('\\').join('/')
  if (!rel || rel.startsWith('..')) throw new Error('path is outside the workspace')
  return { abs, rel }
}

/**
 * 新建一个本地 .md 文件（草稿「新建 md 文件」/「新建此文件」）。
 *  - 父目录不存在 → mkdir -p 自动建
 *  - 后缀省略 → 自动补 .md
 *  - 已存在 → 抛错，不覆盖（writeFile flag 'wx'）
 *  - content 缺省 → 按文件名预填一行标题 `# <name>`
 * @returns {Promise<{path:string, created:boolean}>} path 为相对 workspace 的 posix 路径
 */
export async function newDoc(workspace, path, content) {
  const { abs, rel } = normNewPath(workspace, path)
  const text = content === undefined || content === null
    ? `# ${basename(rel).replace(DOC_EXT, '')}\n`
    : String(content)
  if (Buffer.byteLength(text, 'utf8') > MAX_SAVE_BYTES) throw new Error('content exceeds MAX_SAVE_BYTES')
  await mkdir(dirname(abs), { recursive: true })
  try {
    await writeFile(abs, text, { encoding: 'utf8', flag: 'wx' })
  } catch (e) {
    if (e && e.code === 'EEXIST') throw new Error('文件已存在：' + rel)
    throw e
  }
  return { path: rel, created: true }
}

/**
 * 新建一个空文件夹（草稿「新建文件夹」）。可带相对路径（如 notes/2026-12）。
 * 已存在 → 抛错（不静默成功，用户要知道）。
 */
export async function newFolder(workspace, path) {
  let p = String(path ?? '').trim().replace(/\\/g, '/').replace(/\/+$/, '')
  if (!p) throw new Error('path required')
  const abs = confine(workspace.path, p)
  const rel = relative(workspace.path, abs).split('\\').join('/')
  if (!rel || rel.startsWith('..')) throw new Error('path is outside the workspace')
  let existed = true
  try { await access(abs) } catch { existed = false }
  if (existed) throw new Error('文件夹已存在：' + rel)
  await mkdir(abs, { recursive: true })
  return { path: rel }
}
