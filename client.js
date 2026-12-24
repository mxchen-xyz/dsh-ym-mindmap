/**
 * dsh-ym-mindmap — 薄入口（Web UI）。
 * 真正的客户端 bundle 由 build.mjs 生成在 lib/client.js（内联 mind-elixir）。
 * 这里只做转发：读取 lib/client.js 并执行它（window.__ModuleLoader__.load 形态）。
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const bundle = join(here, 'lib', 'client.js')

try {
  const source = readFileSync(bundle, 'utf8')
  // 在生产环境的 web 里由 clientModules 直接取 lib/client.js；这个入口供「按 ./client 导入」的场景用。
  if (typeof window !== 'undefined' && typeof window.__ModuleLoader__?.load === 'function') {
    // eslint-disable-next-line no-new-func
    new Function(source)()
  }
} catch {
  /* 构建产物不存在时静默（尚未 build） */
}

export default bundle
