/**
 * dsh-ym-mindmap — Host 装配（apply）。
 *
 * 注册：路由前缀 /dsh-ym-mindmap（ctx.webServer.register）+ 模型工具（ctx.tools.register）。
 * 全部走 ctx.effect / ctx.on，并返回 cleanup。
 */
import { BASE } from '../shared/constants.js'
import { createHandler } from './routes.js'
import { createTools } from './tools.js'
import { normalizeConfig } from './state/config.js'
import { WebappInstaller } from './webappInstall.js'

export const inject = ['webServer', 'workspaceRegistry', 'tools']

export function apply(ctx, config) {
  const cfg = normalizeConfig(config)
  // draw.io webapp 安装器：首次点开 .drawio 时按需下载/解压到 ~/.dsh/storages/dsh-ym-mindmap。
  const installer = new WebappInstaller()
  const disposeRoutes = ctx.effect(
    () => ctx.webServer.register({ kind: 'prefix', path: BASE, handler: createHandler(ctx, { installer }) }),
    'dsh-ym-mindmap routes',
  )
  const disposers = []
  if (ctx.tools && typeof ctx.tools.register === 'function') {
    for (const t of createTools(ctx)) {
      const maybe = ctx.tools.register(t)
      if (typeof maybe === 'function') disposers.push(maybe)
    }
  }
  return () => {
    try { if (typeof disposeRoutes === 'function') disposeRoutes() } catch { /* ignore */ }
    for (const d of disposers) { try { d() } catch { /* ignore */ } }
  }
}
