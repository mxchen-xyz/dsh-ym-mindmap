// tests/map-merge.test.cjs — 子导图「重新拼接到原导图」纯函数
const assert = require('node:assert')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

;(async () => {
  const m = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'client', 'lib', 'mapMerge.js')).href)
  const { findNode } = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'client', 'lib', 'treeOps.js')).href)

  // 父图：根 → 节点「检索」挂着子图 mapId=retr；另有兄弟节点「备份」
  const parent = {
    id: 'root', text: '主图', note: '', markers: [], children: [
      { id: 'n1', text: '检索', note: '', markers: ['map:retr'], mapRef: { mapId: 'retr' }, children: [] },
      { id: 'n2', text: '备份', note: '', markers: [], children: [] },
    ],
  }
  // 子图：根「检索详图」→ 召回、重排
  const child = {
    id: 'root', text: '检索详图', note: '', markers: [], children: [
      { id: 'n1', text: '召回', note: '', markers: [], children: [] },
      { id: 'n2', text: '重排', note: '', markers: [], children: [] },
    ],
  }

  // findMapNodeId
  assert.equal(m.findMapNodeId(parent, 'retr'), 'n1')
  assert.equal(m.findMapNodeId(parent, 'nope'), null)

  // merge
  const r = m.mergeChildMapIntoParent(parent, 'retr', child)
  assert.equal(r.ok, true, 'merge should succeed')
  assert.equal(r.nodeId, 'n1')
  assert.equal(r.added, 3, '子图 3 个节点（含根）')

  // 原父图未被修改（不可变）
  assert.equal(parent.children[0].children.length, 0, '入参父图不应被改')
  assert.ok(parent.children[0].mapRef, '入参父图 mapRef 还在')

  // 新树：挂载节点的 mapRef 清掉、map markers 清掉 → 变普通节点
  const node = findNode(r.tree, 'n1')
  assert.equal(node.mapRef, null)
  assert.equal(node.markers.some((x) => /^map:/.test(x)), false)
  assert.equal(node.children.length, 1, '子图根作为子节点挂上去')
  assert.equal(node.children[0].text, '检索详图')
  assert.equal(node.children[0].children.length, 2)
  assert.equal(node.children[0].children[0].text, '召回')

  // id 不撞：父图所有节点 id 唯一（原来 root/n1/n2 + 新并入的 3 个）
  const ids = []
  const walk = (n) => { ids.push(n.id); (n.children ?? []).forEach(walk) }
  walk(r.tree)
  assert.equal(new Set(ids).size, ids.length, '合并后 id 应全唯一')
  assert.equal(ids.length, 6, '父图 3 + 子图 3')
  // 挂载节点的 children id 不能是 root/n1/n2
  const mergedRoot = node.children[0]
  assert.ok(!['root', 'n1', 'n2'].includes(mergedRoot.id), '子图根 id 应被重分配')

  // 子图文件的原数据（child）不应被 reid 改掉（不可变）
  assert.equal(child.id, 'root')
  assert.equal(child.children[0].id, 'n1')

  // 找不到 mapId → no-parent-node
  const miss = m.mergeChildMapIntoParent(parent, 'missing', child)
  assert.equal(miss.ok, false)
  assert.equal(miss.error, 'no-parent-node')

  // 空入参
  assert.equal(m.mergeChildMapIntoParent(null, 'x', child).ok, false)
  assert.equal(m.mergeChildMapIntoParent(parent, 'retr', null).ok, false)

  // currentChildMapId
  assert.equal(m.currentChildMapId([]), '')
  assert.equal(m.currentChildMapId([{ mapId: 'retr' }]), 'retr')
  assert.equal(m.currentChildMapId([{ mapId: 'a' }, { mapId: 'b' }]), 'b')

  console.log('map-merge.test.cjs OK')
})().catch((e) => { console.error(e); process.exit(1) })
