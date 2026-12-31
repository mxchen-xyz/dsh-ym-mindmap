/**
 * dsh-ym-mindmap — 原生右侧栏的 `dsh-resource://file/...` 地址解析（纯函数，不依赖 npm 包）。
 *
 * 语法（与 DSH 原生 sidebarRightTabs 一致）：
 *   dsh-resource://file/session/<sessionId>/<path>   会话范围：路径可能相对工作区或绝对
 *   dsh-resource://file/absolute/<path>              绝对范围：不带会话，需回退到当前 pane 的 session 才能读
 *   dsh-resource://file/<path>                       兼容直接相对地址
 */

export const DRAWIO_SUFFIX = /\.drawio$/i

function safeDecode(s) {
  try { return decodeURIComponent(s) } catch { return s }
}

function isAbsolutePath(p) {
  return p.startsWith('/') || /^[A-Za-z]:\//.test(p) || p.startsWith('//')
}

/**
 * 把右侧栏 tab 的导航地址解析成 .drawio 文件信息。
 * @param {string} rawAddress
 * @param {string} [fallbackSessionId] 当前 pane 的 sessionId（absolute 地址无 session 时用）
 * @returns {{ scope: 'session'|'absolute'|'bare', sessionId: string, path: string } | null}
 */
export function parseDrawioAddress(rawAddress, fallbackSessionId) {
  if (typeof rawAddress !== 'string') return null
  const address = rawAddress.trim()
  if (!address) return null
  const m = /^dsh-resource:\/\/file\/(.*)$/.exec(address)
  if (!m) return null
  let rest = m[1]
  const hashIdx = rest.search(/[?#]/)
  if (hashIdx >= 0) rest = rest.slice(0, hashIdx)

  if (rest.startsWith('session/')) {
    const tail = rest.slice('session/'.length)
    const slash = tail.indexOf('/')
    if (slash <= 0) return null
    const sessionId = safeDecode(tail.slice(0, slash))
    const path = tail.slice(slash + 1).split('/').map(safeDecode).join('/')
    if (!path || path.includes('\0')) return null
    if (!DRAWIO_SUFFIX.test(path)) return null
    return { scope: 'session', sessionId, path }
  }
  if (rest.startsWith('absolute/')) {
    const tail = rest.slice('absolute/'.length)
    if (!tail) return null
    // Windows 绝对路径在 absolute 地址里存成 C:/...（带盘符）；POSIX 带前导 /。
    const path = tail.split('/').map(safeDecode).join('/')
    if (!path || path.includes('\0')) return null
    if (!DRAWIO_SUFFIX.test(path)) return null
    return { scope: 'absolute', sessionId: String(fallbackSessionId || ''), path }
  }
  // 兼容旧/非标准：dsh-resource://file/<path>
  const path = rest.split('/').map(safeDecode).join('/')
  if (!path || path.includes('\0')) return null
  if (!DRAWIO_SUFFIX.test(path)) return null
  return { scope: 'bare', sessionId: String(fallbackSessionId || ''), path }
}

/**
 * 把一个绝对路径（若在 cwd 内）换算成工作区相对路径；不在内返回 null。
 * Windows 下大小写不敏感。
 */
export function relativeToWorkspace(path, cwd) {
  if (typeof path !== 'string' || typeof cwd !== 'string') return null
  const root = cwd.replace(/\\/g, '/').replace(/\/+$/, '')
  if (!root) return null
  const target = path.replace(/\\/g, '/')
  const foldCase = /^[A-Za-z]:/.test(root) || root.startsWith('//')
  const left = foldCase ? root.toLowerCase() : root
  const right = foldCase ? target.toLowerCase() : target
  if (right === left) return ''
  if (right.startsWith(`${left}/`)) return target.slice(root.length + 1)
  return null
}

/** 取地址路径里的文件名（用于 tab 标题）。 */
export function fileNameOfAddress(rawAddress) {
  const segs = String(rawAddress || '').split(/[\\/]/)
  return safeDecode(segs[segs.length - 1] || 'Draw.io') || 'Draw.io'
}

/** 给「节点点击」准备用于 native 的会话文件地址（相对路径版本，交给 host 用 session cwd 解析）。 */
export function sessionResourceAddress(sessionId, path) {
  const rel = String(path ?? '').replace(/\\/g, '/').replace(/^\/+/, '')
  return `dsh-resource://file/session/${encodeURIComponent(sessionId)}/${rel.split('/').map((s) => encodeURIComponent(s)).join('/')}`
}

export { isAbsolutePath }
