/**
 * dsh-ym-mindmap — 画布编辑的纯函数树操作（不依赖 DOM，可单测）。
 *
 * 约定：所有函数不改入参，返回一棵新树（不可变）；找不到目标 id 时原样返回。
 * 节点结构同 parseMarkdown：{ id, text, note, markers[], children[] , docRef?, sessionRef?, mapRef? }
 */

let idSeq = 0
/** 生成节点 id（本次会话内唯一；默认前缀 new 避开 parseMarkdown 的 n1…nN，防撞号）。 */
export function makeId(prefix = 'new') {
  idSeq += 1
  return `${prefix}${idSeq.toString(36)}`
}
export function resetIdSeq() { idSeq = 0 }

/** 新建一个空节点。 */
export function makeNode(text = '新节点') {
  return { id: makeId(), text, note: '', markers: [], children: [] }
}

/** 深拷贝一棵树（结构 + 基本字段）；不拷贝 docRef 里的额外缓存（只保引用字段本身）。 */
export function cloneTree(node) {
  if (!node) return node
  const copy = { ...node, children: (node.children ?? []).map(cloneTree) }
  if (node.markers) copy.markers = [...node.markers]
  if (node.docRef) copy.docRef = { ...node.docRef }
  if (node.sessionRef) copy.sessionRef = { ...node.sessionRef }
  if (node.mapRef) copy.mapRef = { ...node.mapRef }
  return copy
}

/** 按 id 找节点（含根）。 */
export function findNode(tree, id) {
  if (!tree) return null
  if (tree.id === id) return tree
  for (const kid of tree.children ?? []) {
    const hit = findNode(kid, id)
    if (hit) return hit
  }
  return null
}

/** 找 id 的父节点（根返回 null）。 */
export function findParent(tree, id) {
  if (!tree) return null
  for (const kid of tree.children ?? []) {
    if (kid.id === id) return tree
    const hit = findParent(kid, id)
    if (hit) return hit
  }
  return null
}

/** candidate 是否是 ancestor 的严格后代（防「拖到自己孩子的孩子」）。 */
export function isDescendant(tree, ancestorId, candidateId) {
  if (ancestorId === candidateId) return false
  const ancestor = findNode(tree, ancestorId)
  if (!ancestor) return false
  return findNode(ancestor, candidateId) !== null
}

/** 加子节点：返回新树。 */
export function addChild(tree, parentId, text = '新节点') {
  const next = cloneTree(tree)
  const parent = findNode(next, parentId)
  if (!parent) return next
  parent.children = parent.children ?? []
  parent.children.push(makeNode(text))
  return next
}

/** 加同级（加在当前节点之后）；根节点没有同级 → 退化成加子节点。 */
export function addSibling(tree, id, text = '新节点') {
  const next = cloneTree(tree)
  const parent = findParent(next, id)
  if (!parent) return addChild(next, id, text)
  const idx = (parent.children ?? []).findIndex((c) => c.id === id)
  if (idx < 0) return next
  parent.children.splice(idx + 1, 0, makeNode(text))
  return next
}

/** 加父节点：在 id 与其父之间插一层（新节点包住 id）。根则成为新根。 */
export function addParent(tree, id, text = '新节点') {
  const next = cloneTree(tree)
  if (next.id === id) {
    const root = makeNode(text)
    root.children = [next]
    return root
  }
  const parent = findParent(next, id)
  if (!parent) return next
  const idx = parent.children.findIndex((c) => c.id === id)
  const wrapper = makeNode(text)
  wrapper.children = [parent.children[idx]]
  parent.children.splice(idx, 1, wrapper)
  return next
}

/** 改名。 */
export function renameNode(tree, id, text) {
  const next = cloneTree(tree)
  const node = findNode(next, id)
  if (node) node.text = text
  return next
}

/** 删除节点（含子树）；根不可删。 */
export function removeNode(tree, id) {
  const next = cloneTree(tree)
  if (next.id === id) return next
  const parent = findParent(next, id)
  if (!parent) return next
  parent.children = (parent.children ?? []).filter((c) => c.id !== id)
  return next
}

/** 折叠/展开：在 markers 里切换 'fold' 记号（读写无损）。 */
export function isFolded(node) {
  return Array.isArray(node?.markers) && node.markers.includes('fold')
}
export function toggleFold(tree, id) {
  const next = cloneTree(tree)
  const node = findNode(next, id)
  if (!node) return next
  const list = Array.isArray(node.markers) ? node.markers : []
  node.markers = list.includes('fold') ? list.filter((m) => m !== 'fold') : [...list, 'fold']
  return next
}

/** 拖拽换父级：dragId 挂到 targetId 下。拒绝拖到自己或自己的后代。 */
export function reparent(tree, dragId, targetId) {
  if (!dragId || !targetId || dragId === targetId) return tree
  if (!findNode(tree, dragId) || !findNode(tree, targetId)) return tree
  if (isDescendant(tree, dragId, targetId)) return tree
  if (findParent(tree, targetId)?.id === dragId) return tree
  const next = cloneTree(tree)
  const oldParent = findParent(next, dragId)
  if (!oldParent) return next
  const moved = oldParent.children.find((c) => c.id === dragId)
  oldParent.children = oldParent.children.filter((c) => c.id !== dragId)
  const target = findNode(next, targetId)
  target.children = target.children ?? []
  target.children.push(moved)
  return next
}

/** 统计节点数。 */
export function countNodes(tree) {
  if (!tree) return 0
  let total = 1
  for (const kid of tree.children ?? []) total += countNodes(kid)
  return total
}
