// tests/helpers-load-jsx.cjs — 把 .jsx（纯 JS，无 JSX 语法）复制成 .mjs 再 import（node 不认 .jsx）
const fs = require('node:fs')
const path = require('node:path')

function loadJsx(relPath) {
  const abs = path.resolve(__dirname, '..', relPath)
  const tmp = abs + '.tmp.mjs'
  fs.copyFileSync(abs, tmp)
  return import('file:///' + tmp.replace(/\\/g, '/')).finally(() => { try { fs.unlinkSync(tmp) } catch {} })
}
module.exports = { loadJsx }
