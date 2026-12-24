// tests/routes.test.cjs — 路由 handler（假 ctx + 假 req/res）
const assert = require('node:assert')
const path = require('node:path')
const os = require('node:os')
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')

function fakeRes() {
  const r = { status: 0, body: '', headers: {} }
  r.writeHead = (s, h) => { r.status = s; r.headers = h || {} }
  r.end = (b) => { r.body = b ? b.toString() : '' }
  return r
}
function fakeReq(method, url, body) {
  const req = { method, url, headers: { host: '127.0.0.1' }, _handlers: {} }
  req.on = (ev, fn) => { req._handlers[ev] = fn }
  setTimeout(() => {
    if (body !== undefined) req._handlers.data && req._handlers.data(Buffer.from(JSON.stringify(body)))
    req._handlers.end && req._handlers.end()
  }, 0)
  return req
}

;(async () => {
  const { createHandler } = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'host', 'routes.js')).href)
  const wsRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ym-ws-'))
  const ws = { id: 'w1', path: wsRoot, title: '工作区一', sessionIds: ['s1'], getSessionHeaders: () => [{ sessionId: 's1', title: '会话一', running: true }] }
  const ctx = { workspaceRegistry: { list: () => [ws], get: (id) => (id === 'w1' ? ws : undefined) }, sessionEventReader: async () => [{ type: 'tool/call', toolName: 'bash' }] }
  const handle = createHandler(ctx)

  const call = async (method, url, body) => { const res = fakeRes(); await handle(fakeReq(method, url, body), res); return res }

  // health
  let r = await call('GET', '/dsh-ym-mindmap/health'); assert.equal(r.status, 200); assert.equal(JSON.parse(r.body).ok, true)
  // workspaces
  r = await call('GET', '/dsh-ym-mindmap/workspaces'); assert.equal(JSON.parse(r.body).workspaces.length, 1)
  // workspace — 还没有导图 → exists false
  r = await call('GET', '/dsh-ym-mindmap/workspace?workspaceId=w1'); let j = JSON.parse(r.body); assert.equal(j.exists, false); assert.equal(j.sessions.length, 1)
  // new → 只有中心节点「新主题」
  r = await call('POST', '/dsh-ym-mindmap/new', { workspaceId: 'w1' }); assert.equal(JSON.parse(r.body).ok, true)
  r = await call('GET', '/dsh-ym-mindmap/workspace?workspaceId=w1'); j = JSON.parse(r.body); assert.equal(j.exists, true); assert.equal(j.tree.text, '新主题'); assert.equal(j.tree.children.length, 0)
  // save markdown
  r = await call('POST', '/dsh-ym-mindmap/save', { workspaceId: 'w1', markdown: '# 根\n## 子节点\n' }); assert.equal(JSON.parse(r.body).ok, true)
  // session-activity
  r = await call('GET', '/dsh-ym-mindmap/session-activity?sessionId=s1'); assert.equal(JSON.parse(r.body).activity, '运行 bash')
  // list / thumb / docraw
  fs.writeFileSync(path.join(wsRoot, 'a.md'), '# 标题\n第一行\n第二行\n', 'utf8')
  r = await call('GET', '/dsh-ym-mindmap/list?workspaceId=w1'); assert.ok(JSON.parse(r.body).entries.some((e) => e.name === 'a.md'))
  r = await call('GET', '/dsh-ym-mindmap/thumb?workspaceId=w1&path=a.md'); assert.equal(JSON.parse(r.body).title, '标题')
  r = await call('GET', '/dsh-ym-mindmap/docraw?workspaceId=w1&path=a.md'); assert.ok(JSON.parse(r.body).text.includes('第一行'))
  r = await call('POST', '/dsh-ym-mindmap/docraw/save', { workspaceId: 'w1', path: 'a.md', content: '# 新标题\n改完\n' }); assert.equal(JSON.parse(r.body).ok, true)
  assert.equal(fs.readFileSync(path.join(wsRoot, 'a.md'), 'utf8'), '# 新标题\n改完\n')
  // bind-session：给节点绑 session → 写回 %%session:…%%
  r = await call('GET', '/dsh-ym-mindmap/workspace?workspaceId=w1'); j = JSON.parse(r.body)
  const nodeId = j.tree.children[0].id
  r = await call('POST', '/dsh-ym-mindmap/bind-session', { workspaceId: 'w1', nodeId, sessionId: 's1' })
  assert.equal(JSON.parse(r.body).ok, true)
  r = await call('GET', '/dsh-ym-mindmap/workspace?workspaceId=w1'); j = JSON.parse(r.body)
  assert.equal(j.tree.children[0].sessionRef.sessionId, 's1', 'bind-session 写回 sessionRef')
  r = await call('POST', '/dsh-ym-mindmap/bind-session', { workspaceId: 'w1', nodeId: 'nope', sessionId: 's1' })
  assert.equal(r.status, 404)

  // 越界 → 500 且 error 含 outside
  r = await call('GET', '/dsh-ym-mindmap/docraw?workspaceId=w1&path=../../etc/passwd'); assert.equal(JSON.parse(r.body).ok, false)
  // 未知工作区 → 404
  r = await call('GET', '/dsh-ym-mindmap/workspace?workspaceId=nope'); assert.equal(r.status, 404)

  console.log('routes.test.cjs OK')
  fs.rmSync(wsRoot, { recursive: true, force: true })
})().catch((e) => { console.error(e); process.exit(1) })
