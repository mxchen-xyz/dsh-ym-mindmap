// tests/dialog-gen.test.cjs — 「从对话生成」复盘后的回归（261224）
//   P0-1 mindmap_read 空态 tree 为 null 必须合法（schema 允许 null）
//   P0-2 workspaceId 可省略 → 按调用会话 cwd 解析
//   P0-3 mindmap_doc_list 的 render 要给出 path，不是只有数字
//   P1-4 doc_list 只列 .md
//   P1-5 genPrompt 带上 workspaceId / 未归档会话 / 结构约束
const assert = require('node:assert')
const path = require('node:path')
const os = require('node:os')
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')

function hasNullBranch(schema) {
  const branches = schema.oneOf || []
  return branches.some((b) => b.type === 'null')
}

;(async () => {
  const tools = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'host', 'tools.js')).href)
  const { TOOL_PREFIX: _TP } = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'shared', 'constants.js')).href)
  const T = _TP || 'mindmap_'

  const wsRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ym-delta-'))
  const ws = { id: 'w1', path: wsRoot, title: 'T', sessionIds: ['s-a', 's-b'], getSessionHeaders: () => [] }
  const ctx = {
    workspaceRegistry: {
      get: (id) => (id === 'w1' ? ws : undefined),
      list: () => [ws],
      archivedSessionIds: ['s-b'],
    },
  }
  const defs = tools.createTools(ctx)
  const def = (n) => defs.find((d) => d.name === T + n)

  // P0-1：空状态（还没有 .dsh/mindmap.md）→ exists:false，tree:null，且 schema 允许 null
  const read = def('read')
  assert.ok(hasNullBranch(read.output.schema.properties.tree), 'mindmap_read.tree schema must allow null')
  const r0 = await read.execute({ workspaceId: 'w1' })
  assert.equal(r0.ok, true)
  assert.equal(r0.exists, false)
  assert.equal(r0.tree, null)
  assert.ok(read.output.render({}, r0)[0].text.includes('还没有思维导图'))
  const mapRead = def('map_read')
  assert.ok(hasNullBranch(mapRead.output.schema.properties.tree), 'mindmap_map_read.tree schema must allow null')

  // P0-2：不传 workspaceId → 用 exec.agent.session.header.cwd 对上工作区
  const exec = { agent: { session: { header: { cwd: wsRoot } } } }
  const r1 = await read.execute({}, exec)
  assert.equal(r1.ok, true)
  assert.equal(r1.exists, false)
  // cwd 对不上时抛出带候选的错（不要瞎猜）
  await assert.rejects(() => read.execute({}, { agent: { session: { header: { cwd: path.join(wsRoot, 'nope') } } } }), /workspace not resolved/)
  // 显式传错：提示「不是路径」
  await assert.rejects(() => read.execute({ workspaceId: wsRoot }), /workspace not found/)

  // 建导图 → 再读
  await def('save').execute({ workspaceId: 'w1', markdown: '# 根\n## 分支\n' })
  const r2 = await read.execute({ workspaceId: 'w1' })
  assert.equal(r2.exists, true)
  assert.equal(r2.tree.text, '根')

  // P0-3 / P1-4：doc_list 只列 .md，且 render 给出 path（不是只有「N 个文档」）
  fs.mkdirSync(path.join(wsRoot, 'docs'), { recursive: true })
  fs.writeFileSync(path.join(wsRoot, 'a.md'), '# A')
  fs.writeFileSync(path.join(wsRoot, 'docs', 'b.md'), '# B')
  fs.writeFileSync(path.join(wsRoot, 'pic.png'), 'not md')
  fs.writeFileSync(path.join(wsRoot, 'sheet.xlsx'), 'not md')
  const dl = def('doc_list')
  const out = await dl.execute({ workspaceId: 'w1' })
  const paths = out.entries.map((e) => e.path)
  assert.deepEqual(paths.slice().sort(), ['a.md', 'docs/b.md'])
  const text = dl.output.render({}, out)[0].text
  assert.ok(text.includes('a.md') && text.includes('docs/b.md'), 'doc_list render must list paths')
  assert.ok(!text.includes('pic.png'))

  // P0-2b：mindmap_session_list 标出 archived
  const sl = def('session_list')
  assert.ok(sl, 'mindmap_session_list must exist')
  const sOut = await sl.execute({ workspaceId: 'w1' })
  assert.equal(sOut.sessions.length, 2)
  assert.equal(sOut.sessions.find((s) => s.sessionId === 's-b').archived, true)
  assert.equal(sOut.sessions.find((s) => s.sessionId === 's-a').archived, false)
  const sText = sl.output.render({}, sOut)[0].text
  assert.ok(sText.includes('[未归档]') && sText.includes('[已归档]'))

  // P1-5：genPrompt 带 workspaceId + 未归档 + 结构约束
  // （client 源码是 JSX，这里直接读源码字符串断言导出/文案在位）
  const jsx = fs.readFileSync(path.join(__dirname, '..', 'src', 'client', 'components', 'MindMapView.jsx'), 'utf8')
  assert.ok(jsx.includes('export function genPrompt(workspaceId)'))
  assert.ok(jsx.includes('genPrompt(workspaceId)'))
  assert.ok(jsx.includes('session_list'), 'genPrompt 应提到会话列表工具（dev 下是 ${T}session_list）')
  assert.ok(jsx.includes('未归档'))
  assert.ok(jsx.includes('一级分支 3–8 个'))

  console.log('dialog-gen.test.cjs OK')
  fs.rmSync(wsRoot, { recursive: true, force: true })
})().catch((e) => { console.error(e); process.exit(1) })
