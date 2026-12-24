// tests/markdown.test.cjs — markdown ⇄ tree 往返 + 记号解析
const assert = require('node:assert')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const load = () => import(pathToFileURL(path.join(__dirname, '..', 'src', 'host', 'markdown.js')).href)

;(async () => {
  const m = await load()
  // 1) 最小树：H1 是 root，H2/H3 嵌套
  const src = `---\nmindmap: true\n---\n\n# rag\n## 1. 项目背景\n### 落地参数\n- 准确率\n- 召回率\n## 2. 解析\n`
  const tree = m.parseMarkdown(src, 'rag')
  assert.equal(tree.text, 'rag')
  assert.equal(tree.children.length, 2)
  assert.equal(tree.children[0].text, '1. 项目背景')
  assert.equal(tree.children[0].children[0].text, '落地参数')
  assert.equal(tree.children[0].children[0].children[0].text, '准确率')

  // 2) 往返：render 后 parse 再 render 稳定
  const md = m.renderMarkdown(tree)
  const tree2 = m.parseMarkdown(md, 'rag')
  assert.equal(m.renderMarkdown(tree2), md)

  // 3) doc / session / map 记号
  const withRefs = m.parseMarkdown('# 根\n## 节点 A\n%%doc:file:docs/a.md%%\n## 节点 B\n%%doc:url:https://example.com/x.md%%\n## 节点 C\n%%session:sess-123%%\n## 节点 D\n%%map:retr%%\n%%map-summary:"检索详图"%%\n')
  assert.equal(withRefs.children[0].docRef.kind, 'local')
  assert.equal(withRefs.children[0].docRef.path, 'docs/a.md')
  assert.equal(withRefs.children[1].docRef.kind, 'url')
  assert.equal(withRefs.children[2].sessionRef.sessionId, 'sess-123')
  assert.equal(withRefs.children[3].mapRef.mapId, 'retr')
  assert.equal(withRefs.children[3].mapRef.summary, '检索详图')

  // 4) markers 保真（fold/left/red/#hex/callout）
  const legacy = m.parseMarkdown('# 根\n## 节点 A %%fold%%\n## 节点 B %%#ff0000%%\n## 节点 C %%callout "注意"%%\n')
  assert.deepEqual(legacy.children[0].markers, ['fold'])
  assert.deepEqual(legacy.children[1].markers, ['#ff0000'])
  assert.ok(legacy.children[2].markers[0].startsWith('callout'))

  // 5) declaresMindmap
  assert.equal(m.declaresMindmap(src), true)
  assert.equal(m.declaresMindmap('# 普通笔记\n一些内容'), false)

  // 6) countNodes / treeDepth
  assert.equal(m.countNodes(tree), 6)
  assert.equal(m.treeDepth(tree) >= 2, true)

  console.log('markdown.test.cjs OK')
})().catch((e) => { console.error(e); process.exit(1) })
