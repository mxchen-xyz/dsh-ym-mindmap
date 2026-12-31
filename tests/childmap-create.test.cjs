// tests/childmap-create.test.cjs — 修复「思维导图没法创建子导图」：
//   POST /map/new 建子图 + 菜单项 + mindmap_map_create 工具 + 建完的节点能前往。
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

;const BASE = process.env.PLUGIN_BASE || '/dsh-ym-mindmap'
;(async () => {
  const root = path.join(__dirname, '..')
  const { createHandler } = await import(pathToFileURL(path.join(root, 'src', 'host', 'routes.js')).href)
  const maps = await import(pathToFileURL(path.join(root, 'src', 'host', 'maps.js')).href)
  const { readWorkspaceMap, writeWorkspaceMap } = await import(pathToFileURL(path.join(root, 'src', 'host', 'workspace.js')).href)

  const wsRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ym-childmap-'))
  const ws = { id: 'w1', path: wsRoot, title: 'ws', sessionIds: [] }
  const ctx = { workspaceRegistry: { list: () => [ws], get: (id) => (id === 'w1' ? ws : undefined) } }
  const handle = createHandler(ctx)
  const call = async (m, u, b) => { const res = fakeRes(); await handle(fakeReq(m, u, b), res); return res }

  // 主图：根 + 一个节点「检索」
  await call('POST', `${BASE}/new`, { workspaceId: 'w1' })
  let j = JSON.parse((await call('GET', `${BASE}/workspace?workspaceId=w1`)).body)
  const nodeId = j.tree.children[0] ? j.tree.children[0].id : 'root'
  await call('POST', `${BASE}/save`, { workspaceId: 'w1', markdown: '# 根\n## 检索\n' })
  j = JSON.parse((await call('GET', `${BASE}/workspace?workspaceId=w1`)).body)
  const rid = j.tree.children[0].id

  // ── POST /map/new：只给 title 也能建，自动分配 mapId → 写 .dsh/mindmaps/<id>.md ──
  let r = await call('POST', `${BASE}/map/new`, { workspaceId: 'w1', title: '检索详图' })
  let out = JSON.parse(r.body)
  assert.equal(out.ok, true, '/map/new 应成功：' + r.body)
  assert.ok(out.mapId && maps.safeMapId(out.mapId), 'mapId 应合法：' + out.mapId)
  assert.equal(out.tree.text, '检索详图')
  assert.equal(out.tree.children.length, 0, '新建子图只有中心节点')
  const childFile = path.join(wsRoot, '.dsh', 'mindmaps', `${out.mapId}.md`)
  assert.ok(fs.existsSync(childFile), '应写出 .dsh/mindmaps/<mapId>.md')
  assert.ok(fs.readFileSync(childFile, 'utf8').includes('检索详图'))

  // 同名再建一次 → mapId 不冲突
  r = await call('POST', `${BASE}/map/new`, { workspaceId: 'w1', title: '检索详图' })
  const out2 = JSON.parse(r.body)
  assert.equal(out2.ok, true)
  assert.notEqual(out2.mapId, out.mapId, '同名再建应换一个 mapId')

  // 不是导图也能读：/map 能读到刚建的那张（前往可用）
  r = await call('GET', `${BASE}/map?workspaceId=w1&mapId=${encodeURIComponent(out.mapId)}`)
  const got = JSON.parse(r.body)
  assert.equal(got.exists, true, '新建的子图能被 /map 读到（点击前往）')
  assert.equal(got.tree.text, '检索详图')

  // 显式 mapId + 重复 → 400
  r = await call('POST', `${BASE}/map/new`, { workspaceId: 'w1', mapId: out.mapId, title: 'x' })
  assert.equal(JSON.parse(r.body).ok, false)
  // 非法 mapId → 400
  r = await call('POST', `${BASE}/map/new`, { workspaceId: 'w1', mapId: '../evil' })
  assert.equal(JSON.parse(r.body).ok, false)
  // 未知工作区 → 404
  r = await call('POST', `${BASE}/map/new`, { workspaceId: 'nope', title: 'x' })
  assert.equal(r.status, 404)

  // ── 工具 mindmap_map_create：建子图 + 挂到节点（写 mapRef） ──
  const tools = await import(pathToFileURL(path.join(root, 'src', 'host', 'tools.js')).href)
  const { TOOL_PREFIX: _TP } = await import(pathToFileURL(path.join(root, 'src', 'shared', 'constants.js')).href)
  const T = _TP || 'mindmap_'

  const defs = tools.createTools(ctx)
  const mk = defs.find((d) => d.name === T + 'map_create')
  assert.ok(mk, '应有 mindmap_map_create 工具')
  const t = await mk.execute({ workspaceId: 'w1', nodeId: rid }, {})
  assert.equal(t.ok, true)
  const main = await readWorkspaceMap(ws)
  const n = main.tree.children.find((x) => x.id === rid)
  assert.ok(n.mapRef && n.mapRef.mapId === t.mapId, '节点应挂上 mapRef → ' + JSON.stringify(n.mapRef))
  assert.ok(main.text.includes(`%%map:${t.mapId}%%`), 'markdown 应有 %%map:…%% 记号')
  const child = await maps.readChildMap(ws, t.mapId)
  assert.equal(child.exists, true)
  assert.equal(child.tree.text, '检索', '不传 title 时用节点文字')

  // ── 客户端：菜单有「新建子导图」+ 调 /map/new ──
  const view = fs.readFileSync(path.join(root, 'src', 'client', 'components', 'MindMapView.jsx'), 'utf8')
  assert.ok(view.includes("act: 'createMap'") && view.includes("新建子导图"), '右键菜单应有 新建子导图 入口')
  assert.ok(view.includes('/map/new'), '客户端应调 /map/new')
  assert.ok(view.includes('doCreateChildMap'), '应接 doCreateChildMap')
  assert.ok(view.includes("case 'createMap'"), 'onMenuAction 应处理 createMap')

  // 构建产物同步（lib/client.js 也应带新入口）
  const lib = fs.readFileSync(path.join(root, 'lib', 'client.js'), 'utf8')
  assert.ok(lib.includes('/map/new'), 'lib/client.js 应已重建含 /map/new')
  assert.ok(lib.includes('新建子导图'), 'lib/client.js 应已重建含菜单项')

  console.log('childmap-create.test.cjs OK')
  fs.rmSync(wsRoot, { recursive: true, force: true })
})().catch((e) => { console.error(e); process.exit(1) })
