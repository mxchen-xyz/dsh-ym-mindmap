// tests/run-all.cjs — 跑全部测试
const { spawnSync } = require('node:child_process')
const path = require('node:path')
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')

const dir = __dirname
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.test.cjs')).sort()

;(async () => {
  // 路由前缀从 src/shared/constants.js 的 BASE 读，dev/正式包各自不同。
  // 通过环境变量注入给子进程：测试源码永远写 PLUGIN_BASE，不写死 /dsh-ym-mindmap。
  const mod = await import(pathToFileURL(path.join(dir, '..', 'src', 'shared', 'constants.js')).href)
  let failed = 0
  for (const f of files) {
    const r = spawnSync(process.execPath, [path.join(dir, f)], {
      stdio: 'inherit',
      env: { ...process.env, PLUGIN_BASE: mod.BASE },
    })
    if (r.status !== 0) failed += 1
  }
  console.log(failed ? `\n${failed} test file(s) failed` : `\n全部 ${files.length} 个测试文件通过`)
  process.exit(failed ? 1 : 0)
})()
