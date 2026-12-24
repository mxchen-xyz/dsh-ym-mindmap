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

  // 布局检测：mind（左右两翼）模式下左右两侧的 y 范围重叠 —— 不能拿「上下的那个兄弟」当相邻。
  // 回归：根 8 个 map 卡子节点 + 1 个 doc 卡（交替分到左/右翼），不该报 issue。
  {
    const kids = []
    for (let i = 1; i <= 8; i++) kids.push({ id: 'm' + i, text: 'm' + i, mapRef: { mapId: 'x' + i } })
    kids.push({ id: 'd1', text: '大纲', docRef: { kind: 'local', path: 'a.md' } })
    const rt = { id: 'r', text: 'R', children: kids }
    const sz = { r: { w: 90, h: 34 } }
    for (let i = 1; i <= 8; i++) sz['m' + i] = { w: 240, h: 128 }
    sz.d1 = { w: 240, h: 70 }
    const fl = []
    ;(function walk(n, d) { fl.push({ node: n, depth: d }); (n.children || []).forEach((c) => walk(c, d + 1)) })(rt, 0)
    const mindOut = layout.computeLayout({ root: rt, flat: fl, measure: (id) => sz[id], mode: 'mind' })
    assert.equal(mindOut.issues.length, 0, 'mind 模式左右两翼不该互相判成间距偏小（误报）')
    // 同侧相邻仍是 60px，确实 >= gapOf(卡片 50)
    const rightY = ['m1', 'm3', 'm5', 'm7', 'd1'].map((id) => mindOut.pos[id].y)
    for (let i = 1; i < rightY.length; i++) assert.ok(rightY[i] - rightY[i - 1] > 0, '同侧顺序正常')
    // 逻辑图模式（全部在同一侧）：同样数据也不报
    const logicOut = layout.computeLayout({ root: rt, flat: fl, measure: (id) => sz[id], mode: 'logic' })
    assert.equal(logicOut.issues.length, 0, '逻辑图模式同侧间隙 60 >= 50，不该报')
  }
  // 真·间距偏小仍要能报（同侧）：非 root 的父节点（place 用 gapOf 排）。
  // 前一个是纯文本 a（gapOf=30），后一个是 doc 卡片 b（gapOf=50）→ 布局按 gapOf(a)=30 排，required=gapOf(b)=50 → 报 1 条。
  {
    const rt = { id: 'r', text: 'R', children: [{ id: 'br', text: 'br', children: [{ id: 'a', text: 'a' }, { id: 'b', text: 'b', docRef: { kind: 'local', path: 'b.md' } }] }] }
    const sz = { r: { w: 60, h: 30 }, br: { w: 120, h: 30 }, a: { w: 100, h: 30 }, b: { w: 100, h: 60 } }
    const fl = []
    ;(function walk(n, d) { fl.push({ node: n, depth: d }); (n.children || []).forEach((c) => walk(c, d + 1)) })(rt, 0)
    const o = layout.computeLayout({ root: rt, flat: fl, measure: (id) => sz[id], mode: 'logic' })
    assert.equal(o.issues.length, 1, '同侧 gap 30 < required 50 时应报一条')
    assert.equal(o.issues[0].to, 'b')
    assert.equal(o.issues[0].gap, 30)
  }

  // edgeSegments → 3 段肘线，segStyle 返回样式
  const segs = layout.edgeSegments(out.edges[0])
  assert.equal(segs.length, 3)
  const st = layout.segStyle(segs[0])
  assert.ok(st && st.borderTop && st.width)

  console.log('previewport.test.cjs OK')
})().catch((e) => { console.error(e); process.exit(1) })
