// tests/dsh04-compat.test.cjs — DSH 0.4 兼容：Workspace 没有 path，目录经 environments.mainDirectory
// 背景：DSH 0.4.0-rc.1 的 upgrade-guide v0.4.0-alpha.1/workspace-environment 删除了 Workspace.path，
// 目录改从 ctx.workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId) 取。
const assert = require('node:assert')
const path = require('node:path')
const os = require('node:os')
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')

/** 0.3 形状：ws 上直接有 path。 */
function legacyWs(id, dir, title = '旧工作区') {
  return { id, path: dir, title, sessionIds: [], getSessionHeaders: () => [] }
}

/**
 * 0.4 形状：Workspace 实体没有 path，只有 defaultEnvironmentId；目录在 registry.environments。
 * 用 getter 模拟真实的 Workspace 实体（字段不在 own property 上）。
 */
class Ws04 {
  constructor(id, title, envId, sessionIds = []) {
    this.id = id
    this._title = title
    this.defaultEnvironmentId = envId
    this._sessionIds = sessionIds
  }
  get title() { return this._title }
  get sessionIds() { return this._sessionIds }
  getSessionHeaders() { return [] }
}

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
  const wsMod = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'host', 'workspace.js')).href)
  const { workspaceDir, withWorkspacePath, listWorkspaces, getWorkspace, readWorkspaceMap, writeWorkspaceMap } = wsMod
  const { createHandler } = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'host', 'routes.js')).href)
  const tools = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'host', 'tools.js')).href)

  const root04 = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ym-04-'))
  const root03 = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ym-03-'))

  const ws04 = new Ws04('w4', '新工作区', 'env-4', ['s4'])
  const ws03 = legacyWs('w3', root03)
  const dirs = new Map([['env-4', root04]])
  const reg = {
    list: () => [ws04, ws03],
    get: (id) => (id === 'w4' ? ws04 : id === 'w3' ? ws03 : undefined),
    environments: { mainDirectory: (id) => dirs.get(id) },
  }
  const ctx = { workspaceRegistry: reg }
  const handle = createHandler(ctx)
  const call = async (method, url, body) => { const res = fakeRes(); await handle(fakeReq(method, url, body), res); return res }

  // 1) workspaceDir：0.4 → environments.mainDirectory；0.3 → 直接 path
  assert.equal(workspaceDir(ctx, ws04), root04)
  assert.equal(workspaceDir(ctx, ws03), root03)
  assert.equal('path' in ws04, false, '0.4 的 Workspace 实体本来就该没有 path')

  // 2) listWorkspaces：两条形状都给 path
  const list = listWorkspaces(ctx)
  assert.equal(list.find((w) => w.id === 'w4').path, root04)
  assert.equal(list.find((w) => w.id === 'w3').path, root03)

  // 3) getWorkspace：0.4 → 视图上能读 path / title / sessionIds / getSessionHeaders
  const got = getWorkspace(ctx, 'w4')
  assert.equal(got.path, root04)
  assert.equal(got.title, '新工作区')
  assert.deepEqual(got.sessionIds, ['s4'])
  assert.deepEqual(got.getSessionHeaders(), [])
  assert.equal(getWorkspace(ctx, 'nope'), undefined)
  // withWorkspacePath 把原实体上的方法也保住（绑定到原对象）
  const wrapped = withWorkspacePath(ctx, ws04)
  assert.equal(wrapped.id, 'w4')
  assert.equal(wrapped.path, root04)

  // 4) 走一遍路由（0.4 形状）：空 → new → save → docraw
  let r = await call('GET', '/dsh-ym-mindmap/workspaces')
  assert.equal(r.status, 200)
  assert.equal(JSON.parse(r.body).workspaces.find((w) => w.id === 'w4').path, root04)

  r = await call('GET', '/dsh-ym-mindmap/workspace?workspaceId=w4')
  let j = JSON.parse(r.body)
  assert.equal(r.status, 200)
  assert.equal(j.ok, true)
  assert.equal(j.exists, false)
  assert.equal(j.path, path.join(root04, '.dsh', 'mindmap.md'))
  assert.deepEqual(j.sessions.map((s) => s.sessionId), ['s4'])

  r = await call('POST', '/dsh-ym-mindmap/new', { workspaceId: 'w4' })
  assert.equal(JSON.parse(r.body).ok, true)
  assert.ok(fs.existsSync(path.join(root04, '.dsh', 'mindmap.md')), '0.4 的目录里写出了 mindmap.md')

  r = await call('POST', '/dsh-ym-mindmap/save', { workspaceId: 'w4', markdown: '# 根\n## 子\n' })
  assert.equal(JSON.parse(r.body).ok, true)
  r = await call('GET', '/dsh-ym-mindmap/workspace?workspaceId=w4')
  j = JSON.parse(r.body)
  assert.equal(j.exists, true)
  assert.equal(j.tree.text, '根')

  fs.writeFileSync(path.join(root04, 'a.md'), '# 标题\n第一行\n', 'utf8')
  r = await call('GET', '/dsh-ym-mindmap/docraw?workspaceId=w4&path=a.md')
  assert.ok(JSON.parse(r.body).text.includes('第一行'))
  r = await call('GET', '/dsh-ym-mindmap/list?workspaceId=w4')
  assert.ok(JSON.parse(r.body).entries.some((e) => e.name === 'a.md'))
  r = await call('GET', '/dsh-ym-mindmap/thumb?workspaceId=w4&path=a.md')
  assert.equal(JSON.parse(r.body).title, '标题')

  // 5) resolveWorkspace：没传 workspaceId 时按 cwd 对到 0.4 工作区
  const hit = tools.resolveWorkspace(ctx, '', { agent: { session: { header: { cwd: root04 } } } })
  assert.equal(hit.id, 'w4')
  assert.equal(hit.path, root04)
  const hit2 = tools.resolveWorkspace(ctx, 'w4')
  assert.equal(hit2.path, root04)
  // 0.3 那条也还认
  const hit3 = tools.resolveWorkspace(ctx, '', { agent: { session: { header: { cwd: root03 } } } })
  assert.equal(hit3.id, 'w3')

  // 6) 直接调 map 读写（下游 docs/maps 拿到的 workspace.path 走 proxy）
  const m = await readWorkspaceMap(got)
  assert.equal(m.exists, true)
  await writeWorkspaceMap(got, '# 根\n## 子\n## 另一个\n')
  assert.ok(fs.readFileSync(path.join(root04, '.dsh', 'mindmap.md'), 'utf8').includes('另一个'))

  // 7) 没环境、没 path 的坏 workspace → workspaceDir 明确抛错（不静默 undefined）
  assert.throws(() => workspaceDir(ctx, { id: 'broken' }), /workspace directory unavailable/)

  // 8) 0.4 形状导出 zip：exportHtml 里 ws.path 走 proxy，cwd / manifest.path 都要有值
  const { buildExportZip } = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'host', 'exportHtml.js')).href)
  const out = await buildExportZip(ctx, 'w4')
  assert.ok(out.stats.pages >= 1)
  const zs = out.buffer.toString('utf8')
  assert.ok(zs.includes('"cwd"') && zs.includes(root04.replace(/\\/g, '\\\\').slice(0, 20)), '导出数据里应有 cwd')

  // 9) DSH 0.4 文档浮窗：file 地址必须是绝对路径（workspaceFiles.read 的 assertAbsolutePath 拒相对路径）
  const { sessionFileAddress } = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'client', 'lib', 'fileAddress.js')).href)
  // Windows 工作区根 + 相对 path → 绝对路径地址（: 保持原样，其余段 encode）
  const a1 = sessionFileAddress('s-1', 'C:\\Users\\mxche\\ws\\proj', 'docs/测试 1.xlsx')
  assert.equal(a1, 'dsh-resource://file/session/s-1/C:/Users/mxche/ws/proj/docs/' + encodeURIComponent('测试 1.xlsx'))
  // 已是绝对路径（/ 形式）→ 原样
  const a2 = sessionFileAddress('s-1', 'C:\\Users\\mxche\\ws\\proj', 'C:/x/y.xlsx')
  assert.equal(a2, 'dsh-resource://file/session/s-1/C:/x/y.xlsx')
  // POSIX 根（与 DSH 自家 sessionFileAddress 同形：绝对路径以 // 起，parse 回 /home/... ）
  assert.equal(sessionFileAddress('s-2', '/home/u/proj', 'a/b.csv'), 'dsh-resource://file/session/s-2//home/u/proj/a/b.csv')
  // 根缺失 → 回落原相对 path（仍能解析，不丢）
  assert.equal(sessionFileAddress('s-1', '', 'a.md'), 'dsh-resource://file/session/s-1/a.md')

  console.log('dsh04-compat.test.cjs OK')
  fs.rmSync(root04, { recursive: true, force: true })
  fs.rmSync(root03, { recursive: true, force: true })
})().catch((e) => { console.error(e); process.exit(1) })
