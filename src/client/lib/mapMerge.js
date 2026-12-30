/**
 * dsh-ym-mindmap — 「子导图重新拼接到原导图」（纯函数，可单测，不依赖 DOM）。
 *
 * 语义（草图 v2 · 第 2 节）：
 *   子导图整棵树（含中心主题）→ 作为**挂载节点的子节点**拼回到父图里；
 *   拼完后挂载节点不再是「子导图节点」（清 mapRef 与 map:* markers），变成普通节点、内容已展开；
 *   子图文件（.dsh/mindmaps/<mapId>.md）**保留不删**（只是不再作为“另行展开的子图”）。
 *
 * 注意 id：子图与主图都用 parseMarkdown 的 id 体系（root / n1..nN），直接拼会撞 id；
 * 所以拼入前给子图整棵子树重新分配「主图里没用过的 id」（m1、m2… 直到不撞）。
 */
import { cloneTree, findNode, findParent } from './treeOps.js'

/** 主图里找「挂载了 mapId 的节点」的 id（找不到 → null）。 */
export function findMapNodeId(tree, mapId) {
  if (!tree) return null
  const want = String(mapId ?? '')
  let hit = null
  const walk = (n) => {
    if (!n || hit) return
    if (n.mapRef && String(n.mapRef.mapId) === want) { hit = n.id; return }
    for (const c of n.children ?? []) walk(c)
  }
  walk(tree)
  return hit
}

/** 收集主图所有已用 id（含子孙）。 */
function collectIds(tree, out = new Set()) {
  if (!tree) return out
  if (tree.id != null) out.add(String(tree.id))
  for (const c of tree.children ?? []) collectIds(c, out)
  return out
}

/** 给子图整棵子树重新分配不撞的 id（返回新树，不修改入参）。 */
export function reidTree(childTree, usedIds) {
  const used = usedIds instanceof Set ? usedIds : new Set(usedIds ?? [])
  let seq = 0
  const nextId = () => {
    let id
    do { seq += 1; id = 'm' + seq } while (used.has(id))
    used.add(id)
    return id
  }
  const walk = (n) => {
    const copy = { ...n, id: nextId() }
    if (n.markers) copy.markers = [...n.markers]
    if (n.docRef) copy.docRef = { ...n.docRef }
    if (n.sessionRef) copy.sessionRef = { ...n.sessionRef }
    if (n.mapRef) copy.mapRef = { ...n.mapRef }
    copy.children = (n.children ?? []).map(walk)
    return copy
  }
  return walk(childTree)
}

/** 子图里所有节点数量（含根）。 */
export function countTree(n) {
  if (!n) return 0
  let c = 1
  for (const k of n.children ?? []) c += countTree(k)
  return c
}

/**
 * 把子导图拼回父图（挂载节点下）。
 *
 * @param {object} parentTree 父图（当前主图的树）
 * @param {string|number} mapId 要拼的子图 id
 * @param {object} childTree 子图（已解析的树，根 = 子图中心主题）
 * @returns {{ok:true, tree:object, nodeId:string, added:number} | {ok:false, error:string}}
 *   tree: 新父图（入参不被修改）
 */
export function mergeChildMapIntoParent(parentTree, mapId, childTree, opts = {}) {
  if (!parentTree) return { ok: false, error: 'no-parent-tree' }
  if (!childTree) return { ok: false, error: 'no-child-tree' }
  const nodeId = findMapNodeId(parentTree, mapId)
  if (!nodeId) return { ok: false, error: 'no-parent-node' }
  const tree = cloneTree(parentTree)
  const node = findNode(tree, nodeId)
  if (!node) return { ok: false, error: 'no-parent-node' }

  // 子图整棵子树重新分配 id，避免与父图 id 撞车（root / n1…）
  const used = collectIds(tree)
  const mode = opts.mode === 'replace' ? 'replace' : 'asChild'
  const merged = reidTree(childTree, used)

  if (mode === 'replace') {
    // 子图根内容直接填进挂载节点：标题用子图根的、children 用子图根的子节点
    node.text = childTree.text
    node.children = [...(node.children ?? []), ...merged.children]
  } else {
    // 子图根作为挂载节点的一个子节点挂上去（保留中心主题层级）
    node.children = [...(node.children ?? []), merged]
  }
  // 清掉「子导图」身份（mapRef + map markers）→ 变普通节点、内容展开
  node.mapRef = null
  node.markers = (node.markers ?? []).filter((m) => !/^(map:|map-summary:)/.test(String(m)))

  return { ok: true, tree, nodeId, added: countTree(childTree), mode }
}

/** 当前是否在子导图里（有 pathStack）。 */
export function currentChildMapId(pathStack) {
  return Array.isArray(pathStack) && pathStack.length ? String(pathStack[pathStack.length - 1].mapId ?? '') : ''
}

export { findNode, findParent }
