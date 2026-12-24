/**
 * dsh-ym-mindmap — escapeHtml（防 XSS，纯函数）。
 * 用于 dangerouslySetInnerHTML 的文档缩略卡片与 markdown 渲染。
 */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}
