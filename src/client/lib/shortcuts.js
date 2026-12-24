/**
 * dsh-ym-mindmap — 画布键盘快捷键 → 动作名（纯函数，可单测）。
 *
 * Tab 子节点 / Enter 同级 / Ctrl+Enter 父节点 / F2 改名 / Delete 删除 /
 * Ctrl+Z 撤销 / Ctrl+Shift+Z 或 Ctrl+Y 重做。
 * 输入中（input / textarea / contentEditable）返回 null，不抢键。
 */
export function shortcutOf(e) {
  if (!e || e.isComposing) return null
  const t = e.target || {}
  const tag = String(t.tagName || '').toLowerCase()
  if (tag === 'input' || tag === 'textarea' || tag === 'select' || t.isContentEditable === true) return null
  const key = e.key || ''
  const ctrl = !!(e.ctrlKey || e.metaKey)
  if (ctrl && key === 'Enter') return 'addParent'
  if (ctrl && (key === 'z' || key === 'Z')) return e.shiftKey ? 'redo' : 'undo'
  if (ctrl && (key === 'y' || key === 'Y')) return 'redo'
  if (!ctrl && !e.altKey && key === 'Tab') return 'addChild'
  if (!ctrl && !e.altKey && key === 'Enter') return 'addSibling'
  if (key === 'F2') return 'rename'
  if (key === 'Delete') return 'remove'
  return null
}
