/**
 * dsh-ym-mindmap — DSH 文档浮窗的 file 地址（纯函数，可单测）。
 *
 * DSH 0.4 的 workspaceFiles.read 要求 WorkspaceLocation.path 是绝对路径
 * （assertAbsolutePath → 「path must be an absolute path」）；相对路径会被拒。
 * 所以把工作区相对 path 用 workspace 根拼成绝对路径，再按 dsh-resource://file/session 的语法编出来。
 */

/**
 * dsh-resource://file/session/<sessionId>/<绝对路径>
 * @param {string} sessionId
 * @param {string} workspaceRoot 工作区根的绝对路径（可带尾部斜杠；可为空 → 原样相对 path）
 * @param {string} path 节点上的 docRef.path（相对工作区，或已是绝对路径）
 * @returns {string} 地址
 */
export function sessionFileAddress(sessionId, workspaceRoot, path) {
  const rel = String(path ?? '').replace(/\\/g, '/').replace(/^\/+/, '')
  const root = String(workspaceRoot ?? '').replace(/[\\/]+$/, '')
  const isAbs = /^[A-Za-z]:\//.test(rel) || rel.startsWith('/')
  const win = /^[A-Za-z]:/.test(root)
  const abs = isAbs ? rel : (root ? `${root}${win ? '\\' : '/'}${rel}` : rel)
  const encPath = String(abs).split(/[\\/]/).map((s) => encodeURIComponent(s).replace(/%3A/gi, ':')).join('/')
  return `dsh-resource://file/session/${encodeURIComponent(sessionId)}/${encPath}`
}
