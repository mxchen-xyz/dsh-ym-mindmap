// tests/session-transcript.test.cjs — 会话弹窗：transcriptFromEvents + /session-messages 路由
const assert = require('node:assert')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

function fakeRes() {
  const r = { status: 0, body: '', headers: {} }
  r.writeHead = (s, h) => { r.status = s; r.headers = h || {} }
  r.end = (b) => { r.body = b ? b.toString() : '' }
  return r
}
function fakeReq(method, url) {
  const req = { method, url, headers: { host: '127.0.0.1' }, _handlers: {} }
  req.on = (ev, fn) => { req._handlers[ev] = fn }
  setTimeout(() => { req._handlers.end && req._handlers.end() }, 0)
  return req
}

;const BASE = process.env.PLUGIN_BASE || '/dsh-ym-mindmap'
;(async () => {
  const { transcriptFromEvents } = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'host', 'sessionTranscript.js')).href)

  const events = [
    { type: 'user/message', seq: 1, time: 11, data: { content: [{ type: 'text', text: '你好' }] } },
    { type: 'assistant/message', seq: 2, time: 12, data: { message: { content: [{ type: 'text', text: '在的' }, { type: 'tool-call', name: 'read', arguments: '{"path":"a.md"}', id: 'c1' }] } } },
    { type: 'tool/result', seq: 3, time: 13, data: { message: { content: [{ type: 'text', text: '文件内容' }] } } },
    { type: 'step/start', seq: 4, time: 14, data: {} },
  ]
  const t = transcriptFromEvents(events)
  assert.equal(t.total, 4, 'user + assistant + tool-call + tool = 4')
  assert.deepEqual(t.items.map((m) => m.role), ['user', 'assistant', 'tool-call', 'tool'])
  assert.equal(t.items[0].text, '你好')
  assert.equal(t.items[2].name, 'read')
  assert.equal(t.items[3].text, '文件内容')
  assert.equal(t.truncated, false)

  const lim = transcriptFromEvents(events, { limit: 2 })
  assert.equal(lim.total, 4)
  assert.equal(lim.items.length, 2)
  assert.equal(lim.truncated, true)
  assert.equal(lim.items[1].role, 'tool', 'limit 取最近 N 条')

  // — 路由 GET /session-messages —
  const { createHandler } = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'host', 'routes.js')).href)
  const ctx = {
    workspaceRegistry: { list: () => [], get: () => undefined },
    sessionQuery: { readSession: async (id) => { if (id !== 's1') throw new Error('not found'); return { events } } },
  }
  const handle = createHandler(ctx)
  const call = async (m, u) => { const res = fakeRes(); await handle(fakeReq(m, u), res); return res }

  let r = await call('GET', `${BASE}/session-messages?sessionId=s1`)
  let j = JSON.parse(r.body)
  assert.equal(j.ok, true)
  assert.equal(j.total, 4)
  assert.equal(j.messages.length, 4)
  assert.equal(j.messages[0].text, '你好')

  r = await call('GET', `${BASE}/session-messages?sessionId=s1&limit=2`)
  j = JSON.parse(r.body)
  assert.equal(j.messages.length, 2)
  assert.equal(j.truncated, true)

  r = await call('GET', `${BASE}/session-messages`)
  assert.equal(r.status, 400)
  assert.equal(JSON.parse(r.body).ok, false)

  r = await call('GET', `${BASE}/session-messages?sessionId=nope`)
  j = JSON.parse(r.body)
  assert.equal(j.ok, false, '读不到的会话返回 ok:false')

  console.log('session-transcript.test.cjs OK')
})().catch((e) => { console.error(e); process.exit(1) })
