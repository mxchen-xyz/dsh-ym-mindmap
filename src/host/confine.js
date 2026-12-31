/**
 * dsh-ym-mindmap — 路径约束（confine）。
 *
 * confine(root, path) → 绝对路径；越出 root 就抛错。
 * 另附 safeUrl（只 http(s)）与 isDocPath（只 .md/.markdown）。
 */
import { isAbsolute, relative, resolve } from 'node:path'
import { DOC_EXT } from '../shared/constants.js'
import { DRAWIO_EXT } from '../shared/filekinds.js'

/**
 * 把 path 限制在 root 之内。越界抛 Error('path is outside the workspace')。
 * @param {string} root 工作区根（canonical）
 * @param {string} path 相对 root 或绝对
 * @returns {string} 绝对路径
 */
export function confine(root, path) {
  const p = String(path ?? '')
  const absolute = isAbsolute(p) ? resolve(p) : resolve(resolve(root), p)
  if (!root) return absolute
  const rel = relative(resolve(root), absolute)
  if (rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))) return absolute
  throw new Error('path is outside the workspace')
}

/** 只允许 http(s) URL。合法返回 URL 对象，否则 null。 */
export function safeUrl(input) {
  try {
    const u = new URL(String(input))
    if (u.protocol === 'http:' || u.protocol === 'https:') return u
  } catch {
    /* invalid */
  }
  return null
}

/** 只允许 .md / .markdown。 */
export function isDocPath(path) {
  return DOC_EXT.test(String(path ?? ''))
}

/** 可读写的文本文件：.md/.markdown 之外，draw.io 的 .drawio 是 XML 文本，也允许走 docraw 读写。 */
export function isEditableText(path) {
  return isDocPath(path) || DRAWIO_EXT.test(String(path ?? ''))
}

/** 字节上限检查（超限抛错）。 */
export function checkSize(bytes, limit) {
  if (typeof bytes === 'number' && bytes > limit) {
    throw new Error(`content exceeds ${limit} bytes`)
  }
}
