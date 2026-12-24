// tests/client.test.cjs — 客户端纯逻辑：escapeHtml / mdRender
const assert = require('node:assert')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const p = (...x) => pathToFileURL(path.join(__dirname, '..', 'src', 'client', ...x)).href

;(async () => {
  const { escapeHtml } = await import(p('lib', 'escapeHtml.js'))
  const { mdRender } = await import(p('lib', 'mdRender.js'))

  // escapeHtml 防 XSS
  assert.equal(escapeHtml('<script>alert(1)</script>').includes('<script>'), false)

  // mdRender：标题 / 列表 / 粗体 / 代码
  const html = mdRender('# 标题\n- 项一 **粗**\n`code`')
  assert.ok(html.includes('<h1>标题</h1>'))
  assert.ok(html.includes('<li>项一 <strong>粗</strong></li>'))
  assert.ok(html.includes('<code>code</code>'))
  assert.equal(/<script/i.test(mdRender('<script>x</script>')), false)

  console.log('client.test.cjs OK')
})().catch((e) => { console.error(e); process.exit(1) })
