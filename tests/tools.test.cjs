// tests/tools.test.cjs — 工具绑定/解绑（真实工作区临时目录）
const assert = require('node:assert')
const path = require('node:path')
const os = require('node:os')
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')

;(async () => {
  const tools = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'host', 'tools.js')).href)
  const { TOOL_PREFIX: _TP } = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'shared', 'constants.js')).href)
  const T = _TP || 'mindmap_'

  const { activityFromEvents } = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'host', 'sessionActivity.js')).href)
  const wsRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ym-tools-'))
  const ws = { id: 'w1', path: wsRoot, title: 'T', sessionIds: [], getSessionHeaders: () => [] }
  const ctx = { workspaceRegistry: { get: (id) => (id === 'w1' ? ws : undefined), list: () => [ws] } }

  // 先新建导图：根 + 一个子节点
  const { writeWorkspaceMap } = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'host', 'workspace.js')).href)
  await writeWorkspaceMap(ws, '# 根\n## 子节点\n')

  const defs = tools.createTools(ctx)
  const names = defs.map((d) => d.name)
  assert.ok(names.includes(T + 'doc_bind') && names.includes(T + 'session_bind'))

  const docBind = defs.find((d) => d.name === T + 'doc_bind')
  const map = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'host', 'markdown.js')).href)
  const before = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'host', 'workspace.js')).href)
  const r1 = await docBind.execute({ workspaceId: 'w1', nodeId: 'root', path: 'docs/a.md' })
  assert.equal(r1.ok, true)
  const after = await before.readWorkspaceMap(ws)
  assert.ok(after.text.includes('%%doc:file:docs/a.md%%'))

  // 绑会话（互斥：docRef 被清）
  const bind = defs.find((d) => d.name === T + 'session_bind')
  await bind.execute({ workspaceId: 'w1', nodeId: 'root', sessionId: 'sess-9' })
  const after2 = await before.readWorkspaceMap(ws)
  assert.ok(after2.text.includes('%%session:sess-9%%'))
  assert.equal(after2.text.includes('%%doc:file:'), false)

  // activityFromEvents
  assert.equal(activityFromEvents([{ type: 'tool/call', toolName: 'bash' }]), '运行 bash')
  assert.equal(activityFromEvents([]), '')
  assert.equal(activityFromEvents(null), '')

  console.log('tools.test.cjs OK')
  fs.rmSync(wsRoot, { recursive: true, force: true })
})().catch((e) => { console.error(e); process.exit(1) })
