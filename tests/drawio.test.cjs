// tests/drawio.test.cjs — 内置 drawio 节点：filekind / 解析 / 写回 / 路由 / 新建模板 / 客户端接线
const assert = require('node:assert')
const path = require('node:path')
const os = require('node:os')
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')

;(async () => {
  const root = path.join(__dirname, '..')
  const fk = await import(pathToFileURL(path.join(root, 'src', 'shared', 'filekinds.js')).href)
  const dm = await import(pathToFileURL(path.join(root, 'src', 'client', 'lib', 'drawioModel.js')).href)
  const docs = await import(pathToFileURL(path.join(root, 'src', 'host', 'docs.js')).href)
  const confine = await import(pathToFileURL(path.join(root, 'src', 'host', 'confine.js')).href)

  // ── 1) 文件类型 ──
  assert.equal(fk.fileKindOf('diagrams/架构图.drawio'), 'drawio', 'fileKindOf 识别 .drawio')
  assert.equal(fk.fileKindOf('diagrams/架构图.DRAWIO'), 'drawio', '大写扩展名也识别')
  assert.equal(fk.fileKindOf('a.md'), 'md')
  assert.equal(fk.FILE_KIND_LABEL.drawio, 'Drawio')
  assert.ok(fk.FILE_KIND_ICON.drawio, 'drawio 有图标')
  assert.equal(confine.isEditableText('a.drawio'), true, '.drawio 可走 docraw 读写')
  assert.equal(confine.isEditableText('a.md'), true)
  assert.equal(confine.isEditableText('a.png'), false, '图片不可走 docraw')
  assert.equal(confine.isDocPath('a.drawio'), false, 'isDocPath 仍只认 md')

  // ── 2) 解析真实风格 drawio（mxfile + diagram + mxGraphModel + vertex/edge） ──
  const real = fs.readFileSync('C:/Users/mxche/Workspace/Projects/日常/diagrams/flow-approval.drawio', 'utf8')
  const pages = dm.parseDrawio(real)
  assert.equal(pages.length, 1, '一个 diagram 一页')
  const sum = dm.drawioPageSummary(pages[0])
  assert.ok(sum.nodes.length >= 10, '解析出节点（实际 ' + sum.nodes.length + '）')
  assert.ok(sum.edges.length >= 10, '解析出连线（实际 ' + sum.edges.length + '）')
  const start = sum.nodes.find((n) => n.id === 'start')
  assert.ok(start, '找到 start 节点')
  assert.equal(start.x, 480); assert.equal(start.y, 30); assert.equal(start.w, 120); assert.equal(start.h, 50)
  const e1 = sum.edges.find((e) => e.id === 'e1')
  assert.equal(e1.source, 'start'); assert.equal(e1.target, 'p1')
  // 纯文本标签（<br> 转行、去标签）
  const p1 = sum.nodes.find((n) => n.id === 'p1')
  assert.ok(dm.drawioLabelText(p1.value).includes('员工提交申请'), '标签文本解出中文')
  assert.ok(dm.drawioLabelText(p1.value).includes('\n'), '<br> 转成换行')
  assert.equal(dm.parseStyle('rounded=1;arcSize=20;fillColor=#dae8fc;').rounded, '1')

  // 没有 <mxfile> 包裹的裸 mxGraphModel（用户从 GitHub 下载的各种变体）也认
  const bare = '<mxGraphModel pageWidth="850" pageHeight="1100"><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="a" value="A" vertex="1" parent="1"><mxGeometry x="10" y="20" width="80" height="40" as="geometry"/></mxCell><mxCell id="b" value="B" vertex="1" parent="1"><mxGeometry x="200" y="20" width="80" height="40" as="geometry"/></mxCell><mxCell id="e" edge="1" parent="1" source="a" target="b"><mxGeometry relative="1" as="geometry"/></mxCell></root></mxGraphModel>'
  const p2 = dm.parseDrawio(bare)
  assert.equal(p2.length, 1)
  assert.equal(p2[0].nodes.length, 2, '裸 mxGraphModel 一样解析')
  assert.equal(dm.drawioPageSummary(p2[0]).edges[0].source, 'a')

  // ── 3) 写回几何（拖节点） ──
  const moved = dm.writeDrawioGeometry(real, [{ id: 'start', x: 100, y: 220 }])
  const p3 = dm.drawioPageSummary(dm.parseDrawio(moved)[0])
  const st3 = p3.nodes.find((n) => n.id === 'start')
  assert.equal(st3.x, 100, 'x 写回'); assert.equal(st3.y, 220, 'y 写回')
  assert.equal(st3.w, 120, '宽度不变'); assert.equal(st3.w, start.w)
  const p4 = dm.drawioPageSummary(dm.parseDrawio(moved)[0])
  assert.equal(p4.nodes.find((n) => n.id === 'p1').x, p1.x, '其它节点不动')
  assert.equal(p4.edges.length, sum.edges.length, '边数量不变')

  // ── 4) 空白 drawio 模板合法 ──
  const blank = dm.blankDrawioXml('架构图')
  assert.ok(blank.includes('<mxfile') && blank.includes('<mxGraphModel'))
  assert.ok(blank.includes('<mxCell id="0"') && blank.includes('<mxCell id="1" parent="0"'))
  const pb = dm.parseDrawio(blank)
  assert.equal(pb.length, 1); assert.equal(pb[0].nodes.length, 0, '空模板没有内容节点')
  assert.ok(docs.blankDrawioXml, 'docs.js 也导出空白 drawio 模板')

  // ── 5) newDoc 支持 drawio；listTree 能看到 ──
  const wsRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ym-drawio-'))
  const ws = { id: 'w1', path: wsRoot, title: 'T', sessionIds: [] }
  const created = await docs.newDoc(ws, 'diagrams/架构图', undefined, 'drawio')
  assert.equal(created.path, 'diagrams/架构图.drawio', '后缀省略自动补 .drawio')
  const wtxt = fs.readFileSync(path.join(wsRoot, 'diagrams', '架构图.drawio'), 'utf8')
  assert.ok(wtxt.includes('<mxfile') && wtxt.includes('<mxGraphModel'), '新建生成画布模板')
  assert.equal(dm.parseDrawio(wtxt).length, 1, '新建的能被我们自己的解析器读出')
  const tree = await docs.listTree(ws)
  assert.ok(tree.entries.some((e) => e.path === 'diagrams/架构图.drawio'), '文件树列出 .drawio')
  // 错误后缀仍被拒
  await assert.rejects(() => docs.newDoc(ws, 'x.md', undefined, 'drawio'), /选了 Drawio/)
  const raw = await docs.readDocRaw(ws, 'diagrams/架构图.drawio')
  assert.ok(raw.text.includes('<mxfile'), 'readDocRaw 可读 .drawio 文本（供画布打开）')

  // ── 6) 路由 /file-preview 支持 drawio ──
  const routes = await import(pathToFileURL(path.join(root, 'src', 'host', 'routes.js')).href)
  const { BASE } = await import(pathToFileURL(path.join(root, 'src', 'shared', 'constants.js')).href)
  const ctx = { workspaceRegistry: { get: (id) => (id === 'w1' ? ws : undefined), list: () => [ws] } }
  const handler = routes.createHandler(ctx)
  const res = { status: 0, body: '', writeHead(s) { this.status = s }, end(b) { this.body = b ? b.toString() : '' } }
  const req = { method: 'GET', url: `${BASE}/file-preview?workspaceId=w1&path=${encodeURIComponent('diagrams/架构图.drawio')}`, headers: { host: '127.0.0.1' } }
  await handler(req, res)
  const j = JSON.parse(res.body)
  assert.equal(j.kind, 'drawio')
  assert.ok(String(j.text || '').includes('<mxfile'), 'file-preview 返回 XML 文本给内置画布')

  // ── 7) 客户端接线：drawio 画布 = 本地离线 draw.io 运行时 + 右侧栏文件查看器（better-sidebar）──
  const view = fs.readFileSync(path.join(root, 'src', 'client', 'components', 'MindMapView.jsx'), 'utf8')
  assert.ok(view.includes('betterSidebar') && view.includes('bs.openFile'), 'MindMapView 点 drawio 节点经 betterSidebar.openFile 在右侧栏打开')
  assert.ok(view.includes("fk === 'drawio'"), '点击 drawio 节点走 openDrawio')
  assert.ok(view.includes('Draw.io 图表'), '新建文件类型加 Draw.io 图表')
  const viewer = fs.readFileSync(path.join(root, 'src', 'client', 'components', 'DrawioFileViewer.jsx'), 'utf8')
  const clientIndex = fs.readFileSync(path.join(root, 'src', 'client', 'index.js'), 'utf8')
  assert.ok(clientIndex.includes('registerFileViewer(createDiagramViewerDescriptor'), '客户端注册 better-sidebar 的 .drawio 文件查看器')
  assert.ok(viewer.includes('exts: [\'drawio\']'), '文件查看器认领 .drawio 扩展名')
  assert.ok(viewer.includes('fetchStrategy: \'custom\''), '使用 custom loader 读取文件')
  assert.ok(viewer.includes('${BASE}/runtime/index.html'), '画布 iframe 指向本插件 host 的本地 runtime 路由')
  assert.ok(!viewer.includes('https://embed.diagrams.net'), '不再依赖远程官方 embed')
  assert.ok(viewer.includes("embed=1") && viewer.includes('proto=json'), 'embed 模式 + JSON 协议')
  assert.ok(viewer.includes('offline=1') && viewer.includes('local=1'), '离线/本地参数')
  assert.ok(viewer.includes("h('iframe'"), '用 iframe 嵌入本地运行时编辑器')
  assert.ok(viewer.includes("d.event === 'configure'") && viewer.includes('action: \'configure\''), '响应 configure 事件下发 compressXml 等配置')
  assert.ok(viewer.includes("d.event === 'init'") && viewer.includes("action: 'load'") && viewer.includes('autosave: 1'), 'init → load + autosave')
  assert.ok(viewer.includes("'autosave'") && viewer.includes("'save'"), '收 autosave/save 事件')
  assert.ok(viewer.includes('e.origin !== origin') && viewer.includes('e.source !== win'), '只信同源 + 同一个 iframe 的消息')
  assert.ok(viewer.includes('baseVersion'), '保存走带 version 乐观锁的 /drawio/save')
  assert.ok(viewer.includes('draw.io 画布加载超时'), '运行时没响应时给出提示')
  assert.ok(!viewer.includes('内置画布') && !viewer.includes('writeDrawioGeometry') && !viewer.includes("h('rect'") && !viewer.includes("h('ellipse'"), '不再有内置画布')
  const modal = fs.readFileSync(path.join(root, 'src', 'client', 'components', 'DrawioCanvasModal.jsx'), 'utf8')
  assert.ok(modal.includes('${BASE}/runtime/index.html') && modal.includes('offline=1'), '旧弹窗保留离线实现（兼容备用）')

  // ── 8) host：runtime 静态路由（未安装 → 409 引导；安装后从 webapp 目录服务）──
  const rt = await import(pathToFileURL(path.join(root, 'src', 'host', 'drawioRuntime.js')).href)
  const rtRes = () => ({ status: 0, body: '', headers: {}, writeHead(s, h) { this.status = s; this.headers = h || {} }, end(b) { this.body = b ? b.toString() : '' } })
  const rtGet = async (url) => { const r = rtRes(); await handler({ method: 'GET', url, headers: { host: '127.0.0.1' } }, r); return r }
  const rtPost = async (url, payload) => {
    const r = rtRes(); const raw = Buffer.from(JSON.stringify(payload), 'utf8')
    const req = { method: 'POST', url, headers: { host: '127.0.0.1', 'content-type': 'application/json' }, on() {}, destroy() {} }
    req.on = (ev, fn) => { if (ev === 'data') queueMicrotask(() => fn(raw)); if (ev === 'end') queueMicrotask(fn); return req }
    await handler(req, r); return r
  }
  // 未安装（root 指向空目录）：409 + 引导 action（与机器是否真装过无关）
  rt.setRuntimeRoot(path.join(wsRoot, '.webapp-missing'))
  const notInstalled = await rtGet(`${BASE}/runtime/index.html`)
  assert.equal(notInstalled.status, 409, 'webapp 未安装时 runtime 返回 409')
  const ni = JSON.parse(String(notInstalled.body))
  assert.equal(ni.action, 'install', '409 引导 action=install')

  // 安装后：注入一个最小 webapp fixture（模拟 WebappInstaller 解压结果）
  const waRoot = path.join(wsRoot, '.webapp-fixture')
  fs.mkdirSync(path.join(waRoot, 'js'), { recursive: true })
  fs.writeFileSync(path.join(waRoot, 'index.html'), '<!doctype html><title>drawio fixture</title><script src="js/app.min.js"></script>', 'utf8')
  fs.writeFileSync(path.join(waRoot, 'js', 'app.min.js'), '/* fixture app.min.js */', 'utf8')
  rt.setRuntimeRoot(waRoot)
  const idx = await rtGet(`${BASE}/runtime/index.html`)
  assert.equal(idx.status, 200, 'runtime index.html 200（安装后）')
  assert.ok(/text\/html/.test(idx.headers['content-type']), 'index.html 返回 HTML MIME')
  assert.ok(String(idx.body).includes('app.min.js'), 'index.html 含启动脚本引用')
  const appjs = await rtGet(`${BASE}/runtime/js/app.min.js`)
  assert.equal(appjs.status, 200, 'app.min.js 200')
  assert.ok(String(appjs.headers['content-type'] || '').includes('javascript'), 'app.min.js 是 JS MIME')
  const miss = await rtGet(`${BASE}/runtime/no-such-file.js`)
  assert.equal(miss.status, 404, 'runtime 缺文件 404')
  const trav = await rtGet(`${BASE}/runtime/..%2f..%2fpackage.json`)
  assert.ok(trav.status === 403 || trav.status === 404, 'runtime 目录遍历被拒')
  assert.ok(!String(trav.body).includes('dsh-ym-mindmap-dev'), '不泄露包元数据')
  rt.setRuntimeRoot(null)

  // ── 8b) webapp-status：有 installer → 快照；POST 启动（假 installer，不真下载）──
  const fakeInstaller = {
    status: async () => ({ phase: 'missing', ready: false, version: 'v33.0.2', received: 0, total: 54910042, webappRoot: 'X' }),
    ensure: async () => ({ phase: 'downloading', ready: false, version: 'v33.0.2', received: 1024, total: 54910042, webappRoot: 'X' }),
  }
  const handler2 = routes.createHandler(ctx, { installer: fakeInstaller })
  const rtGet2 = async (url) => { const r = rtRes(); await handler2({ method: 'GET', url, headers: { host: '127.0.0.1' } }, r); return r }
  const rtPost2 = async (url) => { const r = rtRes(); await handler2({ method: 'POST', url, headers: { host: '127.0.0.1' } }, r); return r }
  const ws1 = await rtGet2(`${BASE}/drawio/webapp-status`)
  assert.equal(ws1.status, 200, 'webapp-status GET 200')
  assert.equal(JSON.parse(String(ws1.body)).phase, 'missing', 'GET 返回当前快照')
  const ws2 = await rtPost2(`${BASE}/drawio/webapp-status`)
  assert.equal(JSON.parse(String(ws2.body)).phase, 'downloading', 'POST 启动安装并返回进度')
  const ws3 = await rtGet(`${BASE}/drawio/webapp-status`)
  assert.equal(ws3.status, 500, '无 installer 时 webapp-status 500')

  // ── 9) host：/drawio API（read / meta / save 乐观锁）──
  const p = 'diagrams/架构图.drawio'
  const q = `workspaceId=w1&path=${encodeURIComponent(p)}`
  const read1 = await rtGet(`${BASE}/drawio/read?${q}`)
  assert.equal(read1.status, 200, 'GET /drawio/read 200')
  const r1 = JSON.parse(String(read1.body))
  assert.equal(r1.ok, true); assert.ok(r1.version, 'read 返回 version'); assert.ok(String(r1.text).includes('<mxfile'), 'read 返回 XML')
  const meta1 = await rtGet(`${BASE}/drawio/meta?${q}`)
  assert.equal(JSON.parse(String(meta1.body)).version, r1.version, 'meta 与 read 版本一致')
  assert.equal(JSON.parse(String(meta1.body)).size, Buffer.byteLength(wtxt, 'utf8'), 'meta 返回字节数')

  const edited = '<mxfile host="n"><diagram id="d" name="P1"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="n" value="新节点" vertex="1" parent="1"><mxGeometry x="10" y="20" width="90" height="40" as="geometry"/></mxCell></root></mxGraphModel></diagram></mxfile>'
  const save1 = await rtPost(`${BASE}/drawio/save`, { workspaceId: 'w1', path: p, content: edited, baseVersion: r1.version })
  assert.equal(save1.status, 200, 'POST /drawio/save 200')
  const s1 = JSON.parse(String(save1.body))
  assert.equal(s1.ok, true); assert.ok(s1.version && s1.version !== r1.version, '保存后 version 更新')
  assert.equal(fs.readFileSync(path.join(wsRoot, p), 'utf8'), edited, '写回到工作区文件')

  // 旧 baseVersion（模拟外部修改过）→ 409 冲突，文件不被覆写
  const stale = await rtPost(`${BASE}/drawio/save`, { workspaceId: 'w1', path: p, content: '<mxfile>stale</mxfile>', baseVersion: r1.version })
  assert.equal(stale.status, 409, '旧版本保存 → 409 冲突')
  const sj = JSON.parse(String(stale.body))
  assert.equal(sj.ok, false); assert.equal(sj.conflict, true)
  assert.equal(fs.readFileSync(path.join(wsRoot, p), 'utf8'), edited, '冲突时不覆盖文件')
  // 用最新 version 再存 → 成功
  const save2 = await rtPost(`${BASE}/drawio/save`, { workspaceId: 'w1', path: p, content: edited + ' ', baseVersion: s1.version })
  assert.equal(save2.status, 200, '最新版本可继续保存')

  // 路径约束：非 .drawio / 越界 / 未知工作区被拒
  const bad1 = await rtPost(`${BASE}/drawio/save`, { workspaceId: 'w1', path: '../x.drawio', content: 'x' })
  assert.equal(bad1.status, 400, '越界路径被拒')
  assert.ok(!fs.existsSync(path.join(wsRoot, '..', 'x.drawio')), '没有写出工作区之外的文件')
  const bad2 = await rtPost(`${BASE}/drawio/save`, { workspaceId: 'w1', path: 'a.txt', content: 'x' })
  assert.equal(bad2.status, 400, '非 .drawio 后缀被拒')
  const bad3 = await rtGet(`${BASE}/drawio/read?workspaceId=nope&path=${encodeURIComponent(p)}`)
  assert.equal(bad3.status, 404, '未知工作区被拒')

  fs.rmSync(wsRoot, { recursive: true, force: true })
  console.log('drawio.test.cjs OK')
})().catch((e) => { console.error(e); process.exit(1) })
