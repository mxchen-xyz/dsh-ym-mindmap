// tests/doc-meta.test.cjs — 节点卡片「标题 / 缩略图预览」：人工可改 + AI 工具可改 + 更换文档回填
const assert = require('node:assert')
const path = require('node:path')
const os = require('node:os')
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')

;(async () => {
  const root = path.join(__dirname, '..')
  const md = await import(pathToFileURL(path.join(root, 'src', 'host', 'markdown.js')).href)
  const tools = await import(pathToFileURL(path.join(root, 'src', 'host', 'tools.js')).href)
  const model = await import(pathToFileURL(path.join(root, 'src', 'client', 'lib', 'mindmapModel.js')).href)
  const { TOOL_PREFIX: _TP } = await import(pathToFileURL(path.join(root, 'src', 'shared', 'constants.js')).href)
  const T = _TP || 'mindmap_'

  // ── 1) markdown：doc-title / doc-preview 记号往返 ──
  const src = '# root\n\n## 文档\n%%doc:file:docs/a.md%%\n%%doc-title:"自定义标题"%%\n%%doc-preview:"一句预览"%%\n'
  const tree = md.parseMarkdown(src, 'x')
  const docNode = tree.children[0]
  assert.equal(docNode.docRef.title, '自定义标题')
  assert.equal(docNode.docRef.preview, '一句预览')
  const rendered = md.renderMarkdown(tree)
  assert.ok(rendered.includes('%%doc-title:"自定义标题"%%'), '渲染应写出 doc-title')
  assert.ok(rendered.includes('%%doc-preview:"一句预览"%%'), '渲染应写出 doc-preview')
  const again = md.parseMarkdown(rendered, 'x')
  assert.equal(again.children[0].docRef.title, '自定义标题', '往返后标题保留')
  assert.equal(again.children[0].docRef.preview, '一句预览', '往返后预览保留')

  // 含引号 / 反斜杠的标题也能往返
  const tricky = md.parseMarkdown('# r\n## d\n%%doc:file:a.md%%\n%%doc-title:"他说 \\"你好\\" \\\\ 世界"%%\n', 'x')
  assert.equal(tricky.children[0].docRef.title, '他说 "你好" \\ 世界')
  const rt2 = md.parseMarkdown(md.renderMarkdown(tricky), 'x')
  assert.equal(rt2.children[0].docRef.title, '他说 "你好" \\ 世界', '含引号标题往返一致')

  // ── 2) nodeHtml：自定义 title / preview 优先显示（在线 URL 与本地 md 都适用） ──
  const urlNode = { id: 'd1', text: '在线', docRef: { kind: 'url', url: 'https://docs.python.org/3/', title: 'Python 官方文档', preview: '标准库与教程入口' }, markers: [], children: [] }
  const html = model.nodeHtml(urlNode, { depth: 1 })
  assert.ok(html.includes('Python 官方文档'), '在线节点应显示自定义标题')
  assert.ok(html.includes('标准库与教程入口'), '在线节点应显示自定义预览（不再只显示 URL）')
  assert.ok(html.includes('↗ 在线'), '在线徽标保留')
  const plainUrl = model.nodeHtml({ id: 'd2', text: 'x', docRef: { kind: 'url', url: 'https://example.com/abc' }, markers: [], children: [] }, { depth: 1 })
  assert.ok(plainUrl.includes('example.com/abc'), '没有自定义预览时在线节点仍显示地址')
  const imgNode = model.nodeHtml({ id: 'd3', text: '图', docRef: { kind: 'local', path: 'docs/a.png', title: '架构图', preview: '服务分层示意' }, markers: [], children: [] }, { depth: 1 })
  assert.ok(imgNode.includes('架构图') && imgNode.includes('服务分层示意'), '非 md 文件的标题/预览也可自定义')

  // ── 3) AI 工具：mindmap_doc_update_meta 存在 + doc_bind / map_bind 支持 title/preview ──
  const wsRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ym-meta-'))
  const ws = { id: 'w1', path: wsRoot, title: 'T', sessionIds: [], getSessionHeaders: () => [] }
  const ctx = { workspaceRegistry: { get: (id) => (id === 'w1' ? ws : undefined), list: () => [ws] } }
  const defs = tools.createTools(ctx)
  const def = (n) => defs.find((d) => d.name === T + n)
  const names = defs.map((d) => d.name)
  assert.ok(names.includes(T + 'doc_update_meta'), '应有 AI 工具 mindmap_doc_update_meta')

  await def('save').execute({ workspaceId: 'w1', markdown: '# root\n## 在线节点\n## 子图节点\n' })
  const read0 = await def('read').execute({ workspaceId: 'w1' })
  const idOnline = read0.tree.children[0].id
  const idMap = read0.tree.children[1].id

  // doc_bind 带 title / preview
  const b1 = await def('doc_bind').execute({ workspaceId: 'w1', nodeId: idOnline, url: 'https://docs.python.org/3/', title: 'Python 3 文档', preview: '官方教程 / 标准库' })
  assert.equal(b1.ok, true)
  let r = await def('read').execute({ workspaceId: 'w1' })
  let online = r.tree.children[0]
  assert.equal(online.docRef.title, 'Python 3 文档')
  assert.equal(online.docRef.preview, '官方教程 / 标准库')
  assert.ok(r.markdown.includes('%%doc-title:"Python 3 文档"%%'), '工具写回的 md 带 doc-title')
  assert.ok(r.markdown.includes('%%doc-preview:"官方教程 / 标准库"%%'), '工具写回的 md 带 doc-preview')

  // doc_update_meta：只改标题，不动 URL 与绑定
  const up = await def('doc_update_meta').execute({ workspaceId: 'w1', nodeId: idOnline, title: 'Python 文档（改）' })
  assert.equal(up.ok, true)
  r = await def('read').execute({ workspaceId: 'w1' })
  online = r.tree.children[0]
  assert.equal(online.docRef.kind, 'url')
  assert.equal(online.docRef.url, 'https://docs.python.org/3/', '改标题不动 URL')
  assert.equal(online.docRef.title, 'Python 文档（改）')
  assert.equal(online.docRef.preview, '官方教程 / 标准库', '只传 title 时 preview 保持')

  // 空串 = 清掉自定义值，回到默认
  await def('doc_update_meta').execute({ workspaceId: 'w1', nodeId: idOnline, title: '', preview: '' })
  r = await def('read').execute({ workspaceId: 'w1' })
  assert.equal(r.tree.children[0].docRef.title, undefined)
  assert.equal(r.tree.children[0].docRef.preview, undefined)

  // 未绑定节点调用 → 报错
  await assert.rejects(() => def('doc_update_meta').execute({ workspaceId: 'w1', nodeId: idMap }), /no doc or map binding/)

  // 子导图节点：map_bind 带 title/preview，再用 doc_update_meta 改
  await def('map_bind').execute({ workspaceId: 'w1', nodeId: idMap, mapId: 'retrieval', title: '检索子图', preview: '召回 → 重排 → 生成' })
  r = await def('read').execute({ workspaceId: 'w1' })
  assert.equal(r.tree.children[1].mapRef.title, '检索子图')
  assert.equal(r.tree.children[1].mapRef.summary, '召回 → 重排 → 生成')
  await def('doc_update_meta').execute({ workspaceId: 'w1', nodeId: idMap, title: '检索子图（改）', preview: '新摘要' })
  r = await def('read').execute({ workspaceId: 'w1' })
  assert.equal(r.tree.children[1].mapRef.title, '检索子图（改）')
  assert.equal(r.tree.children[1].mapRef.summary, '新摘要')

  // ── 4) 前端：BindDocPanel 支持 current 回填 + 标题/预览输入 ──
  const view = fs.readFileSync(path.join(root, 'src', 'client', 'components', 'MindMapView.jsx'), 'utf8')
  assert.ok(view.includes('current'), 'BindDocPanel 接 current（更换文档回填）')
  assert.ok(view.includes("useState(curIsUrl ? 'url' : 'local')"), '在线文档更换时默认停在「在线 URL」tab')
  assert.ok(view.includes("useState(curIsUrl ? String(cur.url || '') : '')"), '在线文档更换时回填原 URL')
  assert.ok(view.includes('data-mm-input'), '标题/预览输入框存在')
  assert.ok(view.includes('onChange: (e) => setTitle(e.target.value)'), '标题可人工编辑')
  assert.ok(view.includes('onChange: (e) => setPvw(e.target.value)'), '预览可人工编辑')
  assert.ok(view.includes("const meta = { title: title.trim(), preview: pvw.trim() }"), '保存时传人工改后的 title / preview')
  assert.ok(view.includes("preview: meta.preview"), 'bindDocLocal/Url 使用 meta.preview')
  assert.ok(view.includes('sameTarget'), '同一目标可直接改标题/预览保存；换了目标必须先读取')
  assert.ok(view.includes("tab === 'local' && !!picked && String(cur.path || '') === picked"), '本地路径没变才算同一目标')
  assert.ok(view.includes("tab === 'url' && isHttpUrl(url.trim()) && String(cur.url || '').trim() === url.trim()"), 'URL 没变才算同一目标')

  // ── 5) 更换文档时节点上保留的旧 docRef 被带入面板（MindMapView 传 current） ──
  assert.ok(view.includes('current: findNode(tree, panel.nodeId)?.docRef ?? null'), '打开面板时把当前 docRef 传进去')

  fs.rmSync(wsRoot, { recursive: true, force: true })
  console.log('doc-meta.test.cjs OK')
})().catch((e) => { console.error(e); process.exit(1) })
