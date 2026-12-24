/**
 * dsh-ym-mindmap — 会话消息归一（给「会话弹窗」用）。
 *
 * sessionQuery.readSession(sessionId).events → 前端可渲染的 messages：
 *   user/message / assistant/message（文字）/ tool-call（助手内容块里的）/ tool/result
 * 只做展示用：每条文字截到 maxText，整体只留最近 limit 条。
 */

const MAX_TEXT = 4000

function contentText(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  const parts = []
  for (const block of content) {
    if (!block || typeof block !== 'object') continue
    if (block.type === 'text' && typeof block.text === 'string') parts.push(block.text)
    else if (block.type === 'image') parts.push('[图片]')
    else if (block.type === 'file') parts.push(`[文件：${block.attachment?.name ?? ''}]`)
  }
  return parts.join('\n').trim()
}

function clip(text, max) {
  const s = String(text ?? '')
  return s.length > max ? `${s.slice(0, max)}…` : s
}

/**
 * @param {any[]} events sessionQuery.readSession(sessionId).events
 * @param {{ limit?: number, maxText?: number }} [opts]
 * @returns {{ total: number, items: Array<{seq?: any, time?: any, role: string, name?: string, text: string}>, truncated: boolean }}
 */
export function transcriptFromEvents(events, opts = {}) {
  const limit = Number.isFinite(opts.limit) ? Math.max(1, Math.min(500, Math.floor(opts.limit))) : 120
  const maxText = Number.isFinite(opts.maxText) ? opts.maxText : MAX_TEXT
  const all = []
  for (const ev of Array.isArray(events) ? events : []) {
    const type = String(ev?.type ?? '')
    const data = ev?.data ?? {}
    const time = ev?.time ?? null
    if (type === 'user/message') {
      const srcKind = data.source && typeof data.source === 'object' ? data.source.kind : undefined
      if (srcKind !== undefined && srcKind !== 'user' && opts.includeInjected !== true) continue
      const text = clip(contentText(data.content ?? data.message?.content), maxText)
      if (text) all.push({ seq: ev?.seq, time, role: 'user', text })
    } else if (type === 'assistant/message') {
      const msg = data.message ?? data
      const blocks = Array.isArray(msg?.content) ? msg.content : []
      const text = clip(blocks.filter((b) => b?.type === 'text').map((b) => b.text ?? '').join('\n').trim(), maxText)
      if (text) all.push({ seq: ev?.seq, time, role: 'assistant', text })
      for (const b of blocks) {
        if (b?.type === 'tool-call') all.push({ seq: ev?.seq, time, role: 'tool-call', name: String(b.name ?? ''), text: clip(b.arguments ?? '', maxText) })
      }
    } else if (type === 'tool/result') {
      const msg = data.message ?? {}
      all.push({ seq: ev?.seq, time, role: 'tool', text: clip(contentText(msg.content), maxText) })
    }
  }
  const total = all.length
  const items = all.slice(-limit)
  return { total, items, truncated: total > items.length }
}
