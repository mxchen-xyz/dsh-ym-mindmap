// tests/ui-acceptance.test.cjs — 审查-UI验收-2612232355 的 D-01~D-06 回归断言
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
  const view = fs.readFileSync(path.join(root, 'src', 'client', 'components', 'MindMapView.jsx'), 'utf8')
  const css = fs.readFileSync(path.join(root, 'src', 'client', 'styles', 'preview-port.css'), 'utf8')
  const model = await import(pathToFileURL(path.join(root, 'src', 'client', 'lib', 'mindmapModel.js')).href)

  // ── D-01 改名框不再固定 top:80 压 tab 栏，用 renameBoxStyle 贴节点 ──
  assert.ok(view.includes('renameBoxStyle'), 'D-01 应有 renameBoxStyle（贴节点定位）')
  assert.equal(/left: '50%', top: 80/.test(view), false, 'D-01 不能再有 left:50% top:80 的固定定位')

  // ── D-02 改名 input：ref 回调 / onFocus 都要 select() ──
  assert.ok(view.includes('el.select()'), 'D-02 改名 input 要 select()')
  assert.ok(view.includes('onFocus'), 'D-02 应挂 onFocus 全选')
  // D-02 回归：不能每次渲染都 select（inline ref 回调每次渲染都重跑，打字会被整段替换）
  assert.equal(/ref:\s*\(el\)\s*=>\s*\{[^}]*el\.select\(\)/.test(view), false, 'D-02 不能再用内联 ref 回调做 select（会每次渲染重选）')
  assert.ok(view.includes('renameInputRef'), 'D-02 改用稳定的 renameInputRef + useEffect 只 select 一次')

  // ── D-03 bareRenameText：剥显示层序号，裸文字不变 ──
  assert.equal(model.bareRenameText('1. 召回'), '召回')
  assert.equal(model.bareRenameText('召回'), '召回')
  assert.equal(model.bareRenameText('1、召回'), '召回')
  assert.equal(model.bareRenameText('1.5倍'), '1.5倍', '不是序号的小数不能被剥')
  assert.ok(view.includes('bareRenameText'), 'D-03 doRename 应用 bareRenameText')

  // ── D-04 折叠类名不能再叫 collapse（被 DSH 全局 .collapse 覆盖）→ mmd-collapse ──
  assert.ok(view.includes('mmd-collapse'), 'D-04 折叠 span 用 mmd-collapse 类名')
  assert.ok(css.includes('.md-node .mmd-collapse'), 'D-04 CSS 用 mmd-collapse 选择器')
  assert.equal(/\.md-node \.collapse\b/.test(css), false, 'D-04 CSS 不能再有 .md-node .collapse 旧规则')
  assert.ok(view.includes('data-fold'), 'D-04 点击分流仍靠 data-fold')

  // ── D-05 右键菜单：ContextMenuView + 点外/Esc 关闭 ──
  assert.ok(view.includes('ContextMenuView'), 'D-05 菜单组件仍在')
  assert.ok(view.includes("addEventListener('mousedown'") || view.includes('addEventListener("mousedown"'), 'D-05 菜单要点外可关')
  assert.ok(view.includes("e.key === 'Escape'"), 'D-05 菜单 Esc 可关')
  // D-07 重排菜单后回归：已绑定节点（doc/sess/map）必须有可见的「解绑」入口（曾漏渲染 unbindRow）
  assert.ok(view.includes('unbindRows.map'), 'D-07 已绑定节点的解绑行必须被渲染（不能只定义 unused）')
  assert.ok(view.includes('更换文档…'), 'D-07 在线/非 md 文档节点要有「更换文档…」入口')
  assert.ok(view.includes("docIsUrl"), 'D-07 在线 URL 文档节点判断仍在')

  // ── D-06 子导图落盘：/save 带 mapId 写 .dsh/mindmaps/<mapId>.md ──
  const { createHandler } = await import(pathToFileURL(path.join(root, 'src', 'host', 'routes.js')).href)
  const wsRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ym-acc-'))
  const ws = { id: 'w1', path: wsRoot, title: 'ws', sessionIds: [] }
  const ctx = { workspaceRegistry: { list: () => [ws], get: (id) => (id === 'w1' ? ws : undefined) } }
  const handle = createHandler(ctx)
  const call = async (m, u, b) => { const res = fakeRes(); await handle(fakeReq(m, u, b), res); return res }

  // 先建主图
  await call('POST', `${BASE}/new`, { workspaceId: 'w1' })
  const mainBefore = fs.readFileSync(path.join(wsRoot, '.dsh', 'mindmap.md'), 'utf8')

  // 子图保存
  let r = await call('POST', `${BASE}/save`, { workspaceId: 'w1', mapId: 'retr', tree: { id: 'root', text: '检索详图', note: '', markers: [], children: [{ id: 'c1', text: '召回', note: '', markers: [], children: [] }] } })
  let j = JSON.parse(r.body)
  assert.equal(j.ok, true)
  assert.equal(j.mapId, 'retr')
  assert.ok(fs.existsSync(path.join(wsRoot, '.dsh', 'mindmaps', 'retr.md')), 'D-06 子图文件应写出')
  const sub = fs.readFileSync(path.join(wsRoot, '.dsh', 'mindmaps', 'retr.md'), 'utf8')
  assert.ok(sub.includes('召回'), 'D-06 子图内容含新节点')
  assert.equal(fs.readFileSync(path.join(wsRoot, '.dsh', 'mindmap.md'), 'utf8'), mainBefore, 'D-06 子图保存不能动主图')

  // 无 mapId → 仍是主图
  r = await call('POST', `${BASE}/save`, { workspaceId: 'w1', markdown: '# 根\n## 子节点\n' })
  assert.equal(JSON.parse(r.body).ok, true)
  assert.ok(fs.readFileSync(path.join(wsRoot, '.dsh', 'mindmap.md'), 'utf8').includes('## 子节点'))
  // 非法 mapId（越界）→ 400
  r = await call('POST', `${BASE}/save`, { workspaceId: 'w1', mapId: '../evil', markdown: '# x' })
  assert.equal(JSON.parse(r.body).ok, false)

  // client 侧：saveMap 带 mapId、scheduleSave 不再 pathStack.length 早退
  assert.ok(/saveMap\s*=\s*async\s*\(workspaceId, tree, mapId\)/.test(view) || view.includes('saveMap(workspaceId, tree, mapId)'), 'D-06 saveMap 接 mapId')
  assert.equal(view.includes('if (pathStack.length) return'), false, 'D-06 去掉 pathStack.length 早退')
  assert.ok(view.includes('pathStack[pathStack.length - 1].mapId'), 'D-06 子图保存带当前 mapId')

  fs.rmSync(wsRoot, { recursive: true, force: true })
  console.log('ui-acceptance.test.cjs OK')
})().catch((e) => { console.error(e); process.exit(1) })
