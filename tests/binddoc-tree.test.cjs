// tests/binddoc-tree.test.cjs — 挂文件面板：目录树 + 新建 md 文件 + 新建文件夹 + 文件丢失「新建此文件」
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
  const root = path.join(__dirname, '..')
  const { createHandler } = await import(pathToFileURL(path.join(root, 'src', 'host', 'routes.js')).href)
  const docs = await import(pathToFileURL(path.join(root, 'src', 'host', 'docs.js')).href)

  const wsRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ym-tree-'))
  const ws = { id: 'w1', path: wsRoot, title: 'ws', sessionIds: [] }
  const ctx = { workspaceRegistry: { list: () => [ws], get: (id) => (id === 'w1' ? ws : undefined) } }
  const handle = createHandler(ctx)
  const call = async (m, u, b) => { const res = fakeRes(); await handle(fakeReq(m, u, b), res); return res }

  // 铺一个带子目录的假工作区
  fs.mkdirSync(path.join(wsRoot, 'docs', '示例文件'), { recursive: true })
  fs.writeFileSync(path.join(wsRoot, 'README.md'), '# README\n', 'utf8')
  fs.writeFileSync(path.join(wsRoot, 'docs', 'a.md'), '# a\n', 'utf8')
  fs.writeFileSync(path.join(wsRoot, 'docs', '示例文件', '报告.pdf'), 'x', 'utf8')

  // ── GET /list 现在带 dirs 树（同时保留 entries 一维，旧调用方不受影响）──
  let r = await call('GET', '/dsh-ym-mindmap/list?workspaceId=w1')
  let j = JSON.parse(r.body)
  assert.ok(Array.isArray(j.entries) && j.entries.length >= 3, '/list 仍返回扁平 entries')
  assert.ok(Array.isArray(j.dirs), '/list 应带 dirs 目录树')
  const d = j.dirs.find((x) => x.name === 'docs')
  assert.ok(d, 'dirs 应有 docs 目录')
  assert.equal(d.path, 'docs')
  assert.ok(d.children.some((c) => c.name === '示例文件'), 'docs 下应有子目录 示例文件')
  assert.ok(d.files.some((f) => f.name === 'a.md'), 'docs 下应有文件 a.md')
  assert.equal(d.count, 2, 'docs 的 count 应含子目录文件（a.md + 示例文件/报告.pdf）')
  // 同层：目录在前（dirs 数组只列目录，文件在 files / entries）
  assert.ok(!j.dirs.some((x) => x.name === 'README.md'), '根文件不进 dirs')

  // ── POST /docraw/new：父目录自动建 + 自动补 .md + 数字题预填 ──
  r = await call('POST', '/dsh-ym-mindmap/docraw/new', { workspaceId: 'w1', path: 'notes/方案' })
  j = JSON.parse(r.body)
  assert.equal(j.ok, true, '/docraw/new 应成功：' + r.body)
  assert.equal(j.path, 'notes/方案.md', '应自动补 .md')
  assert.ok(fs.existsSync(path.join(wsRoot, 'notes', '方案.md')), '父目录应自动建')
  assert.equal(fs.readFileSync(path.join(wsRoot, 'notes', '方案.md'), 'utf8'), '# 方案\n', '预填一行标题')

  // 再建一次同名 → 400 文件已存在，内容不被覆盖
  fs.writeFileSync(path.join(wsRoot, 'notes', '方案.md'), '有内容\n', 'utf8')
  r = await call('POST', '/dsh-ym-mindmap/docraw/new', { workspaceId: 'w1', path: 'notes/方案.md' })
  j = JSON.parse(r.body)
  assert.equal(j.ok, false, '已存在应失败')
  assert.ok(/已存在/.test(j.error || ''), '错误要说明已存在：' + j.error)
  assert.equal(fs.readFileSync(path.join(wsRoot, 'notes', '方案.md'), 'utf8'), '有内容\n', '不能覆盖已有文件')

  // 越界 / 非 md
  r = await call('POST', '/dsh-ym-mindmap/docraw/new', { workspaceId: 'w1', path: '../evil.md' })
  assert.equal(JSON.parse(r.body).ok, false, '越界应失败')
  r = await call('POST', '/dsh-ym-mindmap/docraw/new', { workspaceId: 'w1', path: 'bad.exe' })
  assert.equal(JSON.parse(r.body).ok, false, '非 md 应失败（自动补 .md 后就不是 .exe 了——检查是否补成 bad.exe.md）')
  // 注：bad.exe 没 .md 后缀 → 自动补成 bad.exe.md（合法 md 文件）—— 这里只断言没在根写 bad.exe
  assert.equal(fs.existsSync(path.join(wsRoot, 'bad.exe')), false)

  // 文件夹创建（空目录也进树）
  r = await call('POST', '/dsh-ym-mindmap/folder/new', { workspaceId: 'w1', path: 'notes/2026-12' })
  assert.equal(JSON.parse(r.body).ok, true, '/folder/new 应成功：' + r.body)
  assert.ok(fs.statSync(path.join(wsRoot, 'notes', '2026-12')).isDirectory())
  r = await call('POST', '/dsh-ym-mindmap/folder/new', { workspaceId: 'w1', path: 'notes/2026-12' })
  assert.equal(JSON.parse(r.body).ok, false, '重复建文件夹应失败')
  r = await call('GET', '/dsh-ym-mindmap/list?workspaceId=w1')
  j = JSON.parse(r.body)
  const notes = j.dirs.find((x) => x.name === 'notes')
  assert.ok(notes.children.some((c) => c.name === '2026-12'), '空文件夹应出现在树里')

  // ── 客户端接线静态断言 ──
  const view = fs.readFileSync(path.join(root, 'src', 'client', 'components', 'MindMapView.jsx'), 'utf8')
  assert.ok(view.includes('newDocFile'), '客户端应有 newDocFile 封装')
  assert.ok(view.includes('/docraw/new'), '客户端应调 /docraw/new')
  assert.ok(view.includes('/folder/new'), '客户端应调 /folder/new')
  assert.ok(view.includes('bp-tree'), 'BindDocPanel 应渲染目录树容器')
  assert.ok(view.includes('bp-trow'), 'BindDocPanel 应渲染树行')
  assert.ok(view.includes('＋ 新建文件'), '有新建文件按钮（4 类型 popover）')
  assert.ok(view.includes('＋ 新建文件夹'), '有新建文件夹按钮')
  assert.ok(view.includes('＋ 新建此文件'), '丢失提示条有新建此文件按钮')
  assert.ok(view.includes('createMissingDoc'), '有 createMissingDoc 处理')
  const css = fs.readFileSync(path.join(root, 'src', 'client', 'styles', 'preview-port.css'), 'utf8')
  assert.ok(css.includes('.bp-tree'), 'CSS 应有目录树样式')
  assert.ok(css.includes('.bp-trow'), 'CSS 应有目录树行样式')

  console.log('binddoc-tree.test.cjs OK')
})().catch((e) => { console.error(e); process.exit(1) })
