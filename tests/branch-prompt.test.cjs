// tests/branch-prompt.test.cjs — 「AI 处理此分支」的提示词（纯函数，不碰 DOM）
const assert = require('node:assert')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

;(async () => {
  const m = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'client', 'lib', 'branchPrompt.js')).href)

  // countSubtree
  const tree = { id: 'root', text: '根', children: [
    { id: 'n1', text: '召回', children: [{ id: 'n2', text: '向量检索' }, { id: 'n3', text: '关键词' }] },
    { id: 'n4', text: '重排', children: [{ id: 'n5', text: '交叉编码器' }] },
  ] }
  assert.equal(m.countSubtree(tree), 6, 'countSubtree 含自身')
  assert.equal(m.countSubtree(tree.children[0]), 3, 'countSubtree 子树')
  assert.equal(m.countSubtree(null), 0)

  // buildBranchPrompt：4 段齐全 + 不塞分支内容（子树文本不进提示词）
  const p = m.buildBranchPrompt(tree.children[0], '帮我补一份“检索优化”的实施方案', { path: ['根'], workspaceId: 'w1' })
  assert.ok(p.includes('「召回」'), '含目标节点名')
  assert.ok(p.includes('nodeId：n1'), '含 nodeId')
  assert.ok(p.includes('根 › 召回'), '含节点路径')
  assert.ok(p.includes('【分支规模】3 个节点'), '含分支规模（该节点+全部后代）')
  assert.ok(p.includes('帮我补一份“检索优化”的实施方案'), '含用户要求原文')
  assert.ok(p.includes('mindmap_read'), '约束里告诉 AI 先读（自己用工具读）')
  assert.ok(p.includes('mindmap_save') && p.includes('mindmap_node'), '约束里告诉 AI 写回方式')
  assert.ok(p.includes('别硬改'), '约束：无关先问')
  assert.ok(p.includes('原样') === false, '不出现无关措辞')
  // 默认禁止 AI 自动新增节点/分支（只有用户明确要求时才允许）
  assert.ok(p.includes('不要新增/创建任何节点或分支'), '默认禁止 AI 自动新增节点/分支')
  assert.ok(p.includes('除非我在上面的要求里明确说了要新增/生成分支'), '例外：用户明确要求才可新增')
  assert.equal(p.includes('如需新增节点，挂在该分支下'), false, '旧的“放开新增”约束已去掉')

  // 关键：不把分支内容（子节点文本）塞进提示词 —— 只有目标节点名出现，后代节点名不出现
  assert.equal(p.includes('向量检索'), false, '不应把后代节点文本塞进提示词')
  assert.equal(p.includes('关键词'), false, '不应把后代节点文本塞进提示词')
  assert.equal(p.includes('交叉编码器'), false, '不应把后代节点文本塞进提示词')

  // 空要求：仍可生成（弹窗端会拦必填）；不炸
  const p2 = m.buildBranchPrompt({ id: 'x', text: '未命名' }, '   ')
  assert.ok(p2.includes('【我的要求】'), '空要求也能拼（弹窗自己拦必填）')
  // 无路径 / 无 workspaceId 也能用
  const p3 = m.buildBranchPrompt({ id: 'y', text: '节点' }, '做点事')
  assert.ok(p3.includes('【节点路径】节点'), '无路径时路径=节点名')
  assert.equal(p3.includes('【工作区】'), false, '无 workspaceId 时不带工作区行')

  // 文本里 %%markers%% 会被清掉（避免把记号名当节点名）
  const p4 = m.buildBranchPrompt({ id: 'z', text: '带记号 %%fold%%' }, '做点事')
  assert.ok(p4.includes('「带记号」'), '节点名里的 %%…%% 记号被剥掉')

  console.log('branch-prompt.test.cjs OK')
})().catch((e) => { console.error(e); process.exit(1) })
