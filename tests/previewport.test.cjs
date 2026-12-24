// tests/previewport.test.cjs — preview 移植：nodeHtml / kindOf / flatten / computeLayout / edgeSegments
const assert = require('node:assert')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const p = (...x) => pathToFileURL(path.join(__dirname, '..', 'src', 'client', ...x)).href

;(async () => {
  const model = await import(p('lib', 'mindmapModel.js'))
  const layout = await import(p('lib', 'layout.js'))

  // kindOf
  assert.equal(model.kindOf({ id: 'r', text: 'rag', children: [] }, 0), 'root')
  assert.equal(model.kindOf({ id: 'b', text: '1. 项目背景', children: [] }, 1), 'branch')
  assert.equal(model.kindOf({ id: 'd', text: 'doc', docRef: { kind: 'local', path: 'a.md' }, children: [] }, 3), 'doc')
  assert.equal(model.kindOf({ id: 's', text: 'sess', sessionRef: { sessionId: 's1' }, children: [] }, 3), 'sess')
  assert.equal(model.kindOf({ id: 'm', text: 'map', mapRef: { mapId: 'retr' }, children: [] }, 3), 'map')

  // nodeHtml：doc 卡 / branch 序号色 / map 卡
  const d = model.nodeHtml({ id: 'd1', docRef: { kind: 'local', path: 'docs/项目背景.md', title: '项目背景.md', preview: '# 项目背景\n- 准确率' } }, { depth: 3 })
  assert.ok(d.includes('data-mmd-node="d1"'))
  assert.ok(d.includes('MD · 本地'))
  const b = model.nodeHtml({ id: 'b1', text: '项目背景' }, { depth: 1, index: 0 })
  assert.ok(b.includes('1. 项目背景'))
  assert.ok(b.includes('color:'))
  const m = model.nodeHtml({ id: 'm1', mapRef: { mapId: 'retr', title: '检索详图', summary: 'AI 总结' } }, { depth: 3 })
  assert.ok(m.includes('子导图') && m.includes('前往 →') && m.includes('AI 总结'))

  // flatten
  const tree = { id: 'r', text: 'rag', children: [{ id: 'b1', text: 'B1', children: [{ id: 'b11', text: 'B11', children: [] }] }] }
  const flat = model.flatten(tree)
  assert.deepEqual(flat.map((x) => x.node.id), ['r', 'b1', 'b11'])

  // computeLayout：有 pos，有 edges，居中
  const sizeOf = { r: { w: 60, h: 30 }, b1: { w: 100, h: 24 }, b11: { w: 80, h: 24 } }
  const out = layout.computeLayout({ root: tree, flat, measure: (id) => sizeOf[id] || { w: 50, h: 20 } })
  assert.ok(out.pos.r && out.pos.b1 && out.pos.b11)
  assert.ok(out.pos.b1.x > out.pos.r.x, '分支向右')
  assert.equal(out.edges.length, 2)

  // edgeSegments → 3 段肘线，segStyle 返回样式
  const segs = layout.edgeSegments(out.edges[0])
  assert.equal(segs.length, 3)
  const st = layout.segStyle(segs[0])
  assert.ok(st && st.borderTop && st.width)

  console.log('previewport.test.cjs OK')
})().catch((e) => { console.error(e); process.exit(1) })
