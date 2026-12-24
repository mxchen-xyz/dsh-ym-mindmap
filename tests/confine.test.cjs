// tests/confine.test.cjs — confine / safeUrl / escapeHtml / isDocPath
const assert = require('node:assert')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

;(async () => {
  const { confine, safeUrl, isDocPath } = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'host', 'confine.js')).href)
  const root = path.resolve('C:/tmp/ws')

  // 正常
  const ok = confine(root, 'docs/a.md')
  assert.equal(ok.toLowerCase().endsWith('a.md'), true)
  // 越界 → 抛
  assert.throws(() => confine(root, '../outside.md'), /outside/i)
  assert.throws(() => confine(root, 'C:/other/x.md'), /outside/i)

  // safeUrl
  assert.ok(safeUrl('https://example.com/a.md'))
  assert.ok(safeUrl('http://example.com'))
  assert.equal(safeUrl('javascript:alert(1)'), null)
  assert.equal(safeUrl('file:///C:/x'), null)
  assert.equal(safeUrl('data:text/html,1'), null)

  // isDocPath
  assert.equal(isDocPath('a.md'), true)
  assert.equal(isDocPath('a.markdown'), true)
  assert.equal(isDocPath('a.txt'), false)

  // escapeHtml（client/lib/escapeHtml.js 是 pure）
  const esc = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'client', 'lib', 'escapeHtml.js')).href)
  assert.equal(esc.escapeHtml('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;')
  assert.equal(esc.escapeHtml('ascii "quote"'), 'ascii &quot;quote&quot;')

  console.log('confine.test.cjs OK')
})().catch((e) => { console.error(e); process.exit(1) })
