/**
 * dsh-ym-mindmap — 轻量 markdown → html 渲染（弹窗「预览」模式，纯函数）。
 * 支持：h1/h2/h3、列表、粗体、行内代码、代码块、引用、链接。必须 escapeHtml。
 */
import { escapeHtml } from './escapeHtml.js'

function inline(text) {
  let s = escapeHtml(text)
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>')
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  s = s.replace(/\[([^\]]+)\]\(((?:[^()\s]|\([^()]*\))+)\)/g, (m, label, href) => {
    const safe = /^https?:\/\//i.test(href) ? href : '#'
    return `<a href="${escapeHtml(safe)}" target="_blank" rel="noopener">${label}</a>`
  })
  return s
}

export function mdRender(source) {
  const lines = String(source ?? '').split(/\r?\n/)
  const out = []
  let inCode = false
  let inList = false
  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      if (inCode) { out.push('</code></pre>'); inCode = false } else { out.push('<pre><code>'); inCode = true }
      continue
    }
    if (inCode) { out.push(escapeHtml(line)); continue }
    const h = /^(#{1,3})\s+(.*)$/.exec(line)
    if (h) { if (inList) { out.push('</ul>'); inList = false } out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); continue }
    if (/^\s*[-*+]\s+/.test(line)) {
      if (!inList) { out.push('<ul>'); inList = true }
      out.push(`<li>${inline(line.replace(/^\s*[-*+]\s+/, ''))}</li>`); continue
    }
    if (inList) { out.push('</ul>'); inList = false }
    if (/^\s*>\s?/.test(line)) { out.push(`<blockquote>${inline(line.replace(/^\s*>\s?/, ''))}</blockquote>`); continue }
    out.push(`<p>${inline(line)}</p>`)
  }
  if (inList) out.push('</ul>')
  if (inCode) out.push('</code></pre>')
  return out.join('\n')
}
