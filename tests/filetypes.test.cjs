// tests/filetypes.test.cjs — txt 文件类型 + 新建 Word/Excel/txt + txt 预览 + DSH 浮窗静态断言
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
  const fk = await import(pathToFileURL(path.join(root, 'src', 'shared', 'filekinds.js')).href)

  // ── filekinds：text kind ──
  assert.equal(fk.fileKindOf('a.txt'), 'text', "fileKindOf('a.txt') === 'text'")
  assert.equal(fk.fileKindOf('a.TXT'), 'text')
  assert.equal(fk.fileKindOf('a.md'), 'md')
  assert.equal(fk.FILE_KIND_LABEL.text, '文本')
  assert.equal(fk.FILE_KIND_ICON.text, '📃')

  const { createHandler } = await import(pathToFileURL(path.join(root, 'src', 'host', 'routes.js')).href)
  const wsRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ym-ft-'))
  const ws = { id: 'w1', path: wsRoot, title: 'ws', sessionIds: [] }
  const ctx = { workspaceRegistry: { list: () => [ws], get: (id) => (id === 'w1' ? ws : undefined) } }
  const handle = createHandler(ctx)
  const call = async (m, u, b) => { const res = fakeRes(); await handle(fakeReq(m, u, b), res); return res }

  // ── isListableFile 含 txt：/list 能看到 .txt ──
  fs.writeFileSync(path.join(wsRoot, 'a.txt'), '你好 txt\n', 'utf8')
  let r = await call('GET', '/dsh-ym-mindmap/list?workspaceId=w1')
  let j = JSON.parse(r.body)
  assert.ok(j.entries.some((e) => e.name === 'a.txt'), '.txt 应出现在 /list entries')

  // ── GET /file-preview 的 text 分支 ──
  r = await call('GET', '/dsh-ym-mindmap/file-preview?workspaceId=w1&path=a.txt')
  j = JSON.parse(r.body)
  assert.equal(j.ok, true); assert.equal(j.kind, 'text'); assert.equal(j.text, '你好 txt\n'); assert.equal(j.bytes, 11); assert.equal(j.truncated, false)

  // 超 200KB → 截断 + truncated
  fs.writeFileSync(path.join(wsRoot, 'big.txt'), 'x'.repeat(250 * 1024), 'utf8')
  r = await call('GET', '/dsh-ym-mindmap/file-preview?workspaceId=w1&path=big.txt')
  j = JSON.parse(r.body)
  assert.equal(j.truncated, true); assert.equal(j.text.length, 204800)

  // ── newDoc：四种后缀 ──
  // Excel：不给后缀 → 自动补 .xlsx
  r = await call('POST', '/dsh-ym-mindmap/docraw/new', { workspaceId: 'w1', path: 'notes/周报', kind: 'excel' })
  j = JSON.parse(r.body); assert.equal(j.ok, true, r.body); assert.equal(j.path, 'notes/周报.xlsx')
  assert.ok(fs.existsSync(path.join(wsRoot, 'notes', '周报.xlsx')))
  // Word
  r = await call('POST', '/dsh-ym-mindmap/docraw/new', { workspaceId: 'w1', path: 'notes/方案', kind: 'word' })
  j = JSON.parse(r.body); assert.equal(j.ok, true, r.body); assert.equal(j.path, 'notes/方案.docx')
  // txt：一行空文本
  r = await call('POST', '/dsh-ym-mindmap/docraw/new', { workspaceId: 'w1', path: 'notes/记录', kind: 'text' })
  j = JSON.parse(r.body); assert.equal(j.ok, true, r.body); assert.equal(j.path, 'notes/记录.txt')
  assert.equal(fs.readFileSync(path.join(wsRoot, 'notes', '记录.txt'), 'utf8'), '\n')
  // md：预填 # 标题（原行为不变）
  r = await call('POST', '/dsh-ym-mindmap/docraw/new', { workspaceId: 'w1', path: 'notes/普通', kind: 'md' })
  j = JSON.parse(r.body); assert.equal(j.ok, true); assert.equal(fs.readFileSync(path.join(wsRoot, 'notes', '普通.md'), 'utf8'), '# 普通\n')
  // 不匹配后缀 → 报错（选了 Word，但路径是 .md）
  r = await call('POST', '/dsh-ym-mindmap/docraw/new', { workspaceId: 'w1', path: 'notes/a.md', kind: 'word' })
  j = JSON.parse(r.body); assert.equal(j.ok, false); assert.ok(/选了 Word，但路径是 \.md/.test(j.error), j.error)
  // 已存在 → 不覆盖
  r = await call('POST', '/dsh-ym-mindmap/docraw/new', { workspaceId: 'w1', path: 'notes/周报.xlsx', kind: 'excel' })
  j = JSON.parse(r.body); assert.equal(j.ok, false); assert.ok(/已存在/.test(j.error))
  // 白名单外后缀 → 拒
  r = await call('POST', '/dsh-ym-mindmap/docraw/new', { workspaceId: 'w1', path: 'bad.exe' })
  assert.equal(JSON.parse(r.body).ok, false)
  // 不带 kind 的后缀路径（「＋ 新建此文件」走法）
  r = await call('POST', '/dsh-ym-mindmap/docraw/new', { workspaceId: 'w1', path: 'notes/丢失.txt' })
  assert.equal(JSON.parse(r.body).ok, true)

  // ── 静态断言：客户端接线 ──
  const view = fs.readFileSync(path.join(root, 'src', 'client', 'components', 'MindMapView.jsx'), 'utf8')
  for (const s of ['＋ 新建文件', '新建哪种文件？', 'Markdown 文档', 'Word 文档', 'Excel 表格', '纯文本 txt', 'openFileFloat', 'openResource', 'float(', 'mmd-file-text', 'openNonMdPreview', 'truncated', 'contentId === addr'])
    assert.ok(view.includes(s), 'MindMapView.jsx 应含：' + s)
  assert.ok(!/openResource\(addr, \{ destination: 'float' \}\)/.test(view), '不能先 destination:float 再 float()（float() 只对 dock tab 生效）')
  const css = fs.readFileSync(path.join(root, 'src', 'client', 'styles', 'preview-port.css'), 'utf8')
  assert.ok(css.includes('.mmd-file-text'), 'CSS 应有 mmd-file-text')
  assert.ok(css.includes('.bp-typemenu'), 'CSS 应有 bp-typemenu')

  // ── text 节点徽标 / 预览文案为「TXT · 本地」「TXT · 点击预览」（草图 §1）──
  const mm = await import(pathToFileURL(path.join(root, 'src', 'client', 'lib', 'mindmapModel.js')).href)
  const html = mm.nodeHtml({ id: 'n1', text: '会议记录.txt', docRef: { kind: 'local', path: 'notes/会议记录.txt' } }, { depth: 1 })
  assert.ok(html.includes('TXT · 本地'), 'text 节点徽标应为 TXT · 本地')
  assert.ok(html.includes('TXT · 点击预览'), 'text 节点预览文案应为 TXT · 点击预览')
  assert.ok(html.includes('📃'), 'text 节点图标应为 📃')

  // ── URL 文档链接：走右侧内置浏览器（openTab('browser')），不再 window.open ──
  for (const s of ['openDocUrl', "openTab('browser'", 'params: { url }'])
    assert.ok(view.includes(s), 'MindMapView.jsx 应含：' + s)
  assert.equal((view.match(/window\.open\?\./g) || []).length, 1, 'window.open 只剩兜底那一处')

  console.log('filetypes.test.cjs OK')
  fs.rmSync(wsRoot, { recursive: true, force: true })
})().catch((e) => { console.error(e); process.exit(1) })
