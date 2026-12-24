// tests/editing.test.cjs — T001–T004：treeOps / history / shortcuts / sessionState 纯函数单测
const assert = require('node:assert')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const p = (...x) => pathToFileURL(path.join(__dirname, '..', 'src', 'client', 'lib', ...x)).href

;(async () => {
  const t = await import(p('treeOps.js'))
  const { createHistory } = await import(p('history.js'))
  const { shortcutOf } = await import(p('shortcuts.js'))
  const s = await import(p('sessionState.js'))

  const base = () => ({
    id: 'root', text: '主题', note: '', markers: [],
    children: [
      { id: 'a', text: 'A', note: '', markers: [], children: [{ id: 'a1', text: 'A1', note: '', markers: [], children: [] }] },
      { id: 'b', text: 'B', note: '', markers: [], children: [] },
    ],
  })

  // T001 treeOps ------------------------------------------------------------
  const tree = base()
  const withChild = t.addChild(tree, 'b', '新子')
  assert.equal(t.countNodes(withChild), 5)
  assert.equal(withChild.children[1].children[0].text, '新子')
  assert.equal(tree.children[1].children.length, 0, '不可变：原树不被改')

  const withSib = t.addSibling(tree, 'a', '同级')
  assert.equal(withSib.children.length, 3)
  assert.equal(withSib.children[1].text, '同级')

  const withParent = t.addParent(tree, 'a1', '父')
  assert.equal(withParent.children[0].children[0].text, '父')
  assert.equal(withParent.children[0].children[0].children[0].id, 'a1')

  assert.equal(t.renameNode(tree, 'a', 'A改').children[0].text, 'A改')
  assert.equal(t.countNodes(t.removeNode(tree, 'a')), 2, '删 a 连同 a1')
  assert.equal(t.removeNode(tree, 'root').id, 'root', '根不可删')

  assert.equal(t.isFolded(tree.children[0]), false)
  const folded = t.toggleFold(tree, 'a')
  assert.equal(t.isFolded(t.findNode(folded, 'a')), true)
  assert.equal(t.isFolded(t.findNode(t.toggleFold(folded, 'a'), 'a')), false)

  // 换父级：b 拖到 a 下
  const rep = t.reparent(tree, 'b', 'a')
  assert.equal(t.findNode(rep, 'a').children.some((c) => c.id === 'b'), true)
  assert.equal(rep.children.some((c) => c.id === 'b'), false)
  // 防环：a 不能拖到自己的后代 a1 下
  assert.equal(t.reparent(tree, 'a', 'a1'), tree)
  assert.equal(t.isDescendant(tree, 'a', 'a1'), true)
  assert.equal(t.isDescendant(tree, 'a', 'b'), false)

  // T002 history ------------------------------------------------------------
  const h = createHistory(tree, 50)
  let cur = tree
  for (let i = 0; i < 25; i += 1) { cur = t.addChild(cur, 'b', `n${i}`); h.push(cur) }
  assert.equal(h.canUndo, true)
  let back = 0
  for (let i = 0; i < 25; i += 1) { back += 1 }
  for (let i = 0; i < 25; i += 1) { cur = h.undo() }
  assert.equal(cur, tree, '25 步撤销回到起点')
  assert.equal(h.canUndo, false)
  assert.equal(h.canRedo, true)
  for (let i = 0; i < 25; i += 1) h.redo()
  assert.equal(h.canRedo, false)
  assert.equal(t.countNodes(h.current), 29, '重做 25 步回到 4+25 个节点')

  // T003 shortcuts ----------------------------------------------------------
  const ev = (key, x = {}) => ({ key, target: { tagName: 'DIV' }, ...x })
  assert.equal(shortcutOf(ev('Tab')), 'addChild')
  assert.equal(shortcutOf(ev('Enter')), 'addSibling')
  assert.equal(shortcutOf(ev('Enter', { ctrlKey: true })), 'addParent')
  assert.equal(shortcutOf(ev('F2')), 'rename')
  assert.equal(shortcutOf(ev('Delete')), 'remove')
  assert.equal(shortcutOf(ev('z', { ctrlKey: true })), 'undo')
  assert.equal(shortcutOf(ev('z', { ctrlKey: true, shiftKey: true })), 'redo')
  assert.equal(shortcutOf(ev('y', { ctrlKey: true })), 'redo')
  assert.equal(shortcutOf(ev('Tab', { target: { tagName: 'INPUT' } })), null, '输入中不抢键')
  assert.equal(shortcutOf(ev('Tab', { target: { tagName: 'TEXTAREA' } })), null)
  assert.equal(shortcutOf(ev('a')), null)

  // T004 sessionState -------------------------------------------------------
  assert.equal(s.stateOf({ running: true }), 'running')
  assert.equal(s.stateOf({ pending: 2 }), 'pending')
  assert.equal(s.stateOf({ lastAgentError: 'x' }), 'error')
  assert.equal(s.stateOf({ inWorkspace: false }), 'archived')
  assert.equal(s.stateOf({}), 'idle')
  assert.equal(s.stateLabel('running'), '运行中')
  assert.equal(s.stateLabel('pending'), '等你确认')
  assert.equal(s.stateDot('error'), 'r')

  // 回归：parseMarkdown 的 n1… 与 treeOps.makeId 不能撞号
  const { parseMarkdown } = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'host', 'markdown.js')).href)
  const pt = parseMarkdown('# 根\n## 分支一\n## 分支二\n', '根')
  const afterAdd = t.addChild(pt, pt.children[0].id, '新节点')
  const allIds = []
  const walkIds = (n) => { allIds.push(n.id); (n.children ?? []).forEach(walkIds) }
  walkIds(afterAdd)
  assert.equal(new Set(allIds).size, allIds.length, '新增节点后 id 不重复')
  assert.equal(t.findNode(afterAdd, pt.children[0].id).text, '分支一', 'findNode 仍指向原节点')

  console.log('editing.test.cjs OK')
})().catch((e) => { console.error(e); process.exit(1) })
