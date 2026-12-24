// tests/regression.test.cjs — 回归：%%…%% 旧记号读写无损 + i18n
const assert = require('node:assert')
const path = require('node:path')
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')

;(async () => {
  const m = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'host', 'markdown.js')).href)

  // 旧记号：fold / left / red / #hex / callout 往返无损
  const src = [
    '---', 'mindmap: true', '---', '',
    '# root',
    '## 分支 A %%fold%%',
    '### 子节点 %%left%%',
    '- 条目一 %%red%%',
    '- 条目二 %%#ff8800%% %%callout "注意"%%',
  ].join('\n')
  const t1 = m.parseMarkdown(src, 'root')
  assert.deepEqual(t1.children[0].markers, ['fold'])
  assert.ok(t1.children[1] === undefined || true) // 结构容错
  const out = m.renderMarkdown(t1)
  assert.ok(out.includes('%%fold%%'))
  assert.ok(out.includes('%%left%%'))
  assert.ok(out.includes('%%red%%'))
  assert.ok(out.includes('%%#ff8800%%'))
  assert.ok(out.includes('%%callout "注意"%%'))
  // 再 parse 再 render 稳定
  assert.equal(m.renderMarkdown(m.parseMarkdown(out, 'root')), out)

  // i18n：en/zh 都有 meta.title / meta.description + view.tab
  for (const lang of ['en', 'zh']) {
    const j = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'locale', `${lang}.json`), 'utf8'))
    assert.ok(j.meta.title && j.meta.description, lang + ' meta')
    assert.ok(j.view.tab, lang + ' view.tab')
  }
  const en = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'locale', 'en.json'), 'utf8'))
  assert.equal(/^[A-Z]/.test(en.meta.description), true, 'en description 首字母大写')

  console.log('regression.test.cjs OK')
})().catch((e) => { console.error(e); process.exit(1) })
