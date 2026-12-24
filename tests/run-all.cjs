// tests/run-all.cjs — 跑全部测试
const { spawnSync } = require('node:child_process')
const path = require('node:path')
const fs = require('node:fs')

const dir = __dirname
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.test.cjs')).sort()
let failed = 0
for (const f of files) {
  const r = spawnSync(process.execPath, [path.join(dir, f)], { stdio: 'inherit' })
  if (r.status !== 0) failed += 1
}
console.log(failed ? `\n${failed} test file(s) failed` : `\n全部 ${files.length} 个测试文件通过`)
process.exit(failed ? 1 : 0)
