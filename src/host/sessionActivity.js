/**
 * dsh-ym-mindmap — 「正在做什么」摘要（activityOf）。
 *
 * 读会话事件流尾部：tool/call.name（如「运行 bash」）或 assistant/message
 * 文本前 40 字 → 一句摘要。任何异常 → 空摘要（不崩）。
 */

const TOOL_LABELS = {
  bash: '运行 bash',
  read: '读文件',
  write: '写文件',
  edit: '改文件',
  grep: '搜索内容',
  glob: '找文件',
  web_search: '搜索网页',
  web_fetch: '抓取网页',
  subagent: '派子代理',
  terminal_open: '开终端',
}

function summarizeEvent(event) {
  if (!event || typeof event !== 'object') return ''
  const type = String(event.type ?? event.kind ?? '')
  // sessionQuery 的原始事件是 { type, seq, time, data } —— 字段在 data 里；测试/旧式事件直接平铺。
  const data = event.data && typeof event.data === 'object' ? event.data : event
  if (/tool[\/._]call/i.test(type) || event.toolName || event.name) {
    const name = String(data.toolName ?? data.name ?? data.tool ?? event.toolName ?? event.name ?? '').toLowerCase()
    if (name) return TOOL_LABELS[name] ?? `调用 ${name}`
  }
  if (/assistant[\/._]message/i.test(type)) {
    let raw = event.text ?? event.content ?? data.text ?? data.content ?? ''
    if (Array.isArray(data.message?.content)) raw = data.message.content.filter((b) => b && b.type === 'text').map((b) => b.text ?? '').join(' ')
    const text = String(raw).replace(/\s+/g, ' ').trim()
    if (text) return text.slice(0, 40)
  }
  return ''
}

/**
 * @param {object} opts 服务注入
 * @param {(sessionId:string)=>Promise<any[]>} [opts.readSessionEvents] 读事件流（可注入；默认从 ctx 拿）
 * @param {string} sessionId
 */
export async function activityOf(sessionId, opts = {}) {
  try {
    if (!sessionId) return ''
    const read = opts.readSessionEvents
    if (typeof read !== 'function') return ''
    const events = await read(sessionId)
    const list = Array.isArray(events) ? events : events?.events ?? []
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const s = summarizeEvent(list[i])
      if (s) return s
    }
    return ''
  } catch {
    return ''
  }
}

/** 纯函数版：给一段事件数组直接摘要（单测用）。 */
export function activityFromEvents(events) {
  const list = Array.isArray(events) ? events : []
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const s = summarizeEvent(list[i])
    if (s) return s
  }
  return ''
}

export { summarizeEvent }
