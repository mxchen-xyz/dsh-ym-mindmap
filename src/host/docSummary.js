/**
 * dsh-ym-mindmap — U5：文档「AI 缩略图」（标题 + 一句话摘要）。
 *
 * 挂文档时：选了本地 md / 填了 URL → 读文档 → 调模型 llm.stream → 返回 { title, summary }。
 * 模型不可用（没配 / 没 llm 服务）→ 降级用本地规则（首个标题 + 前几行），仍返回 ok:true + via:'local'。
 */

/** 本地兜底缩略（和 /thumb 的 makeThumb 同思路）。 */
export function localSummary(text, fallbackTitle = '') {
  const src = String(text ?? '')
  const lines = src.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const h = lines.find((l) => /^#{1,6}\s+/.test(l))
  const title = h ? h.replace(/^#{1,6}\s+/, '').trim() : (fallbackTitle || lines[0] || '文档').slice(0, 40)
  const body = lines.filter((l) => !/^#{1,6}\s+/.test(l) && !/^%%/.test(l)).join(' ').replace(/\s+/g, ' ').trim()
  return { title: title.slice(0, 60), summary: body.slice(0, 120) }
}

function parseSummary(text) {
  const s = String(text ?? '').trim()
  const m = s.match(/\{[\s\S]*\}/)
  if (m) {
    try {
      const j = JSON.parse(m[0])
      if (j && (j.title || j.summary)) return { title: String(j.title ?? '').slice(0, 60), summary: String(j.summary ?? '').slice(0, 200) }
    } catch { /* fall through */ }
  }
  return null
}

/** 调环境里的 llm（ctx.get('llm')）+ 默认模型（ctx.get('agentDefaultModel')）。不可用返回 null。 */
export async function llmSummarize(ctx, text, kind = 'doc') {
  const get = (name) => { try { return typeof ctx?.get === 'function' ? ctx.get(name) : undefined } catch { return undefined } }
  const llm = get('llm')
  const adm = get('agentDefaultModel')
  if (!llm || typeof llm.stream !== 'function' || !adm || typeof adm.currentSelection !== 'function') return null
  let sel
  try { sel = adm.currentSelection() } catch { return null }
  if (!sel || !sel.provider || !sel.model) return null
  const clip = String(text ?? '').slice(0, 6000)
  const prompt = `请为下面这份${kind === 'url' ? '网页' : ' Markdown 文档'}生成「缩略图」信息，只输出 JSON：{"title":"不超过 30 字的标题","summary":"不超过 60 字的一句话摘要"}。\n\n${clip}`
  try {
    const stream = llm.stream({
      provider: sel.provider,
      model: sel.model,
      messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
      maxTokens: 300,
      temperature: 0.2,
      purpose: 'doc-summary',
    })
    let out = ''
    for await (const ch of stream) { if (ch && ch.type === 'text-delta') out += ch.text }
    const parsed = parseSummary(out)
    return parsed ? { ...parsed, via: 'llm' } : null
  } catch { return null }
}
