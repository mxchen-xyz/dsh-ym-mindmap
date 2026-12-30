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

  // ── 7) 客户端接线：drawio 画布 = 官方 embed 编辑器；不再有内置画布 ──
  const view = fs.readFileSync(path.join(root, 'src', 'client', 'components', 'MindMapView.jsx'), 'utf8')
  assert.ok(view.includes('DrawioCanvasModal'), 'MindMapView 接入 drawio 画布')
  assert.ok(view.includes("fk === 'drawio'"), '点击 drawio 节点走 openDrawio')
  assert.ok(view.includes('Draw.io 图表'), '新建文件类型加 Draw.io 图表')
  const modal = fs.readFileSync(path.join(root, 'src', 'client', 'components', 'DrawioCanvasModal.jsx'), 'utf8')
  assert.ok(modal.includes('https://embed.diagrams.net'), '画布用 draw.io 官方 embed 编辑器')
  assert.ok(modal.includes("embed=1") && modal.includes('proto=json'), 'embed 模式 + JSON 协议')
  assert.ok(modal.includes("h('iframe'"), '用官方 iframe')
  assert.ok(modal.includes("event: 'init'") || modal.includes("'init'"), '监听 init 后发 load')
  assert.ok(modal.includes("action: 'load'") && modal.includes('autosave: 1'), 'load + autosave')
  assert.ok(modal.includes("'autosave'") && modal.includes("'save'"), '收 autosave/save 事件')
  assert.ok(modal.includes('e.origin !== EMBED_ORIGIN'), '只信 embed.diagrams.net 的消息')
  assert.ok(modal.includes('无法访问 draw.io 官方编辑器'), '访问不通时给提示')
  assert.ok(!modal.includes('内置画布') && !modal.includes('writeDrawioGeometry') && !modal.includes("h('rect'") && !modal.includes("h('ellipse'"), '不再有内置画布')

  fs.rmSync(wsRoot, { recursive: true, force: true })
  console.log('drawio.test.cjs OK')
})().catch((e) => { console.error(e); process.exit(1) })
