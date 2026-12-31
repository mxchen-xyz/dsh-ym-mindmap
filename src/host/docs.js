/**
 * dsh-ym-mindmap — 本地文档（docraw 读/写、thumb 缩略、list 列表）。
 */
import { readFile, writeFile, readdir, stat, mkdir, access, unlink } from 'node:fs/promises'
import { join, relative, dirname, basename } from 'node:path'
import { confine, isDocPath, isEditableText } from './confine.js'
import { MAX_SAVE_BYTES, PREVIEW_LINES, DOC_EXT } from '../shared/constants.js'
import { newBlankOffice } from './officePreview.js'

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
  if (!isEditableText(target)) throw new Error('only .md / .markdown / .drawio allowed')
  const text = await readFile(target, 'utf8')
  const info = await stat(target)
  return { path: relative(workspace.path, target), text, mtimeMs: info.mtimeMs, size: info.size }
}

/** 写本地 md 全文（弹窗保存）。 */
export async function saveDocRaw(workspace, path, content) {
  const target = confine(workspace.path, path)
  if (!isEditableText(target)) throw new Error('only .md / .markdown / .drawio allowed')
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
const isListableFile = (name) => DOC_EXT.test(name) || /\.xmind$/i.test(name) || /\.(png|jpe?g|gif|webp|bmp|svg|xlsx|xls|csv|pdf|docx|txt|drawio)$/i.test(name)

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

/** 新建文件允许的后缀（白名单）。 */
const NEW_DOC_EXT = /\.(md|markdown|docx|xlsx|txt|drawio)$/i
/** 类型 → 后缀（前端「新建文件」选中的类型）。 */
const KIND_EXT = { md: '.md', word: '.docx', excel: '.xlsx', text: '.txt', drawio: '.drawio' }
const KIND_LABEL = { md: 'Markdown', word: 'Word', excel: 'Excel', text: '文本', drawio: 'Drawio' }
/** 后缀 → 类型。 */
function kindOfExt(rel) {
  const e = String(rel).toLowerCase().split('.').pop()
  if (e === 'md' || e === 'markdown') return 'md'
  if (e === 'docx') return 'word'
  if (e === 'xlsx') return 'excel'
  if (e === 'txt') return 'text'
  if (e === 'drawio') return 'drawio'
  return ''
}

/** 把用户给的相对路径规整为『相对工作区根』的无斜杠开头路径（只允许 workspace 内）。 */
function normNewPath(workspace, raw, kind) {
  let p = String(raw ?? '').trim().replace(/\\/g, '/')
  if (!p) throw new Error('path required')
  if (p.endsWith('/')) throw new Error('path is a folder, not a file')
  const base = p.split('/').pop()
  const hasExt = base.includes('.')
  if (kind) {
    const want = KIND_EXT[kind]
    if (!want) throw new Error('未知的新建类型：' + kind)
    if (hasExt) {
      // 写了后缀：必须和选中的类型一致，否则报错（如「选了 Word，但路径是 .md」）
      if (!new RegExp(want.replace('.', '\\.') + '$', 'i').test(p)) {
        const cur = p.split('.').pop()
        throw new Error('选了 ' + KIND_LABEL[kind] + '，但路径是 .' + cur)
      }
    } else p += want
  } else {
    // 不给 kind（旧调用）：按后缀判断；没后缀默认 .md
    if (hasExt && !NEW_DOC_EXT.test(p)) throw new Error('只允许 .md / .docx / .xlsx / .txt / .drawio 文件')
    if (!hasExt) p += '.md'
  }
  const abs = confine(workspace.path, p)
  const rel = relative(workspace.path, abs).split('\\').join('/')
  if (!rel || rel.startsWith('..')) throw new Error('path is outside the workspace')
  return { abs, rel }
}

/**
 * 新建一个本地文件（「＋ 新建文件」/「新建此文件」）。
 *  - 父目录不存在 → mkdir -p 自动建
 *  - 后缀省略 → 自动补（kind 给定按 kind 的，否则 .md）
 *  - 已存在 → 抛错，不覆盖
 *  - 按后缀分派：md 预填 `# <name>`；txt 一行空文本；docx/xlsx → newBlankOffice（Python 生成）
 * @returns {Promise<{path:string, created:boolean}>} path 为相对 workspace 的 posix 路径
 */
export async function newDoc(workspace, path, content, kind) {
  const { abs, rel } = normNewPath(workspace, path, kind)
  const k = kindOfExt(rel) || 'md'
  if (k === 'word' || k === 'excel') {
    // 二进制 Office 文件：交给 Python（python-docx / openpyxl）生成最小空文档
    await mkdir(dirname(abs), { recursive: true })
    let exists = true
    try { await access(abs) } catch { exists = false }
    if (exists) throw new Error('文件已存在：' + rel)
    try { newBlankOffice(abs, '.' + rel.split('.').pop()) } catch (e) {
      try { await unlink(abs) } catch { /* ignore */ }
      throw e
    }
    return { path: rel, created: true }
  }
  const text = content === undefined || content === null
    ? (k === 'text' ? '\n' : k === 'drawio' ? blankDrawioXml(basename(rel)) : `# ${basename(rel).replace(DOC_EXT, '')}\n`)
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

/** 最小可用的空白 .drawio（一个空白页，根节点 0/1）—— 供「新建 Drawio」用。 */
export function blankDrawioXml(name = 'diagram') {
  const title = String(name || 'diagram').replace(/\.drawio$/i, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  // draw.io 的 mxfile 由 <diagram> 组成；这里写未压缩的 mxGraphModel，任何 draw.io 版本 / 解析器都能读。
  return '<mxfile host="dsh-ym-mindmap"><diagram id="page-1" name="' + title + '"><mxGraphModel dx="860" dy="560" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="850" pageHeight="1100" math="0" shadow="0"><root><mxCell id="0"/><mxCell id="1" parent="0"/></root></mxGraphModel></diagram></mxfile>\n'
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
