/**
 * dsh-ym-mindmap — 「AI 处理此分支」提示词（纯函数，可单测）。
 *
 * 依据草图（右键菜单 v2 · 第 3 节）：提示词 = 4 段
 *   ① 开场 / 指令：先读该节点下全部内容作为上下文，再按我的要求执行
 *   ② 目标节点身份：节点名 + nodeId + 路径 + 分支节点数
 *   ③ 我的要求：用户原句
 *   ④ 约束：先读（mindmap_read 读该节点及全部后代）→ 再改（只改这个分支）→ 存回 → 无关先问
 *
 * 注意：**不把分支内容（子树文本）塞进提示词** —— 由 AI 自己用 mindmap_read 去读。
 */

/** 统计一棵子树（含自身）的节点数。 */
export function countSubtree(node) {
  if (!node) return 0
  let n = 1
  for (const c of node.children ?? []) n += countSubtree(c)
  return n
}

/**
 * @param {{ text?: string, id?: string }} node 目标节点
 * @param {string} requirement 用户在弹窗里填的「你想让 AI 做什么」
 * @param {{ path?: string[], workspaceId?: string, total?: number }} [opts]
 *        path: 从根到该节点的标题链（不含本节点也行）；workspaceId 用于开头定位
 * @returns {string} 提示词
 */
export function buildBranchPrompt(node, requirement, opts = {}) {
  const name = String(node?.text ?? '').replace(/%%[^%]*%%/g, '').trim() || '未命名节点'
  const nodeId = String(node?.id ?? '')
  const req = String(requirement ?? '').trim()
  const total = typeof opts.total === 'number' ? opts.total : countSubtree(node)
  const trail = (opts.path ?? []).map((s) => String(s ?? '').trim()).filter(Boolean)
  const pathLine = trail.length ? trail.join(' › ') + ' › ' + name : name
  const ws = opts.workspaceId ? `【工作区】${opts.workspaceId}\n` : ''
  const idPart = nodeId ? `（nodeId：${nodeId}）` : ''

  return [
    `请先读取我当前思维导图中「${name}」这个节点下的全部内容作为上下文，再按我的要求执行。`,
    '',
    ws + `【目标节点】${name}${idPart}`,
    `【节点路径】${pathLine}`,
    `【分支规模】${total} 个节点（含本节点）`,
    `【我的要求】`,
    req,
    '',
    `【约束】`,
    `- 先读：用 mindmap_read 读取当前导图，定位「${name}」节点，再看它下面所有后代的内容（文本、note、挂载的文档/会话/子导图）；`,
    `- 再改：只改这个分支内的节点，不动无关节点；改完用 mindmap_save / mindmap_node 写回；`,
    `- **不要新增/创建任何节点或分支**（除非我在上面的要求里明确说了要新增/生成分支）；`,
    `- 若我要改某个节点的标题/缩略图预览：用 mindmap_doc_update_meta（title / preview）写回；更换文档用 mindmap_doc_bind（path 或 url，可带 title / preview）；`,
    `- 如我的要求与该分支无关，先说明再问，别硬改。`,
  ].join('\n')
}
