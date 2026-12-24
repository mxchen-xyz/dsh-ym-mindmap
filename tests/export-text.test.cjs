// tests/export-text.test.cjs — 导出 HTML 工程：txt 文档 kind 有数据（text 预览）+ URL 文档链接用 window.open
const assert = require('node:assert')
const path = require('node:path')
const os = require('node:os')
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')

;(async () => {
  const root = path.join(__dirname, '..')
  const { buildExportZip } = await import(pathToFileURL(path.join(root, 'src', 'host', 'exportHtml.js')).href)
  const wsRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ym-exp-'))
  fs.mkdirSync(path.join(wsRoot, '.dsh'), { recursive: true })
  fs.writeFileSync(path.join(wsRoot, 'a.txt'), 'hello txt\n', 'utf8')
  fs.writeFileSync(path.join(wsRoot, '.dsh', 'mindmap.md'), '# 根\n- 文本 %%doc:file:a.txt%%\n- 链接 %%doc:url:https://example.com%%\n', 'utf8')
  const ws = { id: 'w1', path: wsRoot, title: 'ws', sessionIds: [] }
  const ctx = { workspaceRegistry: { list: () => [ws], get: (id) => (id === 'w1' ? ws : undefined) } }
  const out = await buildExportZip(ctx, 'w1')
  assert.equal(out.stats.docs, 1, 'docs 应含 1 个文档（a.txt）')
  const s = out.buffer.toString('utf8')
  assert.ok(s.includes('"kind":"text"') || s.includes('"kind": "text"'), '导出 page data 应有 text kind')
  assert.ok(s.includes('hello txt'), '导出 page data 应含 txt 内容')

  const viewer = fs.readFileSync(path.join(root, 'src', 'host', 'exportViewer.js'), 'utf8')
  assert.ok(viewer.includes("d.kind === 'text'"), 'exportViewer 应有 text 预览分支')
  assert.ok(viewer.includes('mmd-file-text'), 'exportViewer text 用 mmd-file-text')
  assert.ok(viewer.includes("node.docRef.kind === 'url'"), 'exportViewer 应处理 URL docRef')
  console.log('export-text.test.cjs OK')
  fs.rmSync(wsRoot, { recursive: true, force: true })
})().catch((e) => { console.error(e); process.exit(1) })
